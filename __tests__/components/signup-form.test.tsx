import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { toast } from "@/components/ui/toast"
import { SignupForm } from "@/components/signup-form"
import { authClientMock, router } from "@/__tests__/helpers/mocks"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)
jest.mock("@/lib/auth-client", () =>
  require("@/__tests__/helpers/mocks").authClientModule()
)

const signUp = authClientMock.signUp.email

const VALID = "Passw0rd!"

let add: jest.SpyInstance
let log: jest.SpyInstance

const name = () => screen.getByLabelText("Name")
const email = () => screen.getByLabelText("Email")
const password = () => screen.getByLabelText(/^Password/, { selector: "input" })
const confirm = () => screen.getByLabelText("Confirm Password")
const submit = () => screen.getByRole("button", { name: /^Creat/ })

type Values = {
  name?: string
  email?: string
  password?: string
  confirmPassword?: string
}

async function fill({
  name: fullName = "Sam Smith",
  email: address = "sam@example.com",
  password: secret = VALID,
  confirmPassword = secret,
}: Values = {}) {
  await userEvent.type(name(), fullName)
  await userEvent.type(email(), address)
  await userEvent.type(password(), secret)
  await userEvent.type(confirm(), confirmPassword)
}

async function signUpWith(values: Values = {}) {
  await fill(values)
  await userEvent.click(submit())
}

