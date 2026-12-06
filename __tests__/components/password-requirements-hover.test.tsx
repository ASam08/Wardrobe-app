import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { PasswordRequirementsHover } from "@/components/password-requirements-hover"
import { passwordSchema } from "@/lib/schema"

const RULES = [
  "Be at least 8 characters long.",
  "Contain at least one letter.",
  "Contain at least one number.",
  "Contain at least one special character.",
]

const triggers = () => screen.getAllByLabelText("Password requirements")
const popoverTrigger = () =>
  screen.getByRole("button", { name: "Password requirements" })
const hoverTrigger = () =>
  triggers().find((el) => el !== popoverTrigger()) as HTMLElement

describe("PasswordRequirementsHover", () => {
  it("offers two ways to see the requirements", () => {
    render(<PasswordRequirementsHover />)
    expect(triggers()).toHaveLength(2)
  })

  it("keeps the requirements hidden until asked", () => {
    render(<PasswordRequirementsHover />)
    expect(screen.queryByText("Password must:")).not.toBeInTheDocument()
    for (const rule of RULES) {
      expect(screen.queryByText(rule)).not.toBeInTheDocument()
    }
  })

  describe("popover (small screens)", () => {
    it("is a button that starts closed", () => {
      render(<PasswordRequirementsHover />)
      expect(popoverTrigger()).toHaveAttribute("aria-expanded", "false")
    })

    it("lists every rule when the button is clicked", async () => {
      render(<PasswordRequirementsHover />)
      await userEvent.click(popoverTrigger())
      expect(popoverTrigger()).toHaveAttribute("aria-expanded", "true")
      expect(await screen.findByText("Password must:")).toBeVisible()
      const list = screen.getByRole("list")
      expect(
        within(list)
          .getAllByRole("listitem")
          .map((li) => li.textContent)
      ).toEqual(RULES)
    })

    it("closes when the button is clicked again", async () => {
      render(<PasswordRequirementsHover />)
      await userEvent.click(popoverTrigger())
      await screen.findByText("Password must:")
      await userEvent.click(popoverTrigger())
      await waitFor(() =>
        expect(screen.queryByText("Password must:")).not.toBeInTheDocument()
      )
      expect(popoverTrigger()).toHaveAttribute("aria-expanded", "false")
    })

    it("closes when Escape is pressed", async () => {
      render(<PasswordRequirementsHover />)
      await userEvent.click(popoverTrigger())
      await screen.findByText("Password must:")
      await userEvent.keyboard("{Escape}")
      await waitFor(() =>
        expect(screen.queryByText("Password must:")).not.toBeInTheDocument()
      )
    })
  })

  describe("hover card (large screens)", () => {
    it("lists every rule when the icon is hovered", async () => {
      render(<PasswordRequirementsHover />)
      await userEvent.hover(hoverTrigger())
      expect(
        await screen.findByText("Password must:", {}, { timeout: 3000 })
      ).toBeVisible()
      expect(
        within(screen.getByRole("list"))
          .getAllByRole("listitem")
          .map((li) => li.textContent)
      ).toEqual(RULES)
    })

    it("closes when the pointer leaves", async () => {
      render(<PasswordRequirementsHover />)
      await userEvent.hover(hoverTrigger())
      await screen.findByText("Password must:", {}, { timeout: 3000 })
      await userEvent.unhover(hoverTrigger())
      await waitFor(
        () =>
          expect(screen.queryByText("Password must:")).not.toBeInTheDocument(),
        { timeout: 3000 }
      )
    })
  })

  it("lists exactly the rules the password schema enforces", async () => {
    const enforced = passwordSchema
      .safeParse("")
      .error?.issues.map((i) => i.message)
    expect(enforced).toEqual(RULES)
    render(<PasswordRequirementsHover />)
    await userEvent.click(popoverTrigger())
    const shown = within(await screen.findByRole("list"))
      .getAllByRole("listitem")
      .map((li) => li.textContent)
    expect(shown).toEqual(enforced)
  })
})
