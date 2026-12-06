import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useSearchParams } from "next/navigation"
import TableFilters from "@/components/table-filters"
import { router } from "@/__tests__/helpers/mocks"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)

function setParams(query = "") {
  const params = new URLSearchParams(query)
  jest.mocked(useSearchParams).mockReturnValue(params as never)
  return params
}

function renderFilter(
  over: Partial<React.ComponentProps<typeof TableFilters>> = {}
) {
  return render(
    <TableFilters
      label="Gmail users"
      field="email"
      value="gmail.com"
      operator="contains"
      currentFilter=""
      {...over}
    />
  )
}

function pushedParams() {
  expect(router.push).toHaveBeenCalledTimes(1)
  const url = router.push.mock.calls[0][0] as string
  expect(url.startsWith("?")).toBe(true)
  return new URLSearchParams(url.slice(1))
}

describe("TableFilters", () => {
  beforeEach(() => {
    setParams()
  })

  describe("rendering", () => {
    it("renders an unchecked checkbox labelled with the label", () => {
      renderFilter()
      const box = screen.getByRole("checkbox", { name: "Gmail users" })
      expect(box).toBeVisible()
      expect(box).not.toBeChecked()
    })

    it("is checked when the current filter matches field, value and operator", () => {
      renderFilter({ currentFilter: "email--gmail.com--contains" })
      expect(
        screen.getByRole("checkbox", { name: "Gmail users" })
      ).toBeChecked()
    })

    it.each([
      ["a different field", "name--gmail.com--contains"],
      ["a different value", "email--yahoo.com--contains"],
      ["a different operator", "email--gmail.com--equals"],
      ["the parts in another order", "contains--gmail.com--email"],
      ["an empty filter", ""],
    ])("is unchecked for %s", (_label, currentFilter) => {
      renderFilter({ currentFilter })
      expect(
        screen.getByRole("checkbox", { name: "Gmail users" })
      ).not.toBeChecked()
    })

    it("uses a unique id per instance so labels point at their own checkbox", () => {
      render(
        <>
          <TableFilters
            label="First"
            field="a"
            value="1"
            operator="eq"
            currentFilter=""
          />
          <TableFilters
            label="Second"
            field="b"
            value="2"
            operator="eq"
            currentFilter="b--2--eq"
          />
        </>
      )
      expect(screen.getByRole("checkbox", { name: "First" })).not.toBeChecked()
      expect(screen.getByRole("checkbox", { name: "Second" })).toBeChecked()
    })
  })

  describe("turning a filter on", () => {
    it("pushes the filter params and resets to page 1", async () => {
      const user = userEvent.setup()
      renderFilter()
      await user.click(screen.getByRole("checkbox", { name: "Gmail users" }))

      const params = pushedParams()
      expect(params.get("filterField")).toBe("email")
      expect(params.get("filterValue")).toBe("gmail.com")
      expect(params.get("filterOperator")).toBe("contains")
      expect(params.get("page")).toBe("1")
    })

    it("works from a click on the label too", async () => {
      const user = userEvent.setup()
      renderFilter()
      await user.click(screen.getByText("Gmail users"))
      expect(pushedParams().get("filterField")).toBe("email")
    })

    it("keeps unrelated params and resets the page", async () => {
      const user = userEvent.setup()
      setParams("sort=name&direction=desc&page=4")
      renderFilter()
      await user.click(screen.getByRole("checkbox", { name: "Gmail users" }))

      const params = pushedParams()
      expect(params.get("sort")).toBe("name")
      expect(params.get("direction")).toBe("desc")
      expect(params.get("page")).toBe("1")
      expect(params.getAll("page")).toHaveLength(1)
    })

    it("replaces a different active filter rather than adding to it", async () => {
      const user = userEvent.setup()
      setParams("filterField=name&filterValue=sam&filterOperator=equals")
      renderFilter({ currentFilter: "name--sam--equals" })
      await user.click(screen.getByRole("checkbox", { name: "Gmail users" }))

      const params = pushedParams()
      expect(params.getAll("filterField")).toEqual(["email"])
      expect(params.getAll("filterValue")).toEqual(["gmail.com"])
      expect(params.getAll("filterOperator")).toEqual(["contains"])
    })

    it("encodes special characters in the value", async () => {
      const user = userEvent.setup()
      renderFilter({ value: "@a b&c.com" })
      await user.click(screen.getByRole("checkbox", { name: "Gmail users" }))

      const url = router.push.mock.calls[0][0] as string
      expect(url).not.toContain("@a b&c.com")
      expect(new URLSearchParams(url.slice(1)).get("filterValue")).toBe(
        "@a b&c.com"
      )
    })

    it("does not mutate the search params it was given", async () => {
      const user = userEvent.setup()
      const original = setParams("sort=name&page=3")
      renderFilter()
      await user.click(screen.getByRole("checkbox", { name: "Gmail users" }))
      expect(original.toString()).toBe("sort=name&page=3")
    })
  })

  describe("turning a filter off", () => {
    it("removes the three filter params and resets to page 1", async () => {
      const user = userEvent.setup()
      setParams(
        "filterField=email&filterValue=gmail.com&filterOperator=contains&sort=name&page=5"
      )
      renderFilter({ currentFilter: "email--gmail.com--contains" })
      await user.click(screen.getByRole("checkbox", { name: "Gmail users" }))

      const params = pushedParams()
      expect(params.has("filterField")).toBe(false)
      expect(params.has("filterValue")).toBe(false)
      expect(params.has("filterOperator")).toBe(false)
      expect(params.get("sort")).toBe("name")
      expect(params.get("page")).toBe("1")
    })

    it("pushes just the page when nothing else is set", async () => {
      const user = userEvent.setup()
      renderFilter({ currentFilter: "email--gmail.com--contains" })
      await user.click(screen.getByRole("checkbox", { name: "Gmail users" }))
      expect(router.push).toHaveBeenCalledWith("?page=1")
    })

    it("does not mutate the search params it was given", async () => {
      const user = userEvent.setup()
      const original = setParams(
        "filterField=email&filterValue=gmail.com&filterOperator=contains"
      )
      renderFilter({ currentFilter: "email--gmail.com--contains" })
      await user.click(screen.getByRole("checkbox", { name: "Gmail users" }))
      expect(original.get("filterField")).toBe("email")
    })
  })
})
