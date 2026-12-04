import { env, makeS3Client } from "@/lib/s3-client"

const KEYS = ["S3_REGION", "S3_ACCESS_KEY", "S3_SECRET_KEY", "S3_TEST_VALUE"]
const originalEnv = Object.fromEntries(
  KEYS.map((key) => [key, process.env[key]])
)

beforeEach(() => {
  process.env.S3_REGION = "garage"
  process.env.S3_ACCESS_KEY = "access-key"
  process.env.S3_SECRET_KEY = "secret-key"
  delete process.env.S3_TEST_VALUE
})

afterEach(() => {
  for (const key of KEYS) {
    if (originalEnv[key] === undefined) delete process.env[key]
    else process.env[key] = originalEnv[key]
  }
})

describe("env", () => {
  it("returns the value of a set variable", () => {
    process.env.S3_TEST_VALUE = "hello"
    expect(env("S3_TEST_VALUE")).toBe("hello")
  })

  it("throws naming the variable when it is not set", () => {
    expect(() => env("S3_TEST_VALUE")).toThrow(
      "Missing environment variable: S3_TEST_VALUE"
    )
  })

  it("treats an empty variable as missing", () => {
    process.env.S3_TEST_VALUE = ""
    expect(() => env("S3_TEST_VALUE")).toThrow(
      "Missing environment variable: S3_TEST_VALUE"
    )
  })
})

describe("makeS3Client", () => {
  it("points at the given endpoint", async () => {
    const client = makeS3Client("http://garage:3900")
    expect(await client.config.endpoint?.()).toMatchObject({
      protocol: "http:",
      hostname: "garage",
      port: 3900,
    })
  })

  it("accepts an https endpoint", async () => {
    const client = makeS3Client("https://s3.example.com")
    expect(await client.config.endpoint?.()).toMatchObject({
      protocol: "https:",
      hostname: "s3.example.com",
    })
  })

  it("uses the configured region", async () => {
    expect(await makeS3Client("http://garage:3900").config.region()).toBe(
      "garage"
    )
  })

  it("uses path-style addressing, which Garage needs", () => {
    expect(makeS3Client("http://garage:3900").config.forcePathStyle).toBe(true)
  })

  it("only calculates and validates checksums when required", async () => {
    const { config } = makeS3Client("http://garage:3900")
    expect(await config.requestChecksumCalculation()).toBe("WHEN_REQUIRED")
    expect(await config.responseChecksumValidation()).toBe("WHEN_REQUIRED")
  })

  it("signs with the configured access key", async () => {
    const credentials =
      await makeS3Client("http://garage:3900").config.credentials()
    expect(credentials).toMatchObject({
      accessKeyId: "access-key",
      secretAccessKey: "secret-key",
    })
  })

  it("reads the environment each time it is called", async () => {
    const first = makeS3Client("http://garage:3900")
    process.env.S3_REGION = "elsewhere"
    process.env.S3_ACCESS_KEY = "other-key"
    const second = makeS3Client("http://garage:3900")
    expect(await first.config.region()).toBe("garage")
    expect(await second.config.region()).toBe("elsewhere")
    expect((await second.config.credentials()).accessKeyId).toBe("other-key")
  })

  it.each(["S3_REGION", "S3_ACCESS_KEY", "S3_SECRET_KEY"])(
    "throws when %s is missing",
    (name) => {
      delete process.env[name]
      expect(() => makeS3Client("http://garage:3900")).toThrow(
        `Missing environment variable: ${name}`
      )
    }
  )

  it.each(["S3_REGION", "S3_ACCESS_KEY", "S3_SECRET_KEY"])(
    "throws when %s is blank",
    (name) => {
      process.env[name] = ""
      expect(() => makeS3Client("http://garage:3900")).toThrow(
        `Missing environment variable: ${name}`
      )
    }
  )
})
