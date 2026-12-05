import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { toast } from "@/components/ui/toast"
import { PasswordForm } from "@/components/account/password-form"
import { authClientMock } from "@/__tests__/helpers/mocks"

jest.mock("@/lib/auth-client", () =>
  require("@/__tests__/helpers/mocks").authClientModule()
)

const VALID = "Passw0rd!"

let add: jest.SpyInstance

const current = () => screen.getByLabelText("Current Password")
const next = () => screen.getByLabelText(/^New Password/, { selector: "input" })
const confirm = () => screen.getByLabelText("Confirm New Password")
const revoke = () => screen.getByRole("checkbox", { name: /sign out of all/i })
const save = () => screen.getByRole("button", { name: "Save Changes" })
const cancel = () => screen.getByRole("button", { name: "Cancel" })

async function fill({
  currentPassword = "oldpass1!",
  newPassword = VALID,
  confirmPassword = newPassword,
}: {
  currentPassword?: string
  newPassword?: string
  confirmPassword?: string
} = {}) {
  if (currentPassword) await userEvent.type(current(), currentPassword)
  if (newPassword) await userEvent.type(next(), newPassword)
  if (confirmPassword) await userEvent.type(confirm(), confirmPassword)
}

beforeEach(() => {
  add = jest.spyOn(toast, "add").mockReturnValue("toast-id")
  authClientMock.changePassword.mockReset().mockResolvedValue({ error: null })
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe("PasswordForm", () => {
  describe("initial state", () => {
    it("shows three empty, masked password fields", () => {
      render(<PasswordForm />)
      for (const input of [current(), next(), confirm()]) {
        expect(input).toHaveValue("")
        expect(input).toHaveAttribute("type", "password")
        expect(input).toHaveAttribute("aria-invalid", "false")
      }
    })

    it("uses the right autocomplete hints", () => {
      render(<PasswordForm />)
      expect(current()).toHaveAttribute("autocomplete", "current-password")
      expect(next()).toHaveAttribute("autocomplete", "new-password")
      expect(confirm()).toHaveAttribute("autocomplete", "new-password")
    })

    it("signs out other devices by default", () => {
      render(<PasswordForm />)
      expect(revoke()).toBeChecked()
    })

    it("disables Save Changes and Cancel until something changes", () => {
      render(<PasswordForm />)
      expect(save()).toBeDisabled()
      expect(cancel()).toBeDisabled()
    })

    it("offers the password requirements next to the new password", () => {
      render(<PasswordForm />)
      expect(
        screen.getAllByLabelText("Password requirements").length
      ).toBeGreaterThan(0)
    })
  })

  describe("editing", () => {
    it("enables the buttons once a field is typed in", async () => {
      render(<PasswordForm />)
      await userEvent.type(current(), "x")
      expect(save()).toBeEnabled()
      expect(cancel()).toBeEnabled()
    })

    it("enables the buttons when only the checkbox is toggled", async () => {
      render(<PasswordForm />)
      await userEvent.click(revoke())
      expect(revoke()).not.toBeChecked()
      expect(save()).toBeEnabled()
      expect(cancel()).toBeEnabled()
    })

    it("clears every field and re-checks the box when Cancel is clicked", async () => {
      render(<PasswordForm />)
      await fill()
      await userEvent.click(revoke())
      await userEvent.click(cancel())
      expect(current()).toHaveValue("")
      expect(next()).toHaveValue("")
      expect(confirm()).toHaveValue("")
      expect(revoke()).toBeChecked()
      expect(save()).toBeDisabled()
      expect(authClientMock.changePassword).not.toHaveBeenCalled()
    })
  })

  describe("validation", () => {
    it("asks for the current password", async () => {
      render(<PasswordForm />)
      await fill({ currentPassword: "" })
      await userEvent.click(save())
      expect(
        await screen.findByText("Enter your current password")
      ).toBeVisible()
      expect(current()).toHaveAttribute("aria-invalid", "true")
      expect(authClientMock.changePassword).not.toHaveBeenCalled()
    })

    it("lists every rule a weak new password breaks", async () => {
      render(<PasswordForm />)
      await fill({ newPassword: "" })
      await userEvent.click(save())
      expect(await screen.findByText("New password must:")).toBeVisible()
      expect(screen.getByText("Be at least 8 characters long.")).toBeVisible()
      expect(screen.getByText("Contain at least one letter.")).toBeVisible()
      expect(screen.getByText("Contain at least one number.")).toBeVisible()
      expect(
        screen.getByText("Contain at least one special character.")
      ).toBeVisible()
      expect(next()).toHaveAttribute("aria-invalid", "true")
    })

    it("lists only the rules that are actually broken", async () => {
      render(<PasswordForm />)
      await fill({ newPassword: "abcdefgh" })
      await userEvent.click(save())
      expect(await screen.findByText("New password must:")).toBeVisible()
      expect(screen.getByText("Contain at least one number.")).toBeVisible()
      expect(
        screen.getByText("Contain at least one special character.")
      ).toBeVisible()
      expect(
        screen.queryByText("Be at least 8 characters long.")
      ).not.toBeInTheDocument()
      expect(
        screen.queryByText("Contain at least one letter.")
      ).not.toBeInTheDocument()
    })

    it("flags a password that is too short", async () => {
      render(<PasswordForm />)
      await fill({ newPassword: "Ab1!" })
      await userEvent.click(save())
      expect(
        await screen.findByText("Be at least 8 characters long.")
      ).toBeVisible()
      expect(
        screen.queryByText("Contain at least one letter.")
      ).not.toBeInTheDocument()
    })

    it("flags a confirmation that does not match", async () => {
      render(<PasswordForm />)
      await fill({ confirmPassword: "Different1!" })
      await userEvent.click(save())
      expect(await screen.findByText("Passwords do not match")).toBeVisible()
      expect(confirm()).toHaveAttribute("aria-invalid", "true")
      expect(next()).toHaveAttribute("aria-invalid", "false")
      expect(authClientMock.changePassword).not.toHaveBeenCalled()
    })

    it("does not show the rules heading for a valid new password", async () => {
      render(<PasswordForm />)
      await fill({ confirmPassword: "Different1!" })
      await userEvent.click(save())
      await screen.findByText("Passwords do not match")
      expect(screen.queryByText("New password must:")).not.toBeInTheDocument()
    })

    it("sends nothing and shows no toast when the form is invalid", async () => {
      render(<PasswordForm />)
      await userEvent.type(current(), "x")
      await userEvent.click(save())
      await screen.findByText("New password must:")
      expect(authClientMock.changePassword).not.toHaveBeenCalled()
      expect(add).not.toHaveBeenCalled()
    })
  })

  describe("saving", () => {
    it("sends both passwords and signs out other devices by default", async () => {
      render(<PasswordForm />)
      await fill({ currentPassword: "oldpass1!", newPassword: VALID })
      await userEvent.click(save())
      await waitFor(() =>
        expect(authClientMock.changePassword).toHaveBeenCalledWith({
          currentPassword: "oldpass1!",
          newPassword: VALID,
          revokeOtherSessions: true,
        })
      )
      expect(authClientMock.changePassword).toHaveBeenCalledTimes(1)
    })

    it("keeps other devices signed in when the box is unticked", async () => {
      render(<PasswordForm />)
      await fill()
      await userEvent.click(revoke())
      await userEvent.click(save())
      await waitFor(() =>
        expect(authClientMock.changePassword).toHaveBeenCalledWith(
          expect.objectContaining({ revokeOtherSessions: false })
        )
      )
    })

    it("confirms with a toast and clears the form on success", async () => {
      render(<PasswordForm />)
      await fill()
      await userEvent.click(revoke())
      await userEvent.click(save())
      await waitFor(() =>
        expect(add).toHaveBeenCalledWith({
          title: "Password updated.",
          type: "success",
        })
      )
      expect(add).toHaveBeenCalledTimes(1)
      await waitFor(() => expect(current()).toHaveValue(""))
      expect(next()).toHaveValue("")
      expect(confirm()).toHaveValue("")
      expect(revoke()).toBeChecked()
      expect(save()).toBeDisabled()
    })

    it("shows the auth error and keeps the form when the change fails", async () => {
      authClientMock.changePassword.mockResolvedValue({
        error: { message: "Invalid password" },
      })
      render(<PasswordForm />)
      await fill({ currentPassword: "wrongpass1!" })
      await userEvent.click(save())
      await waitFor(() =>
        expect(add).toHaveBeenCalledWith({
          title: "Invalid password",
          type: "error",
        })
      )
      expect(current()).toHaveValue("wrongpass1!")
      expect(next()).toHaveValue(VALID)
      expect(confirm()).toHaveValue(VALID)
      expect(save()).toBeEnabled()
    })

    it("shows a fallback message and keeps the form when the request throws", async () => {
      authClientMock.changePassword.mockRejectedValue(new Error("offline"))
      render(<PasswordForm />)
      await fill()
      await userEvent.click(save())
      await waitFor(() =>
        expect(add).toHaveBeenCalledWith({
          title: "Failed to update password.",
          type: "error",
        })
      )
      expect(next()).toHaveValue(VALID)
    })

    it("disables both buttons while the request is in flight", async () => {
      let finish: (value: { error: null }) => void = () => {}
      authClientMock.changePassword.mockReturnValue(
        new Promise((resolve) => (finish = resolve))
      )
      render(<PasswordForm />)
      await fill()
      await userEvent.click(save())
      await waitFor(() => expect(save()).toBeDisabled())
      expect(cancel()).toBeDisabled()
      finish({ error: null })
      await waitFor(() => expect(add).toHaveBeenCalled())
    })
  })
})
