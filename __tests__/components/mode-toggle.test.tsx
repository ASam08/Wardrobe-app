import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useTheme } from "next-themes"
import { ModeToggle } from "@/components/mode-toggle"

jest.mock("next-themes", () => ({ useTheme: jest.fn() }))

const setTheme = jest.fn()

const withTheme = (resolvedTheme: string | undefined, theme = resolvedTheme) =>
  jest.mocked(useTheme).mockReturnValue({
    theme,
    resolvedTheme,
    setTheme,
  } as unknown as ReturnType<typeof useTheme>)

const toggle = () => screen.getByRole("button")

describe("ModeToggle", () => {
  it("is a single button", () => {
    withTheme("light")
    render(<ModeToggle />)
    expect(screen.getAllByRole("button")).toHaveLength(1)
  })

  it("shows both the sun and the moon icon", () => {
    withTheme("light")
    const { container } = render(<ModeToggle />)
    expect(container.querySelector("svg.lucide-sun")).toBeInTheDocument()
    expect(container.querySelector("svg.lucide-moon")).toBeInTheDocument()
  })

  it("does not change the theme until it is clicked", () => {
    withTheme("light")
    render(<ModeToggle />)
    expect(setTheme).not.toHaveBeenCalled()
  })

  it("switches to dark from light", async () => {
    withTheme("light")
    render(<ModeToggle />)
    await userEvent.click(toggle())
    expect(setTheme).toHaveBeenCalledTimes(1)
    expect(setTheme).toHaveBeenCalledWith("dark")
  })

  it("switches to light from dark", async () => {
    withTheme("dark")
    render(<ModeToggle />)
    await userEvent.click(toggle())
    expect(setTheme).toHaveBeenCalledTimes(1)
    expect(setTheme).toHaveBeenCalledWith("light")
  })

  it("switches to light when the system theme is dark", async () => {
    withTheme("dark", "system")
    render(<ModeToggle />)
    await userEvent.click(toggle())
    expect(setTheme).toHaveBeenCalledWith("light")
  })

  it("switches to dark when the system theme is light", async () => {
    withTheme("light", "system")
    render(<ModeToggle />)
    await userEvent.click(toggle())
    expect(setTheme).toHaveBeenCalledWith("dark")
  })

  it("switches to dark before the theme has resolved", async () => {
    withTheme(undefined, undefined)
    render(<ModeToggle />)
    await userEvent.click(toggle())
    expect(setTheme).toHaveBeenCalledWith("dark")
  })

  it("keeps toggling as the theme changes", async () => {
    withTheme("light")
    const { rerender } = render(<ModeToggle />)
    await userEvent.click(toggle())
    withTheme("dark")
    rerender(<ModeToggle />)
    await userEvent.click(toggle())
    expect(setTheme.mock.calls).toEqual([["dark"], ["light"]])
  })
})
