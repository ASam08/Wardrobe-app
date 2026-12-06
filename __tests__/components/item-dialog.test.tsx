import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ItemDialog } from "@/components/item-dialog"
import { createItem, deleteItemImage, updateItem } from "@/lib/actions"
import { prepareImage, uploadPreparedImage } from "@/lib/client-actions"
import { NEW_CATEGORY } from "@/lib/constants"
import type { WardrobeItem } from "@/lib/definitions"
import { router } from "@/__tests__/helpers/mocks"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)
jest.mock("@/lib/actions", () => ({
  createItem: jest.fn(),
  updateItem: jest.fn(),
  deleteItemImage: jest.fn(),
}))
jest.mock("@/lib/client-actions", () => ({
  prepareImage: jest.fn(),
  uploadPreparedImage: jest.fn(),
}))

const categories = [
  { id: "cat-1", name: "Tops" },
  { id: "cat-2", name: "Bottoms" },
]

const existing: WardrobeItem = {
  id: "item-1",
  name: "Blue Tee",
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-02"),
  userId: "user-1",
  season: "summer",
  categoryId: "cat-1",
  colours: ["Blue", "White"],
  notes: null,
  category: { id: "cat-1", name: "Tops" },
  thumbUrl: "https://s3.example/thumb.jpg",
  fullUrl: "https://s3.example/full.jpg",
  imageId: "img-1",
}

const prepared = {
  contentType: "image/jpeg" as const,
  full: new Blob(["full"], { type: "image/jpeg" }),
  thumb: new Blob(["thumb"], { type: "image/jpeg" }),
}

type User = ReturnType<typeof userEvent.setup>

function deferred<T = void>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function imageFile(name = "shirt.png") {
  return new File(["pixels"], name, { type: "image/png" })
}

const mocked = {
  createItem: jest.mocked(createItem),
  updateItem: jest.mocked(updateItem),
  deleteItemImage: jest.mocked(deleteItemImage),
  prepareImage: jest.mocked(prepareImage),
  uploadPreparedImage: jest.mocked(uploadPreparedImage),
}

let objectUrls: number
let createObjectURL: jest.Mock
let revokeObjectURL: jest.Mock

function renderCreate() {
  return render(<ItemDialog categories={categories} calledType="create" />)
}

function renderEdit(over: Partial<WardrobeItem> = {}) {
  return render(
    <ItemDialog
      categories={categories}
      calledType="edit"
      existingItem={{ ...existing, ...over }}
    />
  )
}

async function openDialog(user: User, triggerName: RegExp) {
  await user.click(screen.getByRole("button", { name: triggerName }))
  const dialog = await screen.findByRole("dialog")
  await waitFor(() =>
    expect(within(dialog).getByLabelText("Item Name")).toHaveFocus()
  )
  return dialog
}

const openCreate = (user: User) => openDialog(user, /^Create Item$/)
const openEdit = (user: User) => openDialog(user, /^Edit Item$/)

function field(dialog: HTMLElement, name: string | RegExp) {
  return within(dialog).getByRole("combobox", { name })
}

async function closePopup() {
  await user_escape()
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull())
}

let activeUser: User
async function user_escape() {
  await activeUser.keyboard("{Escape}")
}

async function chooseCategory(user: User, dialog: HTMLElement, name: string) {
  await user.click(field(dialog, "Category"))
  await user.click(await screen.findByRole("option", { name }))
}

async function chooseSeason(user: User, dialog: HTMLElement, name: string) {
  await user.click(field(dialog, "Season"))
  const listbox = await screen.findByRole("listbox")
  await user.click(within(listbox).getByRole("option", { name }))
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull())
}

async function chooseColours(user: User, dialog: HTMLElement, names: string[]) {
  await user.click(field(dialog, "Colours"))
  const listbox = await screen.findByRole("listbox")
  for (const name of names) {
    await user.click(within(listbox).getByRole("option", { name }))
  }
  await closePopup()
}

async function fillValid(user: User, dialog: HTMLElement) {
  await user.type(within(dialog).getByLabelText("Item Name"), "Red Shirt")
  await chooseCategory(user, dialog, "Tops")
  await chooseColours(user, dialog, ["Red"])
}

function submit(user: User, dialog: HTMLElement, name = "Create") {
  return user.click(within(dialog).getByRole("button", { name }))
}

function fileInput(dialog: HTMLElement, label: RegExp = /image/i) {
  return within(dialog).getByLabelText(label, {
    selector: "input",
  }) as HTMLInputElement
}

async function pickImage(
  user: User,
  dialog: HTMLElement,
  file = imageFile(),
  label?: RegExp
) {
  await user.upload(fileInput(dialog, label), file)
}

async function closed() {
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
}

async function toSavedState(user: User) {
  mocked.createItem.mockResolvedValue({ id: "new-1", name: "Red Shirt" })
  mocked.prepareImage.mockResolvedValue(prepared)
  mocked.uploadPreparedImage.mockRejectedValueOnce(new Error("network"))
  renderCreate()
  const dialog = await openCreate(user)
  await fillValid(user, dialog)
  await pickImage(user, dialog)
  await screen.findByAltText("Selected image preview")
  await submit(user, dialog)
  await screen.findByText(/was saved, but its image didn’t upload/)
  return dialog
}

