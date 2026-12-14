import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useSearchParams } from "next/navigation"
import { ResetPasswordForm } from "@/components/reset-password-form"
import { router } from "@/__tests__/helpers/mocks"

const mockRunAuthAction = jest.fn()
const mockResetPassword = jest.fn()

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)

jest.mock("@/lib/auth-client", () => ({
  authClient: {
    resetPassword: (...args: unknown[]) => mockResetPassword(...args),
  },
}))

jest.mock("@/components/run-auth-action", () => ({
  runAuthAction: (...args: unknown[]) => mockRunAuthAction(...args),
}))

const VALID = "Passw0rd!"

const setQuery = (query: string) =>
  jest
    .mocked(useSearchParams)
    .mockReturnValue(new URLSearchParams(query) as never)

const password = () => screen.getByLabelText(/^Password/, { selector: "input" })
const confirm = () => screen.getByLabelText("Confirm Password")
const submit = () => screen.getByRole("button", { name: /^Reset/ })

async function fill({
  newPassword = VALID,
  confirmPassword = newPassword,
}: { newPassword?: string; confirmPassword?: string } = {}) {
  if (newPassword) await userEvent.type(password(), newPassword)
  if (confirmPassword) await userEvent.type(confirm(), confirmPassword)
}

beforeEach(() => {
  setQuery("token=tok123")
  mockRunAuthAction.mockReset().mockResolvedValue(true)
  mockResetPassword.mockReset().mockResolvedValue({ error: null })
})

