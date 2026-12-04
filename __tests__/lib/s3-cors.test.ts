import { GetBucketCorsCommand, PutBucketCorsCommand } from "@aws-sdk/client-s3"
import { makeS3Client } from "@/lib/s3-client"
import { applyBucketCors, applyBucketCorsOnBoot } from "@/lib/s3-cors"

jest.mock("@/lib/s3-client", () => ({
  ...jest.requireActual("@/lib/s3-client"),
  makeS3Client: jest.fn(),
}))

const ENV_KEYS = ["S3_ENDPOINT", "S3_BUCKET_NAME", "S3_CORS_ORIGINS"] as const
const originalEnv = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]])
)

type CorsRule = {
  AllowedOrigins?: string[]
  AllowedMethods?: string[]
  AllowedHeaders?: string[]
  ExposeHeaders?: string[]
  MaxAgeSeconds?: number
  ID?: string
}

let send: jest.Mock
let putFails: (call: number) => boolean
let getFails: boolean
let putCalls: number
let logSpy: jest.SpyInstance
let warnSpy: jest.SpyInstance
let errorSpy: jest.SpyInstance

const putInputs = () =>
  send.mock.calls
    .filter(([command]) => command instanceof PutBucketCorsCommand)
    .map(([command]) => (command as PutBucketCorsCommand).input)

const lastRules = () =>
  putInputs().at(-1)?.CORSConfiguration?.CORSRules as CorsRule[]

beforeEach(() => {
  process.env.S3_ENDPOINT = "http://garage:3900"
  process.env.S3_BUCKET_NAME = "wardrobe"
  delete process.env.S3_CORS_ORIGINS

  putCalls = 0
  putFails = () => false
  getFails = false
  let stored: CorsRule[] = []
  send = jest.fn(async (command: unknown) => {
    if (command instanceof PutBucketCorsCommand) {
      putCalls++
      if (putFails(putCalls)) throw new Error(`put failed (${putCalls})`)
      stored = (command.input.CORSConfiguration?.CORSRules ?? []).map(
        (rule) => ({ ...rule, ID: "stored-by-garage" })
      )
      return {}
    }
    if (command instanceof GetBucketCorsCommand) {
      if (getFails) throw new Error("get failed")
      return { CORSRules: stored }
    }
    throw new Error("unexpected command")
  })
  jest
    .mocked(makeS3Client)
    .mockReset()
    .mockReturnValue({ send } as never)

  logSpy = jest.spyOn(console, "log").mockImplementation(() => {})
  warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {})
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
  jest.useRealTimers()
  jest.restoreAllMocks()
  for (const key of ENV_KEYS) {
    if (originalEnv[key] === undefined) delete process.env[key]
    else process.env[key] = originalEnv[key]
  }
})

describe("applyBucketCors", () => {
  it("talks to the configured endpoint and bucket", async () => {
    await applyBucketCors()
    expect(makeS3Client).toHaveBeenCalledWith("http://garage:3900")
    expect(putInputs()[0].Bucket).toBe("wardrobe")
    const get = send.mock.calls.find(
      ([command]) => command instanceof GetBucketCorsCommand
    )?.[0] as GetBucketCorsCommand
    expect(get.input).toEqual({ Bucket: "wardrobe" })
  })

  it("sets one rule allowing browser uploads and downloads", async () => {
    await applyBucketCors()
    expect(lastRules()).toEqual([
      {
        AllowedOrigins: ["http://localhost:3000"],
        AllowedMethods: ["PUT", "GET", "HEAD"],
        AllowedHeaders: ["content-type"],
        ExposeHeaders: ["ETag"],
        MaxAgeSeconds: 3000,
      },
    ])
  })

  it("does not allow deleting from the browser", async () => {
    await applyBucketCors()
    expect(lastRules()[0].AllowedMethods).not.toContain("DELETE")
    expect(lastRules()[0].AllowedMethods).not.toContain("POST")
  })

  it("defaults to the local development origin", async () => {
    await applyBucketCors()
    expect(lastRules()[0].AllowedOrigins).toEqual(["http://localhost:3000"])
  })

  it("uses the configured origin", async () => {
    process.env.S3_CORS_ORIGINS = "https://wardrobe.example.com"
    await applyBucketCors()
    expect(lastRules()[0].AllowedOrigins).toEqual([
      "https://wardrobe.example.com",
    ])
  })

  it("splits several origins on commas and trims them", async () => {
    process.env.S3_CORS_ORIGINS =
      " http://localhost:3000 ,https://wardrobe.example.com,http://192.168.1.50:3000 "
    await applyBucketCors()
    expect(lastRules()[0].AllowedOrigins).toEqual([
      "http://localhost:3000",
      "https://wardrobe.example.com",
      "http://192.168.1.50:3000",
    ])
  })

  it("ignores empty entries", async () => {
    process.env.S3_CORS_ORIGINS =
      "https://a.example.com,, ,https://b.example.com,"
    await applyBucketCors()
    expect(lastRules()[0].AllowedOrigins).toEqual([
      "https://a.example.com",
      "https://b.example.com",
    ])
  })

  it.each(["", "   ", " , "])(
    "falls back to the default origin when S3_CORS_ORIGINS is blank (%j)",
    async (value) => {
      process.env.S3_CORS_ORIGINS = value
      await applyBucketCors()
      expect(lastRules()[0].AllowedOrigins).toEqual(["http://localhost:3000"])
    }
  )

  it("writes the rules before reading them back", async () => {
    await applyBucketCors()
    const order = send.mock.calls.map(([command]) => command.constructor.name)
    expect(order).toEqual(["PutBucketCorsCommand", "GetBucketCorsCommand"])
  })

  it("returns the rules the server stored, not the ones it sent", async () => {
    const rules = await applyBucketCors()
    expect(rules).toHaveLength(1)
    expect(rules?.[0]).toMatchObject({ ID: "stored-by-garage" })
  })

  it("does not read anything back when writing fails", async () => {
    putFails = () => true
    await expect(applyBucketCors()).rejects.toThrow("put failed (1)")
    expect(send).toHaveBeenCalledTimes(1)
  })

  it("propagates a failure reading the rules back", async () => {
    getFails = true
    await expect(applyBucketCors()).rejects.toThrow("get failed")
  })

  it.each(["S3_ENDPOINT", "S3_BUCKET_NAME"])(
    "throws when %s is missing, before sending anything",
    async (name) => {
      delete process.env[name]
      await expect(applyBucketCors()).rejects.toThrow(
        `Missing environment variable: ${name}`
      )
      expect(send).not.toHaveBeenCalled()
    }
  )
})

