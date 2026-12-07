import { render, screen } from "@testing-library/react"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import HomePage from "@/app/home/page"
import { auth } from "@/lib/auth"
import { retrieveCategories, retrieveItems } from "@/lib/data"
import { makeItem } from "@/__tests__/helpers/fixtures"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)
jest.mock("next/headers", () => ({ headers: jest.fn() }))
jest.mock("@/lib/auth", () => ({
  auth: { api: { getSession: jest.fn() } },
}))
jest.mock("@/lib/data", () => ({
  retrieveCategories: jest.fn(),
  retrieveItems: jest.fn(),
}))
jest.mock("@/components/item-dialog", () => ({
  ItemDialog: (props: { calledType: string; categories: unknown }) =>
    require("react").createElement("div", {
      "data-testid": "item-dialog",
      "data-called-type": props.calledType,
      "data-categories": JSON.stringify(props.categories),
    }),
}))
jest.mock("@/components/filter-dialog", () => ({
  FilterDialog: (props: { categories: unknown }) =>
    require("react").createElement("div", {
      "data-testid": "filter-dialog",
      "data-categories": JSON.stringify(props.categories),
    }),
}))
jest.mock("@/components/wardrobe-grid", () => ({
  __esModule: true,
  default: (props: { items: unknown; categories: unknown }) =>
    require("react").createElement("div", {
      "data-testid": "wardrobe-grid",
      "data-items": JSON.stringify(props.items),
      "data-categories": JSON.stringify(props.categories),
    }),
}))

const getSession = auth.api.getSession as unknown as jest.Mock
const requestHeaders = new Headers({ cookie: "session=abc" })
const categories = [
  { id: "cat-1", name: "Tops" },
  { id: "cat-2", name: "Bottoms" },
]
const items = [makeItem({ id: "a" }), makeItem({ id: "b", name: "Jeans" })]

describe("home page", () => {
  beforeEach(() => {
    jest.mocked(headers).mockResolvedValue(requestHeaders as never)
    jest.mocked(redirect).mockImplementation((url) => {
      throw new Error(`NEXT_REDIRECT:${url}`)
    })
    getSession.mockReset().mockResolvedValue({ user: { id: "u1" } })
    jest
      .mocked(retrieveCategories)
      .mockReset()
      .mockResolvedValue(categories as never)
    jest.mocked(retrieveItems).mockReset().mockResolvedValue(items)
  })

  it("looks the session up with the request headers", async () => {
    await HomePage()
    expect(getSession).toHaveBeenCalledWith({ headers: requestHeaders })
  })

  describe("signed out", () => {
    beforeEach(() => {
      getSession.mockResolvedValue(null)
    })

    it("redirects to the login page", async () => {
      await expect(HomePage()).rejects.toThrow("NEXT_REDIRECT:/login")
    })

    it("does not load any wardrobe data", async () => {
      await expect(HomePage()).rejects.toThrow()
      expect(retrieveCategories).not.toHaveBeenCalled()
      expect(retrieveItems).not.toHaveBeenCalled()
    })
  })

  describe("signed in", () => {
    it("shows the heading", async () => {
      render(await HomePage())
      expect(
        screen.getByRole("heading", { level: 2, name: "Your Wardrobe" })
      ).toBeVisible()
    })

    it("loads categories and items once each", async () => {
      await HomePage()
      expect(retrieveCategories).toHaveBeenCalledTimes(1)
      expect(retrieveItems).toHaveBeenCalledTimes(1)
    })

    it("renders the create dialog with the categories", async () => {
      render(await HomePage())
      const dialog = screen.getByTestId("item-dialog")
      expect(dialog).toHaveAttribute("data-called-type", "create")
      expect(JSON.parse(dialog.getAttribute("data-categories")!)).toEqual(
        categories
      )
    })

    it("renders the filter dialog with the categories", async () => {
      render(await HomePage())
      const dialog = screen.getByTestId("filter-dialog")
      expect(JSON.parse(dialog.getAttribute("data-categories")!)).toEqual(
        categories
      )
    })

    it("renders the grid with the items and categories", async () => {
      render(await HomePage())
      const grid = screen.getByTestId("wardrobe-grid")
      expect(JSON.parse(grid.getAttribute("data-items")!)).toEqual(
        JSON.parse(JSON.stringify(items))
      )
      expect(JSON.parse(grid.getAttribute("data-categories")!)).toEqual(
        categories
      )
    })

    it("places the toolbar before the grid", async () => {
      render(await HomePage())
      const create = screen.getByTestId("item-dialog")
      const filter = screen.getByTestId("filter-dialog")
      const grid = screen.getByTestId("wardrobe-grid")
      expect(create.parentElement).toBe(filter.parentElement)
      expect(create.parentElement).not.toContainElement(grid)
      expect(
        create.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
    })

    it("passes an empty wardrobe through to the grid", async () => {
      jest.mocked(retrieveItems).mockResolvedValue([] as never)
      jest.mocked(retrieveCategories).mockResolvedValue([] as never)
      render(await HomePage())
      const grid = screen.getByTestId("wardrobe-grid")
      expect(JSON.parse(grid.getAttribute("data-items")!)).toEqual([])
    })

    it("does not redirect", async () => {
      await HomePage()
      expect(redirect).not.toHaveBeenCalled()
    })

    it("fails when the items cannot be loaded", async () => {
      jest.mocked(retrieveItems).mockRejectedValue(new Error("db down"))
      await expect(HomePage()).rejects.toThrow("db down")
    })

    it("fails when the categories cannot be loaded", async () => {
      jest.mocked(retrieveCategories).mockRejectedValue(new Error("db down"))
      await expect(HomePage()).rejects.toThrow("db down")
    })
  })
})
