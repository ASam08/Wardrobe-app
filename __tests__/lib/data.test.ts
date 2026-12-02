import { sql } from "drizzle-orm"
import * as schema from "@/db/schema"
import { auth } from "@/lib/auth"
import { createDownloadUrl } from "@/lib/s3"
import { headers } from "next/headers"
import {
  retrieveCategories,
  retrieveItems,
  verifyUserPassword,
} from "@/lib/data"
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
jest.mock("@/lib/auth", () => ({
  auth: { api: { getSession: jest.fn(), verifyPassword: jest.fn() } },
}))
jest.mock("next/headers", () => ({
  headers: jest.fn(async () => new Headers()),
}))
jest.mock("@/lib/s3", () => ({
  createDownloadUrl: jest.fn(),
}))

const USER = "user-1"
const OTHER = "user-2"

let errorSpy: jest.SpyInstance

const db = () => testDb()

const signInAs = (id: string | null) =>
  (auth.api.getSession as unknown as jest.Mock).mockResolvedValue(
    id ? { user: { id } } : null
  )

async function seedCategory(name: string, userId: string | null) {
  const [row] = await db()
    .insert(schema.categories)
    .values({ name, userId })
    .returning()
  return row
}

async function seedItem(over: Partial<typeof schema.items.$inferInsert> = {}) {
  const [row] = await db()
    .insert(schema.items)
    .values({ name: "Shirt", userId: USER, ...over })
    .returning()
  return row
}

async function seedImage(item: { id: string }, position = 0, userId = USER) {
  const id = crypto.randomUUID()
  const base = `users/${userId}/items/${item.id}/${id}`
  const [row] = await db()
    .insert(schema.itemImages)
    .values({
      id,
      itemId: item.id,
      userId,
      storageKey: `${base}.jpg`,
      thumbKey: `${base}-thumb.jpg`,
      contentType: "image/jpeg",
      sizeBytes: 1000,
      position,
    })
    .returning()
  return row
}

beforeAll(setupTestDb)
afterAll(closeTestDb)

