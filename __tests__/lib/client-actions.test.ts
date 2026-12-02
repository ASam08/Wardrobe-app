/**
 * @jest-environment jsdom
 */
import {
  FULL_MAX_EDGE,
  MAX_FULL_BYTES,
  MAX_SOURCE_BYTES,
  MAX_THUMB_BYTES,
  THUMB_MAX_EDGE,
} from "@/lib/image-config"
import { confirmImageUpload, requestImageUpload } from "@/lib/actions"
import {
  prepareImage,
  uploadPreparedImage,
  type PreparedImage,
} from "@/lib/client-actions"

jest.mock("@/lib/actions", () => ({
  requestImageUpload: jest.fn(),
  confirmImageUpload: jest.fn(),
}))

type FakeCanvas = {
  width: number
  height: number
  ctx: {
    fillStyle: string
    imageSmoothingQuality: string
    fillRect: jest.Mock
    drawImage: jest.Mock
  }
  getContext: jest.Mock
  toBlob: jest.Mock
}

type BlobSpec = { size: number; type?: string } | null

let canvases: FakeCanvas[]
let blobPlan: (canvas: FakeCanvas, quality: number) => BlobSpec

const fakeBlob = (spec: BlobSpec) =>
  spec ? ({ size: spec.size, type: spec.type ?? "image/jpeg" } as Blob) : null

function makeCanvas(hasContext: boolean): FakeCanvas {
  const ctx = {
    fillStyle: "",
    imageSmoothingQuality: "",
    fillRect: jest.fn(),
    drawImage: jest.fn(),
  }
  const canvas: FakeCanvas = {
    width: 0,
    height: 0,
    ctx,
    getContext: jest.fn(() => (hasContext ? ctx : null)),
    toBlob: jest.fn(
      (cb: (b: Blob | null) => void, _type: string, quality: number) =>
        cb(fakeBlob(blobPlan(canvas, quality)))
    ),
  }
  canvases.push(canvas)
  return canvas
}

function bitmap(width: number, height: number) {
  return { width, height, close: jest.fn() } as unknown as ImageBitmap & {
    close: jest.Mock
  }
}

const photo = (size = 1000) => {
  const file = new File(["x"], "photo.jpg", { type: "image/jpeg" })
  Object.defineProperty(file, "size", { value: size })
  return file
}

let createBitmap: jest.Mock
let hasContext: boolean
let originalCreateElement: typeof document.createElement

