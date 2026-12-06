import { render, screen, within } from "@testing-library/react"
import ClothingOpenCard from "@/components/clothing-open-card"
import { makeItem } from "@/__tests__/helpers/fixtures"

jest.mock("@/components/item-dialog", () => ({
  ItemDialog: (props: Record<string, unknown>) =>
    require("react").createElement("div", {
      "data-testid": "item-dialog",
      "data-called-type": props.calledType,
      "data-existing-id": (props.existingItem as { id: string }).id,
      "data-categories": JSON.stringify(props.categories),
    }),
}))
jest.mock("@/components/delete-item-button", () => ({
  DeleteItemButton: (props: { itemId: string; itemName: string }) =>
    require("react").createElement("div", {
      "data-testid": "delete-button",
      "data-item-id": props.itemId,
      "data-item-name": props.itemName,
    }),
}))

const categories = [
  { id: "cat-1", name: "Tops" },
  { id: "cat-2", name: "Bottoms" },
]

function renderCard(over: Parameters<typeof makeItem>[0] = {}) {
  return render(
    <ClothingOpenCard item={makeItem(over)} categories={categories} />
  )
}

describe("ClothingOpenCard", () => {
  describe("image", () => {
    it("shows the full-size image with the item name as alt text", () => {
      renderCard()
      const img = screen.getByRole("img", { name: "Blue Tee" })
      expect(img).toHaveAttribute("src", "https://s3.example/full-1.jpg")
      expect(img).toHaveAttribute("loading", "lazy")
      expect(img).toHaveAttribute("decoding", "async")
      expect(screen.queryByText("No image")).toBeNull()
    })

    it("uses the full-size image rather than the thumbnail", () => {
      renderCard({ thumbUrl: "https://s3.example/thumb-only.jpg" })
      expect(screen.getByRole("img")).toHaveAttribute(
        "src",
        "https://s3.example/full-1.jpg"
      )
    })

    it("shows a placeholder when there is no full-size image", () => {
      renderCard({ fullUrl: null })
      expect(screen.getByText("No image")).toBeVisible()
      expect(screen.queryByRole("img")).toBeNull()
    })

    it("still shows the placeholder when only a thumbnail exists", () => {
      renderCard({ fullUrl: null, thumbUrl: "https://s3.example/t.jpg" })
      expect(screen.getByText("No image")).toBeVisible()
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

  describe("actions", () => {
    it("renders the edit dialog in edit mode for this item with the categories", () => {
      renderCard({ id: "item-42" })
      const dialog = screen.getByTestId("item-dialog")
      expect(dialog).toHaveAttribute("data-called-type", "edit")
      expect(dialog).toHaveAttribute("data-existing-id", "item-42")
      expect(JSON.parse(dialog.getAttribute("data-categories")!)).toEqual(
        categories
      )
    })

    it("renders the delete button for this item", () => {
      renderCard({ id: "item-42", name: "Old Jumper" })
      const button = screen.getByTestId("delete-button")
      expect(button).toHaveAttribute("data-item-id", "item-42")
      expect(button).toHaveAttribute("data-item-name", "Old Jumper")
    })

    it("renders the edit and delete controls after the details", () => {
      renderCard()
      const card = screen.getByRole("heading", { name: "Blue Tee" })
        .parentElement as HTMLElement
      const order = Array.from(card.children).map(
        (el) => el.getAttribute("data-testid") ?? el.tagName
      )
      expect(order.slice(-2)).toEqual(["item-dialog", "delete-button"])
      expect(within(card).getAllByTestId(/dialog|button/)).toHaveLength(2)
    })
  })
})
