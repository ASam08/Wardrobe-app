import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import ClothingGridCard from "@/components/clothing-grid-card"
import { makeItem } from "@/__tests__/helpers/fixtures"

function renderCard(
  over: Parameters<typeof makeItem>[0] = {},
  onClick = jest.fn()
) {
  render(<ClothingGridCard item={makeItem(over)} onClick={onClick} />)
  return onClick
}

describe("ClothingGridCard", () => {
  describe("image", () => {
    it("shows the thumbnail, lazily loaded, with the item name as alt text", () => {
      renderCard()
      const img = screen.getByRole("img", { name: "Blue Tee" })
      expect(img).toHaveAttribute("src", "https://s3.example/thumb-1.jpg")
      expect(img).toHaveAttribute("loading", "lazy")
      expect(img).toHaveAttribute("decoding", "async")
      expect(screen.queryByText("No image")).toBeNull()
    })

    it("uses the thumbnail rather than the full-size image", () => {
      renderCard({ fullUrl: "https://s3.example/full-only.jpg" })
      expect(screen.getByRole("img")).toHaveAttribute(
        "src",
        "https://s3.example/thumb-1.jpg"
      )
    })

    it("shows a placeholder when the item has no thumbnail", () => {
      renderCard({ thumbUrl: null })
      expect(screen.getByText("No image")).toBeVisible()
      expect(screen.queryByRole("img")).toBeNull()
    })
  })

  describe("details", () => {
    it("shows the name as a heading", () => {
      renderCard()
      expect(
        screen.getByRole("heading", { level: 3, name: "Blue Tee" })
      ).toBeVisible()
    })

    it("shows the category name", () => {
      renderCard()
      expect(screen.getByText("Category: Tops")).toBeVisible()
    })

    it.each([
      ["no category", null],
      ["an empty category name", { id: "c", name: "" }],
    ])("shows None for %s", (_label, category) => {
      renderCard({ category })
      expect(screen.getByText("Category: None")).toBeVisible()
    })

    it.each([
      ["spring", "Spring"],
      ["summer", "Summer"],
      ["autumn", "Autumn"],
      ["winter", "Winter"],
    ] as const)("capitalises the %s season", (season, shown) => {
      renderCard({ season })
      expect(screen.getByText(`Season: ${shown}`)).toBeVisible()
    })

    it("shows None when there is no season", () => {
      renderCard({ season: null })
      expect(screen.getByText("Season: None")).toBeVisible()
    })

    it("uses the singular label for one colour", () => {
      renderCard({ colours: ["Navy"] })
      expect(screen.getByText("Colour: Navy")).toBeVisible()
      expect(screen.queryByText(/^Colours:/)).toBeNull()
    })

    it("lists several colours in order with the plural label", () => {
      renderCard({ colours: ["Red", "White", "Navy"] })
      expect(screen.getByText("Colours: Red, White, Navy")).toBeVisible()
      expect(screen.queryByText(/^Colour:/)).toBeNull()
    })

    it("lists exactly two colours with the plural label", () => {
      renderCard({ colours: ["Red", "Blue"] })
      expect(screen.getByText("Colours: Red, Blue")).toBeVisible()
    })

    it.each([
      ["an empty list", []],
      ["no colours", null],
    ])("shows no colour line for %s", (_label, colours) => {
      renderCard({ colours })
      expect(screen.queryByText(/^Colours?:/)).toBeNull()
    })
  })

  describe("clicking", () => {
    it("calls onClick when the card is clicked", async () => {
      const onClick = renderCard()
      await userEvent.click(screen.getByRole("heading", { name: "Blue Tee" }))
      expect(onClick).toHaveBeenCalledTimes(1)
    })

    it("calls onClick when the image is clicked", async () => {
      const onClick = renderCard()
      await userEvent.click(screen.getByRole("img"))
      expect(onClick).toHaveBeenCalledTimes(1)
    })

    it("calls onClick when the placeholder is clicked", async () => {
      const onClick = renderCard({ thumbUrl: null })
      await userEvent.click(screen.getByText("No image"))
      expect(onClick).toHaveBeenCalledTimes(1)
    })

    it("does not call onClick before any interaction", () => {
      const onClick = renderCard()
      expect(onClick).not.toHaveBeenCalled()
    })
  })
})
