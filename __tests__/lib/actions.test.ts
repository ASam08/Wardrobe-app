import { eq } from "drizzle-orm"
import * as schema from "@/db/schema"
import { auth } from "@/lib/auth"
import { COLOUR_NAMES, NEW_CATEGORY } from "@/lib/constants"
import { IMAGE_TYPES, MAX_FULL_BYTES } from "@/lib/image-config"
import { itemFormSchema, type ItemFormValues } from "@/lib/schema"
import { createUploadUrl, deleteObject, objectSize } from "@/lib/s3"
import {
  confirmImageUpload,
  createCategory,
  createItem,
  deleteItem,
  deleteItemImage,
  requestImageUpload,
  retrieveUserId,
  updateItem,
} from "@/lib/actions"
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
  createUploadUrl: jest.fn(),
  objectSize: jest.fn(),
  deleteObject: jest.fn(),
}))

const USER = "user-1"
const OTHER = "user-2"

let errorSpy: jest.SpyInstance

const db = () => testDb()

const signInAs = (id: string | null) =>
  (auth.api.getSession as unknown as jest.Mock).mockResolvedValue(
    id ? { user: { id } } : null
  )

const form = (over: Partial<ItemFormValues> = {}): ItemFormValues => ({
  name: "Blue shirt",
  categoryId: NEW_CATEGORY,
  newCategoryName: "Tops",
  season: "summer",
  colours: [COLOUR_NAMES[0]],
  ...over,
})

async function seedUsers() {
  await db()
    .insert(schema.users)
    .values(
      [USER, OTHER].map((id) => ({ id, name: id, email: `${id}@test.dev` }))
    )
}

async function seedCategory(name: string, userId: string | null) {
  const [row] = await db()
    .insert(schema.categories)
    .values({ name, userId })
    .returning()
  return row
}

async function seedItem(userId = USER) {
  const [row] = await db()
    .insert(schema.items)
    .values({ name: "Shirt", userId })
    .returning()
  return row
}

