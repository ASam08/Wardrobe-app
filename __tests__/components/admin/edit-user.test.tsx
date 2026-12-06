import type { ComponentProps } from "react"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { toast } from "@/components/ui/toast"
import { EditUserDialog } from "@/components/admin/edit-user"
import { authClientMock, router } from "@/__tests__/helpers/mocks"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)
jest.mock("@/lib/auth-client", () =>
  require("@/__tests__/helpers/mocks").authClientModule()
)

type User = ComponentProps<typeof EditUserDialog>["chosenUser"]

const chosenUser: User = {
  id: "user-2",
  name: "Alex Target",
  email: "alex@example.com",
  emailVerified: true,
  image: null,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-02"),
}

const { listUsers, updateUser } = authClientMock.admin

let add: jest.SpyInstance
let onOpenChange: jest.Mock

async function renderDialog(
  over: Partial<ComponentProps<typeof EditUserDialog>> = {}
) {
  const result = render(
    <EditUserDialog
      chosenUser={chosenUser}
      open
      onOpenChange={onOpenChange}
      {...over}
    />
  )
  if (over.open !== false) {
    await waitFor(() => expect(nameInput()).toHaveFocus())
  }
  return result
}

const nameInput = () => screen.getByLabelText("Name")
const emailInput = () => screen.getByLabelText("Email")
const save = () => screen.getByRole("button", { name: "Save Changes" })
const cancel = () => screen.getByRole("button", { name: "Cancel" })

async function replace(input: HTMLElement, value: string) {
  await userEvent.clear(input)
  if (value) await userEvent.type(input, value)
}