beforeEach(() => {
  add = jest.spyOn(toast, "add").mockReturnValue("toast-id")
  log = jest.spyOn(console, "log").mockImplementation(() => {})
  signUp.mockReset().mockResolvedValue({ data: {}, error: null })
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe("SignupForm", () => {
  describe("layout", () => {
    it("has a heading and a short description", () => {
      render(<SignupForm />)
      expect(screen.getByText("Create your account")).toBeVisible()
      expect(
        screen.getByText("Enter your email below to create your account")
      ).toBeVisible()
    })

    it("has four required fields of the right type", () => {
      render(<SignupForm />)
      expect(name()).toHaveAttribute("type", "text")
      expect(name()).toHaveAttribute("name", "name")
      expect(email()).toHaveAttribute("type", "email")
      expect(email()).toHaveAttribute("name", "email")
      expect(password()).toHaveAttribute("type", "password")
      expect(password()).toHaveAttribute("name", "password")
      expect(confirm()).toHaveAttribute("type", "password")
      expect(confirm()).toHaveAttribute("name", "confirmPassword")
      for (const input of [name(), email(), password(), confirm()]) {
        expect(input).toBeRequired()
      }
    })

    it("offers the password requirements", () => {
      render(<SignupForm />)
      expect(
        screen.getAllByLabelText("Password requirements").length
      ).toBeGreaterThan(0)
    })

    it("links to sign in", () => {
      render(<SignupForm />)
      expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
        "href",
        "/login"
      )
    })

    it("mentions the terms and privacy policy", () => {
      render(<SignupForm />)
      expect(
        screen.getByRole("link", { name: "Terms of Service" })
      ).toBeVisible()
      expect(screen.getByRole("link", { name: "Privacy Policy" })).toBeVisible()
    })

    it("applies a custom class name and passes other props to the wrapper", () => {
      render(<SignupForm className="custom-class" data-testid="signup" />)
      const wrapper = screen.getByTestId("signup")
      expect(wrapper).toHaveClass("custom-class")
      expect(wrapper).toHaveClass("flex", "flex-col")
    })

    it("starts with an enabled Create Account button and no errors", () => {
      render(<SignupForm />)
      expect(submit()).toHaveTextContent("Create Account")
      expect(submit()).toBeEnabled()
      expect(screen.queryByText("Password must:")).not.toBeInTheDocument()
    })

    it("does not submit while required fields are empty", async () => {
      render(<SignupForm />)
      await userEvent.click(submit())
      expect(signUp).not.toHaveBeenCalled()
    })
  })

  describe("creating an account", () => {
    it("sends the name, email and password", async () => {
      render(<SignupForm />)
      await signUpWith({
        name: "Sam Smith",
        email: "sam@example.com",
        password: VALID,
      })
      await waitFor(() =>
        expect(signUp).toHaveBeenCalledWith({
          name: "Sam Smith",
          email: "sam@example.com",
          password: VALID,
        })
      )
      expect(signUp).toHaveBeenCalledTimes(1)
    })

    it("does not send the password confirmation", async () => {
      render(<SignupForm />)
      await signUpWith()
      await waitFor(() => expect(signUp).toHaveBeenCalled())
      expect(signUp.mock.calls[0][0]).not.toHaveProperty("confirmPassword")
    })

    it("trims spaces around the name and email", async () => {
      render(<SignupForm />)
      await signUpWith({
        name: "  Sam Smith  ",
        email: "  sam@example.com  ",
      })
      await waitFor(() =>
        expect(signUp).toHaveBeenCalledWith(
          expect.objectContaining({
            name: "Sam Smith",
            email: "sam@example.com",
          })
        )
      )
    })

    it("confirms with a toast and goes to the login page", async () => {
      render(<SignupForm />)
      await signUpWith()
      await waitFor(() => expect(router.push).toHaveBeenCalledWith("/login"))
      expect(router.push).toHaveBeenCalledTimes(1)
      expect(add).toHaveBeenCalledTimes(1)
      expect(add).toHaveBeenCalledWith({
        title: "Account created successfully!",
        type: "success",
      })
    })

    it("shows no errors on success", async () => {
      render(<SignupForm />)
      await signUpWith()
      await waitFor(() => expect(router.push).toHaveBeenCalled())
      expect(screen.queryByText("Password must:")).not.toBeInTheDocument()
      expect(
        screen.queryByText(/already exists|Failed to create/)
      ).not.toBeInTheDocument()
    })

    it("keeps the button disabled after success while the page changes", async () => {
      render(<SignupForm />)
      await signUpWith()
      await waitFor(() => expect(router.push).toHaveBeenCalled())
      expect(submit()).toBeDisabled()
      expect(submit()).toHaveTextContent("Creating…")
    })

    it("disables the button and says it is creating while waiting", async () => {
      let finish: (value: { error: null }) => void = () => {}
      signUp.mockReturnValue(new Promise((resolve) => (finish = resolve)))
      render(<SignupForm />)
      await signUpWith()
      await waitFor(() => expect(submit()).toBeDisabled())
      expect(submit()).toHaveTextContent("Creating…")
      expect(router.push).not.toHaveBeenCalled()
      finish({ error: null })
      await waitFor(() => expect(router.push).toHaveBeenCalled())
    })
  })

  describe("form submission", () => {
    it("stops the browser from submitting the form itself", async () => {
      render(<SignupForm />)
      const form = name().closest("form") as HTMLFormElement
      expect(fireEvent.submit(form)).toBe(false)
      await waitFor(() =>
        expect(screen.getByText("Name is required")).toBeVisible()
      )
    })
  })

  describe("validation", () => {
    it("rejects a name that is only spaces", async () => {
      render(<SignupForm />)
      await signUpWith({ name: "   " })
      expect(await screen.findByText("Name is required")).toBeVisible()
      expect(signUp).not.toHaveBeenCalled()
    })

    it("rejects an email address that is not valid", async () => {
      render(<SignupForm />)
      await signUpWith({ email: "user@localhost" })
      expect(await screen.findByText("Invalid email address")).toBeVisible()
      expect(signUp).not.toHaveBeenCalled()
    })

    it("lists every rule a weak password breaks", async () => {
      render(<SignupForm />)
      await signUpWith({ password: "abc" })
      expect(await screen.findByText("Password must:")).toBeVisible()
      const items = within(screen.getByRole("list"))
        .getAllByRole("listitem")
        .map((li) => li.textContent)
      expect(items).toEqual([
        "- Be at least 8 characters long.",
        "- Contain at least one number.",
        "- Contain at least one special character.",
      ])
      expect(signUp).not.toHaveBeenCalled()
    })

    it("lists only the rules that are broken", async () => {
      render(<SignupForm />)
      await signUpWith({ password: "Ab1!" })
      await screen.findByText("Password must:")
      const items = within(screen.getByRole("list"))
        .getAllByRole("listitem")
        .map((li) => li.textContent)
      expect(items).toEqual(["- Be at least 8 characters long."])
    })

    it("rejects a confirmation that does not match", async () => {
      render(<SignupForm />)
      await signUpWith({ confirmPassword: "Different1!" })
      expect(await screen.findByText("Passwords do not match")).toBeVisible()
      expect(screen.queryByText("Password must:")).not.toBeInTheDocument()
      expect(signUp).not.toHaveBeenCalled()
    })

    it("shows the errors for several fields at once", async () => {
      render(<SignupForm />)
      await signUpWith({
        name: "   ",
        email: "user@localhost",
        password: "abc",
      })
      expect(await screen.findByText("Name is required")).toBeVisible()
      expect(screen.getByText("Invalid email address")).toBeVisible()
      expect(screen.getByText("Password must:")).toBeVisible()
    })

    it("lets the user try again after a validation error", async () => {
      render(<SignupForm />)
      await signUpWith({ password: "abc" })
      await screen.findByText("Password must:")
      expect(submit()).toBeEnabled()
      expect(submit()).toHaveTextContent("Create Account")
    })

    it("clears old errors when the form is submitted again", async () => {
      render(<SignupForm />)
      await signUpWith({ name: "   " })
      await screen.findByText("Name is required")
      await userEvent.clear(name())
      await userEvent.type(name(), "Sam")
      await userEvent.click(submit())
      await waitFor(() =>
        expect(screen.queryByText("Name is required")).not.toBeInTheDocument()
      )
      await waitFor(() => expect(signUp).toHaveBeenCalledTimes(1))
    })
  })

  describe("when the server refuses", () => {
    const fail = (code?: string) =>
      signUp.mockResolvedValue({ data: null, error: { code, status: 422 } })

    it("says the email is already taken", async () => {
      fail("USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL")
      render(<SignupForm />)
      await signUpWith()
      expect(
        await screen.findByText("An account with this email already exists.")
      ).toBeVisible()
    })

    it("gives a generic message for any other error and logs it", async () => {
      fail("SOMETHING_ELSE")
      render(<SignupForm />)
      await signUpWith()
      expect(await screen.findByText("Failed to create account.")).toBeVisible()
      expect(log).toHaveBeenCalledWith("signup error:", {
        code: "SOMETHING_ELSE",
        status: 422,
      })
    })

    it("gives a generic message when there is no error code", async () => {
      fail(undefined)
      render(<SignupForm />)
      await signUpWith()
      expect(await screen.findByText("Failed to create account.")).toBeVisible()
    })

    it("does not show a toast or leave the page", async () => {
      fail("SOMETHING_ELSE")
      render(<SignupForm />)
      await signUpWith()
      await screen.findByText("Failed to create account.")
      expect(add).not.toHaveBeenCalled()
      expect(router.push).not.toHaveBeenCalled()
    })

    it("lets the user try again", async () => {
      fail("SOMETHING_ELSE")
      render(<SignupForm />)
      await signUpWith()
      await screen.findByText("Failed to create account.")
      expect(submit()).toBeEnabled()
      expect(submit()).toHaveTextContent("Create Account")
    })

    it("keeps what the user typed", async () => {
      fail("SOMETHING_ELSE")
      render(<SignupForm />)
      await signUpWith({ name: "Sam Smith", email: "sam@example.com" })
      await screen.findByText("Failed to create account.")
      expect(name()).toHaveValue("Sam Smith")
      expect(email()).toHaveValue("sam@example.com")
    })

    it("clears the old message while the next attempt is in flight", async () => {
      fail("SOMETHING_ELSE")
      render(<SignupForm />)
      await signUpWith()
      await screen.findByText("Failed to create account.")
      signUp.mockReturnValue(new Promise(() => {}))
      await userEvent.click(submit())
      await waitFor(() =>
        expect(
          screen.queryByText("Failed to create account.")
        ).not.toBeInTheDocument()
      )
    })

    it("can still create the account after a failure", async () => {
      fail("SOMETHING_ELSE")
      render(<SignupForm />)
      await signUpWith()
      await screen.findByText("Failed to create account.")
      signUp.mockResolvedValue({ data: {}, error: null })
      await userEvent.click(submit())
      await waitFor(() => expect(router.push).toHaveBeenCalledWith("/login"))
      expect(
        screen.queryByText("Failed to create account.")
      ).not.toBeInTheDocument()
    })
  })
})
