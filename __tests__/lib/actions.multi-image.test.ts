import * as schema from "@/db/schema"
import { auth } from "@/lib/auth"
import { objectSize, deleteObject } from "@/lib/s3"
import { confirmImageUpload, requestImageUpload } from "@/lib/actions"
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
jest.mock("@/lib/auth", () => ({ auth: { api: { getSession: jest.fn() } } }))
jest.mock("next/headers", () => ({
  headers: jest.fn(async () => new Headers()),
}))
jest.mock("@/lib/s3", () => ({
  createUploadUrl: jest.fn(async (key: string) => `https://s3.test/${key}`),
  objectSize: jest.fn(),
  deleteObject: jest.fn(),
}))
jest.mock("@/lib/image-config", () => ({
  ...jest.requireActual("@/lib/image-config"),
  MAX_IMAGES_PER_ITEM: 3,
}))

const USER = "user-1"

const db = () => testDb()

async function seedItemWithImages(positions: number[]) {
  const [item] = await db()
    .insert(schema.items)
    .values({ name: "Shirt", userId: USER })
    .returning()
  for (const position of positions) {
    const id = crypto.randomUUID()
    const base = `users/${USER}/items/${item.id}/${id}`
    await db()
      .insert(schema.itemImages)
      .values({
        id,
        itemId: item.id,
        userId: USER,
        storageKey: `${base}.jpg`,
        thumbKey: `${base}-thumb.jpg`,
        contentType: "image/jpeg",
        sizeBytes: 1000,
        position,
      })
  }
  return item
}

function pendingUpload(itemId: string) {
  const imageId = crypto.randomUUID()
  const base = `users/${USER}/items/${itemId}/${imageId}`
  const fullKey = `${base}.jpg`
  const thumbKey = `${base}-thumb.jpg`
  jest
    .mocked(objectSize)
    .mockImplementation(async (key) =>
      key === fullKey ? 2000 : key === thumbKey ? 500 : null
    )
  return {
    input: {
      itemId,
      imageId,
      contentType: "image/jpeg" as const,
      fullSize: 2000,
      thumbSize: 500,
    },
    imageId,
  }
}

const positions = async () =>
  (await db().select().from(schema.itemImages))
    .map((row) => row.position)
    .sort((a, b) => a - b)

beforeAll(setupTestDb)
afterAll(closeTestDb)

beforeEach(async () => {
  await resetTestDb()
  await db()
    .insert(schema.users)
    .values({ id: USER, name: USER, email: `${USER}@test.dev` })
  ;(auth.api.getSession as unknown as jest.Mock).mockResolvedValue({
    user: { id: USER },
  })
  jest.mocked(objectSize).mockReset()
  jest.mocked(deleteObject).mockReset().mockResolvedValue(undefined)
})

describe("with room for several images per item", () => {
  it("puts the first image at position 0", async () => {
    const item = await seedItemWithImages([])
    await confirmImageUpload(pendingUpload(item.id).input)
    expect(await positions()).toEqual([0])
  })

  it("puts a new image after the highest existing position", async () => {
    const item = await seedItemWithImages([0, 4])
    await confirmImageUpload(pendingUpload(item.id).input)
    expect(await positions()).toEqual([0, 4, 5])
  })

  it("allows uploads up to the limit and rejects the next one", async () => {
    const item = await seedItemWithImages([0, 1])
    await expect(
      requestImageUpload({
        itemId: item.id,
        contentType: "image/jpeg",
        fullSize: 2000,
        thumbSize: 500,
      })
    ).resolves.toHaveProperty("imageId")
    await confirmImageUpload(pendingUpload(item.id).input)
    expect(await positions()).toEqual([0, 1, 2])

    await expect(
      requestImageUpload({
        itemId: item.id,
        contentType: "image/jpeg",
        fullSize: 2000,
        thumbSize: 500,
      })
    ).rejects.toThrow("maximum number of images")
    const upload = pendingUpload(item.id)
    await expect(confirmImageUpload(upload.input)).rejects.toThrow(
      "maximum number of images"
    )
    expect(await positions()).toEqual([0, 1, 2])
  })
})
