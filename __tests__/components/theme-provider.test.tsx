import { act, fireEvent, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ThemeProvider } from "@/components/theme-provider"

const root = document.documentElement

function mockSystemTheme(dark: boolean) {
  window.matchMedia = jest.fn().mockImplementation((query: string) => ({
    matches: dark && query.includes("dark"),
    media: query,
    onchange: null,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  }))
}

const isDark = () => root.classList.contains("dark")
const isLight = () => root.classList.contains("light")

const press = (key: string, init: KeyboardEventInit = {}, target?: Element) =>
  fireEvent.keyDown(target ?? document.body, { key, ...init })

beforeEach(() => {
  mockSystemTheme(false)
})

afterEach(async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
  root.className = ""
  root.removeAttribute("style")
  root.removeAttribute("data-theme")
  localStorage.clear()
})

describe("ThemeProvider", () => {
  describe("rendering", () => {
    it("renders its children", () => {
      render(
        <ThemeProvider>
          <p>Hello</p>
        </ThemeProvider>
      )
      expect(screen.getByText("Hello")).toBeVisible()
    })

    it("adds no visible elements of its own", () => {
      const { container } = render(
        <ThemeProvider>
          <p>Hello</p>
        </ThemeProvider>
      )
      const visible = [...container.children].filter(
        (el) => el.tagName !== "SCRIPT"
      )
      expect(visible).toHaveLength(1)
      expect(visible[0].outerHTML).toBe("<p>Hello</p>")
    })
  })

  describe("choosing a theme", () => {
    it("follows a light system theme by default", () => {
      render(<ThemeProvider>x</ThemeProvider>)
      expect(isLight()).toBe(true)
      expect(isDark()).toBe(false)
    })

    it("follows a dark system theme by default", () => {
      mockSystemTheme(true)
      render(<ThemeProvider>x</ThemeProvider>)
      expect(isDark()).toBe(true)
      expect(isLight()).toBe(false)
    })

    it("sets the theme as a class on the html element", () => {
      render(<ThemeProvider>x</ThemeProvider>)
      expect(root).toHaveClass("light")
      expect(root).not.toHaveAttribute("data-theme")
    })

    it("lets props override the defaults", () => {
      render(<ThemeProvider defaultTheme="dark">x</ThemeProvider>)
      expect(isDark()).toBe(true)
    })

    it("lets props change how the theme is applied", () => {
      render(<ThemeProvider attribute="data-theme">x</ThemeProvider>)
      expect(root).toHaveAttribute("data-theme", "light")
      expect(root.className).not.toContain("light")
    })

    it("uses a theme the user chose earlier", () => {
      localStorage.setItem("theme", "dark")
      render(<ThemeProvider>x</ThemeProvider>)
      expect(isDark()).toBe(true)
    })
  })

  describe("d hotkey", () => {
    it("switches from light to dark", () => {
      render(<ThemeProvider>x</ThemeProvider>)
      press("d")
      expect(isDark()).toBe(true)
      expect(isLight()).toBe(false)
    })

    it("switches from dark to light", () => {
      mockSystemTheme(true)
      render(<ThemeProvider>x</ThemeProvider>)
      press("d")
      expect(isLight()).toBe(true)
      expect(isDark()).toBe(false)
    })

    it("keeps toggling on each press", () => {
      render(<ThemeProvider>x</ThemeProvider>)
      press("d")
      expect(isDark()).toBe(true)
      press("d")
      expect(isLight()).toBe(true)
      press("d")
      expect(isDark()).toBe(true)
    })

    it("works with a capital D", () => {
      render(<ThemeProvider>x</ThemeProvider>)
      press("D")
      expect(isDark()).toBe(true)
    })

    it("remembers the choice", () => {
      render(<ThemeProvider>x</ThemeProvider>)
      press("d")
      expect(localStorage.getItem("theme")).toBe("dark")
    })

    it("works when the key is pressed on the page itself", () => {
      render(<ThemeProvider>x</ThemeProvider>)
      fireEvent.keyDown(document, { key: "d" })
      expect(isDark()).toBe(true)
    })

    it("works when a button has focus", async () => {
      render(
        <ThemeProvider>
          <button>Click me</button>
        </ThemeProvider>
      )
      await userEvent.tab()
      expect(screen.getByRole("button")).toHaveFocus()
      await userEvent.keyboard("d")
      expect(isDark()).toBe(true)
    })

    it.each(["x", "Enter", " ", "Escape", "D2"])(
      "ignores the %s key",
      (key) => {
        render(<ThemeProvider>x</ThemeProvider>)
        press(key)
        expect(isLight()).toBe(true)
        expect(isDark()).toBe(false)
      }
    )

    it("ignores a key event with an empty key", () => {
      render(<ThemeProvider>x</ThemeProvider>)
      fireEvent.keyDown(document.body, {})
      expect(isLight()).toBe(true)
    })

    it("ignores an event with no key at all, like browser autofill sends", () => {
      render(<ThemeProvider>x</ThemeProvider>)
      const onError = jest.fn()
      window.addEventListener("error", onError)
      act(() => {
        window.dispatchEvent(new Event("keydown"))
      })
      window.removeEventListener("error", onError)
      expect(onError).not.toHaveBeenCalled()
      expect(isLight()).toBe(true)
    })

    it.each([
      ["ctrlKey", { ctrlKey: true }],
      ["metaKey", { metaKey: true }],
      ["altKey", { altKey: true }],
    ])("ignores d when %s is held", (_name, init) => {
      render(<ThemeProvider>x</ThemeProvider>)
      press("d", init)
      expect(isLight()).toBe(true)
    })

    it("still works when shift is held", () => {
      render(<ThemeProvider>x</ThemeProvider>)
      press("d", { shiftKey: true })
      expect(isDark()).toBe(true)
    })

    it("ignores a key that is being held down", () => {
      render(<ThemeProvider>x</ThemeProvider>)
      press("d", { repeat: true })
      expect(isLight()).toBe(true)
    })

    it("ignores a key press something else already handled", () => {
      render(<ThemeProvider>x</ThemeProvider>)
      const handled = (event: KeyboardEvent) => event.preventDefault()
      document.addEventListener("keydown", handled)
      press("d")
      document.removeEventListener("keydown", handled)
      expect(isLight()).toBe(true)
    })

    it.each([
      ["a text input", () => document.createElement("input")],
      ["a textarea", () => document.createElement("textarea")],
      ["a select", () => document.createElement("select")],
    ])("ignores d typed in %s", (_name, create) => {
      render(<ThemeProvider>x</ThemeProvider>)
      const field = document.body.appendChild(create())
      field.focus()
      press("d", {}, field)
      field.remove()
      expect(isLight()).toBe(true)
    })

    it("ignores d typed in editable content", () => {
      render(<ThemeProvider>x</ThemeProvider>)
      const editable = document.body.appendChild(document.createElement("div"))
      Object.defineProperty(editable, "isContentEditable", { value: true })
      press("d", {}, editable)
      editable.remove()
      expect(isLight()).toBe(true)
    })

    it("works from an element that is not editable", () => {
      render(<ThemeProvider>x</ThemeProvider>)
      const div = document.body.appendChild(document.createElement("div"))
      Object.defineProperty(div, "isContentEditable", { value: false })
      press("d", {}, div)
      div.remove()
      expect(isDark()).toBe(true)
    })

    it("stops listening once removed", () => {
      const { unmount } = render(<ThemeProvider>x</ThemeProvider>)
      unmount()
      press("d")
      expect(isDark()).toBe(false)
      expect(localStorage.getItem("theme")).toBeNull()
    })
  })

  describe("transitions", () => {
    it("turns off animations while the theme changes", () => {
      render(<ThemeProvider>x</ThemeProvider>)
      press("d")
      const styles = [...document.head.querySelectorAll("style")]
        .map((el) => el.textContent)
        .join("")
      expect(styles).toContain("transition:none")
    })

    it("lets props turn that off", () => {
      render(<ThemeProvider disableTransitionOnChange={false}>x</ThemeProvider>)
      press("d")
      const styles = [...document.head.querySelectorAll("style")]
        .map((el) => el.textContent)
        .join("")
      expect(styles).not.toContain("transition:none")
    })
  })
})
