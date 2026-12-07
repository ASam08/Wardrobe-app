import { render, screen } from "@testing-library/react"
import SignupPage from "@/app/signup/page"

jest.mock("@/components/signup-form", () => ({
  SignupForm: () =>
    require("react").createElement("div", { "data-testid": "signup-form" }),
}))

describe("signup page", () => {
  it("renders the brand and the signup form", () => {
    render(<SignupPage />)
    expect(screen.getByText("Wardrobe App")).toBeVisible()
    expect(screen.getByTestId("signup-form")).toBeVisible()
  })

  it("renders the brand before the form", () => {
    render(<SignupPage />)
    const brand = screen.getByText("Wardrobe App")
    const form = screen.getByTestId("signup-form")
    expect(
      brand.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it("renders the logo icon inside the brand link", () => {
    render(<SignupPage />)
    const brand = screen.getByText("Wardrobe App")
    expect(brand.tagName).toBe("A")
    expect(brand.querySelector("svg")).not.toBeNull()
  })
})