async function seedImage(item: { id: string }, userId = USER, position = 0) {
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

const allItems = () => db().select().from(schema.items)
const allImages = () => db().select().from(schema.itemImages)
const allCategories = () => db().select().from(schema.categories)

const uploadRequest = (itemId: string, over: Record<string, unknown> = {}) => ({
  itemId,
  contentType: "image/jpeg" as const,
  fullSize: 2000,
  thumbSize: 500,
  ...over,
})

function pendingUpload(itemId: string, over: Record<string, unknown> = {}) {
  const imageId = crypto.randomUUID()
  const base = `users/${USER}/items/${itemId}/${imageId}`
  return {
    input: { ...uploadRequest(itemId), imageId, ...over },
    fullKey: `${base}.jpg`,
    thumbKey: `${base}-thumb.jpg`,
  }
}

function storedAs(fullKey: string, thumbKey: string, full = 2000, thumb = 500) {
  jest
    .mocked(objectSize)
    .mockImplementation(async (key) =>
      key === fullKey ? full : key === thumbKey ? thumb : null
    )
}

beforeAll(setupTestDb)
afterAll(closeTestDb)

beforeEach(async () => {
  await resetTestDb()
  await seedUsers()
  signInAs(USER)
  jest
    .mocked(createUploadUrl)
    .mockReset()
    .mockImplementation(async (key: string) => `https://s3.test/${key}`)
  jest.mocked(objectSize).mockReset()
  jest.mocked(deleteObject).mockReset().mockResolvedValue(undefined)
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe("retrieveUserId", () => {
  it("returns the signed-in user's id", async () => {
    await expect(retrieveUserId()).resolves.toBe(USER)
  })

  it("throws when nobody is signed in", async () => {
    signInAs(null)
    await expect(retrieveUserId()).rejects.toThrow("not authenticated")
  })
})

describe("createCategory", () => {
  it("rejects callers who are not signed in", async () => {
    signInAs(null)
    await expect(createCategory("Tops")).rejects.toThrow("not authenticated")
    expect(await allCategories()).toHaveLength(0)
  })

  it("rejects a blank name", async () => {
    await expect(createCategory("   ")).rejects.toThrow(
      "Category name is required"
    )
  })

  it("creates a trimmed category owned by the caller", async () => {
    const created = await createCategory("  Tops ")
    expect(created.name).toBe("Tops")
    const [row] = await allCategories()
    expect(row).toMatchObject({ id: created.id, name: "Tops", userId: USER })
  })

  it("reuses a global category regardless of case and spacing", async () => {
    const global = await seedCategory("Shoes", null)
    const result = await createCategory("  sHoEs ")
    expect(result.id).toBe(global.id)
    expect(await allCategories()).toHaveLength(1)
  })

  it("reuses the caller's own category regardless of case", async () => {
    const own = await seedCategory("Hats", USER)
    const result = await createCategory("hats")
    expect(result.id).toBe(own.id)
    expect(await allCategories()).toHaveLength(1)
  })

  it("does not reuse another user's category", async () => {
    const theirs = await seedCategory("Hats", OTHER)
    const result = await createCategory("Hats")
    expect(result.id).not.toBe(theirs.id)
    const rows = await allCategories()
    expect(rows).toHaveLength(2)
    expect(rows.find((r) => r.id === result.id)?.userId).toBe(USER)
  })

  it("fails when the insert yields nothing and no category appears", async () => {
    jest.spyOn(db(), "insert").mockReturnValue({
      values: () => ({
        onConflictDoNothing: () => ({ returning: async () => [] }),
      }),
    } as never)
    await expect(createCategory("Scarves")).rejects.toThrow(
      "Couldn't create category"
    )
  })

  it("returns one shared category when two requests race", async () => {
    const [a, b] = await Promise.all([
      createCategory("Scarves"),
      createCategory("Scarves"),
    ])
    expect(a.id).toBe(b.id)
    expect(await allCategories()).toHaveLength(1)
  })
})

describe("createItem", () => {
  it("rejects callers who are not signed in", async () => {
    signInAs(null)
    await expect(createItem(form())).rejects.toThrow("not authenticated")
    expect(await allItems()).toHaveLength(0)
  })

  it("rejects invalid input without writing anything", async () => {
    await expect(createItem(form({ colours: [] }))).rejects.toThrow()
    expect(await allItems()).toHaveLength(0)
    expect(await allCategories()).toHaveLength(0)
  })

  it("rejects a new category with no name", async () => {
    await expect(createItem(form({ newCategoryName: "  " }))).rejects.toThrow()
    expect(await allItems()).toHaveLength(0)
  })

  it.each([undefined, ""])(
    "refuses a new category with no name even if validation lets it through (%j)",
    async (newCategoryName) => {
      jest
        .spyOn(itemFormSchema, "parse")
        .mockReturnValueOnce(form({ newCategoryName }) as never)
      await expect(createItem(form())).rejects.toThrow(
        "New category name is required"
      )
      expect(await allItems()).toHaveLength(0)
      expect(await allCategories()).toHaveLength(0)
    }
  )

  it("creates the item with a new category for the signed-in user", async () => {
    const created = await createItem(form())
    const [item] = await allItems()
    const [category] = await allCategories()
    expect(created).toEqual({ id: item.id, name: "Blue shirt" })
    expect(item).toMatchObject({
      userId: USER,
      season: "summer",
      categoryId: category.id,
    })
    expect(category).toMatchObject({ name: "Tops", userId: USER })
  })

  it("removes duplicate colours", async () => {
    await createItem(
      form({
        colours: [COLOUR_NAMES[0], COLOUR_NAMES[0], COLOUR_NAMES[1]],
      })
    )
    const [item] = await allItems()
    expect(item.colours).toEqual([COLOUR_NAMES[0], COLOUR_NAMES[1]])
  })

  it("accepts a global category", async () => {
    const global = await seedCategory("Shoes", null)
    await createItem(
      form({ categoryId: global.id, newCategoryName: undefined })
    )
    const [item] = await allItems()
    expect(item.categoryId).toBe(global.id)
  })

  it("accepts the caller's own category", async () => {
    const own = await seedCategory("Coats", USER)
    await createItem(form({ categoryId: own.id, newCategoryName: undefined }))
    const [item] = await allItems()
    expect(item.categoryId).toBe(own.id)
  })

  it("rejects another user's category", async () => {
    const theirs = await seedCategory("Theirs", OTHER)
    await expect(
      createItem(form({ categoryId: theirs.id, newCategoryName: undefined }))
    ).rejects.toThrow("Category not found")
    expect(await allItems()).toHaveLength(0)
  })

  it("rejects a category that does not exist", async () => {
    await expect(
      createItem(
        form({ categoryId: crypto.randomUUID(), newCategoryName: undefined })
      )
    ).rejects.toThrow("Category not found")
  })

  it("logs and rethrows when the insert fails", async () => {
    const global = await seedCategory("Shoes", null)
    signInAs("ghost")
    await expect(
      createItem(form({ categoryId: global.id, newCategoryName: undefined }))
    ).rejects.toThrow()
    expect(errorSpy).toHaveBeenCalledWith(
      "Error creating item:",
      expect.anything()
    )
  })
})

describe("updateItem", () => {
  it("updates the caller's item", async () => {
    const item = await seedItem()
    await new Promise((resolve) => setTimeout(resolve, 20))
    const result = await updateItem(
      item.id,
      form({ name: "Renamed", newCategoryName: "Coats" })
    )
    const [row] = await allItems()
    expect(result).toEqual({ id: item.id, name: "Renamed" })
    expect(row).toMatchObject({ name: "Renamed", season: "summer" })
    expect(row.colours).toEqual([COLOUR_NAMES[0]])
    expect(row.categoryId).not.toBeNull()
    expect(row.updatedAt.getTime()).toBeGreaterThan(item.updatedAt.getTime())
  })

  it("cannot update another user's item", async () => {
    const theirs = await seedItem(OTHER)
    await expect(updateItem(theirs.id, form())).rejects.toThrow(
      "Item not found"
    )
    const [row] = await allItems()
    expect(row.name).toBe("Shirt")
    expect(await allCategories()).toHaveLength(0)
  })

  it("rejects an item that does not exist", async () => {
    await expect(updateItem(crypto.randomUUID(), form())).rejects.toThrow(
      "Item not found"
    )
  })

  it.each([undefined, ""])(
    "refuses a new category with no name even if validation lets it through (%j)",
    async (newCategoryName) => {
      const item = await seedItem()
      jest
        .spyOn(itemFormSchema, "parse")
        .mockReturnValueOnce(form({ newCategoryName }) as never)
      await expect(updateItem(item.id, form())).rejects.toThrow(
        "New category name is required"
      )
      const [row] = await allItems()
      expect(row.name).toBe("Shirt")
      expect(await allCategories()).toHaveLength(0)
    }
  )

  it("rejects another user's category and leaves the item unchanged", async () => {
    const item = await seedItem()
    const theirs = await seedCategory("Theirs", OTHER)
    await expect(
      updateItem(
        item.id,
        form({ categoryId: theirs.id, newCategoryName: undefined })
      )
    ).rejects.toThrow("Category not found")
    const [row] = await allItems()
    expect(row.name).toBe("Shirt")
    expect(row.categoryId).toBeNull()
  })

  it("rejects invalid input and leaves the item unchanged", async () => {
    const item = await seedItem()
    await expect(updateItem(item.id, form({ colours: [] }))).rejects.toThrow()
    const [row] = await allItems()
    expect(row.name).toBe("Shirt")
  })

  it("logs and rethrows when the update fails", async () => {
    const item = await seedItem()
    jest.spyOn(db(), "update").mockImplementation(() => {
      throw new Error("db down")
    })
    await expect(updateItem(item.id, form())).rejects.toThrow("db down")
    expect(errorSpy).toHaveBeenCalledWith(
      "Error updating item:",
      expect.any(Error)
    )
  })

  it("reports the item as missing when it disappears before the update", async () => {
    const item = await seedItem()
    jest.spyOn(db(), "update").mockReturnValue({
      set: () => ({ where: () => ({ returning: async () => [] }) }),
    } as never)
    await expect(updateItem(item.id, form())).rejects.toThrow("Item not found")
    expect(errorSpy).toHaveBeenCalledWith(
      "Error updating item:",
      expect.any(Error)
    )
  })
})

describe("requestImageUpload", () => {
  it("rejects callers who are not signed in", async () => {
    const item = await seedItem()
    signInAs(null)
    await expect(requestImageUpload(uploadRequest(item.id))).rejects.toThrow(
      "not authenticated"
    )
  })

  it("rejects invalid input without signing any URL", async () => {
    const item = await seedItem()
    await expect(
      requestImageUpload(
        uploadRequest(item.id, { fullSize: MAX_FULL_BYTES + 1 })
      )
    ).rejects.toThrow()
    expect(createUploadUrl).not.toHaveBeenCalled()
  })

  it("rejects an item owned by someone else", async () => {
    const theirs = await seedItem(OTHER)
    await expect(requestImageUpload(uploadRequest(theirs.id))).rejects.toThrow(
      "Item not found"
    )
    expect(createUploadUrl).not.toHaveBeenCalled()
  })

  it("rejects a new image once the item is at its image limit", async () => {
    const item = await seedItem()
    await seedImage(item)
    await expect(requestImageUpload(uploadRequest(item.id))).rejects.toThrow(
      "maximum number of images"
    )
    expect(createUploadUrl).not.toHaveBeenCalled()
  })

  it.each(Object.entries(IMAGE_TYPES))(
    "signs full and thumbnail URLs under the user's own prefix for %s",
    async (contentType, ext) => {
      const item = await seedItem()
      const result = await requestImageUpload(
        uploadRequest(item.id, { contentType })
      )
      const base = `users/${USER}/items/${item.id}/${result.imageId}`
      expect(result.imageId).toMatch(/^[0-9a-f-]{36}$/)
      expect(createUploadUrl).toHaveBeenCalledWith(
        `${base}.${ext}`,
        contentType,
        2000
      )
      expect(createUploadUrl).toHaveBeenCalledWith(
        `${base}-thumb.${ext}`,
        contentType,
        500
      )
      expect(result.fullUrl).toBe(`https://s3.test/${base}.${ext}`)
      expect(result.thumbUrl).toBe(`https://s3.test/${base}-thumb.${ext}`)
    }
  )

  it("allows replacing the existing image even at the limit", async () => {
    const item = await seedItem()
    const image = await seedImage(item)
    await expect(
      requestImageUpload(uploadRequest(item.id, { replaceImageId: image.id }))
    ).resolves.toHaveProperty("imageId")
  })

  it("rejects replacing another user's image", async () => {
    const item = await seedItem()
    const theirItem = await seedItem(OTHER)
    const theirImage = await seedImage(theirItem, OTHER)
    await expect(
      requestImageUpload(
        uploadRequest(item.id, { replaceImageId: theirImage.id })
      )
    ).rejects.toThrow("Image to replace not found")
  })

  it("rejects replacing an image that belongs to a different item", async () => {
    const item = await seedItem()
    const otherItem = await seedItem()
    const image = await seedImage(otherItem)
    await expect(
      requestImageUpload(uploadRequest(item.id, { replaceImageId: image.id }))
    ).rejects.toThrow("Image to replace not found")
  })

  it("rejects replacing an image that does not exist", async () => {
    const item = await seedItem()
    await expect(
      requestImageUpload(
        uploadRequest(item.id, { replaceImageId: crypto.randomUUID() })
      )
    ).rejects.toThrow("Image to replace not found")
  })

  it("rejects replacing an image row owned by someone else, even on the caller's item", async () => {
    const item = await seedItem()
    const stray = await seedImage(item, OTHER)
    await expect(
      requestImageUpload(uploadRequest(item.id, { replaceImageId: stray.id }))
    ).rejects.toThrow("Image to replace not found")
  })
})

describe("confirmImageUpload", () => {
  it("rejects an item owned by someone else before touching storage", async () => {
    const theirs = await seedItem(OTHER)
    const upload = pendingUpload(theirs.id)
    await expect(confirmImageUpload(upload.input)).rejects.toThrow(
      "Item not found"
    )
    expect(objectSize).not.toHaveBeenCalled()
    expect(deleteObject).not.toHaveBeenCalled()
  })

  it("rejects invalid input", async () => {
    const item = await seedItem()
    const upload = pendingUpload(item.id, { imageId: "not-a-uuid" })
    await expect(confirmImageUpload(upload.input)).rejects.toThrow()
  })

  it("records the image at position 0 when the uploaded sizes match", async () => {
    const item = await seedItem()
    const upload = pendingUpload(item.id)
    storedAs(upload.fullKey, upload.thumbKey)
    const result = await confirmImageUpload(upload.input)
    const [row] = await allImages()
    expect(result).toEqual({ id: row.id })
    expect(row).toMatchObject({
      itemId: item.id,
      userId: USER,
      storageKey: upload.fullKey,
      thumbKey: upload.thumbKey,
      contentType: "image/jpeg",
      sizeBytes: 2000,
      position: 0,
    })
    expect(deleteObject).not.toHaveBeenCalled()
  })

  it("deletes the uploaded files when a size does not match", async () => {
    const item = await seedItem()
    const upload = pendingUpload(item.id)
    storedAs(upload.fullKey, upload.thumbKey, 1999)
    await expect(confirmImageUpload(upload.input)).rejects.toThrow(
      "Upload did not complete correctly"
    )
    expect(await allImages()).toHaveLength(0)
    expect(deleteObject).toHaveBeenCalledWith(upload.fullKey)
    expect(deleteObject).toHaveBeenCalledWith(upload.thumbKey)
  })

  it("treats a missing file as an incomplete upload", async () => {
    const item = await seedItem()
    const upload = pendingUpload(item.id)
    jest.mocked(objectSize).mockResolvedValue(null)
    await expect(confirmImageUpload(upload.input)).rejects.toThrow(
      "Upload did not complete correctly"
    )
    expect(await allImages()).toHaveLength(0)
  })

  it("still reports the incomplete upload if cleanup itself fails", async () => {
    const item = await seedItem()
    const upload = pendingUpload(item.id)
    storedAs(upload.fullKey, upload.thumbKey, 1)
    jest.mocked(deleteObject).mockRejectedValue(new Error("storage down"))
    await expect(confirmImageUpload(upload.input)).rejects.toThrow(
      "Upload did not complete correctly"
    )
  })

  it("rejects a second image and removes the new files, keeping the existing image", async () => {
    const item = await seedItem()
    const existing = await seedImage(item)
    const upload = pendingUpload(item.id)
    storedAs(upload.fullKey, upload.thumbKey)
    await expect(confirmImageUpload(upload.input)).rejects.toThrow(
      "maximum number of images"
    )
    const rows = await allImages()
    expect(rows.map((r) => r.id)).toEqual([existing.id])
    expect(deleteObject).toHaveBeenCalledWith(upload.fullKey)
    expect(deleteObject).toHaveBeenCalledWith(upload.thumbKey)
    expect(deleteObject).not.toHaveBeenCalledWith(existing.storageKey)
  })

  it("replaces the image in place and deletes the old files", async () => {
    const item = await seedItem()
    const old = await seedImage(item)
    const upload = pendingUpload(item.id, { replaceImageId: old.id })
    storedAs(upload.fullKey, upload.thumbKey)
    await confirmImageUpload(upload.input)
    const rows = await allImages()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      storageKey: upload.fullKey,
      thumbKey: upload.thumbKey,
      position: old.position,
    })
    expect(rows[0].id).not.toBe(old.id)
    expect(deleteObject).toHaveBeenCalledWith(old.storageKey)
    expect(deleteObject).toHaveBeenCalledWith(old.thumbKey)
    expect(deleteObject).not.toHaveBeenCalledWith(upload.fullKey)
  })

  it("keeps the replacement when deleting the old files fails", async () => {
    const item = await seedItem()
    const old = await seedImage(item)
    const upload = pendingUpload(item.id, { replaceImageId: old.id })
    storedAs(upload.fullKey, upload.thumbKey)
    jest.mocked(deleteObject).mockRejectedValue(new Error("storage down"))
    await expect(confirmImageUpload(upload.input)).resolves.toHaveProperty("id")
    const rows = await allImages()
    expect(rows.map((r) => r.storageKey)).toEqual([upload.fullKey])
    expect(errorSpy).toHaveBeenCalledWith(
      "Failed to delete object for replaced image:",
      expect.any(Error)
    )
  })

  it("rejects replacing an image row owned by someone else, even on the caller's item", async () => {
    const item = await seedItem()
    const stray = await seedImage(item, OTHER)
    const upload = pendingUpload(item.id, { replaceImageId: stray.id })
    storedAs(upload.fullKey, upload.thumbKey)
    await expect(confirmImageUpload(upload.input)).rejects.toThrow(
      "Image to replace not found"
    )
    const rows = await allImages()
    expect(rows.map((r) => r.id)).toEqual([stray.id])
    expect(deleteObject).not.toHaveBeenCalledWith(stray.storageKey)
  })

  it("rejects replacing another user's image and leaves it untouched", async () => {
    const item = await seedItem()
    const theirItem = await seedItem(OTHER)
    const theirImage = await seedImage(theirItem, OTHER)
    const upload = pendingUpload(item.id, { replaceImageId: theirImage.id })
    storedAs(upload.fullKey, upload.thumbKey)
    await expect(confirmImageUpload(upload.input)).rejects.toThrow(
      "Image to replace not found"
    )
    const rows = await allImages()
    expect(rows.map((r) => r.id)).toEqual([theirImage.id])
    expect(deleteObject).toHaveBeenCalledWith(upload.fullKey)
    expect(deleteObject).toHaveBeenCalledWith(upload.thumbKey)
    expect(deleteObject).not.toHaveBeenCalledWith(theirImage.storageKey)
  })
})

describe("deleteItem", () => {
  it("rejects callers who are not signed in", async () => {
    const item = await seedItem()
    signInAs(null)
    await expect(deleteItem(item.id)).rejects.toThrow("not authenticated")
    expect(await allItems()).toHaveLength(1)
  })

  it("rejects an id that is not a uuid", async () => {
    await expect(deleteItem("nope")).rejects.toThrow()
  })

  it("rejects an item that does not exist", async () => {
    await expect(deleteItem(crypto.randomUUID())).rejects.toThrow(
      "Item not found"
    )
  })

  it("deletes the item, its image rows and its files", async () => {
    const item = await seedItem()
    const image = await seedImage(item)
    await deleteItem(item.id)
    expect(await allItems()).toHaveLength(0)
    expect(await allImages()).toHaveLength(0)
    expect(deleteObject).toHaveBeenCalledWith(image.storageKey)
    expect(deleteObject).toHaveBeenCalledWith(image.thumbKey)
  })

  it("leaves another user's item and images untouched", async () => {
    const theirs = await seedItem(OTHER)
    await seedImage(theirs, OTHER)
    await expect(deleteItem(theirs.id)).rejects.toThrow("Item not found")
    expect(await allItems()).toHaveLength(1)
    expect(await allImages()).toHaveLength(1)
    expect(deleteObject).not.toHaveBeenCalled()
  })

  it("rolls back the image deletion when the item is not the caller's", async () => {
    const theirs = await seedItem(OTHER)
    const strayImage = await seedImage(theirs, USER)
    await expect(deleteItem(theirs.id)).rejects.toThrow("Item not found")
    const rows = await allImages()
    expect(rows.map((r) => r.id)).toEqual([strayImage.id])
    expect(deleteObject).not.toHaveBeenCalled()
  })

  it("still deletes the item when removing files fails", async () => {
    const item = await seedItem()
    await seedImage(item)
    jest.mocked(deleteObject).mockRejectedValue(new Error("storage down"))
    await expect(deleteItem(item.id)).resolves.toBeUndefined()
    expect(await allItems()).toHaveLength(0)
    expect(errorSpy).toHaveBeenCalledWith(
      "Failed to delete object for deleted item:",
      expect.any(Error)
    )
  })
})

describe("deleteItemImage", () => {
  it("rejects callers who are not signed in", async () => {
    const item = await seedItem()
    const image = await seedImage(item)
    signInAs(null)
    await expect(deleteItemImage(image.id)).rejects.toThrow("not authenticated")
    expect(await allImages()).toHaveLength(1)
  })

  it("rejects an id that is not a uuid", async () => {
    await expect(deleteItemImage("nope")).rejects.toThrow()
  })

  it("deletes the caller's image row and files, keeping the item", async () => {
    const item = await seedItem()
    const image = await seedImage(item)
    await deleteItemImage(image.id)
    expect(await allImages()).toHaveLength(0)
    expect(await allItems()).toHaveLength(1)
    expect(deleteObject).toHaveBeenCalledWith(image.storageKey)
    expect(deleteObject).toHaveBeenCalledWith(image.thumbKey)
  })

  it("rejects another user's image and leaves it in place", async () => {
    const theirItem = await seedItem(OTHER)
    const theirImage = await seedImage(theirItem, OTHER)
    await expect(deleteItemImage(theirImage.id)).rejects.toThrow(
      "Image not found"
    )
    const rows = await db()
      .select()
      .from(schema.itemImages)
      .where(eq(schema.itemImages.id, theirImage.id))
    expect(rows).toHaveLength(1)
    expect(deleteObject).not.toHaveBeenCalled()
  })

  it("still removes the row when deleting files fails", async () => {
    const item = await seedItem()
    const image = await seedImage(item)
    jest.mocked(deleteObject).mockRejectedValue(new Error("storage down"))
    await expect(deleteItemImage(image.id)).resolves.toBeUndefined()
    expect(await allImages()).toHaveLength(0)
    expect(errorSpy).toHaveBeenCalledWith(
      "Failed to delete object for removed image:",
      expect.any(Error)
    )
  })
})
