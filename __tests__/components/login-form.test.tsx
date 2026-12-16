import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useSearchParams } from "next/navigation"
import { toast } from "@/components/ui/toast"
import { LoginForm } from "@/components/login-form"
import { authClientMock, router } from "@/__tests__/helpers/mocks"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)
jest.mock("@/lib/auth-client", () =>
  require("@/__tests__/helpers/mocks").authClientModule()
)

const signIn = authClientMock.signIn.email

let add: jest.SpyInstance
let log: jest.SpyInstance

const setQuery = (query: string) =>
  jest
    .mocked(useSearchParams)
    .mockReturnValue(new URLSearchParams(query) as never)

const email = () => screen.getByLabelText("Email")
const password = () => screen.getByLabelText("Password")
const submit = () => screen.getByRole("button", { name: /^Log/ })

async function logIn(address = "sam@example.com", secret = "hunter2") {
  await userEvent.type(email(), address)
  await userEvent.type(password(), secret)
  await userEvent.click(submit())
}

beforeEach(() => {
  setQuery("")
  add = jest.spyOn(toast, "add").mockReturnValue("toast-id")
  log = jest.spyOn(console, "log").mockImplementation(() => {})
  signIn.mockReset().mockResolvedValue({ data: {}, error: null })
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe("LoginForm", () => {
  describe("layout", () => {
    it("welcomes the user back", () => {
      render(<LoginForm emailDisabled={false} />)
      expect(screen.getByText("Welcome back")).toBeVisible()
    })

    it("has required email and password fields", () => {
      render(<LoginForm emailDisabled={false} />)
      expect(email()).toHaveAttribute("type", "email")
      expect(email()).toHaveAttribute("name", "email")
      expect(email()).toBeRequired()
      expect(password()).toHaveAttribute("type", "password")
      expect(password()).toHaveAttribute("name", "password")
      expect(password()).toBeRequired()
    })

    it("links to sign up", () => {
      render(<LoginForm emailDisabled={false} />)
      expect(screen.getByRole("link", { name: "Sign up" })).toHaveAttribute(
        "href",
        "/signup"
      )
    })

    it("mentions the terms and privacy policy", () => {
      render(<LoginForm emailDisabled={false} />)
      expect(
        screen.getByRole("link", { name: "Terms of Service" })
      ).toBeVisible()
      expect(screen.getByRole("link", { name: "Privacy Policy" })).toBeVisible()
    })

    it("applies a custom class name and passes other props to the wrapper", () => {
      render(
        <LoginForm
          emailDisabled={false}
          className="custom-class"
          data-testid="login-wrapper"
        />
      )
      const wrapper = screen.getByTestId("login-wrapper")
      expect(wrapper).toHaveClass("custom-class")
      expect(wrapper).toHaveClass("flex", "flex-col")
    })

    it("starts with an enabled Login button and no error", () => {
      render(<LoginForm emailDisabled={false} />)
      expect(submit()).toHaveTextContent("Login")
      expect(submit()).toBeEnabled()
      expect(submit()).toHaveAttribute("aria-disabled", "false")
      expect(screen.queryByText(/credentials|went wrong|approved/i)).toBeNull()
    })
  })

  describe("forgot password", () => {
    const trigger = () =>
      screen.getByRole("button", { name: "Forgot password?" })

    it("is offered when email is available", () => {
      render(<LoginForm emailDisabled={false} />)
      expect(trigger()).toBeVisible()
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })

    it("is hidden when email is disabled", () => {
      render(<LoginForm emailDisabled />)
      expect(
        screen.queryByRole("button", { name: "Forgot password?" })
      ).not.toBeInTheDocument()
    })

    it("opens the reset dialog without signing in", async () => {
      render(<LoginForm emailDisabled={false} />)
      await userEvent.click(trigger())
      expect(
        await screen.findByRole("heading", { name: "Forgot Password" })
      ).toBeVisible()
      expect(signIn).not.toHaveBeenCalled()
    })

    it("sends a reset request without submitting the login form", async () => {
      authClientMock.requestPasswordReset.mockResolvedValue({
        data: {},
        error: null,
      })
      render(<LoginForm emailDisabled={false} />)
      await userEvent.click(trigger())
      const dialog = await screen.findByRole("dialog")
      await userEvent.type(
        within(dialog).getByLabelText("Email"),
        "sam@example.com"
      )
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Send Reset Link" })
      )
      await waitFor(() =>
        expect(authClientMock.requestPasswordReset).toHaveBeenCalledWith({
          email: "sam@example.com",
          redirectTo: "/reset-password",
        })
      )
      expect(signIn).not.toHaveBeenCalled()
      expect(router.push).not.toHaveBeenCalled()
    })
  })

  describe("signing in", () => {
    it("sends the email and password and heads to /home", async () => {
      render(<LoginForm emailDisabled={false} />)
      await logIn("sam@example.com", "hunter2")
      await waitFor(() =>
        expect(signIn).toHaveBeenCalledWith({
          email: "sam@example.com",
          password: "hunter2",
          callbackURL: "/home",
        })
      )
      expect(signIn).toHaveBeenCalledTimes(1)
      await waitFor(() => expect(router.push).toHaveBeenCalledWith("/home"))
      expect(router.push).toHaveBeenCalledTimes(1)
    })

    it("goes back to the page the user came from", async () => {
      setQuery("callbackUrl=/home/admin")
      render(<LoginForm emailDisabled={false} />)
      await logIn()
      await waitFor(() =>
        expect(signIn).toHaveBeenCalledWith(
          expect.objectContaining({ callbackURL: "/home/admin" })
        )
      )
      await waitFor(() =>
        expect(router.push).toHaveBeenCalledWith("/home/admin")
      )
    })

    it("falls back to /home when the callback is empty", async () => {
      setQuery("callbackUrl=")
      render(<LoginForm emailDisabled={false} />)
      await logIn()
      await waitFor(() => expect(router.push).toHaveBeenCalledWith("/home"))
    })

    it("ignores other query params", async () => {
      setQuery("foo=bar")
      render(<LoginForm emailDisabled={false} />)
      await logIn()
      await waitFor(() => expect(router.push).toHaveBeenCalledWith("/home"))
    })

    it("shows no error and no toast on success", async () => {
      render(<LoginForm emailDisabled={false} />)
      await logIn()
      await waitFor(() => expect(router.push).toHaveBeenCalled())
      expect(add).not.toHaveBeenCalled()
      expect(screen.queryByText(/credentials|went wrong|approved/i)).toBeNull()
    })

    it("keeps the button disabled after success while the page changes", async () => {
      render(<LoginForm emailDisabled={false} />)
      await logIn()
      await waitFor(() => expect(router.push).toHaveBeenCalled())
      expect(submit()).toBeDisabled()
      expect(submit()).toHaveTextContent("Logging in...")
    })

    it("disables the button and says it is logging in while waiting", async () => {
      let finish: (value: { error: null }) => void = () => {}
      signIn.mockReturnValue(new Promise((resolve) => (finish = resolve)))
      render(<LoginForm emailDisabled={false} />)
      await logIn()
      await waitFor(() => expect(submit()).toBeDisabled())
      expect(submit()).toHaveTextContent("Logging in...")
      expect(submit()).toHaveAttribute("aria-disabled", "true")
      expect(router.push).not.toHaveBeenCalled()
      finish({ error: null })
      await waitFor(() => expect(router.push).toHaveBeenCalled())
    })
  })

  describe("form submission", () => {
    it("stops the browser from submitting the form itself", async () => {
      render(<LoginForm emailDisabled={false} />)
      const form = email().closest("form") as HTMLFormElement
      expect(fireEvent.submit(form)).toBe(false)
      await waitFor(() => expect(signIn).toHaveBeenCalledTimes(1))
    })
  })

  describe("when sign-in fails", () => {
    const fail = (code?: string) =>
      signIn.mockResolvedValue({ data: null, error: { code, status: 401 } })

    it("explains that an unapproved account is not allowed in", async () => {
      fail("BANNED_USER")
      render(<LoginForm emailDisabled={false} />)
      await logIn()
      expect(
        await screen.findByText(
          "Your account has not been approved yet. Please contact the administrator."
        )
      ).toBeVisible()
      expect(router.push).not.toHaveBeenCalled()
    })

    it("says the credentials are invalid for a wrong email or password", async () => {
      fail("INVALID_EMAIL_OR_PASSWORD")
      render(<LoginForm emailDisabled={false} />)
      await logIn()
      expect(await screen.findByText("Invalid credentials.")).toBeVisible()
      expect(router.push).not.toHaveBeenCalled()
    })

    it("gives a generic message and logs anything else", async () => {
      fail("SOMETHING_ELSE")
      render(<LoginForm emailDisabled={false} />)
      await logIn()
      expect(await screen.findByText("Something went wrong.")).toBeVisible()
      expect(log).toHaveBeenCalledWith("auth error:", {
        code: "SOMETHING_ELSE",
        status: 401,
      })
      expect(router.push).not.toHaveBeenCalled()
    })

    it("gives a generic message when there is no error code", async () => {
      fail(undefined)
      render(<LoginForm emailDisabled={false} />)
      await logIn()
      expect(await screen.findByText("Something went wrong.")).toBeVisible()
    })

    it("does not log the expected errors", async () => {
      fail("INVALID_EMAIL_OR_PASSWORD")
      render(<LoginForm emailDisabled={false} />)
      await logIn()
      await screen.findByText("Invalid credentials.")
      expect(log).not.toHaveBeenCalled()
    })

    it("also shows the message in a toast pointing to an administrator", async () => {
      fail("INVALID_EMAIL_OR_PASSWORD")
      render(<LoginForm emailDisabled={false} />)
      await logIn()
      await waitFor(() =>
        expect(add).toHaveBeenCalledWith({
          title: "Invalid credentials.",
          description: "Please contact an administrator for support.",
          type: "error",
        })
      )
      expect(add).toHaveBeenCalledTimes(1)
    })

    it("announces the message to screen readers", async () => {
      fail("INVALID_EMAIL_OR_PASSWORD")
      render(<LoginForm emailDisabled={false} />)
      await logIn()
      const message = await screen.findByText("Invalid credentials.")
      const region = message.closest("[aria-live]")
      expect(region).toHaveAttribute("aria-live", "polite")
      expect(region).toHaveAttribute("aria-atomic", "true")
    })

    it("lets the user try again", async () => {
      fail("INVALID_EMAIL_OR_PASSWORD")
      render(<LoginForm emailDisabled={false} />)
      await logIn()
      await screen.findByText("Invalid credentials.")
      expect(submit()).toBeEnabled()
      expect(submit()).toHaveTextContent("Login")
      expect(submit()).toHaveAttribute("aria-disabled", "false")
    })

    it("clears the old message while the next attempt is in flight", async () => {
      fail("INVALID_EMAIL_OR_PASSWORD")
      render(<LoginForm emailDisabled={false} />)
      await logIn()
      await screen.findByText("Invalid credentials.")
      signIn.mockReturnValue(new Promise(() => {}))
      await userEvent.click(submit())
      await waitFor(() =>
        expect(
          screen.queryByText("Invalid credentials.")
        ).not.toBeInTheDocument()
      )
    })

    it("does not repeat the toast when the form re-renders", async () => {
      fail("INVALID_EMAIL_OR_PASSWORD")
      const { rerender } = render(<LoginForm emailDisabled={false} />)
      await logIn()
      await waitFor(() => expect(add).toHaveBeenCalledTimes(1))
      rerender(<LoginForm emailDisabled />)
      rerender(<LoginForm emailDisabled={false} />)
      expect(add).toHaveBeenCalledTimes(1)
    })

    it("shows a toast again when the same error happens twice", async () => {
      fail("INVALID_EMAIL_OR_PASSWORD")
      render(<LoginForm emailDisabled={false} />)
      await logIn()
      await waitFor(() => expect(add).toHaveBeenCalledTimes(1))
      await userEvent.click(submit())
      await waitFor(() => expect(add).toHaveBeenCalledTimes(2))
    })

    it("can still sign in after a failure", async () => {
      fail("INVALID_EMAIL_OR_PASSWORD")
      render(<LoginForm emailDisabled={false} />)
      await logIn()
      await screen.findByText("Invalid credentials.")
      signIn.mockResolvedValue({ data: {}, error: null })
      await userEvent.click(submit())
      await waitFor(() => expect(router.push).toHaveBeenCalledWith("/home"))
      expect(screen.queryByText("Invalid credentials.")).not.toBeInTheDocument()
    })
  })
})