beforeEach(() => {
  canvases = []
  hasContext = true
  blobPlan = () => ({ size: 100 })
  createBitmap = jest.fn()
  Object.defineProperty(globalThis, "createImageBitmap", {
    value: createBitmap,
    configurable: true,
    writable: true,
  })
  originalCreateElement = document.createElement.bind(document)
  jest
    .spyOn(document, "createElement")
    .mockImplementation(((tag: string) =>
      tag === "canvas"
        ? makeCanvas(hasContext)
        : originalCreateElement(tag)) as typeof document.createElement)
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe("prepareImage", () => {
  it("rejects a source file over the size limit without decoding it", async () => {
    await expect(prepareImage(photo(MAX_SOURCE_BYTES + 1))).rejects.toThrow(
      "That file is too large"
    )
    expect(createBitmap).not.toHaveBeenCalled()
  })

  it("accepts a source file exactly at the size limit", async () => {
    createBitmap.mockResolvedValue(bitmap(100, 100))
    await expect(prepareImage(photo(MAX_SOURCE_BYTES))).resolves.toHaveProperty(
      "contentType",
      "image/jpeg"
    )
  })

  it("decodes honouring the photo's EXIF orientation", async () => {
    const file = photo()
    createBitmap.mockResolvedValue(bitmap(100, 100))
    await prepareImage(file)
    expect(createBitmap).toHaveBeenCalledTimes(1)
    expect(createBitmap).toHaveBeenCalledWith(file, {
      imageOrientation: "from-image",
    })
  })

  it("falls back to a plain decode when the orientation option is unsupported", async () => {
    const file = photo()
    createBitmap
      .mockRejectedValueOnce(new TypeError("unsupported option"))
      .mockResolvedValueOnce(bitmap(100, 100))
    await expect(prepareImage(file)).resolves.toHaveProperty(
      "contentType",
      "image/jpeg"
    )
    expect(createBitmap).toHaveBeenCalledTimes(2)
    expect(createBitmap).toHaveBeenLastCalledWith(file)
  })

  it("reports an unreadable image when both decode attempts fail", async () => {
    createBitmap.mockRejectedValue(new Error("bad data"))
    await expect(prepareImage(photo())).rejects.toThrow(
      "Couldn't read that image. Try a JPEG, PNG or WebP photo."
    )
    expect(canvases).toHaveLength(0)
  })

  it("returns a full-size and a thumbnail JPEG", async () => {
    createBitmap.mockResolvedValue(bitmap(800, 600))
    blobPlan = (canvas) => ({
      size: canvas.width === 800 ? 3000 : 700,
    })
    const result = await prepareImage(photo())
    expect(result.contentType).toBe("image/jpeg")
    expect(result.full.size).toBe(3000)
    expect(result.thumb.size).toBe(700)
    expect(result.full.type).toBe("image/jpeg")
    expect(result.thumb.type).toBe("image/jpeg")
  })

  it("scales a large landscape image down to the edge limits", async () => {
    createBitmap.mockResolvedValue(bitmap(3200, 1600))
    await prepareImage(photo())
    const [full, thumb] = canvases
    expect([full.width, full.height]).toEqual([
      FULL_MAX_EDGE,
      FULL_MAX_EDGE / 2,
    ])
    expect([thumb.width, thumb.height]).toEqual([
      THUMB_MAX_EDGE,
      THUMB_MAX_EDGE / 2,
    ])
  })

  it("scales by the longer edge for a portrait image", async () => {
    createBitmap.mockResolvedValue(bitmap(1000, 4000))
    await prepareImage(photo())
    const [full, thumb] = canvases
    expect([full.width, full.height]).toEqual([400, FULL_MAX_EDGE])
    expect([thumb.width, thumb.height]).toEqual([100, THUMB_MAX_EDGE])
  })

  it("never upscales a small image", async () => {
    createBitmap.mockResolvedValue(bitmap(300, 200))
    await prepareImage(photo())
    const [full, thumb] = canvases
    expect([full.width, full.height]).toEqual([300, 200])
    expect([thumb.width, thumb.height]).toEqual([300, 200])
  })

  it("draws onto a white background at the canvas size", async () => {
    const source = bitmap(3200, 1600)
    createBitmap.mockResolvedValue(source)
    await prepareImage(photo())
    const [full] = canvases
    expect(full.ctx.fillStyle).toBe("#fff")
    expect(full.ctx.imageSmoothingQuality).toBe("high")
    expect(full.ctx.fillRect).toHaveBeenCalledWith(0, 0, 1600, 800)
    expect(full.ctx.drawImage).toHaveBeenCalledWith(source, 0, 0, 1600, 800)
  })

  it("starts at quality 0.85 and keeps the first result that fits", async () => {
    createBitmap.mockResolvedValue(bitmap(100, 100))
    await prepareImage(photo())
    expect(canvases[0].toBlob).toHaveBeenCalledTimes(1)
    expect(canvases[0].toBlob).toHaveBeenCalledWith(
      expect.any(Function),
      "image/jpeg",
      0.85
    )
  })

  it("accepts results exactly at the byte limits", async () => {
    createBitmap.mockResolvedValue(bitmap(100, 100))
    blobPlan = (canvas) => ({
      size: canvas === canvases[0] ? MAX_FULL_BYTES : MAX_THUMB_BYTES,
    })
    const result = await prepareImage(photo())
    expect(result.full.size).toBe(MAX_FULL_BYTES)
    expect(result.thumb.size).toBe(MAX_THUMB_BYTES)
    expect(canvases[0].toBlob).toHaveBeenCalledTimes(1)
    expect(canvases[1].toBlob).toHaveBeenCalledTimes(1)
  })

  it("lowers the quality until the image fits", async () => {
    createBitmap.mockResolvedValue(bitmap(100, 100))
    blobPlan = (canvas, quality) => {
      const limit = canvas === canvases[0] ? MAX_FULL_BYTES : MAX_THUMB_BYTES
      return { size: quality > 0.6 ? limit + 1 : limit - 1 }
    }
    const result = await prepareImage(photo())
    const qualities = (canvas: FakeCanvas) =>
      canvas.toBlob.mock.calls.map((call) => call[2])
    expect(qualities(canvases[0])).toEqual([0.85, 0.7, 0.55])
    expect(qualities(canvases[1])).toEqual([0.85, 0.7, 0.55])
    expect(result.full.size).toBe(MAX_FULL_BYTES - 1)
    expect(result.thumb.size).toBe(MAX_THUMB_BYTES - 1)
  })

  it("gives up when even the lowest quality is too large", async () => {
    const source = bitmap(100, 100)
    createBitmap.mockResolvedValue(source)
    blobPlan = () => ({ size: MAX_FULL_BYTES + 1 })
    await expect(prepareImage(photo())).rejects.toThrow(
      "Image is too large even after compression"
    )
    expect(canvases[0].toBlob).toHaveBeenCalledTimes(3)
    expect(source.close).toHaveBeenCalledTimes(1)
  })

  it("fails on the thumbnail when only the thumbnail is too large", async () => {
    createBitmap.mockResolvedValue(bitmap(100, 100))
    blobPlan = (canvas) => ({
      size: canvas === canvases[0] ? 10 : MAX_THUMB_BYTES + 1,
    })
    await expect(prepareImage(photo())).rejects.toThrow(
      "Image is too large even after compression"
    )
  })

  it("fails when the browser cannot encode a blob", async () => {
    createBitmap.mockResolvedValue(bitmap(100, 100))
    blobPlan = () => null
    await expect(prepareImage(photo())).rejects.toThrow(
      "This browser couldn't encode the image"
    )
  })

  it("fails when the browser returns something other than a JPEG", async () => {
    createBitmap.mockResolvedValue(bitmap(100, 100))
    blobPlan = () => ({ size: 10, type: "image/png" })
    await expect(prepareImage(photo())).rejects.toThrow(
      "This browser couldn't encode the image"
    )
  })

  it("fails when a 2D canvas context is unavailable", async () => {
    const source = bitmap(100, 100)
    createBitmap.mockResolvedValue(source)
    hasContext = false
    await expect(prepareImage(photo())).rejects.toThrow(
      "Canvas is not available in this browser"
    )
    expect(source.close).toHaveBeenCalledTimes(1)
  })

  it("releases the decoded bitmap after a successful run", async () => {
    const source = bitmap(100, 100)
    createBitmap.mockResolvedValue(source)
    await prepareImage(photo())
    expect(source.close).toHaveBeenCalledTimes(1)
  })
})

describe("uploadPreparedImage", () => {
  const ITEM = "11111111-1111-4111-8111-111111111111"
  const IMAGE = "22222222-2222-4222-8222-222222222222"
  const OLD = "33333333-3333-4333-8333-333333333333"

  const prepared: PreparedImage = {
    contentType: "image/jpeg",
    full: { size: 2000 } as Blob,
    thumb: { size: 500 } as Blob,
  }

  let fetchMock: jest.Mock

  const respond = (status: number) => ({ ok: status < 400, status })

  beforeEach(() => {
    jest.mocked(requestImageUpload).mockReset().mockResolvedValue({
      imageId: IMAGE,
      fullUrl: "https://s3.test/full",
      thumbUrl: "https://s3.test/thumb",
    })
    jest.mocked(confirmImageUpload).mockReset().mockResolvedValue({ id: IMAGE })
    fetchMock = jest.fn().mockResolvedValue(respond(200))
    globalThis.fetch = fetchMock as unknown as typeof fetch
  })

  it("requests signed URLs describing the prepared files", async () => {
    await uploadPreparedImage(ITEM, prepared)
    expect(requestImageUpload).toHaveBeenCalledWith({
      itemId: ITEM,
      contentType: "image/jpeg",
      fullSize: 2000,
      thumbSize: 500,
      replaceImageId: undefined,
    })
  })

  it("PUTs each file to its own signed URL with the content type", async () => {
    await uploadPreparedImage(ITEM, prepared)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock).toHaveBeenCalledWith("https://s3.test/full", {
      method: "PUT",
      headers: { "Content-Type": "image/jpeg" },
      body: prepared.full,
    })
    expect(fetchMock).toHaveBeenCalledWith("https://s3.test/thumb", {
      method: "PUT",
      headers: { "Content-Type": "image/jpeg" },
      body: prepared.thumb,
    })
  })

  it("confirms with the same input plus the image id and returns the result", async () => {
    const result = await uploadPreparedImage(ITEM, prepared)
    expect(confirmImageUpload).toHaveBeenCalledWith({
      itemId: ITEM,
      contentType: "image/jpeg",
      fullSize: 2000,
      thumbSize: 500,
      replaceImageId: undefined,
      imageId: IMAGE,
    })
    expect(result).toEqual({ id: IMAGE })
  })

  it("passes the image being replaced to both the request and the confirmation", async () => {
    await uploadPreparedImage(ITEM, prepared, OLD)
    expect(requestImageUpload).toHaveBeenCalledWith(
      expect.objectContaining({ replaceImageId: OLD })
    )
    expect(confirmImageUpload).toHaveBeenCalledWith(
      expect.objectContaining({ replaceImageId: OLD, imageId: IMAGE })
    )
  })

  it("confirms only after both uploads have finished", async () => {
    const order: string[] = []
    fetchMock.mockImplementation(async (url: string) => {
      await new Promise((resolve) => setTimeout(resolve, 5))
      order.push(`put ${url}`)
      return respond(200)
    })
    jest.mocked(confirmImageUpload).mockImplementation(async () => {
      order.push("confirm")
      return { id: IMAGE }
    })
    await uploadPreparedImage(ITEM, prepared)
    expect(order.at(-1)).toBe("confirm")
    expect(order).toHaveLength(3)
  })

  it("does not upload or confirm when the signed URL request fails", async () => {
    jest
      .mocked(requestImageUpload)
      .mockRejectedValue(new Error("Item not found"))
    await expect(uploadPreparedImage(ITEM, prepared)).rejects.toThrow(
      "Item not found"
    )
    expect(fetchMock).not.toHaveBeenCalled()
    expect(confirmImageUpload).not.toHaveBeenCalled()
  })

  it("reports the status and skips confirmation when the full image upload fails", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      respond(url.endsWith("/full") ? 403 : 200)
    )
    await expect(uploadPreparedImage(ITEM, prepared)).rejects.toThrow(
      "Upload failed (403)"
    )
    expect(confirmImageUpload).not.toHaveBeenCalled()
  })

  it("reports the status and skips confirmation when the thumbnail upload fails", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      respond(url.endsWith("/thumb") ? 500 : 200)
    )
    await expect(uploadPreparedImage(ITEM, prepared)).rejects.toThrow(
      "Upload failed (500)"
    )
    expect(confirmImageUpload).not.toHaveBeenCalled()
  })

  it("propagates a network error and skips confirmation", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"))
    await expect(uploadPreparedImage(ITEM, prepared)).rejects.toThrow(
      "Failed to fetch"
    )
    expect(confirmImageUpload).not.toHaveBeenCalled()
  })

  it("propagates a confirmation failure", async () => {
    jest
      .mocked(confirmImageUpload)
      .mockRejectedValue(new Error("Upload did not complete correctly"))
    await expect(uploadPreparedImage(ITEM, prepared)).rejects.toThrow(
      "Upload did not complete correctly"
    )
  })
})
