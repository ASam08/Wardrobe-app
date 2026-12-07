import { render, screen, within } from "@testing-library/react"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import AdminDashboard from "@/app/home/admin/page"
import { auth } from "@/lib/auth"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)
jest.mock("next/headers", () => ({ headers: jest.fn() }))
jest.mock("@/lib/auth", () => ({
  auth: { api: { getSession: jest.fn(), listUsers: jest.fn() } },
}))
jest.mock("@/components/admin/admin-actions", () => ({
  __esModule: true,
  default: (props: { id: string; currentUserId: string; name: string }) =>
    require("react").createElement("div", {
      "data-testid": "admin-actions",
      "data-id": props.id,
      "data-current-user-id": props.currentUserId,
      "data-name": props.name,
    }),
}))
jest.mock("@/components/sortable-header", () => ({
  __esModule: true,
  default: (props: {
    field: string
    label: string
    currentSortBy: string
    currentSortDirection: string
  }) =>
    require("react").createElement("span", {
      "data-testid": `sort-${props.field}`,
      "data-label": props.label,
      "data-sort-by": props.currentSortBy,
      "data-sort-direction": props.currentSortDirection,
    }),
}))
jest.mock("@/components/table-filters", () => ({
  __esModule: true,
  default: (props: {
    label: string
    field: string
    value: string
    operator: string
    currentFilter: string
  }) =>
    require("react").createElement("span", {
      "data-testid": "table-filter",
      "data-label": props.label,
      "data-field": props.field,
      "data-value": props.value,
      "data-operator": props.operator,
      "data-current": props.currentFilter,
    }),
}))

const getSession = auth.api.getSession as unknown as jest.Mock
const listUsers = auth.api.listUsers as unknown as jest.Mock
const requestHeaders = new Headers({ cookie: "session=abc" })

type Search = Record<string, string | undefined>

const adminSession = {
  user: { id: "admin-1", name: "Admin", role: "admin" },
}

function makeUser(over: Record<string, unknown> = {}) {
  return {
    id: "u1",
    name: "Alex Example",
    email: "alex@example.com",
    role: "user",
    banned: false,
    banReason: null,
    createdAt: new Date("2026-03-05T12:00:00Z"),
    ...over,
  }
}

function setUsers(users: ReturnType<typeof makeUser>[], total = users.length) {
  listUsers.mockResolvedValue({ users, total })
}

function pageFor(search: Search = {}) {
  return AdminDashboard({ searchParams: Promise.resolve(search) })
}

async function renderPage(search: Search = {}) {
  render(await pageFor(search))
}

function query() {
  expect(listUsers).toHaveBeenCalledTimes(1)
  return listUsers.mock.calls[0][0].query as Record<string, unknown>
}