beforeEach(() => {
  add = jest.spyOn(toast, "add").mockReturnValue("toast-id")
  onOpenChange = jest.fn()
  listUsers.mockReset().mockResolvedValue({ data: { users: [] }, error: null })
  updateUser.mockReset().mockResolvedValue({ data: {}, error: null })
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe("EditUserDialog", () => {
  describe("opening", () => {
    it("renders nothing while closed", async () => {
      await renderDialog({ open: false })
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })

    it("shows the user's details in a titled dialog", async () => {
      await renderDialog()
      const dialog = screen.getByRole("dialog")
      expect(within(dialog).getByText("Edit User")).toBeVisible()
      expect(nameInput()).toHaveValue("Alex Target")
      expect(emailInput()).toHaveValue("alex@example.com")
      expect(emailInput()).toHaveAttribute("type", "email")
      expect(nameInput()).toHaveAttribute("autocomplete", "off")
      expect(emailInput()).toHaveAttribute("autocomplete", "off")
    })

    it("disables Save Changes until something changes", async () => {
      await renderDialog()
      expect(save()).toBeDisabled()
      expect(cancel()).toBeEnabled()
    })

    it("takes new details when the chosen user changes", async () => {
      const { rerender } = await renderDialog()
      rerender(
        <EditUserDialog
          chosenUser={{
            ...chosenUser,
            name: "Alexis",
            email: "alexis@example.com",
          }}
          open
          onOpenChange={onOpenChange}
        />
      )
      expect(nameInput()).toHaveValue("Alexis")
      expect(emailInput()).toHaveValue("alexis@example.com")
      expect(save()).toBeDisabled()
    })
  })

  describe("editing", () => {
    it("enables Save Changes once a field changes", async () => {
      await renderDialog()
      await userEvent.type(nameInput(), "x")
      expect(save()).toBeEnabled()
    })

    it("disables it again when the change is undone", async () => {
      await renderDialog()
      await userEvent.type(nameInput(), "x")
      await userEvent.type(nameInput(), "{Backspace}")
      expect(save()).toBeDisabled()
    })

    it("asks to close when Cancel is clicked", async () => {
      await renderDialog()
      await userEvent.click(cancel())
      expect(onOpenChange).toHaveBeenCalledTimes(1)
      expect(onOpenChange).toHaveBeenCalledWith(false)
      expect(updateUser).not.toHaveBeenCalled()
    })

    it("discards edits when Cancel is clicked", async () => {
      await renderDialog()
      await replace(nameInput(), "Someone Else")
      await replace(emailInput(), "else@example.com")
      await userEvent.click(cancel())
      expect(nameInput()).toHaveValue("Alex Target")
      expect(emailInput()).toHaveValue("alex@example.com")
      expect(save()).toBeDisabled()
    })

    it("asks to close and discards edits when Escape is pressed", async () => {
      await renderDialog()
      await replace(nameInput(), "Someone Else")
      await userEvent.keyboard("{Escape}")
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
      expect(nameInput()).toHaveValue("Alex Target")
    })
  })

  describe("validation", () => {
    it("rejects an empty name", async () => {
      await renderDialog()
      await replace(nameInput(), "")
      await userEvent.click(save())
      expect(await screen.findByText("Name is required")).toBeVisible()
      expect(nameInput()).toHaveAttribute("aria-invalid", "true")
      expect(updateUser).not.toHaveBeenCalled()
      expect(listUsers).not.toHaveBeenCalled()
    })

    it("rejects a name that is only spaces", async () => {
      await renderDialog()
      await replace(nameInput(), "   ")
      await userEvent.click(save())
      expect(await screen.findByText("Name is required")).toBeVisible()
      expect(updateUser).not.toHaveBeenCalled()
    })

    it("rejects an email that is not valid", async () => {
      await renderDialog()
      await replace(emailInput(), "user@localhost")
      await userEvent.click(save())
      expect(await screen.findByText("Invalid email address")).toBeVisible()
      expect(emailInput()).toHaveAttribute("aria-invalid", "true")
      expect(updateUser).not.toHaveBeenCalled()
      expect(listUsers).not.toHaveBeenCalled()
    })

    it("does not flag valid fields", async () => {
      await renderDialog()
      expect(nameInput()).toHaveAttribute("aria-invalid", "false")
      expect(emailInput()).toHaveAttribute("aria-invalid", "false")
    })
  })

  describe("saving without changing the email", () => {
    it("updates the user without looking the email up", async () => {
      await renderDialog()
      await replace(nameInput(), "Alexis Target")
      await userEvent.click(save())
      await waitFor(() =>
        expect(updateUser).toHaveBeenCalledWith({
          userId: "user-2",
          data: { name: "Alexis Target", email: "alex@example.com" },
        })
      )
      expect(updateUser).toHaveBeenCalledTimes(1)
      expect(listUsers).not.toHaveBeenCalled()
    })

    it("sends the name without surrounding spaces", async () => {
      await renderDialog()
      await replace(nameInput(), "  Alexis  ")
      await userEvent.click(save())
      await waitFor(() =>
        expect(updateUser).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ name: "Alexis" }),
          })
        )
      )
    })

    it("confirms, closes the dialog and refreshes on success", async () => {
      await renderDialog()
      await replace(nameInput(), "Alexis")
      await userEvent.click(save())
      await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1))
      expect(add).toHaveBeenCalledTimes(1)
      expect(add).toHaveBeenCalledWith({
        title: "User updated",
        type: "success",
      })
      expect(onOpenChange).toHaveBeenCalledTimes(1)
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })
  })

  describe("saving a new email", () => {
    it("checks whether another account already uses it", async () => {
      await renderDialog()
      await replace(emailInput(), "new@example.com")
      await userEvent.click(save())
      await waitFor(() =>
        expect(listUsers).toHaveBeenCalledWith({
          query: {
            filterField: "email",
            filterValue: "new@example.com",
            filterOperator: "eq",
            limit: 1,
          },
        })
      )
      expect(listUsers).toHaveBeenCalledTimes(1)
    })

    it("updates the user when the email is free", async () => {
      await renderDialog()
      await replace(emailInput(), "new@example.com")
      await userEvent.click(save())
      await waitFor(() =>
        expect(updateUser).toHaveBeenCalledWith({
          userId: "user-2",
          data: { name: "Alex Target", email: "new@example.com" },
        })
      )
      await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1))
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })

    it("trims the email before checking and saving it", async () => {
      await renderDialog()
      await replace(emailInput(), "new@example.com")
      await userEvent.click(save())
      await waitFor(() => expect(listUsers).toHaveBeenCalled())
      expect(listUsers.mock.calls[0][0].query.filterValue).toBe(
        "new@example.com"
      )
    })

    it("refuses an email that belongs to a different user", async () => {
      listUsers.mockResolvedValue({
        data: { users: [{ id: "user-9", email: "taken@example.com" }] },
        error: null,
      })
      await renderDialog()
      await replace(emailInput(), "taken@example.com")
      await userEvent.click(save())
      expect(
        await screen.findByText("An account with this email already exists.")
      ).toBeVisible()
      expect(emailInput()).toHaveAttribute("aria-invalid", "true")
      expect(updateUser).not.toHaveBeenCalled()
      expect(add).not.toHaveBeenCalled()
      expect(router.refresh).not.toHaveBeenCalled()
      expect(onOpenChange).not.toHaveBeenCalled()
    })

    it("allows an email that only matches this same user", async () => {
      listUsers.mockResolvedValue({
        data: { users: [{ id: "user-2", email: "new@example.com" }] },
        error: null,
      })
      await renderDialog()
      await replace(emailInput(), "new@example.com")
      await userEvent.click(save())
      await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    })

    it("carries on to save when the lookup returns no data", async () => {
      listUsers.mockResolvedValue({ data: null, error: { message: "Nope" } })
      await renderDialog()
      await replace(emailInput(), "new@example.com")
      await userEvent.click(save())
      await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    })

    it("carries on to save when the lookup has no user list", async () => {
      listUsers.mockResolvedValue({ data: {}, error: null })
      await renderDialog()
      await replace(emailInput(), "new@example.com")
      await userEvent.click(save())
      await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
    })

    it("stops with a message when the lookup throws", async () => {
      listUsers.mockRejectedValue(new Error("offline"))
      await renderDialog()
      await replace(emailInput(), "new@example.com")
      await userEvent.click(save())
      expect(
        await screen.findByText("Couldn't check that email. Please try again.")
      ).toBeVisible()
      expect(nameInput()).toHaveAttribute("aria-invalid", "false")
      expect(emailInput()).toHaveAttribute("aria-invalid", "false")
      expect(updateUser).not.toHaveBeenCalled()
      expect(onOpenChange).not.toHaveBeenCalled()
      expect(router.refresh).not.toHaveBeenCalled()
    })

    it("clears the lookup message when the user tries again", async () => {
      listUsers.mockRejectedValueOnce(new Error("offline"))
      await renderDialog()
      await replace(emailInput(), "new@example.com")
      await userEvent.click(save())
      await screen.findByText("Couldn't check that email. Please try again.")
      await userEvent.click(save())
      await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1))
      expect(
        screen.queryByText("Couldn't check that email. Please try again.")
      ).not.toBeInTheDocument()
    })

    it("keeps the typed email and lets the user fix it after a clash", async () => {
      listUsers.mockResolvedValueOnce({
        data: { users: [{ id: "user-9" }] },
        error: null,
      })
      await renderDialog()
      await replace(emailInput(), "taken@example.com")
      await userEvent.click(save())
      await screen.findByText("An account with this email already exists.")
      expect(emailInput()).toHaveValue("taken@example.com")
      expect(save()).toBeEnabled()
      await replace(emailInput(), "free@example.com")
      await userEvent.click(save())
      await waitFor(() =>
        expect(updateUser).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ email: "free@example.com" }),
          })
        )
      )
    })
  })

  describe("when saving fails", () => {
    it("shows the error and keeps the dialog open", async () => {
      updateUser.mockResolvedValue({ error: { message: "Not allowed" } })
      await renderDialog()
      await replace(nameInput(), "Alexis")
      await userEvent.click(save())
      await waitFor(() =>
        expect(add).toHaveBeenCalledWith({
          title: "Not allowed",
          type: "error",
        })
      )
      expect(onOpenChange).not.toHaveBeenCalled()
      expect(router.refresh).not.toHaveBeenCalled()
    })

    it("uses a fallback message when the request throws", async () => {
      updateUser.mockRejectedValue(new Error("offline"))
      await renderDialog()
      await replace(nameInput(), "Alexis")
      await userEvent.click(save())
      await waitFor(() =>
        expect(add).toHaveBeenCalledWith({
          title: "Couldn't save changes",
          type: "error",
        })
      )
      expect(onOpenChange).not.toHaveBeenCalled()
      expect(router.refresh).not.toHaveBeenCalled()
    })

    it("keeps what the user typed", async () => {
      updateUser.mockResolvedValue({ error: { message: "Not allowed" } })
      await renderDialog()
      await replace(nameInput(), "Alexis")
      await userEvent.click(save())
      await waitFor(() => expect(add).toHaveBeenCalled())
      expect(nameInput()).toHaveValue("Alexis")
      expect(save()).toBeEnabled()
    })
  })

  describe("while saving", () => {
    let finish: (value: { error: null }) => void

    beforeEach(() => {
      updateUser.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    })

    it("disables both buttons", async () => {
      await renderDialog()
      await replace(nameInput(), "Alexis")
      await userEvent.click(save())
      await waitFor(() => expect(save()).toBeDisabled())
      expect(cancel()).toBeDisabled()
      finish({ error: null })
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    })

    it("ignores Escape so the save can finish", async () => {
      await renderDialog()
      await replace(nameInput(), "Alexis")
      await userEvent.click(save())
      await waitFor(() => expect(save()).toBeDisabled())
      await userEvent.keyboard("{Escape}")
      expect(onOpenChange).not.toHaveBeenCalled()
      expect(nameInput()).toHaveValue("Alexis")
      finish({ error: null })
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledTimes(1))
    })
  })
})
