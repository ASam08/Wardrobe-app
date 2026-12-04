jest.mock("@/lib/s3-client", () => {
  const actual = jest.requireActual("@/lib/s3-client")
  return { ...actual, makeS3Client: jest.fn(actual.makeS3Client) }
})

const INTERNAL = "http://garage:3900"
const PUBLIC = "https://s3.example.com"
const KEY = "users/user-1/items/item-1/image-1.jpg"

const ENV_KEYS = [
  "S3_ENDPOINT",
  "S3_PUBLIC_ENDPOINT",
  "S3_BUCKET_NAME",
  "S3_REGION",
  "S3_ACCESS_KEY",
  "S3_SECRET_KEY",
] as const
const originalEnv = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]])
)

type SendMock = jest.Mock<Promise<unknown>, [unknown]>

let send: SendMock
let errorSpy: jest.SpyInstance

function load() {
  let s3!: typeof import("@/lib/s3")
  let client!: typeof import("@/lib/s3-client")
  jest.isolateModules(() => {
    client = require("@/lib/s3-client")
    s3 = require("@/lib/s3")
  })
  const makeS3Client = client.makeS3Client as jest.Mock
  const actual = jest.requireActual("@/lib/s3-client")
  makeS3Client.mockImplementation((endpoint: string) => {
    const real = actual.makeS3Client(endpoint)
    real.send = send
    return real
  })
  return { ...s3, makeS3Client }
}

type Command = { constructor: { name: string }; input: Record<string, unknown> }

// s3.ts is loaded in an isolated module registry, so it has its own copy of the
// AWS SDK and `instanceof` against our imports would be false. Match by name.
const sentCommands = (name: string) =>
  send.mock.calls
    .map(([command]) => command as Command)
    .filter((command) => command.constructor.name === name)

const inputs = (commands: Command[]) => commands.map((command) => command.input)

