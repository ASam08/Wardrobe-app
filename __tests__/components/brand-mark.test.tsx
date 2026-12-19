import { render, screen } from "@testing-library/react"
import { BrandMark } from "@/components/brand-mark"

const svg = (container: HTMLElement) =>
  container.querySelector("svg") as SVGSVGElement

describe("BrandMark", () => {
  it("is 24px by default", () => {
    const { container } = render(<BrandMark />)
    expect(svg(container)).toHaveAttribute("width", "24")
    expect(svg(container)).toHaveAttribute("height", "24")
  })

  it("scales to the requested size and keeps the square viewBox", () => {
    const { container } = render(<BrandMark size={48} />)
    expect(svg(container)).toHaveAttribute("width", "48")
    expect(svg(container)).toHaveAttribute("height", "48")
    expect(svg(container)).toHaveAttribute("viewBox", "0 0 64 64")
  })

  it("is hidden from assistive technology when it has no title", () => {
    const { container } = render(<BrandMark />)
    expect(svg(container)).toHaveAttribute("aria-hidden", "true")
    expect(svg(container)).not.toHaveAttribute("role")
    expect(container.querySelector("title")).toBeNull()
    expect(screen.queryByRole("img")).toBeNull()
  })

  it("becomes a named image when given a title", () => {
    render(<BrandMark title="Quiet Closet" />)
    expect(screen.getByRole("img", { name: "Quiet Closet" })).toBeVisible()
  })

  it("is not exposed as hidden when it has a title", () => {
    const { container } = render(<BrandMark title="Quiet Closet" />)
    expect(svg(container)).not.toHaveAttribute("aria-hidden")
  })

  it("cannot take focus in old browsers that focus SVGs", () => {
    const { container } = render(<BrandMark />)
    expect(svg(container)).toHaveAttribute("focusable", "false")
  })

  it("never shrinks inside a flex row", () => {
    const { container } = render(<BrandMark />)
    expect(svg(container)).toHaveClass("shrink-0")
  })

  it("passes extra classes through", () => {
    const { container } = render(<BrandMark className="ml-2" />)
    expect(svg(container)).toHaveClass("shrink-0", "ml-2")
  })

  describe("colours come from the theme so light and dark both work", () => {
    it("paints the tile with the primary colour", () => {
      const { container } = render(<BrandMark />)
      const tile = container.querySelector("rect[width='64']")
      expect(tile).toHaveClass("fill-primary")
    })

    it("paints the cabinet with the primary foreground colour", () => {
      const { container } = render(<BrandMark />)
      const cabinet = container.querySelectorAll("rect.fill-primary-foreground")
      expect(cabinet).toHaveLength(4)
    })

    it.each([[24], [64]])("paints the light slit with glow at %ipx", (size) => {
      const { container } = render(<BrandMark size={size} />)
      const slit = container.querySelector("polygon")
      expect(slit).toHaveClass("fill-(--glow)", "stroke-(--glow)")
    })

    it("uses no hard-coded colours", () => {
      for (const size of [24, 64]) {
        const { container } = render(<BrandMark size={size} />)
        expect(container.innerHTML).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|oklch/i)
      }
    })
  })

  describe("size variants", () => {
    const knobs = (container: HTMLElement) =>
      container.querySelectorAll("rect.fill-primary:not([width='64'])")

    it.each([[16], [24], [31]])(
      "uses the simplified mark under 32px (%ipx)",
      (size) => {
        const { container } = render(<BrandMark size={size} />)
        expect(knobs(container)).toHaveLength(0)
        expect(container.querySelector("polygon")).toHaveAttribute(
          "points",
          "28.5,15.5 35.5,15.5 38,48 26,48"
        )
      }
    )

    it.each([[32], [48], [128]])(
      "uses the full mark from 32px up (%ipx)",
      (size) => {
        const { container } = render(<BrandMark size={size} />)
        expect(knobs(container)).toHaveLength(2)
        expect(container.querySelector("polygon")).toHaveAttribute(
          "points",
          "30.4,16 33.6,16 36,46.5 28,46.5"
        )
      }
    )
  })
})