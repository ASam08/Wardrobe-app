import { act, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { DeleteItemButton } from "@/components/delete-item-button"
import { deleteItem } from "@/lib/actions"
import { router } from "@/__tests__/helpers/mocks"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)
jest.mock("@/lib/actions", () => ({ deleteItem: jest.fn() }))

const mockedDelete = jest.mocked(deleteItem)

function deferred() {
  let resolve!: () => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function renderButton() {
  return render(<DeleteItemButton itemId="item-1" itemName="Blue Tee" />)
}

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Delete" }))
  return screen.findByRole("alertdialog")
}

async function closed() {
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
}

describe("DeleteItemButton", () => {
  beforeEach(() => {
    mockedDelete.mockReset().mockResolvedValue(undefined as never)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it("renders only the trigger until it is pressed", () => {
    renderButton()
    expect(screen.getByRole("button", { name: "Delete" })).toBeVisible()
    expect(screen.queryByRole("alertdialog")).toBeNull()
    expect(mockedDelete).not.toHaveBeenCalled()
  })

  it("asks for confirmation naming the item", async () => {
    const user = userEvent.setup()
    renderButton()
    const dialog = await openDialog(user)

    expect(
      within(dialog).getByRole("heading", { name: "Delete “Blue Tee”?" })
    ).toBeVisible()
    expect(
      within(dialog).getByText(
        "This permanently removes the item and its image. It can’t be undone."
      )
    ).toBeVisible()
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeEnabled()
    const confirm = within(dialog).getByRole("button", { name: "Delete" })
    expect(confirm).toBeEnabled()
    expect(confirm.className).toContain("text-destructive")
    expect(within(dialog).queryByText(/Couldn.t delete/)).toBeNull()
    expect(mockedDelete).not.toHaveBeenCalled()
  })

  it("closes with Cancel without deleting", async () => {
    const user = userEvent.setup()
    renderButton()
    const dialog = await openDialog(user)
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }))

    await closed()
    expect(mockedDelete).not.toHaveBeenCalled()
    expect(router.refresh).not.toHaveBeenCalled()
  })

  it("closes with Escape without deleting", async () => {
    const user = userEvent.setup()
    renderButton()
    await openDialog(user)
    await user.keyboard("{Escape}")

    await closed()
    expect(mockedDelete).not.toHaveBeenCalled()
  })

  it("deletes the item, closes and refreshes on confirm", async () => {
    const user = userEvent.setup()
    renderButton()
    const dialog = await openDialog(user)
    await user.click(within(dialog).getByRole("button", { name: "Delete" }))

    await closed()
    expect(mockedDelete).toHaveBeenCalledTimes(1)
    expect(mockedDelete).toHaveBeenCalledWith("item-1")
    expect(router.refresh).toHaveBeenCalledTimes(1)
  })

  it("can be opened again after a successful delete", async () => {
    const user = userEvent.setup()
    renderButton()
    const dialog = await openDialog(user)
    await user.click(within(dialog).getByRole("button", { name: "Delete" }))
    await closed()

    const again = await openDialog(user)
    expect(within(again).getByRole("button", { name: "Delete" })).toBeEnabled()
    expect(within(again).getByRole("button", { name: "Cancel" })).toBeEnabled()
  })

  describe("while deleting", () => {
    it("shows progress, disables both buttons and ignores dismissal", async () => {
      const user = userEvent.setup()
      const pending = deferred()
      mockedDelete.mockReturnValue(pending.promise as never)
      renderButton()
      const dialog = await openDialog(user)
      await user.click(within(dialog).getByRole("button", { name: "Delete" }))

      const busy = await within(dialog).findByRole("button", {
        name: "Deleting…",
      })
      expect(busy).toBeDisabled()
      expect(
        within(dialog).getByRole("button", { name: "Cancel" })
      ).toBeDisabled()

      await user.keyboard("{Escape}")
      expect(screen.getByRole("alertdialog")).toBeVisible()
      expect(router.refresh).not.toHaveBeenCalled()

      await act(async () => pending.resolve())
      await closed()
      expect(router.refresh).toHaveBeenCalledTimes(1)
    })

    it("does not delete twice when pressed repeatedly", async () => {
      const user = userEvent.setup()
      const pending = deferred()
      mockedDelete.mockReturnValue(pending.promise as never)
      renderButton()
      const dialog = await openDialog(user)
      await user.click(within(dialog).getByRole("button", { name: "Delete" }))
      await within(dialog).findByRole("button", { name: "Deleting…" })
      await user.click(
        within(dialog).getByRole("button", { name: "Deleting…" })
      )

      expect(mockedDelete).toHaveBeenCalledTimes(1)
      await act(async () => pending.resolve())
      await closed()
    })
  })

  describe("when deleting fails", () => {
    it("shows an error and keeps the dialog open and usable", async () => {
      const user = userEvent.setup()
      mockedDelete.mockRejectedValue(new Error("db down"))
      renderButton()
      const dialog = await openDialog(user)
      await user.click(within(dialog).getByRole("button", { name: "Delete" }))

      expect(
        await within(dialog).findByText(
          "Couldn't delete the item. Please try again."
        )
      ).toBeVisible()
      expect(screen.getByRole("alertdialog")).toBeVisible()
      expect(
        within(dialog).getByRole("button", { name: "Delete" })
      ).toBeEnabled()
      expect(
        within(dialog).getByRole("button", { name: "Cancel" })
      ).toBeEnabled()
      expect(router.refresh).not.toHaveBeenCalled()
    })

    it("clears the error while retrying and closes when the retry succeeds", async () => {
      const user = userEvent.setup()
      mockedDelete.mockRejectedValueOnce(new Error("blip"))
      const retry = deferred()
      mockedDelete.mockReturnValueOnce(retry.promise as never)
      renderButton()
      const dialog = await openDialog(user)
      await user.click(within(dialog).getByRole("button", { name: "Delete" }))
      await within(dialog).findByText(/Couldn't delete/)

      await user.click(within(dialog).getByRole("button", { name: "Delete" }))
      await within(dialog).findByRole("button", { name: "Deleting…" })
      expect(within(dialog).queryByText(/Couldn't delete/)).toBeNull()

      await act(async () => retry.resolve())
      await closed()
      expect(mockedDelete).toHaveBeenCalledTimes(2)
      expect(router.refresh).toHaveBeenCalledTimes(1)
    })

    it("forgets the error when the dialog is cancelled and reopened", async () => {
      const user = userEvent.setup()
      mockedDelete.mockRejectedValue(new Error("db down"))
      renderButton()
      let dialog = await openDialog(user)
      await user.click(within(dialog).getByRole("button", { name: "Delete" }))
      await within(dialog).findByText(/Couldn't delete/)
      await user.click(within(dialog).getByRole("button", { name: "Cancel" }))
      await closed()

      dialog = await openDialog(user)
      expect(within(dialog).queryByText(/Couldn't delete/)).toBeNull()
    })

    it("forgets the error when the dialog is dismissed with Escape", async () => {
      const user = userEvent.setup()
      mockedDelete.mockRejectedValue(new Error("db down"))
      renderButton()
      let dialog = await openDialog(user)
      await user.click(within(dialog).getByRole("button", { name: "Delete" }))
      await within(dialog).findByText(/Couldn't delete/)
      await user.keyboard("{Escape}")
      await closed()

      dialog = await openDialog(user)
      expect(within(dialog).queryByText(/Couldn't delete/)).toBeNull()
    })
  })
})