beforeEach(() => {
  process.env.S3_ENDPOINT = INTERNAL
  delete process.env.S3_PUBLIC_ENDPOINT
  process.env.S3_BUCKET_NAME = "wardrobe"
  process.env.S3_REGION = "garage"
  process.env.S3_ACCESS_KEY = "AKIATEST"
  process.env.S3_SECRET_KEY = "secret-key"
  send = jest.fn<Promise<unknown>, [unknown]>(async () => ({}))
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

describe("client creation", () => {
  it("does not need any S3 configuration until a function is used", () => {
    for (const key of ENV_KEYS) delete process.env[key]
    const { makeS3Client } = load()
    expect(makeS3Client).not.toHaveBeenCalled()
  })

  it("creates the internal client once and reuses it", async () => {
    const { objectSize, deleteObject, makeS3Client } = load()
    await objectSize(KEY)
    await deleteObject(KEY)
    await objectSize(KEY)
    expect(makeS3Client).toHaveBeenCalledTimes(1)
    expect(makeS3Client).toHaveBeenCalledWith(INTERNAL)
  })

  it("creates the signing client once and reuses it", async () => {
    const { createUploadUrl, createDownloadUrl, makeS3Client } = load()
    await createUploadUrl(KEY, "image/jpeg", 10)
    await createDownloadUrl(KEY)
    await createUploadUrl(KEY, "image/jpeg", 10)
    expect(makeS3Client).toHaveBeenCalledTimes(1)
  })

  it("keeps the internal and signing clients separate when the endpoints differ", async () => {
    process.env.S3_PUBLIC_ENDPOINT = PUBLIC
    const { createDownloadUrl, objectSize, makeS3Client } = load()
    await createDownloadUrl(KEY)
    await objectSize(KEY)
    expect(
      makeS3Client.mock.calls.map(([endpoint]) => endpoint).sort()
    ).toEqual([INTERNAL, PUBLIC].sort())
  })

  it("only creates the client a function needs", async () => {
    const { objectSize, makeS3Client } = load()
    await objectSize(KEY)
    expect(makeS3Client).toHaveBeenCalledTimes(1)
  })
})

describe("presigned URLs", () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date("2026-12-04T00:00:00Z") })
  })

  const parse = (url: string) => new URL(url)

  describe("createUploadUrl", () => {
    it("points at the object, path-style, under the bucket", async () => {
      const { createUploadUrl } = load()
      const url = parse(await createUploadUrl(KEY, "image/jpeg", 1234))
      expect(url.origin).toBe(INTERNAL)
      expect(url.pathname).toBe(`/wardrobe/${KEY}`)
    })

    it("signs the content type, content length and host", async () => {
      const { createUploadUrl } = load()
      const url = parse(await createUploadUrl(KEY, "image/jpeg", 1234))
      expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe(
        "content-length;content-type;host"
      )
    })

    it("is a PUT presign for the configured credentials and region", async () => {
      const { createUploadUrl } = load()
      const url = parse(await createUploadUrl(KEY, "image/jpeg", 1234))
      expect(url.searchParams.get("x-id")).toBe("PutObject")
      expect(url.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256")
      expect(url.searchParams.get("X-Amz-Credential")).toBe(
        "AKIATEST/20261204/garage/s3/aws4_request"
      )
      expect(url.searchParams.get("X-Amz-Date")).toBe("20261204T000000Z")
      expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/)
    })

    it("expires after five minutes by default", async () => {
      const { createUploadUrl } = load()
      const url = parse(await createUploadUrl(KEY, "image/jpeg", 1234))
      expect(url.searchParams.get("X-Amz-Expires")).toBe("300")
    })

    it("accepts a custom expiry", async () => {
      const { createUploadUrl } = load()
      const url = parse(await createUploadUrl(KEY, "image/jpeg", 1234, 60))
      expect(url.searchParams.get("X-Amz-Expires")).toBe("60")
    })

    it("gives the same URL for the same request", async () => {
      const { createUploadUrl } = load()
      expect(await createUploadUrl(KEY, "image/jpeg", 1234)).toBe(
        await createUploadUrl(KEY, "image/jpeg", 1234)
      )
    })

    it("binds the signature to the content length", async () => {
      const { createUploadUrl } = load()
      const a = parse(await createUploadUrl(KEY, "image/jpeg", 1234))
      const b = parse(await createUploadUrl(KEY, "image/jpeg", 1235))
      expect(a.searchParams.get("X-Amz-Signature")).not.toBe(
        b.searchParams.get("X-Amz-Signature")
      )
    })

    it("binds the signature to the content type", async () => {
      const { createUploadUrl } = load()
      const a = parse(await createUploadUrl(KEY, "image/jpeg", 1234))
      const b = parse(await createUploadUrl(KEY, "image/png", 1234))
      expect(a.searchParams.get("X-Amz-Signature")).not.toBe(
        b.searchParams.get("X-Amz-Signature")
      )
    })

    it("binds the signature to the key", async () => {
      const { createUploadUrl } = load()
      const a = parse(await createUploadUrl(KEY, "image/jpeg", 1234))
      const b = parse(await createUploadUrl(`${KEY}x`, "image/jpeg", 1234))
      expect(a.searchParams.get("X-Amz-Signature")).not.toBe(
        b.searchParams.get("X-Amz-Signature")
      )
    })
  })

  describe("createDownloadUrl", () => {
    it("points at the object, path-style, under the bucket", async () => {
      const { createDownloadUrl } = load()
      const url = parse(await createDownloadUrl(KEY))
      expect(url.origin).toBe(INTERNAL)
      expect(url.pathname).toBe(`/wardrobe/${KEY}`)
    })

    it("is a GET presign that signs only the host", async () => {
      const { createDownloadUrl } = load()
      const url = parse(await createDownloadUrl(KEY))
      expect(url.searchParams.get("x-id")).toBe("GetObject")
      expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("host")
    })

    it("expires after an hour by default", async () => {
      const { createDownloadUrl } = load()
      const url = parse(await createDownloadUrl(KEY))
      expect(url.searchParams.get("X-Amz-Expires")).toBe("3600")
    })

    it("accepts a custom expiry", async () => {
      const { createDownloadUrl } = load()
      const url = parse(await createDownloadUrl(KEY, 120))
      expect(url.searchParams.get("X-Amz-Expires")).toBe("120")
    })

    it("encodes unusual characters in the key", async () => {
      const { createDownloadUrl } = load()
      const url = parse(await createDownloadUrl("users/u/a b#c.jpg"))
      expect(url.pathname).toBe("/wardrobe/users/u/a%20b%23c.jpg")
    })
  })

  describe("endpoints", () => {
    it("signs for the internal endpoint when no public endpoint is set", async () => {
      const { createUploadUrl, createDownloadUrl } = load()
      expect(parse(await createUploadUrl(KEY, "image/jpeg", 1)).origin).toBe(
        INTERNAL
      )
      expect(parse(await createDownloadUrl(KEY)).origin).toBe(INTERNAL)
    })

    it("signs for the public endpoint when one is set", async () => {
      process.env.S3_PUBLIC_ENDPOINT = PUBLIC
      const { createUploadUrl, createDownloadUrl } = load()
      const upload = parse(await createUploadUrl(KEY, "image/jpeg", 1))
      const download = parse(await createDownloadUrl(KEY))
      expect(upload.origin).toBe(PUBLIC)
      expect(download.origin).toBe(PUBLIC)
      expect(upload.pathname).toBe(`/wardrobe/${KEY}`)
    })

    it("includes a custom port in the signed host", async () => {
      process.env.S3_PUBLIC_ENDPOINT = "http://192.168.1.50:3900"
      const { createDownloadUrl } = load()
      expect(parse(await createDownloadUrl(KEY)).host).toBe("192.168.1.50:3900")
    })

    it.each(["", "   "])(
      "falls back to the internal endpoint when S3_PUBLIC_ENDPOINT is blank (%j)",
      async (value) => {
        process.env.S3_PUBLIC_ENDPOINT = value
        const { createDownloadUrl } = load()
        expect(parse(await createDownloadUrl(KEY)).origin).toBe(INTERNAL)
      }
    )
  })

  describe("missing configuration", () => {
    it.each(["S3_ENDPOINT", "S3_BUCKET_NAME", "S3_REGION", "S3_ACCESS_KEY"])(
      "refuses to presign an upload without %s",
      async (name) => {
        delete process.env[name]
        const { createUploadUrl } = load()
        await expect(
          (async () => createUploadUrl(KEY, "image/jpeg", 1))()
        ).rejects.toThrow(`Missing environment variable: ${name}`)
      }
    )

    it.each(["S3_ENDPOINT", "S3_BUCKET_NAME", "S3_SECRET_KEY"])(
      "refuses to presign a download without %s",
      async (name) => {
        delete process.env[name]
        const { createDownloadUrl } = load()
        await expect((async () => createDownloadUrl(KEY))()).rejects.toThrow(
          `Missing environment variable: ${name}`
        )
      }
    )
  })
})

