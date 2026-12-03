import { DeleteObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3"
import * as schema from "@/db/schema"
import { makeS3Client } from "@/lib/s3-client"
import { startOrphanSweeper, sweepOrphans } from "@/lib/orphan-sweep"
import {
  closeTestDb,
  resetTestDb,
  setupTestDb,
  testDb,
} from "../helpers/test-db"

jest.mock("@/lib/db", () => ({
  get sqlConn() {
    return require("../helpers/test-db").testDb()
  },
}))
jest.mock("@/lib/s3-client", () => ({
  env: jest.fn(
    (name: string) =>
      ({ S3_ENDPOINT: "http://s3.test", S3_BUCKET_NAME: "wardrobe" })[name]
  ),
  makeS3Client: jest.fn(),
}))

const USER = "user-1"
const OTHER = "user-2"
const NOW = Date.parse("2026-12-03T00:00:00Z")
const MINUTE = 60_000
const HOUR = 60 * MINUTE

type StoredObject = { Key?: string; LastModified?: Date }
type SendOptions = { abortSignal?: AbortSignal } | undefined

const ENV_KEYS = [
  "ORPHAN_SWEEP_DRY_RUN",
  "ORPHAN_SWEEP_GRACE_MINUTES",
  "ORPHAN_SWEEP_INTERVAL_HOURS",
  "ORPHAN_SWEEP_TIMEOUT_MINUTES",
] as const

const originalEnv = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]])
)

let objects: StoredObject[]
let pageSize: number
let failDeletes: Set<string>
let onDelete: (() => void) | undefined
let beforeList: ((options: SendOptions) => Promise<void>) | undefined
let send: jest.Mock
let logSpy: jest.SpyInstance
let warnSpy: jest.SpyInstance
let errorSpy: jest.SpyInstance

const db = () => testDb()

const sent = (type: typeof ListObjectsV2Command | typeof DeleteObjectCommand) =>
  send.mock.calls.filter(([command]) => command instanceof type)

const deletedKeys = () =>
  sent(DeleteObjectCommand).map(
    ([command]) => (command as DeleteObjectCommand).input.Key
  )

const logged = (spy: jest.SpyInstance) =>
  spy.mock.calls.map((call) => String(call[0]))

const keyFor = (
  userId: string,
  itemId: string,
  imageId: string,
  { thumb = false, ext = "jpg" } = {}
) => `users/${userId}/items/${itemId}/${imageId}${thumb ? "-thumb" : ""}.${ext}`

function put(key: string, ageMinutes: number | null) {
  objects.push({
    Key: key,
    LastModified:
      ageMinutes === null ? undefined : new Date(NOW - ageMinutes * MINUTE),
  })
}

function putOrphanImage(ageMinutes: number, userId = USER) {
  const itemId = crypto.randomUUID()
  const imageId = crypto.randomUUID()
  const full = keyFor(userId, itemId, imageId)
  const thumb = keyFor(userId, itemId, imageId, { thumb: true })
  put(full, ageMinutes)
  put(thumb, ageMinutes)
  return { itemId, imageId, full, thumb }
}

async function seedImage(userId = USER) {
  const [item] = await db()
    .insert(schema.items)
    .values({ name: "Shirt", userId })
    .returning()
  const imageId = crypto.randomUUID()
  const [row] = await db()
    .insert(schema.itemImages)
    .values({
      id: imageId,
      itemId: item.id,
      userId,
      storageKey: keyFor(userId, item.id, imageId),
      thumbKey: keyFor(userId, item.id, imageId, { thumb: true }),
      contentType: "image/jpeg",
      sizeBytes: 1,
      position: 0,
    })
    .returning()
  return row
}

async function seedStoredImage(ageMinutes: number, userId = USER) {
  const row = await seedImage(userId)
  put(row.storageKey, ageMinutes)
  put(row.thumbKey, ageMinutes)
  return row
}

