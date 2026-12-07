import { redirect } from "next/navigation"
import Page from "@/app/page"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)

describe("root page", () => {
  it("redirects to /home", () => {
    Page()
    expect(redirect).toHaveBeenCalledTimes(1)
    expect(redirect).toHaveBeenCalledWith("/home")
  })

  it("lets the redirect interrupt rendering", () => {
    jest.mocked(redirect).mockImplementationOnce(() => {
      throw new Error("NEXT_REDIRECT")
    })
    expect(() => Page()).toThrow("NEXT_REDIRECT")
  })
})