describe("objectSize", () => {
  it("returns the stored size of the object", async () => {
    send.mockResolvedValue({ ContentLength: 2048 })
    const { objectSize } = load()
    await expect(objectSize(KEY)).resolves.toBe(2048)
  })

  it("asks for the object's metadata in the configured bucket", async () => {
    send.mockResolvedValue({ ContentLength: 1 })
    const { objectSize } = load()
    await objectSize(KEY)
    expect(inputs(sentCommands("HeadObjectCommand"))).toEqual([
      { Bucket: "wardrobe", Key: KEY },
    ])
  })

  it("returns a zero-byte size as zero, not null", async () => {
    send.mockResolvedValue({ ContentLength: 0 })
    const { objectSize } = load()
    await expect(objectSize(KEY)).resolves.toBe(0)
  })

  it("returns null when the response has no length", async () => {
    send.mockResolvedValue({})
    const { objectSize } = load()
    await expect(objectSize(KEY)).resolves.toBeNull()
  })

  it("returns null when the object does not exist", async () => {
    send.mockRejectedValue(
      Object.assign(new Error("NotFound"), {
        $metadata: { httpStatusCode: 404 },
      })
    )
    const { objectSize } = load()
    await expect(objectSize(KEY)).resolves.toBeNull()
  })

  it.each([403, 500, 503])("rethrows an HTTP %i", async (status) => {
    const error = Object.assign(new Error("boom"), {
      $metadata: { httpStatusCode: status },
    })
    send.mockRejectedValue(error)
    const { objectSize } = load()
    await expect(objectSize(KEY)).rejects.toBe(error)
  })

  it("rethrows an error that has no HTTP status, such as a network failure", async () => {
    const error = new Error("connect ECONNREFUSED")
    send.mockRejectedValue(error)
    const { objectSize } = load()
    await expect(objectSize(KEY)).rejects.toBe(error)
  })

  it("requires the bucket name", async () => {
    delete process.env.S3_BUCKET_NAME
    const { objectSize } = load()
    await expect(objectSize(KEY)).rejects.toThrow(
      "Missing environment variable: S3_BUCKET_NAME"
    )
  })
})

