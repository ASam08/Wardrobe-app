import { render, screen } from "@testing-library/react"
import { redirect } from "next/navigation"
import PasswordResetPage from "@/app/reset-password/page"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)

jest.mock("@/components/reset-password-form", () => ({
  ResetPasswordForm: () =>
    require("react").createElement("div", { "data-testid": "reset-form" }),
}))

const original = {
  domain: process.env.EMAIL_DOMAIN,
  key: process.env.RESEND_API_KEY,
}

function setEnv(domain?: string, key?: string) {
  if (domain === undefined) delete process.env.EMAIL_DOMAIN
  else process.env.EMAIL_DOMAIN = domain
  if (key === undefined) delete process.env.RESEND_API_KEY
  else process.env.RESEND_API_KEY = key
}

beforeEach(() => {
  jest.mocked(redirect).mockImplementation((url) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  })
})

afterEach(() => {
  setEnv(original.domain, original.key)
})

describe("reset password page", () => {
  describe("when email is configured", () => {
    beforeEach(() => setEnv("example.com", "re_key"))

    it("shows the reset form", () => {
      render(<PasswordResetPage />)
      expect(screen.getByTestId("reset-form")).toBeVisible()
    })

    it("does not redirect", () => {
      render(<PasswordResetPage />)
      expect(redirect).not.toHaveBeenCalled()
    })
  })

  describe("when email is not configured", () => {
    it.each([
      ["the domain is missing", undefined, "re_key"],
      ["the API key is missing", "example.com", undefined],
      ["both are missing", undefined, undefined],
      ["the domain is empty", "", "re_key"],
      ["the API key is empty", "example.com", ""],
      ["both are empty", "", ""],
    ])("sends people to the login page when %s", (_label, domain, key) => {
      setEnv(domain, key)
      expect(() => PasswordResetPage()).toThrow("NEXT_REDIRECT:/login")
      expect(redirect).toHaveBeenCalledTimes(1)
      expect(redirect).toHaveBeenCalledWith("/login")
    })

    it("never renders the form", () => {
      setEnv(undefined, undefined)
      expect(() => render(<PasswordResetPage />)).toThrow(
        "NEXT_REDIRECT:/login"
      )
      expect(screen.queryByTestId("reset-form")).toBeNull()
    })
  })
})
