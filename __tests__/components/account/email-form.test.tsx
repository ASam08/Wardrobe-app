import type { ComponentProps } from "react"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { toast } from "@/components/ui/toast"
import { EmailForm } from "@/components/account/email-form"
import { verifyUserPassword } from "@/lib/data"
import { authClientMock, router } from "@/__tests__/helpers/mocks"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)
jest.mock("@/lib/auth-client", () =>
  require("@/__tests__/helpers/mocks").authClientModule()
)
jest.mock("@/lib/data", () => ({ verifyUserPassword: jest.fn() }))

type User = ComponentProps<typeof EmailForm>["user"]

const user: User = {
  id: "user-1",
  name: "Sam",
  email: "sam@example.com",
  emailVerified: true,
  image: null,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-02"),
}

const NEW_EMAIL = "new@example.com"

let add: jest.SpyInstance

const verifyMock = jest.mocked(verifyUserPassword)

const emailInput = () => screen.getByLabelText("Email")
const save = () => screen.getByRole("button", { name: "Save Changes" })
const cancel = () => screen.getByRole("button", { name: "Cancel" })
const dialog = () => screen.queryByRole("dialog")
const passwordInput = () => screen.getByLabelText("Current Password")
const verify = () => screen.getByRole("button", { name: "Verify" })
const dialogCancel = () =>
  screen.getByRole("button", { name: "Cancel", hidden: false })

async function changeEmailTo(to: string) {
  await userEvent.clear(emailInput())
  if (to) await userEvent.type(emailInput(), to)
}

async function openDialog(to = NEW_EMAIL) {
  await changeEmailTo(to)
  await userEvent.click(save())
  return screen.findByRole("dialog")
}

async function submitPassword(password = "hunter2") {
  await userEvent.type(passwordInput(), password)
  await userEvent.click(verify())
}

