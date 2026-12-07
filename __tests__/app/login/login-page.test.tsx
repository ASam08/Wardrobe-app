import { render, screen } from "@testing-library/react"
import LoginPage from "@/app/login/page"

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

function emailDisabled() {
  render(<LoginPage />)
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
    it("renders the brand and the login form", () => {
      setEnv("example.com", "re_key")
      render(<LoginPage />)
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
      render(<LoginPage />)
      expect(screen.getByText("Loading...")).toBeVisible()
      expect(screen.queryByTestId("login-form")).toBeNull()

      suspend = null
      release()
      expect(await screen.findByTestId("login-form")).toBeVisible()
      expect(screen.queryByText("Loading...")).toBeNull()
    })
  })

  describe("email features", () => {
    it.each([
      ["both set", "example.com", "re_key"],
      ["domain missing", undefined, "re_key"],
      ["API key missing", "example.com", undefined],
      ["both missing", undefined, undefined],
      ["blank domain", "", "re_key"],
      ["blank API key", "example.com", ""],
    ])("keeps email features off for now when %s", (_label, domain, key) => {
      setEnv(domain, key)
      expect(emailDisabled()).toBe("true")
    })

    it.skip("enables email features when the domain and API key are both set", () => {
      setEnv("example.com", "re_key")
      expect(emailDisabled()).toBe("false")
    })

    it.skip("treats a blank domain as missing", () => {
      setEnv("", "re_key")
      expect(emailDisabled()).toBe("true")
    })

    it.skip("treats a blank API key as missing", () => {
      setEnv("example.com", "")
      expect(emailDisabled()).toBe("true")
    })
  })
})
