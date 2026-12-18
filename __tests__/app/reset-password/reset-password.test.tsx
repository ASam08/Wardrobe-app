import { render, screen } from "@testing-library/react"
import { redirect } from "next/navigation"
import { connection } from "next/server"
import PasswordResetPage from "@/app/reset-password/page"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)

jest.mock("next/server", () => ({
  connection: jest.fn(async () => {}),
}))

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

    it("shows the reset form", async () => {
      render(await PasswordResetPage())
      expect(screen.getByTestId("reset-form")).toBeVisible()
    })

    it("does not redirect", async () => {
      await PasswordResetPage()
      expect(redirect).not.toHaveBeenCalled()
    })

    it("opts out of static prerendering so the environment is read at request time", async () => {
      await PasswordResetPage()
      expect(connection).toHaveBeenCalledTimes(1)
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
    ])(
      "sends people to the login page when %s",
      async (_label, domain, key) => {
        setEnv(domain, key)
        await expect(PasswordResetPage()).rejects.toThrow(
          "NEXT_REDIRECT:/login"
        )
        expect(redirect).toHaveBeenCalledTimes(1)
        expect(redirect).toHaveBeenCalledWith("/login")
      }
    )

    it("never renders the form", async () => {
      setEnv(undefined, undefined)
      await expect(PasswordResetPage()).rejects.toThrow("NEXT_REDIRECT:/login")
      expect(screen.queryByTestId("reset-form")).toBeNull()
    })
  })
})
