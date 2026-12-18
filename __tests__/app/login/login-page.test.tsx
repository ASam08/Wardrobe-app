import { cleanup, render, screen } from "@testing-library/react"
import { connection } from "next/server"
import LoginPage from "@/app/login/page"

jest.mock("next/server", () => ({
  connection: jest.fn(async () => {}),
}))

let suspend: Promise<void> | null

jest.mock("@/components/login-form", () => ({
  LoginForm: (props: { emailDisabled: boolean }) => {
    if (suspend) throw suspend
    return require("react").createElement("div", {
      "data-testid": "login-form",
      "data-email-disabled": String(props.emailDisabled),
    })
  },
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

async function emailDisabled() {
  render(await LoginPage())
  return screen.getByTestId("login-form").getAttribute("data-email-disabled")
}

describe("login page", () => {
  beforeEach(() => {
    suspend = null
  })

  afterEach(() => {
    setEnv(original.domain, original.key)
  })

  describe("layout", () => {
    it("renders the brand and the login form", async () => {
      setEnv("example.com", "re_key")
      render(await LoginPage())
      const brand = screen.getByText("Wardrobe App")
      expect(brand.tagName).toBe("A")
      expect(brand.querySelector("svg")).not.toBeNull()
      expect(screen.getByTestId("login-form")).toBeVisible()
    })

    it("shows a loading message while the form is suspended", async () => {
      setEnv("example.com", "re_key")
      let release!: () => void
      suspend = new Promise<void>((resolve) => {
        release = resolve
      })
      render(await LoginPage())
      expect(screen.getByText("Loading...")).toBeVisible()
      expect(screen.queryByTestId("login-form")).toBeNull()

      suspend = null
      release()
      expect(await screen.findByTestId("login-form")).toBeVisible()
      expect(screen.queryByText("Loading...")).toBeNull()
    })
  })

  describe("rendering per request", () => {
    it("opts out of static prerendering so the environment is read at request time", async () => {
      setEnv("example.com", "re_key")
      await LoginPage()
      expect(connection).toHaveBeenCalledTimes(1)
    })

    it("reads the environment on every request", async () => {
      setEnv(undefined, undefined)
      expect(await emailDisabled()).toBe("true")
      cleanup()
      setEnv("example.com", "re_key")
      expect(await emailDisabled()).toBe("false")
    })
  })

  describe("email features", () => {
    it("enables email features when the domain and API key are both set", async () => {
      setEnv("example.com", "re_key")
      expect(await emailDisabled()).toBe("false")
    })

    it.each([
      ["the domain is missing", undefined, "re_key"],
      ["the API key is missing", "example.com", undefined],
      ["both are missing", undefined, undefined],
      ["the domain is blank", "", "re_key"],
      ["the API key is blank", "example.com", ""],
    ])("disables email features when %s", async (_label, domain, key) => {
      setEnv(domain, key)
      expect(await emailDisabled()).toBe("true")
    })
  })
})