beforeEach(async () => {
  await resetTestDb()
  await db()
    .insert(schema.users)
    .values(
      [USER, OTHER].map((id) => ({ id, name: id, email: `${id}@test.dev` }))
    )
  signInAs(USER)
  jest.mocked(headers).mockClear()
  ;(auth.api.verifyPassword as unknown as jest.Mock).mockReset()
  jest
    .mocked(createDownloadUrl)
    .mockReset()
    .mockImplementation(async (key: string) => `https://s3.test/${key}?signed`)
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe("verifyUserPassword", () => {
  const verify = auth.api.verifyPassword as unknown as jest.Mock

  it("returns true when the password is correct", async () => {
    verify.mockResolvedValue({ status: true })
    await expect(verifyUserPassword("hunter2")).resolves.toBe(true)
  })

  it("returns false when verification throws", async () => {
    verify.mockRejectedValue(new Error("Invalid password"))
    await expect(verifyUserPassword("wrong")).resolves.toBe(false)
  })

  it("verifies the given password using the caller's request headers", async () => {
    const requestHeaders = new Headers({ cookie: "session=abc" })
    jest.mocked(headers).mockResolvedValueOnce(requestHeaders)
    verify.mockResolvedValue({ status: true })
    await verifyUserPassword("hunter2")
    expect(verify).toHaveBeenCalledWith({
      body: { password: "hunter2" },
      headers: requestHeaders,
    })
  })

  it("returns false rather than throwing when the headers cannot be read", async () => {
    jest.mocked(headers).mockRejectedValueOnce(new Error("no request"))
    await expect(verifyUserPassword("hunter2")).resolves.toBe(false)
    expect(verify).not.toHaveBeenCalled()
  })
})

describe("retrieveCategories", () => {
  it("rejects callers who are not signed in", async () => {
    signInAs(null)
    await expect(retrieveCategories()).rejects.toThrow("not authenticated")
  })

  it("returns an empty list when there are no categories", async () => {
    await expect(retrieveCategories()).resolves.toEqual([])
  })

  it("returns global categories and the caller's own", async () => {
    const global = await seedCategory("Shoes", null)
    const own = await seedCategory("Hats", USER)
    const result = await retrieveCategories()
    expect(result.map((c) => c.id).sort()).toEqual([global.id, own.id].sort())
  })

  it("excludes categories that belong to other users", async () => {
    await seedCategory("Theirs", OTHER)
    const own = await seedCategory("Mine", USER)
    const result = await retrieveCategories()
    expect(result.map((c) => c.id)).toEqual([own.id])
  })

  it("returns the full category rows", async () => {
    const own = await seedCategory("Mine", USER)
    const [row] = await retrieveCategories()
    expect(row).toMatchObject({ id: own.id, name: "Mine", userId: USER })
  })

  it("logs and rethrows when the query fails", async () => {
    jest.spyOn(db(), "select").mockImplementation(() => {
      throw new Error("db down")
    })
    await expect(retrieveCategories()).rejects.toThrow("db down")
    expect(errorSpy).toHaveBeenCalledWith(
      "Error retrieving categories:",
      expect.any(Error)
    )
  })
})

describe("retrieveItems", () => {
  it("rejects callers who are not signed in", async () => {
    signInAs(null)
    await expect(retrieveItems()).rejects.toThrow("not authenticated")
  })

  it("returns an empty list when the user has no items", async () => {
    await expect(retrieveItems()).resolves.toEqual([])
    expect(createDownloadUrl).not.toHaveBeenCalled()
  })

  it("returns only the caller's items", async () => {
    const mine = await seedItem({ name: "Mine" })
    await seedItem({ name: "Theirs", userId: OTHER })
    const result = await retrieveItems()
    expect(result.map((i) => i.id)).toEqual([mine.id])
  })

  it("never signs URLs for another user's images", async () => {
    const theirs = await seedItem({ userId: OTHER })
    await seedImage(theirs, 0, OTHER)
    await retrieveItems()
    expect(createDownloadUrl).not.toHaveBeenCalled()
  })

  it("passes the item's own fields through", async () => {
    const category = await seedCategory("Tops", USER)
    const item = await seedItem({
      name: "Blue shirt",
      season: "summer",
      colours: ["Blue", "White"],
      notes: "Linen",
      categoryId: category.id,
    })
    const [result] = await retrieveItems()
    expect(result).toMatchObject({
      id: item.id,
      name: "Blue shirt",
      userId: USER,
      season: "summer",
      colours: ["Blue", "White"],
      notes: "Linen",
      categoryId: category.id,
    })
    expect(result.createdAt).toBeInstanceOf(Date)
    expect(result.updatedAt).toBeInstanceOf(Date)
  })

  it("includes the item's category", async () => {
    const category = await seedCategory("Tops", USER)
    await seedItem({ categoryId: category.id })
    const [result] = await retrieveItems()
    expect(result.category).toMatchObject({ id: category.id, name: "Tops" })
  })

  it("includes a global category", async () => {
    const category = await seedCategory("Shoes", null)
    await seedItem({ categoryId: category.id })
    const [result] = await retrieveItems()
    expect(result.category).toMatchObject({ id: category.id, name: "Shoes" })
  })

  it("returns a null category for an uncategorised item", async () => {
    await seedItem()
    const [result] = await retrieveItems()
    expect(result.category).toBeNull()
  })

  it("returns null image fields and signs nothing for an item without images", async () => {
    await seedItem()
    const [result] = await retrieveItems()
    expect(result).toMatchObject({
      thumbUrl: null,
      fullUrl: null,
      imageId: null,
    })
    expect(createDownloadUrl).not.toHaveBeenCalled()
  })

  it("signs the thumbnail and full image keys separately", async () => {
    const item = await seedItem()
    const image = await seedImage(item)
    const [result] = await retrieveItems()
    expect(result.imageId).toBe(image.id)
    expect(result.thumbUrl).toBe(`https://s3.test/${image.thumbKey}?signed`)
    expect(result.fullUrl).toBe(`https://s3.test/${image.storageKey}?signed`)
    expect(createDownloadUrl).toHaveBeenCalledTimes(2)
  })

  it("does not expose the raw images array", async () => {
    const item = await seedItem()
    await seedImage(item)
    const [result] = await retrieveItems()
    expect(result).not.toHaveProperty("images")
  })

  it("uses the image with the lowest position", async () => {
    const item = await seedItem()
    await seedImage(item, 5)
    const first = await seedImage(item, 0)
    await seedImage(item, 3)
    await db().execute(sql`SET enable_indexscan = off`)
    await db().execute(sql`SET enable_bitmapscan = off`)
    try {
      const [result] = await retrieveItems()
      expect(result.imageId).toBe(first.id)
      expect(result.thumbUrl).toContain(first.thumbKey)
      expect(createDownloadUrl).toHaveBeenCalledTimes(2)
    } finally {
      await db().execute(sql`RESET enable_indexscan`)
      await db().execute(sql`RESET enable_bitmapscan`)
    }
  })

  it("matches each item with its own image", async () => {
    const a = await seedItem({ name: "A" })
    const b = await seedItem({ name: "B" })
    const c = await seedItem({ name: "C" })
    const imageA = await seedImage(a)
    const imageB = await seedImage(b)
    const result = await retrieveItems()
    const byId = Object.fromEntries(result.map((i) => [i.id, i]))
    expect(byId[a.id].imageId).toBe(imageA.id)
    expect(byId[b.id].imageId).toBe(imageB.id)
    expect(byId[c.id].imageId).toBeNull()
    expect(byId[a.id].thumbUrl).toContain(imageA.thumbKey)
    expect(byId[b.id].fullUrl).toContain(imageB.storageKey)
  })

  it("logs and rethrows when the query fails", async () => {
    jest
      .spyOn(db().query.items, "findMany")
      .mockRejectedValue(new Error("db down"))
    await expect(retrieveItems()).rejects.toThrow("db down")
    expect(errorSpy).toHaveBeenCalledWith(
      "Error retrieving items:",
      expect.any(Error)
    )
  })

  it("logs and rethrows when signing a URL fails", async () => {
    const item = await seedItem()
    await seedImage(item)
    jest
      .mocked(createDownloadUrl)
      .mockRejectedValue(new Error("signing failed"))
    await expect(retrieveItems()).rejects.toThrow("signing failed")
    expect(errorSpy).toHaveBeenCalledWith(
      "Error retrieving items:",
      expect.any(Error)
    )
  })
})