describe("ResetPasswordForm", () => {
  describe("without a usable link", () => {
    it.each([
      ["no query at all", ""],
      ["an error from Better Auth", "error=INVALID_TOKEN"],
      ["an empty token", "token="],
    ])("shows the expired-link card for %s", (_label, query) => {
      setQuery(query)
      render(<ResetPasswordForm />)
      expect(screen.getByText("Link expired")).toBeVisible()
      expect(
        screen.getByText("This password reset link is invalid or has expired.")
      ).toBeVisible()
    })

    it("offers a way to request a new link", () => {
      setQuery("error=INVALID_TOKEN")
      render(<ResetPasswordForm />)
      expect(
        screen.getByRole("link", { name: "Request a new link" })
      ).toHaveAttribute("href", "/forgot-password")
    })

    it("does not show the form", () => {
      setQuery("error=INVALID_TOKEN")
      render(<ResetPasswordForm />)
      expect(screen.queryByText("Set New Password")).toBeNull()
      expect(screen.queryByLabelText("Confirm Password")).toBeNull()
      expect(screen.queryByRole("button")).toBeNull()
    })
  })

  describe("initial state", () => {
    it("shows the form with a heading", () => {
      render(<ResetPasswordForm />)
      expect(screen.getByText("Set New Password")).toBeVisible()
      expect(screen.queryByText("Link expired")).toBeNull()
    })

    it("shows two empty, masked password fields with working labels", () => {
      render(<ResetPasswordForm />)
      for (const input of [password(), confirm()]) {
        expect(input).toHaveValue("")
        expect(input).toHaveAttribute("type", "password")
        expect(input).toHaveAttribute("aria-invalid", "false")
      }
      expect(password()).not.toBe(confirm())
    })

    it("tells password managers these are new passwords", () => {
      render(<ResetPasswordForm />)
      expect(password()).toHaveAttribute("autocomplete", "new-password")
      expect(confirm()).toHaveAttribute("autocomplete", "new-password")
    })

    it("shows no error messages and an enabled submit button", () => {
      render(<ResetPasswordForm />)
      expect(screen.queryByText("Password must:")).toBeNull()
      expect(screen.queryByText("Passwords do not match")).toBeNull()
      expect(submit()).toHaveTextContent("Reset Password")
      expect(submit()).toBeEnabled()
    })
  })

  describe("validation", () => {
    it("lists every unmet rule for a weak password", async () => {
      render(<ResetPasswordForm />)
      await fill({ newPassword: "abc", confirmPassword: "abc" })
      await userEvent.click(submit())
      expect(await screen.findByText("Password must:")).toBeVisible()
      expect(screen.getByText("Be at least 8 characters long.")).toBeVisible()
      expect(screen.getByText("Contain at least one number.")).toBeVisible()
      expect(
        screen.getByText("Contain at least one special character.")
      ).toBeVisible()
      expect(screen.queryByText("Contain at least one letter.")).toBeNull()
    })

    it("lists all four rules when the password is empty", async () => {
      render(<ResetPasswordForm />)
      await userEvent.click(submit())
      expect(await screen.findByText("Password must:")).toBeVisible()
      for (const rule of [
        "Be at least 8 characters long.",
        "Contain at least one letter.",
        "Contain at least one number.",
        "Contain at least one special character.",
      ]) {
        expect(screen.getByText(rule)).toBeVisible()
      }
    })

    it("marks only the invalid field", async () => {
      render(<ResetPasswordForm />)
      await fill({ newPassword: "abc", confirmPassword: "abc" })
      await userEvent.click(submit())
      await screen.findByText("Password must:")
      expect(password()).toHaveAttribute("aria-invalid", "true")
      expect(confirm()).toHaveAttribute("aria-invalid", "false")
    })

    it("reports a mismatch on the confirmation field only", async () => {
      render(<ResetPasswordForm />)
      await fill({ newPassword: VALID, confirmPassword: "Different1!" })
      await userEvent.click(submit())
      expect(await screen.findByText("Passwords do not match")).toBeVisible()
      expect(confirm()).toHaveAttribute("aria-invalid", "true")
      expect(password()).toHaveAttribute("aria-invalid", "false")
      expect(screen.queryByText("Password must:")).toBeNull()
    })

    it("does not send anything while the form is invalid", async () => {
      render(<ResetPasswordForm />)
      await fill({ newPassword: "abc", confirmPassword: "abc" })
      await userEvent.click(submit())
      await screen.findByText("Password must:")
      expect(mockRunAuthAction).not.toHaveBeenCalled()
      expect(mockResetPassword).not.toHaveBeenCalled()
    })

    it("clears the errors once the fields are corrected", async () => {
      render(<ResetPasswordForm />)
      await fill({ newPassword: "abc", confirmPassword: "xyz" })
      await userEvent.click(submit())
      await screen.findByText("Password must:")
      await userEvent.clear(password())
      await userEvent.clear(confirm())
      await fill()
      await waitFor(() => {
        expect(screen.queryByText("Password must:")).toBeNull()
        expect(screen.queryByText("Passwords do not match")).toBeNull()
      })
      expect(password()).toHaveAttribute("aria-invalid", "false")
      expect(confirm()).toHaveAttribute("aria-invalid", "false")
    })
  })

  describe("submitting", () => {
    it("hands the reset to runAuthAction with the page's messages", async () => {
      render(<ResetPasswordForm />)
      await fill()
      await userEvent.click(submit())
      await waitFor(() => expect(mockRunAuthAction).toHaveBeenCalledTimes(1))
      const [action, ...messages] = mockRunAuthAction.mock.calls[0]
      expect(typeof action).toBe("function")
      expect(messages).toEqual([
        "Password reset successful!",
        "Failed to reset password",
        "Your password has been reset. You can now log in.",
        "The reset link may have expired. Please request a new one.",
      ])
    })

    it("resets the password using the token from the link", async () => {
      setQuery("token=xyz789")
      mockResetPassword.mockResolvedValue({ error: { message: "nope" } })
      render(<ResetPasswordForm />)
      await fill()
      await userEvent.click(submit())
      await waitFor(() => expect(mockRunAuthAction).toHaveBeenCalled())
      const action = mockRunAuthAction.mock.calls[0][0]
      expect(mockResetPassword).not.toHaveBeenCalled()
      await expect(action()).resolves.toEqual({ error: { message: "nope" } })
      expect(mockResetPassword).toHaveBeenCalledTimes(1)
      expect(mockResetPassword).toHaveBeenCalledWith({
        newPassword: VALID,
        token: "xyz789",
      })
    })

    it("sends the password, not the confirmation field", async () => {
      render(<ResetPasswordForm />)
      await fill({ newPassword: "Passw0rd!", confirmPassword: "Passw0rd!" })
      await userEvent.click(submit())
      await waitFor(() => expect(mockRunAuthAction).toHaveBeenCalled())
      await mockRunAuthAction.mock.calls[0][0]()
      expect(mockResetPassword.mock.calls[0][0]).toEqual({
        newPassword: "Passw0rd!",
        token: "tok123",
      })
    })

    it("goes to the login page after a successful reset", async () => {
      render(<ResetPasswordForm />)
      await fill()
      await userEvent.click(submit())
      await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login"))
      expect(router.replace).toHaveBeenCalledTimes(1)
      expect(router.push).not.toHaveBeenCalled()
    })

    it("stays on the form and keeps the input after a failed reset", async () => {
      mockRunAuthAction.mockResolvedValue(false)
      render(<ResetPasswordForm />)
      await fill()
      await userEvent.click(submit())
      await waitFor(() => expect(mockRunAuthAction).toHaveBeenCalled())
      await waitFor(() => expect(submit()).toBeEnabled())
      expect(router.replace).not.toHaveBeenCalled()
      expect(router.push).not.toHaveBeenCalled()
      expect(screen.getByText("Set New Password")).toBeVisible()
      expect(password()).toHaveValue(VALID)
      expect(confirm()).toHaveValue(VALID)
    })

    it("disables the button and says so while the reset is in flight", async () => {
      let finish!: (ok: boolean) => void
      mockRunAuthAction.mockReturnValue(
        new Promise<boolean>((resolve) => {
          finish = resolve
        })
      )
      render(<ResetPasswordForm />)
      await fill()
      await userEvent.click(submit())
      const busy = await screen.findByRole("button", { name: "Resetting..." })
      expect(busy).toBeDisabled()
      expect(router.replace).not.toHaveBeenCalled()
      finish(false)
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "Reset Password" })
        ).toBeEnabled()
      )
    })

    it("allows another attempt after a failure", async () => {
      mockRunAuthAction.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
      render(<ResetPasswordForm />)
      await fill()
      await userEvent.click(submit())
      await waitFor(() => expect(submit()).toBeEnabled())
      await userEvent.click(submit())
      await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login"))
      expect(mockRunAuthAction).toHaveBeenCalledTimes(2)
    })
  })
})