describe("deleteObject", () => {
  it("deletes the object from the configured bucket", async () => {
    const { deleteObject } = load()
    await expect(deleteObject(KEY)).resolves.toBeUndefined()
    expect(inputs(sentCommands("DeleteObjectCommand"))).toEqual([
      { Bucket: "wardrobe", Key: KEY },
    ])
  })

  it("propagates a failure", async () => {
    send.mockRejectedValue(new Error("denied"))
    const { deleteObject } = load()
    await expect(deleteObject(KEY)).rejects.toThrow("denied")
  })
})

describe("deleteUserFiles", () => {
  let stored: string[]
  let removed: Set<string>
  let pageSize: number
  let failing: Set<string>
  let missingKeyEntries: boolean

  beforeEach(() => {
    stored = []
    removed = new Set()
    pageSize = 1000
    failing = new Set()
    missingKeyEntries = false
    send.mockImplementation(async (raw: unknown) => {
      const command = raw as Command
      const kind = command.constructor.name
      if (kind === "ListObjectsV2Command") {
        const { Prefix = "", ContinuationToken } = command.input as {
          Prefix?: string
          ContinuationToken?: string
        }
        const matching = stored.filter((key) => key.startsWith(Prefix))
        const start = ContinuationToken ? Number(ContinuationToken) : 0
        const end = start + pageSize
        const slice = matching.slice(start, end)
        const contents: { Key?: string }[] = slice.map((Key) => ({ Key }))
        if (missingKeyEntries && start === 0) contents.push({})
        return {
          Contents: contents.length ? contents : undefined,
          NextContinuationToken:
            end < matching.length ? String(end) : undefined,
        }
      }
      if (kind === "DeleteObjectCommand") {
        const key = command.input.Key as string
        if (failing.has(key)) throw new Error(`cannot delete ${key}`)
        removed.add(key)
        return {}
      }
      throw new Error("unexpected command")
    })
  })

  const remaining = () => stored.filter((key) => !removed.has(key))
  const listed = () => inputs(sentCommands("ListObjectsV2Command"))
  const deleted = () =>
    inputs(sentCommands("DeleteObjectCommand")).map(
      (input) => (input as { Key: string }).Key
    )

  it.each(["", "a/b", "/", "user-1/", "/user-1", "users/other"])(
    "refuses the user id %j without calling S3",
    async (userId) => {
      const { deleteUserFiles } = load()
      await expect(deleteUserFiles(userId)).rejects.toThrow("Invalid user id")
      expect(send).not.toHaveBeenCalled()
    }
  )

  it("lists only that user's folder in the configured bucket", async () => {
    const { deleteUserFiles } = load()
    await deleteUserFiles("user-1")
    expect(listed()).toEqual([
      {
        Bucket: "wardrobe",
        Prefix: "users/user-1/",
        ContinuationToken: undefined,
      },
    ])
  })

  it("resolves quietly when the user has no files", async () => {
    const { deleteUserFiles } = load()
    await expect(deleteUserFiles("user-1")).resolves.toBeUndefined()
    expect(deleted()).toEqual([])
  })

  it("deletes every file in the user's folder", async () => {
    stored = [
      "users/user-1/items/a/1.jpg",
      "users/user-1/items/a/1-thumb.jpg",
      "users/user-1/items/b/2.png",
    ]
    const { deleteUserFiles } = load()
    await deleteUserFiles("user-1")
    expect(remaining()).toEqual([])
    expect(deleted().sort()).toEqual([
      "users/user-1/items/a/1-thumb.jpg",
      "users/user-1/items/a/1.jpg",
      "users/user-1/items/b/2.png",
    ])
  })

  it("never touches another user's files, even with a similar id", async () => {
    stored = [
      "users/user-1/items/a/1.jpg",
      "users/user-10/items/a/1.jpg",
      "users/user-2/items/a/1.jpg",
      "users/user-1x/file.jpg",
    ]
    const { deleteUserFiles } = load()
    await deleteUserFiles("user-1")
    expect(remaining()).toEqual([
      "users/user-10/items/a/1.jpg",
      "users/user-2/items/a/1.jpg",
      "users/user-1x/file.jpg",
    ])
  })

  it("works through every page of the listing", async () => {
    pageSize = 2
    stored = Array.from({ length: 5 }, (_, i) => `users/user-1/f${i}.jpg`)
    const { deleteUserFiles } = load()
    await deleteUserFiles("user-1")
    expect(remaining()).toEqual([])
    expect(deleted()).toHaveLength(5)
  })

  it("passes each page's continuation token along", async () => {
    pageSize = 2
    stored = Array.from({ length: 3 }, (_, i) => `users/user-1/f${i}.jpg`)
    const { deleteUserFiles } = load()
    await deleteUserFiles("user-1")
    expect(
      listed().map(
        (input) => (input as { ContinuationToken?: string }).ContinuationToken
      )
    ).toEqual([undefined, "2"])
  })

  it("skips listing entries that have no key", async () => {
    missingKeyEntries = true
    stored = ["users/user-1/a.jpg"]
    const { deleteUserFiles } = load()
    await expect(deleteUserFiles("user-1")).resolves.toBeUndefined()
    expect(sentCommands("DeleteObjectCommand")).toHaveLength(1)
    expect(deleted()).toEqual(["users/user-1/a.jpg"])
  })

  it("deletes what it can, then reports how many files failed", async () => {
    stored = ["users/user-1/a.jpg", "users/user-1/b.jpg", "users/user-1/c.jpg"]
    failing = new Set(["users/user-1/b.jpg"])
    const { deleteUserFiles } = load()
    await expect(deleteUserFiles("user-1")).rejects.toThrow(
      "1 file(s) could not be deleted for user user-1"
    )
    expect(remaining()).toEqual(["users/user-1/b.jpg"])
  })

  it("counts failures across all pages", async () => {
    pageSize = 2
    stored = Array.from({ length: 5 }, (_, i) => `users/user-1/f${i}.jpg`)
    failing = new Set(["users/user-1/f0.jpg", "users/user-1/f3.jpg"])
    const { deleteUserFiles } = load()
    await expect(deleteUserFiles("user-1")).rejects.toThrow(
      "2 file(s) could not be deleted for user user-1"
    )
    expect(remaining().sort()).toEqual([
      "users/user-1/f0.jpg",
      "users/user-1/f3.jpg",
    ])
  })

  it("propagates a listing failure before deleting anything", async () => {
    stored = ["users/user-1/a.jpg"]
    send.mockRejectedValue(new Error("list failed"))
    const { deleteUserFiles } = load()
    await expect(deleteUserFiles("user-1")).rejects.toThrow("list failed")
    expect(remaining()).toEqual(["users/user-1/a.jpg"])
  })
})