describe("applyBucketCorsOnBoot", () => {
  it("applies the rules and logs what was stored", async () => {
    await applyBucketCorsOnBoot(3, 1)
    expect(putInputs()).toHaveLength(1)
    expect(logSpy).toHaveBeenCalledTimes(1)
    const [message, stored] = logSpy.mock.calls[0]
    expect(message).toBe("[s3] bucket CORS applied. Stored rules:")
    expect(JSON.parse(stored)).toEqual([
      expect.objectContaining({
        ID: "stored-by-garage",
        AllowedMethods: ["PUT", "GET", "HEAD"],
      }),
    ])
    expect(warnSpy).not.toHaveBeenCalled()
    expect(errorSpy).not.toHaveBeenCalled()
  })

  it("retries until storage comes up, warning on each failure", async () => {
    putFails = (call) => call <= 2
    await applyBucketCorsOnBoot(5, 1)
    expect(putInputs()).toHaveLength(3)
    expect(warnSpy).toHaveBeenCalledTimes(2)
    expect(warnSpy.mock.calls[0][0]).toBe("[s3] CORS attempt 1/5 failed:")
    expect(warnSpy.mock.calls[1][0]).toBe("[s3] CORS attempt 2/5 failed:")
    expect(warnSpy.mock.calls[0][1]).toBeInstanceOf(Error)
    expect(logSpy).toHaveBeenCalledTimes(1)
    expect(errorSpy).not.toHaveBeenCalled()
  })

  it("stops retrying after the first success", async () => {
    putFails = (call) => call === 1
    await applyBucketCorsOnBoot(10, 1)
    expect(putInputs()).toHaveLength(2)
  })

  it("gives up after the last attempt and resolves instead of throwing", async () => {
    putFails = () => true
    await expect(applyBucketCorsOnBoot(3, 1)).resolves.toBeUndefined()
    expect(putInputs()).toHaveLength(3)
    expect(warnSpy).toHaveBeenCalledTimes(3)
    expect(errorSpy).toHaveBeenCalledWith(
      "[s3] giving up; browser uploads will fail until CORS is applied"
    )
    expect(logSpy).not.toHaveBeenCalled()
  })

  it("does not warn about the next attempt after giving up", async () => {
    putFails = () => true
    await applyBucketCorsOnBoot(2, 1)
    expect(warnSpy.mock.calls.map((call) => call[0])).toEqual([
      "[s3] CORS attempt 1/2 failed:",
      "[s3] CORS attempt 2/2 failed:",
    ])
  })

  it("treats a read-back failure as a failed attempt", async () => {
    getFails = true
    await applyBucketCorsOnBoot(2, 1)
    expect(warnSpy).toHaveBeenCalledTimes(2)
    expect(logSpy).not.toHaveBeenCalled()
  })

  it("treats missing configuration like any other failure", async () => {
    delete process.env.S3_BUCKET_NAME
    await expect(applyBucketCorsOnBoot(2, 1)).resolves.toBeUndefined()
    expect(warnSpy).toHaveBeenCalledTimes(2)
    expect(warnSpy.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        message: "Missing environment variable: S3_BUCKET_NAME",
      })
    )
    expect(errorSpy).toHaveBeenCalledTimes(1)
  })

  it("waits between attempts but not after the last one", async () => {
    putFails = () => true
    const setTimeoutSpy = jest.spyOn(globalThis, "setTimeout")
    await applyBucketCorsOnBoot(4, 7)
    const waits = setTimeoutSpy.mock.calls.filter(([, ms]) => ms === 7)
    expect(waits).toHaveLength(3)
  })

  it("tries 30 times, 5 seconds apart, by default", async () => {
    jest.useFakeTimers()
    putFails = () => true
    const done = jest.fn()
    void applyBucketCorsOnBoot().then(done)

    await jest.advanceTimersByTimeAsync(0)
    expect(putInputs()).toHaveLength(1)
    await jest.advanceTimersByTimeAsync(4999)
    expect(putInputs()).toHaveLength(1)
    await jest.advanceTimersByTimeAsync(1)
    expect(putInputs()).toHaveLength(2)

    await jest.advanceTimersByTimeAsync(5000 * 27)
    expect(putInputs()).toHaveLength(29)
    expect(done).not.toHaveBeenCalled()
    await jest.advanceTimersByTimeAsync(5000)
    expect(putInputs()).toHaveLength(30)
    expect(done).toHaveBeenCalledTimes(1)
    expect(errorSpy).toHaveBeenCalledTimes(1)
    expect(jest.getTimerCount()).toBe(0)
  })

  it("does nothing when told to make no attempts", async () => {
    await applyBucketCorsOnBoot(0, 1)
    expect(send).not.toHaveBeenCalled()
    expect(logSpy).not.toHaveBeenCalled()
    expect(errorSpy).not.toHaveBeenCalled()
  })
})