beforeEach(() => {
  add = jest.spyOn(toast, "add").mockReturnValue("toast-id")
  verifyMock.mockReset().mockResolvedValue(true)
  authClientMock.changeEmail.mockReset().mockResolvedValue({ error: null })
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe("EmailForm", () => {
  describe("initial state", () => {
    it("shows the user's email in a labelled email field", () => {
      render(<EmailForm user={user} />)
      expect(emailInput()).toHaveValue("sam@example.com")
      expect(emailInput()).toHaveAttribute("type", "email")
      expect(emailInput()).toHaveAttribute("autocomplete", "email")
    })

    it("disables Save Changes and Cancel until something changes", () => {
      render(<EmailForm user={user} />)
      expect(save()).toBeDisabled()
      expect(cancel()).toBeDisabled()
    })

    it("does not show the password dialog", () => {
      render(<EmailForm user={user} />)
      expect(dialog()).not.toBeInTheDocument()
    })
  })

  describe("editing", () => {
    it("enables Save Changes and Cancel once the email changes", async () => {
      render(<EmailForm user={user} />)
      await changeEmailTo(NEW_EMAIL)
      expect(save()).toBeEnabled()
      expect(cancel()).toBeEnabled()
    })

    it("restores the original email when Cancel is clicked", async () => {
      render(<EmailForm user={user} />)
      await changeEmailTo(NEW_EMAIL)
      await userEvent.click(cancel())
      expect(emailInput()).toHaveValue("sam@example.com")
      expect(save()).toBeDisabled()
      expect(dialog()).not.toBeInTheDocument()
    })

    it("takes the new email when the user prop changes", () => {
      const { rerender } = render(<EmailForm user={user} />)
      rerender(<EmailForm user={{ ...user, email: "other@example.com" }} />)
      expect(emailInput()).toHaveValue("other@example.com")
      expect(save()).toBeDisabled()
    })
  })

  describe("validation", () => {
    it("rejects an empty email", async () => {
      render(<EmailForm user={user} />)
      await changeEmailTo("")
      await userEvent.click(save())
      expect(await screen.findByText("Invalid email address")).toBeVisible()
      expect(emailInput()).toHaveAttribute("aria-invalid", "true")
      expect(dialog()).not.toBeInTheDocument()
    })

    it("rejects an address that is not an email", async () => {
      render(<EmailForm user={user} />)
      await changeEmailTo("not-an-email")
      fireEvent.submit(emailInput().closest("form") as HTMLFormElement)
      expect(await screen.findByText("Invalid email address")).toBeVisible()
      expect(dialog()).not.toBeInTheDocument()
    })

    it("does nothing when submitted with the unchanged email", async () => {
      render(<EmailForm user={user} />)
      fireEvent.submit(emailInput().closest("form") as HTMLFormElement)
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      expect(dialog()).not.toBeInTheDocument()
      expect(verifyMock).not.toHaveBeenCalled()
      expect(authClientMock.changeEmail).not.toHaveBeenCalled()
    })
  })

  describe("password dialog", () => {
    it("opens when a new email is saved", async () => {
      render(<EmailForm user={user} />)
      const open = await openDialog()
      expect(open).toBeVisible()
      expect(screen.getByText("Verify Password")).toBeVisible()
      expect(
        screen.getByText(
          "Please enter your current password to confirm it's you."
        )
      ).toBeVisible()
    })

    it("has an empty, masked password field", async () => {
      render(<EmailForm user={user} />)
      await openDialog()
      expect(passwordInput()).toHaveValue("")
      expect(passwordInput()).toHaveAttribute("type", "password")
      expect(passwordInput()).toHaveAttribute(
        "autocomplete",
        "current-password"
      )
    })

    it("does not change anything just by opening", async () => {
      render(<EmailForm user={user} />)
      await openDialog()
      expect(verifyMock).not.toHaveBeenCalled()
      expect(authClientMock.changeEmail).not.toHaveBeenCalled()
    })

    it("asks for a password before verifying", async () => {
      render(<EmailForm user={user} />)
      await openDialog()
      await userEvent.click(verify())
      expect(await screen.findByText("Enter your password")).toBeVisible()
      expect(verifyMock).not.toHaveBeenCalled()
      expect(dialog()).toBeInTheDocument()
    })

    it("closes without changing anything when Cancel is clicked", async () => {
      render(<EmailForm user={user} />)
      await openDialog()
      await userEvent.click(dialogCancel())
      await waitFor(() => expect(dialog()).not.toBeInTheDocument())
      expect(verifyMock).not.toHaveBeenCalled()
      expect(authClientMock.changeEmail).not.toHaveBeenCalled()
    })

    it("closes when Escape is pressed", async () => {
      render(<EmailForm user={user} />)
      await openDialog()
      await userEvent.keyboard("{Escape}")
      await waitFor(() => expect(dialog()).not.toBeInTheDocument())
      expect(authClientMock.changeEmail).not.toHaveBeenCalled()
    })

    it("keeps the typed email in the form after closing", async () => {
      render(<EmailForm user={user} />)
      await openDialog()
      await userEvent.click(dialogCancel())
      await waitFor(() => expect(dialog()).not.toBeInTheDocument())
      expect(emailInput()).toHaveValue(NEW_EMAIL)
      expect(save()).toBeEnabled()
    })

    it("forgets the password that was typed once it closes", async () => {
      render(<EmailForm user={user} />)
      await openDialog()
      await userEvent.type(passwordInput(), "secret")
      await userEvent.click(dialogCancel())
      await waitFor(() => expect(dialog()).not.toBeInTheDocument())
      await userEvent.click(save())
      await screen.findByRole("dialog")
      expect(passwordInput()).toHaveValue("")
    })

    it("forgets a validation error once it closes", async () => {
      render(<EmailForm user={user} />)
      await openDialog()
      await userEvent.click(verify())
      await screen.findByText("Enter your password")
      await userEvent.click(dialogCancel())
      await waitFor(() => expect(dialog()).not.toBeInTheDocument())
      await userEvent.click(save())
      await screen.findByRole("dialog")
      expect(screen.queryByText("Enter your password")).not.toBeInTheDocument()
    })
  })

  describe("verifying the password", () => {
    it("checks the password the user typed", async () => {
      render(<EmailForm user={user} />)
      await openDialog()
      await submitPassword("hunter2")
      await waitFor(() => expect(verifyMock).toHaveBeenCalledWith("hunter2"))
      expect(verifyMock).toHaveBeenCalledTimes(1)
    })

    it("shows an error and stays open when the password is wrong", async () => {
      verifyMock.mockResolvedValue(false)
      render(<EmailForm user={user} />)
      await openDialog()
      await submitPassword("wrong")
      expect(await screen.findByText("Incorrect password")).toBeVisible()
      expect(passwordInput()).toHaveAttribute("aria-invalid", "true")
      expect(dialog()).toBeInTheDocument()
      expect(authClientMock.changeEmail).not.toHaveBeenCalled()
      expect(add).not.toHaveBeenCalled()
      expect(router.refresh).not.toHaveBeenCalled()
    })

    it("lets the user try again after a wrong password", async () => {
      verifyMock.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
      render(<EmailForm user={user} />)
      await openDialog()
      await submitPassword("wrong")
      await screen.findByText("Incorrect password")
      await userEvent.clear(passwordInput())
      await userEvent.type(passwordInput(), "right")
      await userEvent.click(verify())
      await waitFor(() =>
        expect(authClientMock.changeEmail).toHaveBeenCalledTimes(1)
      )
      expect(verifyMock).toHaveBeenNthCalledWith(2, "right")
    })
  })

  describe("changing the email", () => {
    it("asks the auth client to change to the new email", async () => {
      render(<EmailForm user={user} />)
      await openDialog()
      await submitPassword()
      await waitFor(() =>
        expect(authClientMock.changeEmail).toHaveBeenCalledWith({
          newEmail: NEW_EMAIL,
          callbackURL: "/dashboard",
        })
      )
      expect(authClientMock.changeEmail).toHaveBeenCalledTimes(1)
    })

    it("confirms, closes the dialog and refreshes the page on success", async () => {
      render(<EmailForm user={user} />)
      await openDialog()
      await submitPassword()
      await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1))
      expect(add).toHaveBeenCalledTimes(1)
      expect(add).toHaveBeenCalledWith({
        title: "Email updated.",
        type: "success",
      })
      await waitFor(() => expect(dialog()).not.toBeInTheDocument())
    })

    it("shows the auth error, closes and does not refresh when it fails", async () => {
      authClientMock.changeEmail.mockResolvedValue({
        error: { message: "Email already in use" },
      })
      render(<EmailForm user={user} />)
      await openDialog()
      await submitPassword()
      await waitFor(() =>
        expect(add).toHaveBeenCalledWith({
          title: "Email already in use",
          type: "error",
        })
      )
      await waitFor(() => expect(dialog()).not.toBeInTheDocument())
      expect(router.refresh).not.toHaveBeenCalled()
    })

    it("shows a fallback message when the request throws", async () => {
      authClientMock.changeEmail.mockRejectedValue(new Error("offline"))
      render(<EmailForm user={user} />)
      await openDialog()
      await submitPassword()
      await waitFor(() =>
        expect(add).toHaveBeenCalledWith({
          title: "Failed to update email.",
          type: "error",
        })
      )
      await waitFor(() => expect(dialog()).not.toBeInTheDocument())
      expect(router.refresh).not.toHaveBeenCalled()
    })

    it("uses the email from the moment it was saved", async () => {
      render(<EmailForm user={user} />)
      await openDialog("first@example.com")
      await userEvent.click(dialogCancel())
      await waitFor(() => expect(dialog()).not.toBeInTheDocument())
      await changeEmailTo("second@example.com")
      await userEvent.click(save())
      await screen.findByRole("dialog")
      await submitPassword()
      await waitFor(() =>
        expect(authClientMock.changeEmail).toHaveBeenCalledWith(
          expect.objectContaining({ newEmail: "second@example.com" })
        )
      )
    })
  })

  describe("while the password is being checked", () => {
    let finish: (verified: boolean) => void

    beforeEach(() => {
      verifyMock.mockReturnValue(
        new Promise<boolean>((resolve) => (finish = resolve))
      )
    })

    it("disables Verify and Cancel", async () => {
      render(<EmailForm user={user} />)
      await openDialog()
      await submitPassword()
      await waitFor(() => expect(verify()).toBeDisabled())
      expect(dialogCancel()).toBeDisabled()
      finish(false)
      await screen.findByText("Incorrect password")
    })

    it("ignores Escape so the check can finish", async () => {
      render(<EmailForm user={user} />)
      await openDialog()
      await submitPassword()
      await waitFor(() => expect(verify()).toBeDisabled())
      await userEvent.keyboard("{Escape}")
      expect(dialog()).toBeInTheDocument()
      finish(false)
      await screen.findByText("Incorrect password")
      expect(dialog()).toBeInTheDocument()
    })

    it("enables the buttons again afterwards", async () => {
      render(<EmailForm user={user} />)
      await openDialog()
      await submitPassword()
      await waitFor(() => expect(verify()).toBeDisabled())
      finish(false)
      await screen.findByText("Incorrect password")
      await waitFor(() => expect(verify()).toBeEnabled())
      expect(dialogCancel()).toBeEnabled()
    })
  })
})
