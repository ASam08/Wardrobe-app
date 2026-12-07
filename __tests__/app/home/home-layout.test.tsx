import { render, screen } from "@testing-library/react"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import AppLayout from "@/app/home/layout"
import { auth } from "@/lib/auth"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)
jest.mock("next/headers", () => ({ headers: jest.fn() }))
jest.mock("@/lib/auth", () => ({
  auth: { api: { getSession: jest.fn() } },
}))
jest.mock("@/components/site-header", () => ({
  SiteHeader: (props: { user: { name: string } }) =>
    require("react").createElement(
      "header",
      { "data-testid": "site-header" },
      props.user.name
    ),
}))

const getSession = auth.api.getSession as unknown as jest.Mock
const requestHeaders = new Headers({ cookie: "session=abc" })
const user = { id: "u1", name: "Sam", email: "sam@example.com", role: "user" }

describe("home layout", () => {
  beforeEach(() => {
    jest.mocked(headers).mockResolvedValue(requestHeaders as never)
    jest.mocked(redirect).mockImplementation((url) => {
      throw new Error(`NEXT_REDIRECT:${url}`)
    })
    getSession.mockReset().mockResolvedValue({ user })
  })

  it("looks the session up with the request headers", async () => {
    await AppLayout({ children: null })
    expect(getSession).toHaveBeenCalledWith({ headers: requestHeaders })
  })

  it("sends signed-out visitors to the login page", async () => {
    getSession.mockResolvedValue(null)
    await expect(AppLayout({ children: <p>secret</p> })).rejects.toThrow(
      "NEXT_REDIRECT:/login"
    )
  })

  it("renders the header with the user and the page content", async () => {
    render(await AppLayout({ children: <p>page content</p> }))
    expect(screen.getByTestId("site-header")).toHaveTextContent("Sam")
    expect(screen.getByText("page content")).toBeVisible()
  })

  it("puts the content inside the main landmark", async () => {
    render(await AppLayout({ children: <p>page content</p> }))
    expect(screen.getByRole("main")).toContainElement(
      screen.getByText("page content")
    )
    expect(screen.getByRole("main")).not.toContainElement(
      screen.getByTestId("site-header")
    )
  })
})
