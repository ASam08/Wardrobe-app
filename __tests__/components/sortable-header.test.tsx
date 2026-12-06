import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useSearchParams } from "next/navigation"
import SortableHeader from "@/components/sortable-header"
import { router } from "@/__tests__/helpers/mocks"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)

const setQuery = (query: string) =>
  jest
    .mocked(useSearchParams)
    .mockReturnValue(new URLSearchParams(query) as never)

type Props = Partial<React.ComponentProps<typeof SortableHeader>>

const renderHeader = (props: Props = {}) =>
  render(
    <SortableHeader
      field="name"
      label="Name"
      currentSortBy="name"
      currentSortDirection="asc"
      {...props}
    />
  )

const button = () => screen.getByRole("button", { name: "Name" })

beforeEach(() => {
  setQuery("")
})

describe("SortableHeader", () => {
  describe("appearance", () => {
    it("is a plain button showing the label", () => {
      renderHeader()
      expect(button()).toHaveAttribute("type", "button")
      expect(button()).toHaveTextContent("Name")
    })

    it("shows an up arrow when sorted ascending by this column", () => {
      const { container } = renderHeader({
        currentSortBy: "name",
        currentSortDirection: "asc",
      })
      expect(container.querySelector("svg.lucide-chevron-up")).not.toBeNull()
      expect(container.querySelector("svg.lucide-chevron-down")).toBeNull()
      expect(container.querySelector("svg.lucide-chevrons-up-down")).toBeNull()
    })

    it("shows a down arrow when sorted descending by this column", () => {
      const { container } = renderHeader({
        currentSortBy: "name",
        currentSortDirection: "desc",
      })
      expect(container.querySelector("svg.lucide-chevron-down")).not.toBeNull()
      expect(container.querySelector("svg.lucide-chevron-up")).toBeNull()
      expect(container.querySelector("svg.lucide-chevrons-up-down")).toBeNull()
    })

    it.each(["asc", "desc"] as const)(
      "shows a faded double arrow when another column is sorted %s",
      (direction) => {
        const { container } = renderHeader({
          currentSortBy: "email",
          currentSortDirection: direction,
        })
        const icon = container.querySelector("svg.lucide-chevrons-up-down")
        expect(icon).not.toBeNull()
        expect(icon).toHaveClass("opacity-40")
        expect(container.querySelector("svg.lucide-chevron-up")).toBeNull()
        expect(container.querySelector("svg.lucide-chevron-down")).toBeNull()
      }
    )

    it("does not fade the arrow of the active column", () => {
      const { container } = renderHeader()
      expect(container.querySelector("svg.lucide-chevron-up")).not.toHaveClass(
        "opacity-40"
      )
    })
  })

  describe("clicking", () => {
    it("does not navigate until clicked", () => {
      renderHeader()
      expect(router.push).not.toHaveBeenCalled()
    })

    it("sorts ascending first when the column is not active", async () => {
      renderHeader({ currentSortBy: "email", currentSortDirection: "desc" })
      await userEvent.click(button())
      expect(router.push).toHaveBeenCalledTimes(1)
      expect(router.push).toHaveBeenCalledWith(
        "?sortBy=name&sortDirection=asc&page=1"
      )
    })

    it("flips an ascending column to descending", async () => {
      renderHeader({ currentSortBy: "name", currentSortDirection: "asc" })
      await userEvent.click(button())
      expect(router.push).toHaveBeenCalledWith(
        "?sortBy=name&sortDirection=desc&page=1"
      )
    })

    it("flips a descending column back to ascending", async () => {
      renderHeader({ currentSortBy: "name", currentSortDirection: "desc" })
      await userEvent.click(button())
      expect(router.push).toHaveBeenCalledWith(
        "?sortBy=name&sortDirection=asc&page=1"
      )
    })

    it("sorts by this column's own field, not its label", async () => {
      renderHeader({
        field: "createdAt",
        label: "Name",
        currentSortBy: "name",
      })
      await userEvent.click(button())
      expect(router.push).toHaveBeenCalledWith(
        expect.stringContaining("sortBy=createdAt")
      )
    })

    it("goes back to the first page", async () => {
      setQuery("page=4")
      renderHeader()
      await userEvent.click(button())
      expect(router.push).toHaveBeenCalledWith(
        "?page=1&sortBy=name&sortDirection=desc"
      )
    })

    it("keeps other query params", async () => {
      setQuery("search=sam&role=admin")
      renderHeader({ currentSortBy: "email" })
      await userEvent.click(button())
      expect(router.push).toHaveBeenCalledWith(
        "?search=sam&role=admin&sortBy=name&sortDirection=asc&page=1"
      )
    })

    it("replaces the existing sort params instead of repeating them", async () => {
      setQuery("sortBy=email&sortDirection=desc&page=2")
      renderHeader({ currentSortBy: "email", currentSortDirection: "desc" })
      await userEvent.click(button())
      expect(router.push).toHaveBeenCalledWith(
        "?sortBy=name&sortDirection=asc&page=1"
      )
    })

    it("encodes special characters in the kept params", async () => {
      setQuery("search=a%26b%20c")
      renderHeader()
      await userEvent.click(button())
      expect(router.push).toHaveBeenCalledWith(
        expect.stringContaining("search=a%26b+c")
      )
    })
  })
})
