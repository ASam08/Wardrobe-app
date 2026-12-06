import type { ComponentProps } from "react"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { SiteHeader } from "@/components/site-header"
import { authClientMock, router } from "@/__tests__/helpers/mocks"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)
jest.mock("@/lib/auth-client", () =>
  require("@/__tests__/helpers/mocks").authClientModule()
)
jest.mock("next-themes", () => ({
  useTheme: () => ({
    theme: "light",
    resolvedTheme: "light",
    setTheme: jest.fn(),
  }),
}))

type User = ComponentProps<typeof SiteHeader>["user"]

const member: User = {
  id: "user-1",
  name: "Sam Smith",
  email: "sam@example.com",
  emailVerified: true,
  image: null,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-02"),
  role: "user",
  banned: false,
  banReason: null,
  banExpires: null,
}

const admin: User = { ...member, role: "admin" }

const linksTo = (href: string) =>
  screen
    .getAllByRole("button", { hidden: true })
    .filter((el) => el.getAttribute("href") === href)

const countLinksTo = (href: string) =>
  document.querySelectorAll(`a[href="${href}"]`).length

describe("SiteHeader", () => {
  describe("title", () => {
    it("shows the app name as a heading", () => {
      render(<SiteHeader user={member} />)
      expect(
        screen.getByRole("heading", { level: 1, name: "Your Wardrobe" })
      ).toBeVisible()
    })

    it("links the title to the home page", () => {
      render(<SiteHeader user={member} />)
      const heading = screen.getByRole("heading", { name: "Your Wardrobe" })
      expect(heading.closest("a")).toHaveAttribute("href", "/home")
    })
  })

  describe("account link", () => {
    it("links to the account page in both layouts", () => {
      render(<SiteHeader user={member} />)
      expect(linksTo("/home/account")).toHaveLength(2)
    })

    it("shows the user's name in the wide layout", () => {
      render(<SiteHeader user={member} />)
      const wide = linksTo("/home/account")[0]
      expect(wide).toHaveTextContent("Sam Smith")
    })

    it("falls back to the email when there is no name", () => {
      render(<SiteHeader user={{ ...member, name: "" }} />)
      expect(linksTo("/home/account")[0]).toHaveTextContent("sam@example.com")
    })

    it("shows only an icon in the narrow layout", () => {
      render(<SiteHeader user={member} />)
      const narrow = linksTo("/home/account")[1]
      expect(narrow).toHaveTextContent("")
      expect(narrow.querySelector("svg")).not.toBeNull()
    })

    it("hides the wide link on small screens and the narrow one on large", () => {
      render(<SiteHeader user={member} />)
      const [wide, narrow] = linksTo("/home/account")
      expect(wide).toHaveClass("hidden", "md:flex")
      expect(narrow).toHaveClass("md:hidden")
    })
  })

  describe("admin link", () => {
    it("is hidden from ordinary users", () => {
      render(<SiteHeader user={member} />)
      expect(countLinksTo("/home/admin")).toBe(0)
      expect(screen.queryByText("Admin")).not.toBeInTheDocument()
    })

    it("is shown to admins in both layouts", () => {
      render(<SiteHeader user={admin} />)
      expect(linksTo("/home/admin")).toHaveLength(2)
    })

    it("is labelled in the wide layout and icon-only in the narrow one", () => {
      render(<SiteHeader user={admin} />)
      const [wide, narrow] = linksTo("/home/admin")
      expect(wide).toHaveTextContent("Admin")
      expect(narrow).toHaveTextContent("")
      expect(wide).toHaveClass("hidden", "md:flex")
      expect(narrow).toHaveClass("md:hidden")
    })

    it("is hidden for any role other than admin", () => {
      render(<SiteHeader user={{ ...member, role: "moderator" }} />)
      expect(countLinksTo("/home/admin")).toBe(0)
    })

    it("is hidden when the user has no role", () => {
      render(<SiteHeader user={{ ...member, role: undefined }} />)
      expect(countLinksTo("/home/admin")).toBe(0)
    })
  })

  describe("controls", () => {
    it("includes the theme toggle", () => {
      render(<SiteHeader user={member} />)
      const nav = screen.getByRole("navigation")
      expect(nav.querySelector("svg.lucide-sun")).not.toBeNull()
      expect(nav.querySelector("svg.lucide-moon")).not.toBeNull()
    })

    it("includes a working Sign Out button", async () => {
      authClientMock.signOut.mockReset().mockResolvedValue({})
      render(<SiteHeader user={member} />)
      await userEvent.click(screen.getByRole("button", { name: "Sign Out" }))
      await waitFor(() => expect(router.push).toHaveBeenCalledWith("/login"))
      expect(authClientMock.signOut).toHaveBeenCalledTimes(1)
    })

    it("keeps everything inside a navigation landmark in the header", () => {
      render(<SiteHeader user={admin} />)
      const header = screen.getByRole("banner")
      expect(header).toContainElement(screen.getByRole("navigation"))
      expect(screen.getByRole("navigation")).toContainElement(
        screen.getByRole("button", { name: "Sign Out" })
      )
    })

    it("orders the controls: theme, admin, account, sign out", () => {
      render(<SiteHeader user={admin} />)
      const nav = screen.getByRole("navigation")
      const order = [...nav.children].map(
        (el) =>
          el.getAttribute("href") ??
          (el.textContent === "Sign Out" ? "sign-out" : "theme")
      )
      expect(order).toEqual([
        "theme",
        "/home/admin",
        "/home/admin",
        "/home/account",
        "/home/account",
        "sign-out",
      ])
    })
  })
})
