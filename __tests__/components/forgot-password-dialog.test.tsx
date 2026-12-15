import {
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { toast } from "@/components/ui/toast"
import { ForgotPasswordDialog } from "@/components/forgot-password-dialog"

const mockRequestPasswordReset = jest.fn()

jest.mock("@/lib/auth-client", () => ({
  authClient: {
    requestPasswordReset: (...args: unknown[]) =>
      mockRequestPasswordReset(...args),
  },
}))

const SUCCESS_DESCRIPTION =
  "If an account with that email exists, we've sent you a link to reset your password."
const FAILURE_DESCRIPTION =
  "An error occurred while sending the password reset email. Please try again."

let add: jest.SpyInstance

const trigger = () => screen.getByRole("button", { name: "Forgot password?" })
const openDialog = () => userEvent.click(trigger())
const dialog = () => screen.getByRole("dialog")
const email = () => screen.getByLabelText("Email")
const send = () => screen.getByRole("button", { name: /^Send|^Sending/ })
const closeButton = () => screen.getByRole("button", { name: "Close" })

async function sendTo(address: string) {
  await userEvent.type(email(), address)
  await userEvent.click(send())
}

beforeEach(() => {
  add = jest.spyOn(toast, "add").mockReturnValue("toast-id")
  mockRequestPasswordReset.mockReset().mockResolvedValue({ error: null })
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe("ForgotPasswordDialog", () => {
  describe("closed", () => {
    it("shows only the trigger", () => {
      render(<ForgotPasswordDialog />)
      expect(trigger()).toBeVisible()
      expect(screen.queryByRole("dialog")).toBeNull()
    })

    it("has a trigger that cannot submit a surrounding form", () => {
      render(<ForgotPasswordDialog />)
      expect(trigger()).toHaveAttribute("type", "button")
    })
  })

  describe("open", () => {
    it("opens when the trigger is clicked", async () => {
      render(<ForgotPasswordDialog />)
      await openDialog()
      expect(dialog()).toBeVisible()
      expect(screen.getByText("Forgot Password")).toBeVisible()
    })

    it("explains what will happen", async () => {
      render(<ForgotPasswordDialog />)
      await openDialog()
      expect(
        screen.getByText(
          "If your account is registered with us, we will send a password reset link to your email."
        )
      ).toBeVisible()
    })

    it("shows an empty email field that suits phones and password managers", async () => {
      render(<ForgotPasswordDialog />)
      await openDialog()
      expect(email()).toHaveValue("")
      expect(email()).toHaveAttribute("type", "email")
      expect(email()).toHaveAttribute("autocomplete", "email")
      expect(email()).toHaveAttribute("placeholder", "m@example.com")
      expect(email()).toHaveAttribute("aria-invalid", "false")
    })

    it("shows an enabled send button and no errors", async () => {
      render(<ForgotPasswordDialog />)
      await openDialog()
      expect(send()).toHaveTextContent("Send Reset Link")
      expect(send()).toBeEnabled()
      expect(screen.queryByRole("alert")).toBeNull()
    })

    it("turns off the browser's own validation so our messages show", async () => {
      render(<ForgotPasswordDialog />)
      await openDialog()
      expect(document.getElementById("forgot-password-form")).toHaveAttribute(
        "novalidate"
      )
    })
  })

  describe("validation", () => {
    it("rejects an empty email", async () => {
      render(<ForgotPasswordDialog />)
      await openDialog()
      await userEvent.click(send())
      expect(await screen.findByRole("alert")).toBeVisible()
      expect(email()).toHaveAttribute("aria-invalid", "true")
      expect(mockRequestPasswordReset).not.toHaveBeenCalled()
      expect(add).not.toHaveBeenCalled()
    })

    it("rejects something that is not an email address", async () => {
      render(<ForgotPasswordDialog />)
      await openDialog()
      await sendTo("not-an-email")
      expect(await screen.findByRole("alert")).toHaveTextContent(/email/i)
      expect(email()).toHaveAttribute("aria-invalid", "true")
      expect(mockRequestPasswordReset).not.toHaveBeenCalled()
    })

    it("keeps the dialog open and the text in place after a rejection", async () => {
      render(<ForgotPasswordDialog />)
      await openDialog()
      await sendTo("not-an-email")
      await screen.findByRole("alert")
      expect(dialog()).toBeVisible()
      expect(email()).toHaveValue("not-an-email")
    })

    it("clears the error once the address is corrected", async () => {
      render(<ForgotPasswordDialog />)
      await openDialog()
      await sendTo("not-an-email")
      await screen.findByRole("alert")
      await userEvent.clear(email())
      await userEvent.type(email(), "sam@example.com")
      await waitFor(() => expect(screen.queryByRole("alert")).toBeNull())
      expect(email()).toHaveAttribute("aria-invalid", "false")
    })
  })

  describe("requesting a reset", () => {
    it("asks Better Auth to email a link that comes back to the reset page", async () => {
      render(<ForgotPasswordDialog />)
      await openDialog()
      await sendTo("sam@example.com")
      await waitFor(() =>
        expect(mockRequestPasswordReset).toHaveBeenCalledTimes(1)
      )
      expect(mockRequestPasswordReset).toHaveBeenCalledWith({
        email: "sam@example.com",
        redirectTo: "/reset-password",
      })
    })

    it("tells the user to check their email without revealing whether the account exists", async () => {
      render(<ForgotPasswordDialog />)
      await openDialog()
      await sendTo("sam@example.com")
      await waitFor(() => expect(add).toHaveBeenCalledTimes(1))
      expect(add).toHaveBeenCalledWith({
        title: "Password reset requested!",
        description: SUCCESS_DESCRIPTION,
        type: "success",
      })
    })

    it("closes the dialog after a successful request", async () => {
      render(<ForgotPasswordDialog />)
      await openDialog()
      await sendTo("sam@example.com")
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
      expect(trigger()).toBeVisible()
    })

    it("starts with an empty field the next time it is opened", async () => {
      render(<ForgotPasswordDialog />)
      await openDialog()
      await sendTo("sam@example.com")
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
      await openDialog()
      expect(email()).toHaveValue("")
    })

    it("shows the service's message when the request is refused", async () => {
      mockRequestPasswordReset.mockResolvedValue({
        error: { message: "Too many requests. Please try again later." },
      })
      render(<ForgotPasswordDialog />)
      await openDialog()
      await sendTo("sam@example.com")
      await waitFor(() => expect(add).toHaveBeenCalledTimes(1))
      expect(add).toHaveBeenCalledWith({
        title: "Too many requests. Please try again later.",
        description: FAILURE_DESCRIPTION,
        type: "error",
      })
    })

    it("falls back to a generic title when the refusal has no message", async () => {
      mockRequestPasswordReset.mockResolvedValue({ error: {} })
      render(<ForgotPasswordDialog />)
      await openDialog()
      await sendTo("sam@example.com")
      await waitFor(() => expect(add).toHaveBeenCalledTimes(1))
      expect(add).toHaveBeenCalledWith({
        title: "Password reset error!",
        description: FAILURE_DESCRIPTION,
        type: "error",
      })
    })

    it("reports a network failure the same way", async () => {
      mockRequestPasswordReset.mockRejectedValue(new Error("network down"))
      render(<ForgotPasswordDialog />)
      await openDialog()
      await sendTo("sam@example.com")
      await waitFor(() => expect(add).toHaveBeenCalledTimes(1))
      expect(add).toHaveBeenCalledWith({
        title: "Password reset error!",
        description: FAILURE_DESCRIPTION,
        type: "error",
      })
    })

    it("stays open with the address kept after a failure so the user can retry", async () => {
      mockRequestPasswordReset.mockResolvedValue({ error: { message: "nope" } })
      render(<ForgotPasswordDialog />)
      await openDialog()
      await sendTo("sam@example.com")
      await waitFor(() => expect(add).toHaveBeenCalled())
      await waitFor(() => expect(send()).toBeEnabled())
      expect(dialog()).toBeVisible()
      expect(email()).toHaveValue("sam@example.com")
    })

    it("can be retried after a failure", async () => {
      mockRequestPasswordReset
        .mockResolvedValueOnce({ error: { message: "nope" } })
        .mockResolvedValueOnce({ error: null })
      render(<ForgotPasswordDialog />)
      await openDialog()
      await sendTo("sam@example.com")
      await waitFor(() => expect(send()).toBeEnabled())
      await userEvent.click(send())
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
      expect(mockRequestPasswordReset).toHaveBeenCalledTimes(2)
    })

    it("disables the button and says so while the request is in flight", async () => {
      let finish!: (result: { error: null }) => void
      mockRequestPasswordReset.mockReturnValue(
        new Promise((resolve) => {
          finish = resolve
        })
      )
      render(<ForgotPasswordDialog />)
      await openDialog()
      await sendTo("sam@example.com")
      const busy = await screen.findByRole("button", { name: "Sending..." })
      expect(busy).toBeDisabled()
      expect(dialog()).toBeVisible()
      finish({ error: null })
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    })
  })

  describe("browser behaviour", () => {
    function submitForm() {
      const form = document.getElementById("forgot-password-form")!
      const submit = createEvent.submit(form)
      fireEvent(form, submit)
      return submit
    }

    it("stops the browser submitting the form itself for a valid address", async () => {
      render(<ForgotPasswordDialog />)
      await openDialog()
      await userEvent.type(email(), "sam@example.com")
      expect(submitForm().defaultPrevented).toBe(true)
      await waitFor(() => expect(mockRequestPasswordReset).toHaveBeenCalled())
    })

    it.each([
      ["an invalid address", "not-an-email"],
      ["no address", ""],
    ])(
      "stops the browser submitting the form itself for %s",
      async (_label, address) => {
        render(<ForgotPasswordDialog />)
        await openDialog()
        if (address) await userEvent.type(email(), address)
        expect(submitForm().defaultPrevented).toBe(true)
        expect(await screen.findByRole("alert")).toBeVisible()
      }
    )
  })

  describe("closing", () => {
    it("closes with the Escape key", async () => {
      render(<ForgotPasswordDialog />)
      await openDialog()
      await userEvent.keyboard("{Escape}")
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    })

    it("closes with the close button", async () => {
      render(<ForgotPasswordDialog />)
      await openDialog()
      await userEvent.click(closeButton())
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    })

    it("forgets half-typed text and old errors when dismissed", async () => {
      render(<ForgotPasswordDialog />)
      await openDialog()
      await sendTo("not-an-email")
      await screen.findByRole("alert")
      await userEvent.keyboard("{Escape}")
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
      await openDialog()
      expect(email()).toHaveValue("")
      expect(email()).toHaveAttribute("aria-invalid", "false")
      expect(screen.queryByRole("alert")).toBeNull()
    })

    it("sends nothing when dismissed", async () => {
      render(<ForgotPasswordDialog />)
      await openDialog()
      await userEvent.type(email(), "sam@example.com")
      await userEvent.keyboard("{Escape}")
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
      expect(mockRequestPasswordReset).not.toHaveBeenCalled()
    })
  })

  describe("inside the login form", () => {
    const outerSubmit = jest.fn((event: React.FormEvent) =>
      event.preventDefault()
    )

    function InsideLoginForm() {
      return (
        <form onSubmit={outerSubmit}>
          <label htmlFor="email">Login email</label>
          <input id="email" type="email" />
          <ForgotPasswordDialog />
        </form>
      )
    }

    it("opening the dialog does not submit the login form", async () => {
      render(<InsideLoginForm />)
      await openDialog()
      expect(dialog()).toBeVisible()
      expect(outerSubmit).not.toHaveBeenCalled()
    })

    it("sending the reset request does not submit the login form", async () => {
      render(<InsideLoginForm />)
      await openDialog()
      await sendTo("sam@example.com")
      await waitFor(() => expect(mockRequestPasswordReset).toHaveBeenCalled())
      expect(outerSubmit).not.toHaveBeenCalled()
    })

    it("a rejected address does not submit the login form either", async () => {
      render(<InsideLoginForm />)
      await openDialog()
      await sendTo("not-an-email")
      await screen.findByRole("alert")
      expect(outerSubmit).not.toHaveBeenCalled()
    })

    it("does not clash with the login form's own email field", async () => {
      render(<InsideLoginForm />)
      await openDialog()
      expect(document.querySelectorAll("#email")).toHaveLength(1)
      expect(email()).toHaveAttribute("id", "forgot-password-email")
      await userEvent.click(screen.getByText("Email", { selector: "label" }))
      expect(email()).toHaveFocus()
    })
  })
})