describe("ItemDialog", () => {
  beforeEach(() => {
    activeUser = userEvent.setup()
    objectUrls = 0
    createObjectURL = jest.fn(() => `blob:preview-${++objectUrls}`)
    revokeObjectURL = jest.fn()
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: createObjectURL,
    })
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: revokeObjectURL,
    })
    mocked.createItem.mockReset().mockResolvedValue({ id: "new-1", name: "x" })
    mocked.updateItem.mockReset().mockResolvedValue(undefined as never)
    mocked.deleteItemImage.mockReset().mockResolvedValue(undefined as never)
    mocked.prepareImage.mockReset().mockResolvedValue(prepared)
    mocked.uploadPreparedImage.mockReset().mockResolvedValue(undefined as never)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  describe("trigger", () => {
    it("labels the trigger for the create mode", () => {
      renderCreate()
      expect(screen.getByRole("button", { name: "Create Item" })).toBeVisible()
      expect(screen.queryByRole("dialog")).toBeNull()
    })

    it("labels the trigger for the edit mode", () => {
      renderEdit()
      expect(screen.getByRole("button", { name: "Edit Item" })).toBeVisible()
    })
  })

  describe("create mode", () => {
    it("shows an empty form with a Create button and no image controls", async () => {
      const user = activeUser
      renderCreate()
      const dialog = await openCreate(user)
      expect(
        within(dialog).getByText("Create Item", {
          selector: "[data-slot=card-title]",
        })
      ).toBeVisible()
      expect(within(dialog).getByLabelText("Item Name")).toHaveValue("")
      expect(within(dialog).getByLabelText("Item Name")).toBeRequired()
      expect(field(dialog, "Category")).toHaveValue("")
      expect(field(dialog, "Season")).toHaveTextContent("Spring")
      expect(field(dialog, "Colours")).toHaveTextContent("Select colours")
      expect(within(dialog).getByText("Image (optional)")).toBeVisible()
      expect(within(dialog).queryByText("Replace image")).toBeNull()
      expect(
        within(dialog).queryByRole("button", { name: "Remove image" })
      ).toBeNull()
      expect(
        within(dialog).getByRole("button", { name: "Reset" })
      ).toBeVisible()
      expect(
        within(dialog).getByRole("button", { name: "Create" })
      ).toBeEnabled()
      expect(
        within(dialog).queryByRole("button", { name: "Update" })
      ).toBeNull()
    })

    it("limits the file input to jpeg, png and webp", async () => {
      renderCreate()
      const dialog = await openCreate(activeUser)
      expect(fileInput(dialog)).toHaveAttribute(
        "accept",
        "image/jpeg,image/png,image/webp"
      )
    })

    it("lists every season and colour as an option", async () => {
      const user = activeUser
      renderCreate()
      const dialog = await openCreate(user)
      await user.click(field(dialog, "Season"))
      let listbox = await screen.findByRole("listbox")
      expect(
        within(listbox)
          .getAllByRole("option")
          .map((o) => o.textContent)
      ).toEqual(["Spring", "Summer", "Autumn", "Winter"])
      await closePopup()
      await user.click(field(dialog, "Colours"))
      listbox = await screen.findByRole("listbox")
      expect(within(listbox).getAllByRole("option")).toHaveLength(14)
      expect(
        within(listbox)
          .getByRole("option", { name: "Navy" })
          .querySelector("span.rounded-full")
      ).toHaveStyle({ backgroundColor: "#000080" })
    })

    it("shows every validation error and saves nothing when submitted empty", async () => {
      const user = activeUser
      renderCreate()
      const dialog = await openCreate(user)
      fireEvent.submit(dialog.querySelector("form") as HTMLFormElement)
      expect(await within(dialog).findByText("Name is required")).toBeVisible()
      expect(within(dialog).getByText("Category is required")).toBeVisible()
      expect(within(dialog).getByText("Pick at least one colour")).toBeVisible()
      expect(within(dialog).getByLabelText("Item Name")).toBeInvalid()
      expect(mocked.createItem).not.toHaveBeenCalled()
      expect(router.refresh).not.toHaveBeenCalled()
      expect(screen.getByRole("dialog")).toBeVisible()
    })

    it("rejects a name that is only spaces", async () => {
      const user = activeUser
      renderCreate()
      const dialog = await openCreate(user)
      await user.type(within(dialog).getByLabelText("Item Name"), "   ")
      await chooseCategory(user, dialog, "Tops")
      await chooseColours(user, dialog, ["Red"])
      await submit(user, dialog)
      expect(await within(dialog).findByText("Name is required")).toBeVisible()
      expect(mocked.createItem).not.toHaveBeenCalled()
    })

    it("creates the item with the entered values, refreshes and closes", async () => {
      const user = activeUser
      mocked.createItem.mockResolvedValue({ id: "new-1", name: "Red Shirt" })
      renderCreate()
      const dialog = await openCreate(user)
      await fillValid(user, dialog)
      await chooseSeason(user, dialog, "Winter")
      await chooseColours(user, dialog, ["Blue"])
      await submit(user, dialog)

      await closed()
      expect(mocked.createItem).toHaveBeenCalledTimes(1)
      expect(mocked.createItem).toHaveBeenCalledWith({
        name: "Red Shirt",
        categoryId: "cat-1",
        season: "winter",
        colours: ["Red", "Blue"],
        newCategoryName: "",
      })
      expect(mocked.uploadPreparedImage).not.toHaveBeenCalled()
      expect(mocked.prepareImage).not.toHaveBeenCalled()
      expect(router.refresh).toHaveBeenCalledTimes(1)
    })

    it("shows the selected category in the combobox", async () => {
      const user = activeUser
      renderCreate()
      const dialog = await openCreate(user)
      await chooseCategory(user, dialog, "Bottoms")
      expect(field(dialog, "Category")).toHaveValue("Bottoms")
    })

    it("clears the category when the combobox text is emptied", async () => {
      const user = activeUser
      renderCreate()
      const dialog = await openCreate(user)
      await user.type(within(dialog).getByLabelText("Item Name"), "Tee")
      await chooseCategory(user, dialog, "Tops")
      await chooseColours(user, dialog, ["Red"])
      await user.clear(field(dialog, "Category"))
      fireEvent.submit(dialog.querySelector("form") as HTMLFormElement)

      expect(
        await within(dialog).findByText("Category is required")
      ).toBeVisible()
      expect(mocked.createItem).not.toHaveBeenCalled()
    })

    it("creates a new category from the typed name", async () => {
      const user = activeUser
      renderCreate()
      const dialog = await openCreate(user)
      await user.type(within(dialog).getByLabelText("Item Name"), "Beanie")
      await user.type(field(dialog, "Category"), "Hats")
      await user.click(
        await screen.findByRole("option", { name: 'Create "Hats"' })
      )
      await chooseColours(user, dialog, ["Black"])
      await submit(user, dialog)

      await closed()
      expect(mocked.createItem).toHaveBeenCalledWith({
        name: "Beanie",
        categoryId: NEW_CATEGORY,
        season: "spring",
        colours: ["Black"],
        newCategoryName: "Hats",
      })
    })

    it("shows a root error and keeps the form when creating fails", async () => {
      const user = activeUser
      mocked.createItem.mockRejectedValue(new Error("db down"))
      renderCreate()
      const dialog = await openCreate(user)
      await fillValid(user, dialog)
      await submit(user, dialog)

      expect(
        await within(dialog).findByText(
          "Couldn't save the item. Please try again."
        )
      ).toBeVisible()
      expect(within(dialog).getByLabelText("Item Name")).toHaveValue(
        "Red Shirt"
      )
      expect(field(dialog, "Category")).toHaveValue("Tops")
      expect(
        within(dialog).getByRole("button", { name: "Create" })
      ).toBeEnabled()
      expect(mocked.uploadPreparedImage).not.toHaveBeenCalled()
      expect(router.refresh).not.toHaveBeenCalled()
      expect(screen.getByRole("dialog")).toBeVisible()
    })

    it("disables the button and keeps the dialog open while saving", async () => {
      const user = activeUser
      const pending = deferred<{ id: string; name: string }>()
      mocked.createItem.mockReturnValue(pending.promise)
      renderCreate()
      const dialog = await openCreate(user)
      await fillValid(user, dialog)
      await submit(user, dialog)

      await waitFor(() =>
        expect(
          within(dialog).getByRole("button", { name: "Create" })
        ).toBeDisabled()
      )
      await user.keyboard("{Escape}")
      expect(screen.getByRole("dialog")).toBeVisible()

      await act(async () => pending.resolve({ id: "new-1", name: "Red Shirt" }))
      await closed()
    })

    it("empties the form when the dialog is closed and reopened", async () => {
      const user = activeUser
      renderCreate()
      let dialog = await openCreate(user)
      await fillValid(user, dialog)
      await user.keyboard("{Escape}")
      await closed()

      dialog = await openCreate(user)
      expect(within(dialog).getByLabelText("Item Name")).toHaveValue("")
      expect(field(dialog, "Category")).toHaveValue("")
      expect(field(dialog, "Colours")).toHaveTextContent("Select colours")
    })

    it("removes an image error with Reset", async () => {
      const user = activeUser
      mocked.prepareImage.mockRejectedValue(new Error("not an image"))
      renderCreate()
      const dialog = await openCreate(user)
      await pickImage(user, dialog)
      await within(dialog).findByText("not an image")
      await user.click(within(dialog).getByRole("button", { name: "Reset" }))
      expect(within(dialog).queryByText("not an image")).toBeNull()
    })

    it("restores the defaults with Reset", async () => {
      const user = activeUser
      renderCreate()
      const dialog = await openCreate(user)
      await fillValid(user, dialog)
      await chooseSeason(user, dialog, "Winter")
      await pickImage(user, dialog)
      await screen.findByAltText("Selected image preview")

      await user.click(within(dialog).getByRole("button", { name: "Reset" }))

      expect(within(dialog).getByLabelText("Item Name")).toHaveValue("")
      expect(field(dialog, "Category")).toHaveValue("")
      expect(field(dialog, "Season")).toHaveTextContent("Spring")
      expect(field(dialog, "Colours")).toHaveTextContent("Select colours")
      expect(screen.queryByAltText("Selected image preview")).toBeNull()
      expect(fileInput(dialog).value).toBe("")
      expect(mocked.createItem).not.toHaveBeenCalled()
    })
  })

  describe("picking an image", () => {
    it("prepares the file, shows a preview and uploads it after creating", async () => {
      const user = activeUser
      const file = imageFile()
      mocked.createItem.mockResolvedValue({ id: "new-1", name: "Red Shirt" })
      renderCreate()
      const dialog = await openCreate(user)
      await fillValid(user, dialog)
      await pickImage(user, dialog, file)

      const preview = await screen.findByAltText("Selected image preview")
      expect(mocked.prepareImage).toHaveBeenCalledWith(file)
      expect(createObjectURL.mock.calls[0][0]).toBe(prepared.thumb)
      expect(preview).toHaveAttribute("src", "blob:preview-1")
      expect(
        within(dialog).getByRole("button", { name: "Remove" })
      ).toBeVisible()

      await submit(user, dialog)
      await closed()
      expect(mocked.createItem).toHaveBeenCalledTimes(1)
      expect(mocked.uploadPreparedImage).toHaveBeenCalledWith(
        "new-1",
        prepared,
        undefined
      )
      expect(mocked.createItem.mock.invocationCallOrder[0]).toBeLessThan(
        mocked.uploadPreparedImage.mock.invocationCallOrder[0]
      )
      expect(router.refresh).toHaveBeenCalledTimes(1)
    })

    it("shows a preparing message and blocks submit until it finishes", async () => {
      const user = activeUser
      const pending = deferred<typeof prepared>()
      mocked.prepareImage.mockReturnValue(pending.promise)
      renderCreate()
      const dialog = await openCreate(user)
      await pickImage(user, dialog)

      expect(await within(dialog).findByText("Preparing image…")).toBeVisible()
      expect(
        within(dialog).getByRole("button", { name: "Create" })
      ).toBeDisabled()
      expect(screen.queryByAltText("Selected image preview")).toBeNull()

      await act(async () => pending.resolve(prepared))
      await screen.findByAltText("Selected image preview")
      expect(within(dialog).queryByText("Preparing image…")).toBeNull()
      expect(
        within(dialog).getByRole("button", { name: "Create" })
      ).toBeEnabled()
    })

    it("clears the image and its preview URL with Remove", async () => {
      const user = activeUser
      renderCreate()
      const dialog = await openCreate(user)
      await pickImage(user, dialog)
      await screen.findByAltText("Selected image preview")

      await user.click(within(dialog).getByRole("button", { name: "Remove" }))

      expect(screen.queryByAltText("Selected image preview")).toBeNull()
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview-1")
      expect(fileInput(dialog).value).toBe("")
    })

    it("revokes the previous preview when a new file replaces it", async () => {
      const user = activeUser
      renderCreate()
      const dialog = await openCreate(user)
      await pickImage(user, dialog, imageFile("a.png"))
      await waitFor(() =>
        expect(screen.getByAltText("Selected image preview")).toHaveAttribute(
          "src",
          "blob:preview-1"
        )
      )
      await pickImage(user, dialog, imageFile("b.png"))
      await waitFor(() =>
        expect(screen.getByAltText("Selected image preview")).toHaveAttribute(
          "src",
          "blob:preview-2"
        )
      )
      expect(revokeObjectURL).toHaveBeenCalledTimes(1)
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview-1")
    })

    it("clears the image when the file selection is emptied", async () => {
      const user = activeUser
      renderCreate()
      const dialog = await openCreate(user)
      await pickImage(user, dialog)
      await screen.findByAltText("Selected image preview")

      await user.upload(fileInput(dialog), [])

      await waitFor(() =>
        expect(screen.queryByAltText("Selected image preview")).toBeNull()
      )
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview-1")
      expect(mocked.prepareImage).toHaveBeenCalledTimes(1)
      expect(within(dialog).queryByText("Preparing image…")).toBeNull()
    })

    it("drops the previous preview when a later pick fails", async () => {
      const user = activeUser
      mocked.prepareImage
        .mockResolvedValueOnce(prepared)
        .mockRejectedValueOnce(new Error("second failed"))
      renderCreate()
      const dialog = await openCreate(user)
      await pickImage(user, dialog, imageFile("a.png"))
      await screen.findByAltText("Selected image preview")
      await pickImage(user, dialog, imageFile("b.png"))

      expect(await within(dialog).findByText("second failed")).toBeVisible()
      expect(screen.queryByAltText("Selected image preview")).toBeNull()
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview-1")
    })

    it("keeps showing the preparing state when an older pick finishes first", async () => {
      const user = activeUser
      const older = deferred<typeof prepared>()
      const newer = deferred<typeof prepared>()
      mocked.prepareImage
        .mockReturnValueOnce(older.promise)
        .mockReturnValueOnce(newer.promise)
      renderCreate()
      const dialog = await openCreate(user)
      await pickImage(user, dialog, imageFile("older.png"))
      await pickImage(user, dialog, imageFile("newer.png"))
      await act(async () => older.resolve(prepared))

      expect(within(dialog).getByText("Preparing image…")).toBeVisible()
      expect(
        within(dialog).getByRole("button", { name: "Create" })
      ).toBeDisabled()

      await act(async () => newer.resolve(prepared))
      await screen.findByAltText("Selected image preview")
      expect(within(dialog).queryByText("Preparing image…")).toBeNull()
    })

    it("shows the error message when the image cannot be prepared", async () => {
      const user = activeUser
      mocked.prepareImage.mockRejectedValue(new Error("That file is too large"))
      renderCreate()
      const dialog = await openCreate(user)
      await pickImage(user, dialog)

      expect(
        await within(dialog).findByText("That file is too large")
      ).toBeVisible()
      expect(screen.queryByAltText("Selected image preview")).toBeNull()
      expect(fileInput(dialog).value).toBe("")
      expect(within(dialog).queryByText("Preparing image…")).toBeNull()
      expect(
        within(dialog).getByRole("button", { name: "Create" })
      ).toBeEnabled()
    })

    it("falls back to a generic message for non-Error failures", async () => {
      const user = activeUser
      mocked.prepareImage.mockRejectedValue("boom")
      renderCreate()
      const dialog = await openCreate(user)
      await pickImage(user, dialog)
      expect(
        await within(dialog).findByText("Couldn't read that image.")
      ).toBeVisible()
    })

    it("marks the image field invalid while there is an error", async () => {
      const user = activeUser
      mocked.prepareImage.mockRejectedValue(new Error("bad"))
      renderCreate()
      const dialog = await openCreate(user)
      const group = fileInput(dialog).closest("[data-slot=field]")
      expect(group).toHaveAttribute("data-invalid", "false")
      await pickImage(user, dialog)
      await within(dialog).findByText("bad")
      expect(group).toHaveAttribute("data-invalid", "true")
    })

    it("clears a previous error when another file is picked", async () => {
      const user = activeUser
      mocked.prepareImage.mockRejectedValueOnce(new Error("bad file"))
      renderCreate()
      const dialog = await openCreate(user)
      await pickImage(user, dialog, imageFile("a.png"))
      await within(dialog).findByText("bad file")
      await pickImage(user, dialog, imageFile("b.png"))
      await screen.findByAltText("Selected image preview")
      expect(within(dialog).queryByText("bad file")).toBeNull()
    })

    it("ignores a slow preparation that was superseded by a newer pick", async () => {
      const user = activeUser
      const slow = deferred<typeof prepared>()
      const fast = {
        ...prepared,
        thumb: new Blob(["fast"], { type: "image/jpeg" }),
      }
      mocked.prepareImage
        .mockReturnValueOnce(slow.promise)
        .mockResolvedValueOnce(fast)
      renderCreate()
      const dialog = await openCreate(user)
      await pickImage(user, dialog, imageFile("slow.png"))
      await pickImage(user, dialog, imageFile("fast.png"))
      await screen.findByAltText("Selected image preview")
      expect(createObjectURL).toHaveBeenCalledTimes(1)
      expect(createObjectURL.mock.calls[0][0]).toBe(fast.thumb)

      await act(async () => slow.resolve(prepared))
      expect(createObjectURL).toHaveBeenCalledTimes(1)
      expect(screen.getByAltText("Selected image preview")).toHaveAttribute(
        "src",
        "blob:preview-1"
      )
    })

    it("ignores a slow failure that was superseded by a newer pick", async () => {
      const user = activeUser
      const slow = deferred<typeof prepared>()
      mocked.prepareImage
        .mockReturnValueOnce(slow.promise)
        .mockResolvedValueOnce(prepared)
      renderCreate()
      const dialog = await openCreate(user)
      await pickImage(user, dialog, imageFile("slow.png"))
      await pickImage(user, dialog, imageFile("fast.png"))
      await screen.findByAltText("Selected image preview")

      await act(async () => slow.reject(new Error("late failure")))
      expect(within(dialog).queryByText("late failure")).toBeNull()
      expect(screen.getByAltText("Selected image preview")).toBeVisible()
    })

    it("ignores a preparation that finishes after the image was removed", async () => {
      const user = activeUser
      const slow = deferred<typeof prepared>()
      mocked.prepareImage.mockReturnValue(slow.promise)
      renderCreate()
      const dialog = await openCreate(user)
      await pickImage(user, dialog)
      await within(dialog).findByText("Preparing image…")

      await user.click(within(dialog).getByRole("button", { name: "Reset" }))
      expect(within(dialog).queryByText("Preparing image…")).toBeNull()

      await act(async () => slow.resolve(prepared))
      expect(screen.queryByAltText("Selected image preview")).toBeNull()
      expect(createObjectURL).not.toHaveBeenCalled()
    })

    it("revokes the preview URL when unmounted", async () => {
      const user = activeUser
      const { unmount } = renderCreate()
      const dialog = await openCreate(user)
      await pickImage(user, dialog)
      await screen.findByAltText("Selected image preview")
      expect(revokeObjectURL).not.toHaveBeenCalled()
      unmount()
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview-1")
    })

    it("does not revoke anything on unmount when no image was picked", () => {
      const { unmount } = renderCreate()
      unmount()
      expect(revokeObjectURL).not.toHaveBeenCalled()
    })
  })

  describe("when the image upload fails", () => {
    it("keeps the saved item, explains and offers retry or skip", async () => {
      const user = activeUser
      const dialog = await toSavedState(user)

      expect(
        within(dialog).getByText(
          "“Red Shirt” was saved, but its image didn’t upload."
        )
      ).toBeVisible()
      expect(
        within(dialog).getByText(
          "The image didn't upload. Check your connection and try again."
        )
      ).toBeVisible()
      expect(within(dialog).getByAltText("Image to upload")).toHaveAttribute(
        "src",
        "blob:preview-1"
      )
      expect(
        within(dialog).getByRole("button", { name: "Skip image" })
      ).toBeEnabled()
      expect(
        within(dialog).getByRole("button", { name: "Retry upload" })
      ).toBeEnabled()
      expect(within(dialog).queryByLabelText("Item Name")).toBeNull()
      expect(
        within(dialog).queryByRole("button", { name: "Create" })
      ).toBeNull()
      expect(within(dialog).queryByRole("button", { name: "Reset" })).toBeNull()
      expect(router.refresh).toHaveBeenCalledTimes(1)
      expect(screen.getByRole("dialog")).toBeVisible()
    })

    it("retries the upload for the saved item without creating it again", async () => {
      const user = activeUser
      const dialog = await toSavedState(user)
      await user.click(
        within(dialog).getByRole("button", { name: "Retry upload" })
      )

      await closed()
      expect(mocked.createItem).toHaveBeenCalledTimes(1)
      expect(mocked.uploadPreparedImage).toHaveBeenCalledTimes(2)
      expect(mocked.uploadPreparedImage).toHaveBeenLastCalledWith(
        "new-1",
        prepared,
        undefined
      )
      expect(router.refresh).toHaveBeenCalledTimes(2)
    })

    it("disables both buttons and blocks closing while retrying", async () => {
      const user = activeUser
      const dialog = await toSavedState(user)
      const pending = deferred()
      mocked.uploadPreparedImage.mockReturnValue(pending.promise as never)
      await user.click(
        within(dialog).getByRole("button", { name: "Retry upload" })
      )

      expect(
        await within(dialog).findByRole("button", { name: "Uploading…" })
      ).toBeDisabled()
      expect(
        within(dialog).getByRole("button", { name: "Skip image" })
      ).toBeDisabled()
      await user.keyboard("{Escape}")
      expect(screen.getByRole("dialog")).toBeVisible()

      await act(async () => pending.resolve())
      await closed()
    })

    it("clears the error while retrying and shows it again if the retry fails", async () => {
      const user = activeUser
      const dialog = await toSavedState(user)
      const pending = deferred()
      mocked.uploadPreparedImage.mockReturnValue(pending.promise as never)
      await user.click(
        within(dialog).getByRole("button", { name: "Retry upload" })
      )
      await within(dialog).findByRole("button", { name: "Uploading…" })
      expect(within(dialog).queryByText(/Check your connection/)).toBeNull()

      await act(async () => pending.reject(new Error("still down")))
      expect(
        await within(dialog).findByText(/Check your connection/)
      ).toBeVisible()
      expect(
        within(dialog).getByRole("button", { name: "Retry upload" })
      ).toBeEnabled()
      expect(screen.getByRole("dialog")).toBeVisible()
    })

    it("opens on a clean form after Skip image", async () => {
      const user = activeUser
      const dialog = await toSavedState(user)
      await user.click(
        within(dialog).getByRole("button", { name: "Skip image" })
      )
      await closed()

      const reopened = await openCreate(user)
      expect(within(reopened).getByLabelText("Item Name")).toHaveValue("")
      expect(
        within(reopened).queryByText(/was saved, but its image didn’t upload/)
      ).toBeNull()
    })

    it("opens on a clean form after a successful retry", async () => {
      const user = activeUser
      const dialog = await toSavedState(user)
      await user.click(
        within(dialog).getByRole("button", { name: "Retry upload" })
      )
      await closed()

      const reopened = await openCreate(user)
      expect(within(reopened).getByLabelText("Item Name")).toHaveValue("")
      expect(
        within(reopened).queryByText(/was saved, but its image didn’t upload/)
      ).toBeNull()
    })

    it("finishes without the image when Skip image is pressed", async () => {
      const user = activeUser
      const dialog = await toSavedState(user)
      await user.click(
        within(dialog).getByRole("button", { name: "Skip image" })
      )

      await closed()
      expect(mocked.uploadPreparedImage).toHaveBeenCalledTimes(1)
      expect(router.refresh).toHaveBeenCalledTimes(2)
    })

    it("refreshes and resets when the dialog is dismissed", async () => {
      const user = activeUser
      await toSavedState(user)
      await user.keyboard("{Escape}")
      await closed()
      expect(router.refresh).toHaveBeenCalledTimes(2)

      const dialog = await openCreate(user)
      expect(within(dialog).getByLabelText("Item Name")).toHaveValue("")
      expect(
        within(dialog).queryByText(/was saved, but its image didn’t upload/)
      ).toBeNull()
      expect(screen.queryByAltText("Selected image preview")).toBeNull()
    })

    it("does not refresh again on dismiss when nothing was saved", async () => {
      const user = activeUser
      renderCreate()
      await openCreate(user)
      await user.keyboard("{Escape}")
      await closed()
      expect(router.refresh).not.toHaveBeenCalled()
    })
  })

  describe("edit mode", () => {
    it("prefills the form from the existing item", async () => {
      const user = activeUser
      renderEdit()
      const dialog = await openDialog(user, /^Edit Item$/)
      expect(
        within(dialog).getByText("Edit Item", {
          selector: "[data-slot=card-title]",
        })
      ).toBeVisible()
      expect(within(dialog).getByLabelText("Item Name")).toHaveValue("Blue Tee")
      expect(field(dialog, "Category")).toHaveValue("Tops")
      expect(field(dialog, "Season")).toHaveTextContent("Summer")
      expect(field(dialog, "Colours")).toHaveTextContent("Blue, White")
      expect(
        within(dialog).getByRole("button", { name: "Update" })
      ).toBeEnabled()
      expect(
        within(dialog).queryByRole("button", { name: "Create" })
      ).toBeNull()
    })

    it("falls back to defaults for an item with missing fields", async () => {
      const user = activeUser
      renderEdit({
        season: null,
        categoryId: null,
        category: null,
        colours: null,
        thumbUrl: null,
        imageId: null,
      })
      const dialog = await openEdit(user)
      expect(field(dialog, "Category")).toHaveValue("")
      expect(field(dialog, "Season")).toHaveTextContent("Spring")
      expect(field(dialog, "Colours")).toHaveTextContent("Select colours")
    })

    it("requires a category for an item that has none", async () => {
      const user = activeUser
      renderEdit({ categoryId: null, category: null })
      const dialog = await openEdit(user)
      await submit(user, dialog, "Update")
      expect(
        await within(dialog).findByText("Category is required")
      ).toBeVisible()
      expect(mocked.updateItem).not.toHaveBeenCalled()
    })

    it("updates the item and closes without touching images", async () => {
      const user = activeUser
      renderEdit()
      const dialog = await openEdit(user)
      const name = within(dialog).getByLabelText("Item Name")
      await user.clear(name)
      await user.type(name, "Navy Tee")
      await chooseSeason(user, dialog, "Winter")
      await submit(user, dialog, "Update")

      await closed()
      expect(mocked.updateItem).toHaveBeenCalledWith("item-1", {
        name: "Navy Tee",
        categoryId: "cat-1",
        season: "winter",
        colours: ["Blue", "White"],
        newCategoryName: "",
      })
      expect(mocked.createItem).not.toHaveBeenCalled()
      expect(mocked.deleteItemImage).not.toHaveBeenCalled()
      expect(mocked.uploadPreparedImage).not.toHaveBeenCalled()
      expect(router.refresh).toHaveBeenCalledTimes(1)
    })

    it("validates before updating", async () => {
      const user = activeUser
      renderEdit()
      const dialog = await openEdit(user)
      await user.clear(within(dialog).getByLabelText("Item Name"))
      fireEvent.submit(dialog.querySelector("form") as HTMLFormElement)
      expect(await within(dialog).findByText("Name is required")).toBeVisible()
      expect(mocked.updateItem).not.toHaveBeenCalled()
    })

    it("shows a root error and stays open when updating fails", async () => {
      const user = activeUser
      mocked.updateItem.mockRejectedValue(new Error("nope"))
      renderEdit()
      const dialog = await openEdit(user)
      await submit(user, dialog, "Update")

      expect(
        await within(dialog).findByText(
          "Couldn't save your changes. Please try again."
        )
      ).toBeVisible()
      expect(mocked.deleteItemImage).not.toHaveBeenCalled()
      expect(mocked.uploadPreparedImage).not.toHaveBeenCalled()
      expect(router.refresh).not.toHaveBeenCalled()
      expect(screen.getByRole("dialog")).toBeVisible()
    })

    it("brings back the image after Reset when its removal was pending", async () => {
      const user = activeUser
      renderEdit()
      const dialog = await openEdit(user)
      await user.click(
        within(dialog).getByRole("button", { name: "Remove image" })
      )
      await user.click(within(dialog).getByRole("button", { name: "Reset" }))

      expect(
        within(dialog).getByRole("button", { name: "Remove image" })
      ).toBeVisible()
      expect(within(dialog).getByAltText("Blue Tee").className).not.toContain(
        "opacity-40"
      )
      await submit(user, dialog, "Update")
      await closed()
      expect(mocked.deleteItemImage).not.toHaveBeenCalled()
    })

    it("restores the saved values with Reset", async () => {
      const user = activeUser
      renderEdit()
      const dialog = await openEdit(user)
      const name = within(dialog).getByLabelText("Item Name")
      await user.clear(name)
      await user.type(name, "Something else")
      await chooseSeason(user, dialog, "Autumn")
      await user.click(within(dialog).getByRole("button", { name: "Reset" }))
      expect(name).toHaveValue("Blue Tee")
      expect(field(dialog, "Season")).toHaveTextContent("Summer")
    })

    it("discards edits when the dialog is closed and reopened", async () => {
      const user = activeUser
      renderEdit()
      let dialog = await openEdit(user)
      await user.type(within(dialog).getByLabelText("Item Name"), " extra")
      await user.keyboard("{Escape}")
      await closed()
      dialog = await openEdit(user)
      expect(within(dialog).getByLabelText("Item Name")).toHaveValue("Blue Tee")
    })

    it("shows no image section for an item without an image", async () => {
      const user = activeUser
      renderEdit({ thumbUrl: null, imageId: null })
      const dialog = await openEdit(user)
      expect(
        within(dialog).queryByRole("button", { name: "Remove image" })
      ).toBeNull()
      expect(within(dialog).queryByAltText("Blue Tee")).toBeNull()
      expect(within(dialog).getByText("Image (optional)")).toBeVisible()
    })

    it("uploads a first image for an item that has none, without a replace id", async () => {
      const user = activeUser
      renderEdit({ thumbUrl: null, imageId: null })
      const dialog = await openEdit(user)
      await pickImage(user, dialog)
      await screen.findByAltText("Selected image preview")
      await submit(user, dialog, "Update")
      await closed()
      expect(mocked.uploadPreparedImage).toHaveBeenCalledWith(
        "item-1",
        prepared,
        undefined
      )
      expect(mocked.deleteItemImage).not.toHaveBeenCalled()
    })

    it("shows the current image with a Remove image button", async () => {
      const user = activeUser
      renderEdit()
      const dialog = await openEdit(user)
      const img = within(dialog).getByAltText("Blue Tee")
      expect(img).toHaveAttribute("src", "https://s3.example/thumb.jpg")
      expect(img.className).not.toContain("opacity-40")
      expect(
        within(dialog).getByRole("button", { name: "Remove image" })
      ).toBeVisible()
      expect(within(dialog).getByText("Replace image")).toBeVisible()
      expect(within(dialog).queryByText("Image (optional)")).toBeNull()
    })
  })

  describe("removing the existing image", () => {
    async function pressRemove(user: User, dialog: HTMLElement) {
      await user.click(
        within(dialog).getByRole("button", { name: "Remove image" })
      )
    }

    it("dims the image, explains, and hides the replace input", async () => {
      const user = activeUser
      renderEdit()
      const dialog = await openEdit(user)
      await pressRemove(user, dialog)

      expect(within(dialog).getByAltText("Blue Tee").className).toContain(
        "opacity-40"
      )
      expect(
        within(dialog).getByText("The image will be removed when you save.")
      ).toBeVisible()
      expect(within(dialog).getByRole("button", { name: "Undo" })).toBeVisible()
      expect(within(dialog).queryByText("Replace image")).toBeNull()
      expect(
        within(dialog).queryByLabelText(/image/i, { selector: "input" })
      ).toBeNull()
    })

    it("restores everything with Undo", async () => {
      const user = activeUser
      renderEdit()
      const dialog = await openEdit(user)
      await pressRemove(user, dialog)
      await user.click(within(dialog).getByRole("button", { name: "Undo" }))

      expect(within(dialog).getByAltText("Blue Tee").className).not.toContain(
        "opacity-40"
      )
      expect(within(dialog).queryByText(/will be removed/)).toBeNull()
      expect(
        within(dialog).getByRole("button", { name: "Remove image" })
      ).toBeVisible()
      expect(within(dialog).getByText("Replace image")).toBeVisible()
    })

    it("saves, then deletes the old image", async () => {
      const user = activeUser
      renderEdit()
      const dialog = await openEdit(user)
      await pressRemove(user, dialog)
      await submit(user, dialog, "Update")

      await closed()
      expect(mocked.updateItem).toHaveBeenCalledTimes(1)
      expect(mocked.deleteItemImage).toHaveBeenCalledWith("img-1")
      expect(mocked.updateItem.mock.invocationCallOrder[0]).toBeLessThan(
        mocked.deleteItemImage.mock.invocationCallOrder[0]
      )
      expect(mocked.uploadPreparedImage).not.toHaveBeenCalled()
      expect(router.refresh).toHaveBeenCalledTimes(1)
    })

    it("does not delete anything when removal was undone", async () => {
      const user = activeUser
      renderEdit()
      const dialog = await openEdit(user)
      await pressRemove(user, dialog)
      await user.click(within(dialog).getByRole("button", { name: "Undo" }))
      await submit(user, dialog, "Update")
      await closed()
      expect(mocked.deleteItemImage).not.toHaveBeenCalled()
    })

    it("does not try to delete when the item has a thumbnail but no image id", async () => {
      const user = activeUser
      renderEdit({ imageId: null })
      const dialog = await openEdit(user)
      await pressRemove(user, dialog)
      await submit(user, dialog, "Update")
      await closed()
      expect(mocked.deleteItemImage).not.toHaveBeenCalled()
    })

    it("reports a failed delete, keeps the dialog open and refreshes", async () => {
      const user = activeUser
      mocked.deleteItemImage.mockRejectedValue(new Error("s3 down"))
      renderEdit()
      const dialog = await openEdit(user)
      await pressRemove(user, dialog)
      await submit(user, dialog, "Update")

      expect(
        await within(dialog).findByText(
          "Your changes were saved, but the image couldn't be removed. Press Submit to try again."
        )
      ).toBeVisible()
      expect(mocked.updateItem).toHaveBeenCalledTimes(1)
      expect(router.refresh).toHaveBeenCalledTimes(1)
      expect(mocked.uploadPreparedImage).not.toHaveBeenCalled()
      expect(screen.getByRole("dialog")).toBeVisible()
      expect(
        within(dialog).getByRole("button", { name: "Update" })
      ).toBeEnabled()
    })

    it("does not delete the old image when a replacement finished preparing after Remove was pressed", async () => {
      const user = activeUser
      const pending = deferred<typeof prepared>()
      mocked.prepareImage.mockReturnValue(pending.promise)
      renderEdit()
      const dialog = await openEdit(user)
      await pickImage(user, dialog, imageFile(), /replace image/i)
      await within(dialog).findByText("Preparing image…")
      await pressRemove(user, dialog)
      await act(async () => pending.resolve(prepared))
      await submit(user, dialog, "Update")

      await closed()
      expect(mocked.deleteItemImage).not.toHaveBeenCalled()
      expect(mocked.uploadPreparedImage).toHaveBeenCalledWith(
        "item-1",
        prepared,
        "img-1"
      )
    })
  })

  describe("a failed preparation while the image is being removed", () => {
    it("keeps the error until the removal is undone", async () => {
      const user = activeUser
      const pending = deferred<typeof prepared>()
      mocked.prepareImage.mockReturnValue(pending.promise)
      renderEdit()
      const dialog = await openEdit(user)
      await pickImage(user, dialog, imageFile(), /replace image/i)
      await within(dialog).findByText("Preparing image…")
      await user.click(
        within(dialog).getByRole("button", { name: "Remove image" })
      )
      await act(async () => pending.reject(new Error("unreadable")))
      expect(within(dialog).queryByText("unreadable")).toBeNull()

      await user.click(within(dialog).getByRole("button", { name: "Undo" }))
      expect(await within(dialog).findByText("unreadable")).toBeVisible()
      expect(screen.queryByAltText("Selected image preview")).toBeNull()
    })
  })

  describe("replacing the existing image", () => {
    it("shows the replacement, dims the old image and swaps the buttons", async () => {
      const user = activeUser
      renderEdit()
      const dialog = await openEdit(user)
      await pickImage(user, dialog, imageFile(), /replace image/i)
      await screen.findByAltText("Selected image preview")

      expect(within(dialog).getByAltText("Blue Tee").className).toContain(
        "opacity-40"
      )
      expect(
        within(dialog).getByText("This image will be replaced when you save.")
      ).toBeVisible()
      expect(
        within(dialog).queryByRole("button", { name: "Remove image" })
      ).toBeNull()
      expect(
        within(dialog).getByRole("button", { name: "Keep current image" })
      ).toBeVisible()
      expect(
        within(dialog).queryByRole("button", { name: "Remove" })
      ).toBeNull()
    })

    it("goes back to the current image with Keep current image", async () => {
      const user = activeUser
      renderEdit()
      const dialog = await openEdit(user)
      await pickImage(user, dialog, imageFile(), /replace image/i)
      await screen.findByAltText("Selected image preview")
      await user.click(
        within(dialog).getByRole("button", { name: "Keep current image" })
      )

      expect(screen.queryByAltText("Selected image preview")).toBeNull()
      expect(within(dialog).getByAltText("Blue Tee").className).not.toContain(
        "opacity-40"
      )
      expect(
        within(dialog).getByRole("button", { name: "Remove image" })
      ).toBeVisible()
      expect(within(dialog).queryByText(/will be replaced/)).toBeNull()
    })

    it("updates, then uploads with the old image id and never deletes", async () => {
      const user = activeUser
      renderEdit()
      const dialog = await openEdit(user)
      await pickImage(user, dialog, imageFile(), /replace image/i)
      await screen.findByAltText("Selected image preview")
      await submit(user, dialog, "Update")

      await closed()
      expect(mocked.updateItem).toHaveBeenCalledTimes(1)
      expect(mocked.uploadPreparedImage).toHaveBeenCalledWith(
        "item-1",
        prepared,
        "img-1"
      )
      expect(mocked.deleteItemImage).not.toHaveBeenCalled()
      expect(mocked.updateItem.mock.invocationCallOrder[0]).toBeLessThan(
        mocked.uploadPreparedImage.mock.invocationCallOrder[0]
      )
    })

    it("uses the edited name in the saved-but-not-uploaded message", async () => {
      const user = activeUser
      mocked.uploadPreparedImage.mockRejectedValueOnce(new Error("network"))
      renderEdit()
      const dialog = await openEdit(user)
      const name = within(dialog).getByLabelText("Item Name")
      await user.clear(name)
      await user.type(name, "Navy Tee")
      await pickImage(user, dialog, imageFile(), /replace image/i)
      await screen.findByAltText("Selected image preview")
      await submit(user, dialog, "Update")

      expect(
        await within(dialog).findByText(
          "“Navy Tee” was saved, but its image didn’t upload."
        )
      ).toBeVisible()
      await user.click(
        within(dialog).getByRole("button", { name: "Retry upload" })
      )
      await closed()
      expect(mocked.uploadPreparedImage).toHaveBeenLastCalledWith(
        "item-1",
        prepared,
        "img-1"
      )
    })
  })
})