describe("admin page", () => {
  beforeEach(() => {
    jest.mocked(headers).mockResolvedValue(requestHeaders as never)
    jest.mocked(redirect).mockImplementation((url) => {
      throw new Error(`NEXT_REDIRECT:${url}`)
    })
    getSession.mockReset().mockResolvedValue(adminSession)
    listUsers.mockReset()
    setUsers([makeUser()])
  })

  describe("access", () => {
    it("looks the session up with the request headers", async () => {
      await pageFor()
      expect(getSession).toHaveBeenCalledWith({ headers: requestHeaders })
    })

    it("sends signed-out visitors to the login page and back afterwards", async () => {
      getSession.mockResolvedValue(null)
      await expect(pageFor()).rejects.toThrow(
        "NEXT_REDIRECT:/login?callbackUrl=/home/admin"
      )
      expect(listUsers).not.toHaveBeenCalled()
    })

    it.each([
      ["a regular user", { id: "u", role: "user" }],
      ["a user with no role", { id: "u" }],
      ["a differently-cased role", { id: "u", role: "Admin" }],
    ])("sends %s to the home page", async (_label, user) => {
      getSession.mockResolvedValue({ user })
      await expect(pageFor()).rejects.toThrow("NEXT_REDIRECT:/home")
      expect(listUsers).not.toHaveBeenCalled()
    })

    it("lets an admin in", async () => {
      await renderPage()
      expect(
        screen.getByRole("heading", {
          level: 1,
          name: "Admin - User Management",
        })
      ).toBeVisible()
      expect(redirect).not.toHaveBeenCalled()
    })
  })

  describe("listing users", () => {
    it("asks for the first page sorted by name ascending by default", async () => {
      await pageFor()
      expect(listUsers).toHaveBeenCalledWith({
        query: {
          limit: 10,
          offset: 0,
          sortBy: "name",
          sortDirection: "asc",
        },
        headers: requestHeaders,
      })
    })

    it("sends no filter fields when no filter is active", async () => {
      await pageFor()
      expect(Object.keys(query()).sort()).toEqual(
        ["limit", "offset", "sortBy", "sortDirection"].sort()
      )
    })

    it.each([
      ["1", 0],
      ["2", 10],
      ["3", 20],
      ["10", 90],
      ["2abc", 10],
    ])("page %s starts at offset %i", async (page, offset) => {
      setUsers([makeUser()], 200)
      await pageFor({ page })
      expect(query().offset).toBe(offset)
    })

    it.each([
      ["a non-number", "abc"],
      ["zero", "0"],
      ["a negative number", "-3"],
      ["an empty string", ""],
      ["a huge number", "99999999999999999999"],
    ])("treats %s as page 1", async (_label, page) => {
      await pageFor({ page })
      expect(query().offset).toBe(0)
    })

    it.each(["name", "email", "createdAt", "role"])(
      "sorts by %s when asked to",
      async (sortBy) => {
        await pageFor({ sortBy })
        expect(query().sortBy).toBe(sortBy)
      }
    )

    it.each(["password", "banned", "id", "", "NAME"])(
      "falls back to sorting by name for %j",
      async (sortBy) => {
        await pageFor({ sortBy })
        expect(query().sortBy).toBe("name")
      }
    )

    it("sorts descending only when asked to", async () => {
      await pageFor({ sortDirection: "desc" })
      expect(query().sortDirection).toBe("desc")
    })

    it.each(["asc", "DESC", "up", ""])(
      "sorts ascending for %j",
      async (sortDirection) => {
        await pageFor({ sortDirection })
        expect(query().sortDirection).toBe("asc")
      }
    )
  })

  describe("filters", () => {
    it("passes a valid filter to the query", async () => {
      await pageFor({
        filterField: "role",
        filterValue: "admin",
        filterOperator: "eq",
      })
      expect(query()).toMatchObject({
        filterField: "role",
        filterValue: "admin",
        filterOperator: "eq",
      })
    })

    it.each(["role", "banned", "createdAt"])(
      "accepts %s as a filter field",
      async (filterField) => {
        await pageFor({ filterField, filterValue: "x", filterOperator: "eq" })
        expect(query().filterField).toBe(filterField)
      }
    )

    it.each([
      "in",
      "contains",
      "starts_with",
      "ends_with",
      "eq",
      "ne",
      "gt",
      "gte",
      "lt",
      "lte",
      "not_in",
    ])("accepts %s as a filter operator", async (filterOperator) => {
      await pageFor({ filterField: "role", filterValue: "x", filterOperator })
      expect(query().filterOperator).toBe(filterOperator)
    })

    it.each([
      [
        "an unknown field",
        { filterField: "email", filterValue: "x", filterOperator: "eq" },
      ],
      [
        "an unknown operator",
        { filterField: "role", filterValue: "x", filterOperator: "like" },
      ],
      ["a missing field", { filterValue: "x", filterOperator: "eq" }],
      ["a missing operator", { filterField: "role", filterValue: "x" }],
      ["a missing value", { filterField: "role", filterOperator: "eq" }],
      [
        "an empty value",
        { filterField: "role", filterValue: "", filterOperator: "eq" },
      ],
    ] as [string, Search][])(
      "ignores a filter with %s",
      async (_label, search) => {
        await pageFor(search)
        const q = query()
        expect(q).not.toHaveProperty("filterField")
        expect(q).not.toHaveProperty("filterValue")
        expect(q).not.toHaveProperty("filterOperator")
      }
    )

    it("marks the matching quick filter as current", async () => {
      await renderPage({
        filterField: "role",
        filterValue: "admin",
        filterOperator: "eq",
      })
      const current = screen
        .getAllByTestId("table-filter")
        .map((el) => el.getAttribute("data-current"))
      expect(new Set(current)).toEqual(new Set(["role--admin--eq"]))
    })

    it("passes none as the current filter when nothing is active", async () => {
      await renderPage()
      const current = screen
        .getAllByTestId("table-filter")
        .map((el) => el.getAttribute("data-current"))
      expect(new Set(current)).toEqual(new Set(["none"]))
    })

    it("passes none as the current filter when the filter is invalid", async () => {
      await renderPage({
        filterField: "email",
        filterValue: "x",
        filterOperator: "eq",
      })
      expect(screen.getAllByTestId("table-filter")[0]).toHaveAttribute(
        "data-current",
        "none"
      )
    })

    it("offers the four quick filters", async () => {
      await renderPage()
      const filters = screen.getAllByTestId("table-filter")
      expect(
        filters.map((el) => [
          el.getAttribute("data-label"),
          el.getAttribute("data-field"),
          el.getAttribute("data-operator"),
        ])
      ).toEqual([
        ["Admins Only", "role", "eq"],
        ["Users Only", "role", "eq"],
        ["Banned", "banned", "eq"],
        ["New Users (Last 7 days)", "createdAt", "gte"],
      ])
      expect(filters[0]).toHaveAttribute("data-value", "admin")
      expect(filters[1]).toHaveAttribute("data-value", "user")
      expect(filters[2]).toHaveAttribute("data-value", "true")
    })

    it("filters new users from seven days ago", async () => {
      jest.useFakeTimers({ now: new Date("2026-12-10T12:00:00Z") })
      let element
      try {
        element = await pageFor()
      } finally {
        jest.useRealTimers()
      }
      render(element)
      expect(screen.getAllByTestId("table-filter")[3]).toHaveAttribute(
        "data-value",
        "2026-12-03"
      )
    })
  })

  describe("table", () => {
    it("shows the column headings", async () => {
      await renderPage()
      expect(
        screen
          .getAllByRole("columnheader")
          .map(
            (h) =>
              h.textContent || h.firstElementChild?.getAttribute("data-label")
          )
      ).toEqual([
        "Name",
        "Email",
        "Role",
        "Status",
        "Status Reason",
        "Created",
        "Actions",
      ])
    })

    it.each([
      ["name", "Name"],
      ["email", "Email"],
      ["role", "Role"],
      ["createdAt", "Created"],
    ])("makes the %s heading sortable", async (field, label) => {
      await renderPage({ sortBy: "email", sortDirection: "desc" })
      const header = screen.getByTestId(`sort-${field}`)
      expect(header).toHaveAttribute("data-label", label)
      expect(header).toHaveAttribute("data-sort-by", "email")
      expect(header).toHaveAttribute("data-sort-direction", "desc")
    })

    it("marks the sorted column as ascending for aria-sort", async () => {
      await renderPage({ sortBy: "email", sortDirection: "asc" })
      const headers = screen.getAllByRole("columnheader")
      expect(headers.map((h) => h.getAttribute("aria-sort"))).toEqual([
        null,
        "ascending",
        null,
        null,
        null,
        null,
        null,
      ])
    })

    it("marks the sorted column as descending for aria-sort", async () => {
      await renderPage({ sortBy: "createdAt", sortDirection: "desc" })
      const headers = screen.getAllByRole("columnheader")
      expect(headers[5]).toHaveAttribute("aria-sort", "descending")
      expect(headers.filter((h) => h.hasAttribute("aria-sort"))).toHaveLength(1)
    })

    it.each([
      ["name", 0],
      ["email", 1],
      ["role", 2],
      ["createdAt", 5],
    ])("puts aria-sort on the %s column", async (sortBy, index) => {
      await renderPage({ sortBy })
      expect(screen.getAllByRole("columnheader")[index]).toHaveAttribute(
        "aria-sort",
        "ascending"
      )
    })

    it("sorts by name ascending for aria-sort by default", async () => {
      await renderPage()
      expect(screen.getAllByRole("columnheader")[0]).toHaveAttribute(
        "aria-sort",
        "ascending"
      )
    })
  })

  describe("rows", () => {
    it("shows a row per user with name, email and creation date", async () => {
      const created = new Date("2026-03-05T12:00:00Z")
      setUsers([
        makeUser({
          id: "u1",
          name: "Alex",
          email: "alex@example.com",
          createdAt: created,
        }),
        makeUser({ id: "u2", name: "Blair", email: "blair@example.com" }),
      ])
      await renderPage()
      const rows = screen.getAllByRole("row").slice(1)
      expect(rows).toHaveLength(2)
      const first = within(rows[0])
      expect(first.getByText("Alex")).toBeVisible()
      expect(first.getByText("alex@example.com")).toBeVisible()
      expect(first.getByText(created.toLocaleDateString("en-NZ"))).toBeVisible()
      expect(within(rows[1]).getByText("Blair")).toBeVisible()
    })

    it("accepts creation dates that are strings", async () => {
      setUsers([makeUser({ createdAt: "2026-03-05T12:00:00Z" })])
      await renderPage()
      expect(
        screen.getByText(
          new Date("2026-03-05T12:00:00Z").toLocaleDateString("en-NZ")
        )
      ).toBeVisible()
    })

    it("labels admins and everyone else", async () => {
      setUsers([
        makeUser({ id: "a", name: "Ann", role: "admin" }),
        makeUser({ id: "b", name: "Bob", role: "user" }),
        makeUser({ id: "c", name: "Cat", role: undefined }),
      ])
      await renderPage()
      const rows = screen.getAllByRole("row").slice(1)
      expect(within(rows[0]).getByText("Admin")).toBeVisible()
      expect(within(rows[1]).getByText("User")).toBeVisible()
      expect(within(rows[2]).getByText("User")).toBeVisible()
      expect(within(rows[1]).queryByText("Admin")).toBeNull()
    })

    it("labels banned and active users", async () => {
      setUsers([
        makeUser({ id: "a", name: "Ann", banned: true }),
        makeUser({ id: "b", name: "Bob", banned: false }),
        makeUser({ id: "c", name: "Cat", banned: null }),
      ])
      await renderPage()
      const rows = screen.getAllByRole("row").slice(1)
      expect(within(rows[0]).getByText("Banned")).toBeVisible()
      expect(within(rows[1]).getByText("Active")).toBeVisible()
      expect(within(rows[2]).getByText("Active")).toBeVisible()
    })

    it("shows the ban reason or a dash", async () => {
      setUsers([
        makeUser({ id: "a", name: "Ann", banned: true, banReason: "Spam" }),
        makeUser({ id: "b", name: "Bob", banReason: null }),
        makeUser({ id: "c", name: "Cat", banReason: "" }),
      ])
      await renderPage()
      const rows = screen.getAllByRole("row").slice(1)
      expect(within(rows[0]).getByText("Spam")).toBeVisible()
      expect(within(rows[1]).getByText("-")).toBeVisible()
      expect(within(rows[2]).getByText("-")).toBeVisible()
    })

    it("gives each user their action buttons along with the signed-in admin id", async () => {
      setUsers([
        makeUser({ id: "u1", name: "Alex" }),
        makeUser({ id: "u2", name: "Blair" }),
      ])
      await renderPage()
      const actions = screen.getAllByTestId("admin-actions")
      expect(actions.map((a) => a.getAttribute("data-id"))).toEqual([
        "u1",
        "u2",
      ])
      expect(actions.map((a) => a.getAttribute("data-name"))).toEqual([
        "Alex",
        "Blair",
      ])
      expect(
        actions.every(
          (a) => a.getAttribute("data-current-user-id") === "admin-1"
        )
      ).toBe(true)
    })

    it("explains when no users match", async () => {
      setUsers([], 0)
      await renderPage({
        filterField: "role",
        filterValue: "admin",
        filterOperator: "eq",
      })
      const cell = screen.getByText("No users match these filters.")
      expect(cell).toBeVisible()
      expect(cell).toHaveAttribute("colspan", "7")
      expect(screen.queryByTestId("admin-actions")).toBeNull()
    })

    it("does not show the empty message when there are users", async () => {
      await renderPage()
      expect(screen.queryByText("No users match these filters.")).toBeNull()
    })
  })

  describe("pagination", () => {
    it("is hidden when everything fits on one page", async () => {
      setUsers([makeUser()], 10)
      await renderPage()
      expect(
        screen.queryByRole("navigation", { name: "pagination" })
      ).toBeNull()
      expect(screen.queryByText(/users total/)).toBeNull()
    })

    it("shows the position and total when there are several pages", async () => {
      setUsers([makeUser()], 25)
      await renderPage()
      expect(screen.getByText(/Page 1 of 3/)).toBeVisible()
      expect(screen.getByText(/25 users total/)).toBeVisible()
      expect(
        screen.getByRole("navigation", { name: "pagination" })
      ).toBeVisible()
    })

    it("rounds the page count up", async () => {
      setUsers([makeUser()], 11)
      await renderPage()
      expect(screen.getByText(/Page 1 of 2/)).toBeVisible()
    })

    it("has no previous link on the first page and links onwards", async () => {
      setUsers([makeUser()], 25)
      await renderPage()
      expect(
        screen.queryByRole("button", { name: "Go to previous page" })
      ).toBeNull()
      expect(
        screen.getByRole("button", { name: "Go to next page" })
      ).toHaveAttribute("href", "?sortBy=name&sortDirection=asc&page=2")
    })

    it("has previous and next links in the middle", async () => {
      setUsers([makeUser()], 25)
      await renderPage({ page: "2" })
      expect(
        screen.getByRole("button", { name: "Go to previous page" })
      ).toHaveAttribute("href", "?sortBy=name&sortDirection=asc&page=1")
      expect(
        screen.getByRole("button", { name: "Go to next page" })
      ).toHaveAttribute("href", "?sortBy=name&sortDirection=asc&page=3")
    })

    it("has no next link on the last page", async () => {
      setUsers([makeUser()], 25)
      await renderPage({ page: "3" })
      expect(
        screen.queryByRole("button", { name: "Go to next page" })
      ).toBeNull()
      expect(
        screen.getByRole("button", { name: "Go to previous page" })
      ).toHaveAttribute("href", "?sortBy=name&sortDirection=asc&page=2")
    })

    it("links to every page and marks the current one", async () => {
      setUsers([makeUser()], 25)
      await renderPage({ page: "2" })
      const nav = screen.getByRole("navigation", { name: "pagination" })
      for (const n of [1, 2, 3]) {
        expect(
          within(nav).getByRole("button", { name: String(n) })
        ).toHaveAttribute("href", `?sortBy=name&sortDirection=asc&page=${n}`)
      }
      expect(within(nav).getByRole("button", { name: "2" })).toHaveAttribute(
        "aria-current",
        "page"
      )
      expect(
        within(nav).getByRole("button", { name: "1" })
      ).not.toHaveAttribute("aria-current")
    })

    it("collapses long ranges with ellipses", async () => {
      setUsers([makeUser()], 200)
      await renderPage({ page: "10" })
      const nav = screen.getByRole("navigation", { name: "pagination" })
      const links = within(nav)
        .getAllByRole("button")
        .map((l) => l.textContent)
        .filter((t) => /^\d+$/.test(t ?? ""))
      expect(links).toEqual(["1", "9", "10", "11", "20"])
      expect(
        nav.querySelectorAll("[data-slot=pagination-ellipsis]")
      ).toHaveLength(2)
    })

    it("keeps the sort and filter in every link", async () => {
      setUsers([makeUser()], 25)
      await renderPage({
        page: "2",
        sortBy: "email",
        sortDirection: "desc",
        filterField: "role",
        filterValue: "admin",
        filterOperator: "eq",
      })
      const next = screen.getByRole("button", { name: "Go to next page" })
      const params = new URLSearchParams(
        (next.getAttribute("href") as string).slice(1)
      )
      expect(Object.fromEntries(params)).toEqual({
        sortBy: "email",
        sortDirection: "desc",
        filterField: "role",
        filterValue: "admin",
        filterOperator: "eq",
        page: "3",
      })
    })

    it("drops an invalid filter from the links", async () => {
      setUsers([makeUser()], 25)
      await renderPage({
        filterField: "email",
        filterValue: "x",
        filterOperator: "eq",
      })
      expect(
        screen.getByRole("button", { name: "Go to next page" })
      ).toHaveAttribute("href", "?sortBy=name&sortDirection=asc&page=2")
    })
  })

  describe("pages past the end", () => {
    it("redirects to the last page", async () => {
      setUsers([], 25)
      await expect(pageFor({ page: "9" })).rejects.toThrow(
        "NEXT_REDIRECT:/home/admin?sortBy=name&sortDirection=asc&page=3"
      )
    })

    it("keeps the sort and filter when redirecting", async () => {
      setUsers([], 25)
      await expect(
        pageFor({
          page: "9",
          sortBy: "role",
          sortDirection: "desc",
          filterField: "banned",
          filterValue: "true",
          filterOperator: "eq",
        })
      ).rejects.toThrow(
        "NEXT_REDIRECT:/home/admin?sortBy=role&sortDirection=desc&filterField=banned&filterValue=true&filterOperator=eq&page=3"
      )
    })

    it("redirects to page 1 when there are no users at all", async () => {
      setUsers([], 0)
      await expect(pageFor({ page: "2" })).rejects.toThrow(
        "NEXT_REDIRECT:/home/admin?sortBy=name&sortDirection=asc&page=1"
      )
    })

    it("does not redirect from the last page", async () => {
      setUsers([makeUser()], 25)
      await expect(pageFor({ page: "3" })).resolves.toBeDefined()
    })

    it("does not redirect page 1 of an empty list", async () => {
      setUsers([], 0)
      await expect(pageFor()).resolves.toBeDefined()
    })
  })
})
