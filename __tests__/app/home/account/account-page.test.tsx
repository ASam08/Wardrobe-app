import { render, screen } from "@testing-library/react"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import AccountPage from "@/app/home/account/page"
import { auth } from "@/lib/auth"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)
jest.mock("next/headers", () => ({ headers: jest.fn() }))
jest.mock("@/lib/auth", () => ({
  auth: { api: { getSession: jest.fn() } },
}))
jest.mock("@/components/account-form", () => ({
  __esModule: true,
  default: (props: { user: { id: string; name: string } }) =>
    require("react").createElement(
      "div",
      { "data-testid": "account-form", "data-user-id": props.user.id },
      props.user.name
    ),
}))

const getSession = auth.api.getSession as unknown as jest.Mock
const requestHeaders = new Headers({ cookie: "session=abc" })
const user = { id: "u1", name: "Sam", email: "sam@example.com" }

describe("account page", () => {
  beforeEach(() => {
    jest.mocked(headers).mockResolvedValue(requestHeaders as never)
    jest.mocked(redirect).mockImplementation((url) => {
      throw new Error(`NEXT_REDIRECT:${url}`)
    })
    getSession.mockReset().mockResolvedValue({ user })
  })

  it("looks the session up with the request headers", async () => {
    await AccountPage()
    expect(getSession).toHaveBeenCalledWith({ headers: requestHeaders })
  })

  it.each([
    ["no session", null],
    ["a session without a user", {}],
    ["a user without an id", { user: { name: "Sam" } }],
    ["an empty user id", { user: { id: "", name: "Sam" } }],
  ])("redirects to the login page for %s", async (_label, session) => {
    getSession.mockResolvedValue(session)
    await expect(AccountPage()).rejects.toThrow("NEXT_REDIRECT:/login")
  })

  it("renders the heading and the account form for the signed-in user", async () => {
    render(await AccountPage())
    expect(
      screen.getByRole("heading", { level: 1, name: "Account" })
    ).toBeVisible()
    const form = screen.getByTestId("account-form")
    expect(form).toHaveAttribute("data-user-id", "u1")
    expect(form).toHaveTextContent("Sam")
  })

  it("does not redirect a signed-in user", async () => {
    await AccountPage()
    expect(redirect).not.toHaveBeenCalled()
  })
})