async function until(check: () => boolean) {
  for (let attempt = 0; attempt < 600; attempt++) {
    if (check()) return
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error("condition was not met in time")
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 30))

beforeAll(setupTestDb)
afterAll(closeTestDb)

beforeEach(async () => {
  await resetTestDb()
  await db()
    .insert(schema.users)
    .values(
      [USER, OTHER].map((id) => ({ id, name: id, email: `${id}@test.dev` }))
    )

  objects = []
  pageSize = 1000
  failDeletes = new Set()
  onDelete = undefined
  beforeList = undefined

  send = jest.fn(async (command: unknown, options: SendOptions) => {
    options?.abortSignal?.throwIfAborted()
    if (command instanceof ListObjectsV2Command) {
      await beforeList?.(options)
      const { Prefix = "", ContinuationToken } = command.input
      const matching = objects.filter(
        (object) => object.Key === undefined || object.Key.startsWith(Prefix)
      )
      const start = ContinuationToken ? Number(ContinuationToken) : 0
      const end = start + pageSize
      return {
        Contents: matching.slice(start, end).length
          ? matching.slice(start, end)
          : undefined,
        NextContinuationToken: end < matching.length ? String(end) : undefined,
      }
    }
    if (command instanceof DeleteObjectCommand) {
      const key = command.input.Key as string
      if (failDeletes.has(key)) throw new Error(`cannot delete ${key}`)
      onDelete?.()
      return {}
    }
    throw new Error("unexpected command")
  })
  jest
    .mocked(makeS3Client)
    .mockReset()
    .mockReturnValue({ send } as never)

  for (const key of ENV_KEYS) delete process.env[key]
  ;(globalThis as { __orphanSweeperStarted?: boolean }).__orphanSweeperStarted =
    undefined

  jest.spyOn(Date, "now").mockReturnValue(NOW)
  logSpy = jest.spyOn(console, "log").mockImplementation(() => {})
  warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {})
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
  jest.restoreAllMocks()
  for (const key of ENV_KEYS) {
    if (originalEnv[key] === undefined) delete process.env[key]
    else process.env[key] = originalEnv[key]
  }
})

describe("sweepOrphans", () => {
  it("skips the sweep with a warning when the database has no images", async () => {
    putOrphanImage(120)
    await sweepOrphans()
    expect(logged(warnSpy).join()).toContain("Image sweep skipped")
    expect(makeS3Client).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })

  it("deletes old files that no image row references", async () => {
    const kept = await seedStoredImage(120)
    const orphan = putOrphanImage(120)
    await sweepOrphans()
    expect(deletedKeys().sort()).toEqual([orphan.full, orphan.thumb].sort())
    expect(deletedKeys()).not.toContain(kept.storageKey)
    expect(deletedKeys()).not.toContain(kept.thumbKey)
  })

  it("keeps old files referenced by any user's image row", async () => {
    await seedStoredImage(120, USER)
    await seedStoredImage(120, OTHER)
    await sweepOrphans()
    expect(deletedKeys()).toEqual([])
  })

  it("keeps a file when only its thumbnail or only its full file is old", async () => {
    const row = await seedImage()
    put(row.storageKey, 120)
    put(row.thumbKey, 5)
    await sweepOrphans()
    expect(deletedKeys()).toEqual([])
  })

  it("keeps a file referenced only through its thumbnail key", async () => {
    const row = await seedImage()
    put(row.storageKey, 5)
    put(row.thumbKey, 120)
    await sweepOrphans()
    expect(deletedKeys()).toEqual([])
  })

  it("keeps unreferenced files that are newer than the grace period", async () => {
    await seedImage()
    const fresh = putOrphanImage(10)
    await sweepOrphans()
    expect(deletedKeys()).not.toContain(fresh.full)
    expect(deletedKeys()).not.toContain(fresh.thumb)
  })

  it("only deletes files strictly older than the grace period", async () => {
    await seedImage()
    put("users/a/exactly-60", 60)
    objects.push({
      Key: "users/a/just-over",
      LastModified: new Date(NOW - 60 * MINUTE - 1),
    })
    await sweepOrphans()
    expect(deletedKeys()).toEqual(["users/a/just-over"])
  })

  it("keeps files that have no modification time", async () => {
    await seedImage()
    put("users/a/undated", null)
    await sweepOrphans()
    expect(deletedKeys()).toEqual([])
  })

  it("ignores listing entries without a key", async () => {
    await seedImage()
    objects.push({ LastModified: new Date(NOW - 5 * HOUR) })
    await sweepOrphans()
    expect(deletedKeys()).toEqual([])
    expect(logged(logSpy).join("\n")).toContain("0 images reviewed")
  })

  it("lists the users/ prefix of the configured bucket with a client for the endpoint", async () => {
    await seedImage()
    await sweepOrphans()
    expect(makeS3Client).toHaveBeenCalledWith("http://s3.test")
    const [[command]] = sent(ListObjectsV2Command)
    expect((command as ListObjectsV2Command).input).toMatchObject({
      Bucket: "wardrobe",
      Prefix: "users/",
    })
  })

  it("passes the abort signal to every S3 request", async () => {
    await seedImage()
    const orphan = putOrphanImage(120)
    const { signal } = new AbortController()
    await sweepOrphans({ signal })
    expect(send.mock.calls.length).toBeGreaterThan(1)
    for (const [, options] of send.mock.calls) {
      expect(options).toEqual({ abortSignal: signal })
    }
    expect(deletedKeys()).toContain(orphan.full)
  })

  describe("grace period", () => {
    const sweepWithGrace = async (value: string | undefined, age: number) => {
      if (value !== undefined) process.env.ORPHAN_SWEEP_GRACE_MINUTES = value
      await seedImage()
      put("users/a/file", age)
      await sweepOrphans()
      return deletedKeys().length === 1
    }

    it("is 60 minutes by default", async () => {
      expect(await sweepWithGrace(undefined, 59)).toBe(false)
    })

    it("can be shortened", async () => {
      expect(await sweepWithGrace("5", 10)).toBe(true)
    })

    it("can be lengthened", async () => {
      expect(await sweepWithGrace("180", 120)).toBe(false)
    })

    it("accepts fractional minutes", async () => {
      expect(await sweepWithGrace("0.5", 1)).toBe(true)
    })

    it("accepts zero, which only spares files modified right now", async () => {
      await seedImage()
      process.env.ORPHAN_SWEEP_GRACE_MINUTES = "0"
      put("users/a/now", 0)
      objects.push({ Key: "users/a/before", LastModified: new Date(NOW - 1) })
      await sweepOrphans()
      expect(deletedKeys()).toEqual(["users/a/before"])
    })

    it.each(["abc", "-5", "Infinity", "NaN"])(
      "falls back to 60 minutes for the invalid value %j",
      async (value) => {
        expect(await sweepWithGrace(value, 59)).toBe(false)
      }
    )

    it.each(["abc", "-5", "Infinity", "NaN"])(
      "still deletes files older than 60 minutes for the invalid value %j",
      async (value) => {
        expect(await sweepWithGrace(value, 90)).toBe(true)
      }
    )

    it.each(["", "   "])(
      "falls back to 60 minutes when set but blank (%j)",
      async (value) => {
        expect(await sweepWithGrace(value, 30)).toBe(false)
      }
    )
  })

  describe("paging", () => {
    it("reviews every page of the listing", async () => {
      pageSize = 2
      await seedImage()
      const orphans = [1, 2, 3].map(() => putOrphanImage(120))
      await sweepOrphans()
      expect(deletedKeys().sort()).toEqual(
        orphans.flatMap((o) => [o.full, o.thumb]).sort()
      )
      expect(sent(ListObjectsV2Command)).toHaveLength(3)
    })

    it("sends each page's continuation token", async () => {
      pageSize = 2
      await seedImage()
      putOrphanImage(120)
      putOrphanImage(120)
      putOrphanImage(120)
      await sweepOrphans()
      const tokens = sent(ListObjectsV2Command).map(
        ([command]) => (command as ListObjectsV2Command).input.ContinuationToken
      )
      expect(tokens).toEqual([undefined, "2", "4"])
    })

    it("still protects referenced files that appear on a later page", async () => {
      pageSize = 1
      putOrphanImage(120)
      const kept = await seedStoredImage(120)
      await sweepOrphans()
      expect(deletedKeys()).not.toContain(kept.storageKey)
      expect(deletedKeys()).not.toContain(kept.thumbKey)
      expect(deletedKeys()).toHaveLength(2)
    })

    it("does not query the database for pages with nothing old", async () => {
      await seedImage()
      put("users/a/new", 5)
      const select = jest.spyOn(db(), "select")
      await sweepOrphans()
      expect(select).not.toHaveBeenCalled()
    })

    it("handles a bucket with no objects", async () => {
      await seedImage()
      await sweepOrphans()
      expect(deletedKeys()).toEqual([])
      expect(logged(logSpy).join("\n")).toContain(
        "Image sweep completed, 0 images reviewed, 0 images deleted"
      )
    })
  })

  describe("dry run", () => {
    it("reports what it would delete without deleting anything", async () => {
      await seedImage()
      const orphan = putOrphanImage(120)
      await sweepOrphans({ dryRun: true })
      expect(sent(DeleteObjectCommand)).toHaveLength(0)
      const lines = logged(logSpy)
      expect(lines).toContain(
        `[sweep] would delete full file, userId=${USER}, imageId=${orphan.imageId}`
      )
      expect(lines).toContain(
        `[sweep] would delete thumbnail file, userId=${USER}, imageId=${orphan.imageId}`
      )
      expect(lines.join("\n")).toContain(
        "0 images deleted (dry run, nothing was deleted)"
      )
    })

    it("is switched on by ORPHAN_SWEEP_DRY_RUN=true", async () => {
      process.env.ORPHAN_SWEEP_DRY_RUN = "true"
      await seedImage()
      putOrphanImage(120)
      await sweepOrphans()
      expect(sent(DeleteObjectCommand)).toHaveLength(0)
    })

    it.each(["false", "TRUE", "1", ""])(
      "is not switched on by ORPHAN_SWEEP_DRY_RUN=%j",
      async (value) => {
        process.env.ORPHAN_SWEEP_DRY_RUN = value
        await seedImage()
        putOrphanImage(120)
        await sweepOrphans()
        expect(sent(DeleteObjectCommand)).toHaveLength(2)
      }
    )

    it("lets the option override the environment", async () => {
      process.env.ORPHAN_SWEEP_DRY_RUN = "true"
      await seedImage()
      putOrphanImage(120)
      await sweepOrphans({ dryRun: false })
      expect(sent(DeleteObjectCommand)).toHaveLength(2)
    })

    it("does not mention a dry run in a real sweep's summary", async () => {
      await seedImage()
      await sweepOrphans()
      expect(logged(logSpy).join("\n")).not.toContain("dry run")
    })
  })

  describe("reporting", () => {
    it("logs a line for each deleted file", async () => {
      await seedImage()
      const orphan = putOrphanImage(120)
      await sweepOrphans()
      const lines = logged(logSpy)
      expect(lines).toContain(
        `[sweep] deleted full file, userId=${USER}, imageId=${orphan.imageId}`
      )
      expect(lines).toContain(
        `[sweep] deleted thumbnail file, userId=${USER}, imageId=${orphan.imageId}`
      )
    })

    it.each(["png", "webp"])("recognises %s files", async (ext) => {
      await seedImage()
      const imageId = crypto.randomUUID()
      put(keyFor(OTHER, "item-1", imageId, { ext }), 120)
      put(keyFor(OTHER, "item-1", imageId, { ext, thumb: true }), 120)
      await sweepOrphans()
      const lines = logged(logSpy)
      expect(lines).toContain(
        `[sweep] deleted full file, userId=${OTHER}, imageId=${imageId}`
      )
      expect(lines).toContain(
        `[sweep] deleted thumbnail file, userId=${OTHER}, imageId=${imageId}`
      )
    })

    it.each([
      "users/stray.txt",
      "users/user-1/items/item-1/no-extension",
      "users/user-1/items/item-1/UPPER.JPG",
      "users/user-1/other/item-1/file.jpg",
    ])("labels the unrecognised key %j by its path", async (key) => {
      await seedImage()
      put(key, 120)
      await sweepOrphans()
      expect(deletedKeys()).toEqual([key])
      expect(logged(logSpy)).toContain(`[sweep] deleted file ${key}`)
    })

    it("counts each image once however many of its files it has", async () => {
      await seedStoredImage(120)
      putOrphanImage(120)
      put("users/stray.txt", 120)
      await sweepOrphans()
      expect(logged(logSpy).join("\n")).toContain(
        "Image sweep completed, 3 images reviewed, 2 images deleted"
      )
    })

    it("counts an image as deleted when only one of its files was old enough", async () => {
      await seedImage()
      const imageId = crypto.randomUUID()
      put(keyFor(USER, "item-1", imageId), 120)
      put(keyFor(USER, "item-1", imageId, { thumb: true }), 5)
      await sweepOrphans()
      expect(deletedKeys()).toEqual([keyFor(USER, "item-1", imageId)])
      expect(logged(logSpy).join("\n")).toContain(
        "1 images reviewed, 1 images deleted"
      )
    })
  })

  describe("failures", () => {
    it("logs a failed delete and carries on with the remaining files", async () => {
      await seedImage()
      const bad = putOrphanImage(120)
      const good = putOrphanImage(120)
      failDeletes.add(bad.full)
      await sweepOrphans()
      expect(deletedKeys()).toEqual(
        expect.arrayContaining([bad.full, bad.thumb, good.full, good.thumb])
      )
      expect(errorSpy).toHaveBeenCalledWith(
        `[sweep] failed to delete full file, userId=${USER}, imageId=${bad.imageId}:`,
        expect.any(Error)
      )
      const lines = logged(logSpy)
      expect(lines).toContain(
        `[sweep] deleted thumbnail file, userId=${USER}, imageId=${bad.imageId}`
      )
      expect(lines).not.toContain(
        `[sweep] deleted full file, userId=${USER}, imageId=${bad.imageId}`
      )
      expect(lines.join("\n")).toContain("2 images reviewed, 2 images deleted")
    })

    it("does not count an image whose every delete failed", async () => {
      await seedImage()
      const bad = putOrphanImage(120)
      failDeletes.add(bad.full)
      failDeletes.add(bad.thumb)
      await sweepOrphans()
      expect(logged(logSpy).join("\n")).toContain(
        "1 images reviewed, 0 images deleted"
      )
    })

    it("propagates a database failure", async () => {
      jest.spyOn(db(), "$count").mockRejectedValue(new Error("db down"))
      await expect(sweepOrphans()).rejects.toThrow("db down")
    })

    it("propagates a listing failure", async () => {
      await seedImage()
      beforeList = async () => {
        throw new Error("list failed")
      }
      await expect(sweepOrphans()).rejects.toThrow("list failed")
      expect(sent(DeleteObjectCommand)).toHaveLength(0)
    })
  })

  describe("abort signal", () => {
    it("stops before listing when already aborted", async () => {
      await seedImage()
      putOrphanImage(120)
      await expect(
        sweepOrphans({ signal: AbortSignal.abort(new Error("stop")) })
      ).rejects.toThrow("stop")
      expect(send).not.toHaveBeenCalled()
    })

    it("stops between deletions once aborted", async () => {
      await seedImage()
      putOrphanImage(120)
      putOrphanImage(120)
      const controller = new AbortController()
      onDelete = () => controller.abort(new Error("stop"))
      await expect(sweepOrphans({ signal: controller.signal })).rejects.toThrow(
        "stop"
      )
      expect(sent(DeleteObjectCommand)).toHaveLength(1)
    })

    it("rethrows a delete failure caused by the abort instead of logging it", async () => {
      await seedImage()
      putOrphanImage(120)
      const controller = new AbortController()
      send.mockImplementation(async (command: unknown) => {
        if (command instanceof ListObjectsV2Command) {
          return {
            Contents: objects,
            NextContinuationToken: undefined,
          }
        }
        controller.abort()
        throw new Error("aborted mid-request")
      })
      await expect(sweepOrphans({ signal: controller.signal })).rejects.toThrow(
        "aborted mid-request"
      )
      expect(errorSpy).not.toHaveBeenCalled()
    })

    it("works without a signal", async () => {
      await seedImage()
      const orphan = putOrphanImage(120)
      await expect(sweepOrphans()).resolves.toBeUndefined()
      expect(deletedKeys()).toContain(orphan.full)
    })
  })
})

describe("startOrphanSweeper", () => {
  const HOURS = 60 * HOUR
  let intervals: { run: () => void; ms: number; unref: jest.Mock }[]
  let timeoutSpy: jest.SpyInstance

  beforeEach(() => {
    intervals = []
    const realSetInterval = globalThis.setInterval
    jest.spyOn(globalThis, "setInterval").mockImplementation(((
      run: () => void,
      ms: number,
      ...rest: unknown[]
    ) => {
      if (ms < HOUR / 4) return realSetInterval(run, ms, ...rest)
      const unref = jest.fn()
      intervals.push({ run, ms, unref })
      return { unref } as never
    }) as never)
    timeoutSpy = jest.spyOn(AbortSignal, "timeout")
  })

  const sweepFinished = () =>
    logged(warnSpy).some((line) => line.includes("Image sweep skipped")) ||
    logged(logSpy).some((line) => line.includes("Image sweep completed")) ||
    errorSpy.mock.calls.length > 0 ||
    warnSpy.mock.calls.length > 0

  it("sweeps once straight away and then every 24 hours by default", async () => {
    startOrphanSweeper()
    await until(sweepFinished)
    expect(intervals).toHaveLength(1)
    expect(intervals[0].ms).toBe(24 * HOUR)
    expect(intervals[0].unref).toHaveBeenCalled()
    expect(logged(warnSpy).join()).toContain("Image sweep skipped")
  })

  it("uses the configured interval", () => {
    process.env.ORPHAN_SWEEP_INTERVAL_HOURS = "6"
    startOrphanSweeper()
    expect(intervals[0].ms).toBe(6 * HOUR)
  })

  it("accepts a fractional interval", () => {
    process.env.ORPHAN_SWEEP_INTERVAL_HOURS = "0.5"
    startOrphanSweeper()
    expect(intervals[0].ms).toBe(HOUR / 2)
  })

  it.each(["0", "-1", "abc", "Infinity"])(
    "is disabled by the interval %j",
    async (value) => {
      process.env.ORPHAN_SWEEP_INTERVAL_HOURS = value
      startOrphanSweeper()
      await settle()
      expect(logSpy).toHaveBeenCalledWith("[sweep] orphan sweeper disabled")
      expect(intervals).toHaveLength(0)
      expect(warnSpy).not.toHaveBeenCalled()
    }
  )

  it("can still be started after a disabled call", () => {
    process.env.ORPHAN_SWEEP_INTERVAL_HOURS = "0"
    startOrphanSweeper()
    process.env.ORPHAN_SWEEP_INTERVAL_HOURS = "1"
    startOrphanSweeper()
    expect(intervals).toHaveLength(1)
  })

  it("only starts once per process", async () => {
    startOrphanSweeper()
    startOrphanSweeper()
    startOrphanSweeper()
    await until(sweepFinished)
    expect(intervals).toHaveLength(1)
    expect(
      logged(warnSpy).filter((line) => line.includes("Image sweep skipped"))
    ).toHaveLength(1)
  })

  it("sweeps again on every interval tick", async () => {
    startOrphanSweeper()
    await until(sweepFinished)
    warnSpy.mockClear()
    intervals[0].run()
    await until(() => warnSpy.mock.calls.length > 0)
    expect(logged(warnSpy).join()).toContain("Image sweep skipped")
  })

  it("sweeps for real: removes old orphans and keeps referenced files", async () => {
    const kept = await seedStoredImage(120)
    const orphan = putOrphanImage(120)
    startOrphanSweeper()
    await until(() =>
      logged(logSpy).some((line) => line.includes("Image sweep completed"))
    )
    expect(deletedKeys().sort()).toEqual([orphan.full, orphan.thumb].sort())
    expect(deletedKeys()).not.toContain(kept.storageKey)
  })

  it("skips a tick while the previous sweep is still running", async () => {
    await seedImage()
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    beforeList = () => gate
    startOrphanSweeper()
    await until(() => sent(ListObjectsV2Command).length === 1)
    intervals[0].run()
    intervals[0].run()
    await settle()
    expect(sent(ListObjectsV2Command)).toHaveLength(1)

    release()
    await until(() =>
      logged(logSpy).some((line) => line.includes("Image sweep completed"))
    )
    logSpy.mockClear()
    intervals[0].run()
    await until(() =>
      logged(logSpy).some((line) => line.includes("Image sweep completed"))
    )
    expect(sent(ListObjectsV2Command)).toHaveLength(2)
  })

  describe("timeout", () => {
    it("is 60 minutes by default", async () => {
      startOrphanSweeper()
      await until(sweepFinished)
      expect(timeoutSpy).toHaveBeenCalledWith(60 * MINUTE)
    })

    it("can be configured", async () => {
      process.env.ORPHAN_SWEEP_TIMEOUT_MINUTES = "5"
      startOrphanSweeper()
      await until(sweepFinished)
      expect(timeoutSpy).toHaveBeenCalledWith(5 * MINUTE)
    })

    it.each(["abc", "-1", ""])(
      "falls back to 60 minutes for %j",
      async (value) => {
        process.env.ORPHAN_SWEEP_TIMEOUT_MINUTES = value
        startOrphanSweeper()
        await until(sweepFinished)
        expect(timeoutSpy).toHaveBeenCalledWith(60 * MINUTE)
      }
    )

    it("stops a sweep that runs too long and says so", async () => {
      await seedImage()
      process.env.ORPHAN_SWEEP_TIMEOUT_MINUTES = "5"
      const controller = new AbortController()
      timeoutSpy.mockReturnValue(controller.signal)
      beforeList = (options) =>
        new Promise((_resolve, reject) => {
          options?.abortSignal?.addEventListener("abort", () =>
            reject(options.abortSignal?.reason)
          )
        })
      startOrphanSweeper()
      await until(() => sent(ListObjectsV2Command).length === 1)
      controller.abort(new Error("timed out"))
      await until(() => warnSpy.mock.calls.length > 0)
      expect(logged(warnSpy)).toContain(
        "[sweep] Image sweep stopped: still running after 5 minutes"
      )
      expect(errorSpy).not.toHaveBeenCalled()
    })
  })

  describe("failures", () => {
    it("logs a failed sweep and keeps running on later ticks", async () => {
      const count = jest
        .spyOn(db(), "$count")
        .mockRejectedValueOnce(new Error("db down"))
      startOrphanSweeper()
      await until(() => errorSpy.mock.calls.length > 0)
      expect(errorSpy).toHaveBeenCalledWith(
        "[sweep] Image sweep failed:",
        expect.any(Error)
      )
      expect(warnSpy).not.toHaveBeenCalled()

      intervals[0].run()
      await until(() => warnSpy.mock.calls.length > 0)
      expect(count).toHaveBeenCalledTimes(2)
      expect(logged(warnSpy).join()).toContain("Image sweep skipped")
    })
  })
})
