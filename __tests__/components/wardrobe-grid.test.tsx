import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useSearchParams } from "next/navigation"
import WardrobeGrid from "@/components/wardrobe-grid"
import type { WardrobeItem } from "@/lib/definitions"
import { makeItem } from "@/__tests__/helpers/fixtures"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)
jest.mock("@/components/item-dialog", () => ({
  ItemDialog: (props: { existingItem: { id: string }; categories: unknown }) =>
    require("react").createElement("div", {
      "data-testid": "item-dialog",
      "data-existing-id": props.existingItem.id,
      "data-categories": JSON.stringify(props.categories),
    }),
}))
jest.mock("@/components/delete-item-button", () => ({
  DeleteItemButton: (props: { itemId: string }) =>
    require("react").createElement("div", {
      "data-testid": "delete-button",
      "data-item-id": props.itemId,
    }),
}))

const categories = [
  { id: "cat-1", name: "Tops" },
  { id: "cat-2", name: "Bottoms" },
]

const tee = makeItem({
  id: "tee",
  name: "Blue Tee",
  season: "summer",
  categoryId: "cat-1",
  category: { id: "cat-1", name: "Tops" },
  colours: ["Blue"],
  thumbUrl: "https://s3.example/tee-thumb.jpg",
  fullUrl: "https://s3.example/tee-full.jpg",
})
const jeans = makeItem({
  id: "jeans",
  name: "Black Jeans",
  season: "winter",
  categoryId: "cat-2",
  category: { id: "cat-2", name: "Bottoms" },
  colours: ["Black", "Navy"],
  thumbUrl: null,
  fullUrl: null,
})
const jumper = makeItem({
  id: "jumper",
  name: "Red Jumper",
  season: "winter",
  categoryId: "cat-1",
  category: { id: "cat-1", name: "Tops" },
  colours: ["Red"],
  thumbUrl: "https://s3.example/jumper-thumb.jpg",
  fullUrl: "https://s3.example/jumper-full.jpg",
})
const items = [tee, jeans, jumper]

let replaceState: jest.SpyInstance

function setParams(query = "") {
  jest
    .mocked(useSearchParams)
    .mockReturnValue(new URLSearchParams(query) as never)
}

function renderGrid(list: WardrobeItem[] = items, query = "") {
  setParams(query)
  return render(<WardrobeGrid items={list} categories={categories} />)
}

function cardNames() {
  return screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)
}

async function openCard(
  user: ReturnType<typeof userEvent.setup>,
  name: string
) {
  await user.click(screen.getByRole("heading", { name }))
  return screen.findByRole("dialog")
}

async function closed() {
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
}

describe("WardrobeGrid", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/home")
    replaceState = jest.spyOn(window.history, "replaceState")
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  describe("empty wardrobe", () => {
    it("shows a friendly message and no cards", () => {
      renderGrid([])
      expect(
        screen.getByText(
          "Your wardrobe is empty. Add some items to get started!"
        )
      ).toBeVisible()
      expect(screen.queryAllByRole("heading")).toHaveLength(0)
    })

    it("shows the empty message even when filters are in the URL", () => {
      renderGrid([], "seasons=summer")
      expect(screen.getByText(/Your wardrobe is empty/)).toBeVisible()
      expect(screen.queryByText("No items match these filters.")).toBeNull()
      expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull()
    })
  })

  describe("showing items", () => {
    it("renders a card for each item in the given order", () => {
      renderGrid()
      expect(cardNames()).toEqual(["Blue Tee", "Black Jeans", "Red Jumper"])
    })

    it("renders the grid cards with thumbnails, not the open card", () => {
      renderGrid()
      expect(screen.getByRole("img", { name: "Blue Tee" })).toHaveAttribute(
        "src",
        "https://s3.example/tee-thumb.jpg"
      )
      expect(screen.getByText("No image")).toBeVisible()
      expect(screen.queryByTestId("item-dialog")).toBeNull()
      expect(screen.queryByRole("dialog")).toBeNull()
    })

    it("renders without React warnings such as duplicate keys", () => {
      const error = jest.spyOn(console, "error").mockImplementation(() => {})
      renderGrid()
      expect(error).not.toHaveBeenCalled()
    })

    it("renders a single item", () => {
      renderGrid([tee])
      expect(cardNames()).toEqual(["Blue Tee"])
    })

    it("shows no empty or no-match messages when there are items", () => {
      renderGrid()
      expect(screen.queryByText(/wardrobe is empty/)).toBeNull()
      expect(screen.queryByText("No items match these filters.")).toBeNull()
    })
  })

  describe("filters from the URL", () => {
    it("filters by season", () => {
      renderGrid(items, "seasons=winter")
      expect(cardNames()).toEqual(["Black Jeans", "Red Jumper"])
    })

    it("filters by category", () => {
      renderGrid(items, "categoryIds=cat-1")
      expect(cardNames()).toEqual(["Blue Tee", "Red Jumper"])
    })

    it("filters by colour", () => {
      renderGrid(items, "colours=Navy")
      expect(cardNames()).toEqual(["Black Jeans"])
    })

    it("matches any of several values within a filter", () => {
      renderGrid(items, "seasons=summer,winter&colours=Blue,Red")
      expect(cardNames()).toEqual(["Blue Tee", "Red Jumper"])
    })

    it("combines different filters", () => {
      renderGrid(items, "categoryIds=cat-1&seasons=winter")
      expect(cardNames()).toEqual(["Red Jumper"])
    })

    it("ignores unknown filter values and shows everything", () => {
      renderGrid(items, "seasons=monsoon&categoryIds=nope&colours=Chartreuse")
      expect(cardNames()).toEqual(["Blue Tee", "Black Jeans", "Red Jumper"])
    })

    it("updates when the filters change", () => {
      const { rerender } = renderGrid(items, "seasons=summer")
      expect(cardNames()).toEqual(["Blue Tee"])
      setParams("seasons=winter")
      rerender(<WardrobeGrid items={items} categories={categories} />)
      expect(cardNames()).toEqual(["Black Jeans", "Red Jumper"])
    })
  })

  describe("no matches", () => {
    it("explains that nothing matches and offers to clear the filters", () => {
      renderGrid(items, "seasons=spring")
      expect(screen.getByText("No items match these filters.")).toBeVisible()
      expect(
        screen.getByRole("button", { name: "Clear filters" })
      ).toBeVisible()
      expect(screen.queryAllByRole("heading")).toHaveLength(0)
    })

    it("clears the filters from the URL with Clear filters", async () => {
      const user = userEvent.setup()
      window.history.replaceState(null, "", "/home?seasons=spring")
      replaceState.mockClear()
      renderGrid(items, "seasons=spring")
      await user.click(screen.getByRole("button", { name: "Clear filters" }))
      expect(replaceState).toHaveBeenCalledTimes(1)
      expect(replaceState).toHaveBeenCalledWith(null, "", "/home")
      expect(window.location.search).toBe("")
    })

    it("shows the cards again once the filters are gone", () => {
      const { rerender } = renderGrid(items, "seasons=spring")
      setParams("")
      rerender(<WardrobeGrid items={items} categories={categories} />)
      expect(cardNames()).toEqual(["Blue Tee", "Black Jeans", "Red Jumper"])
    })
  })

  describe("opening an item", () => {
    it("opens a dialog with the full card when a grid card is clicked", async () => {
      const user = userEvent.setup()
      renderGrid()
      const dialog = await openCard(user, "Red Jumper")

      expect(
        within(dialog).getByRole("heading", { name: "Red Jumper" })
      ).toBeVisible()
      expect(
        within(dialog).getByRole("img", { name: "Red Jumper" })
      ).toHaveAttribute("src", "https://s3.example/jumper-full.jpg")
      expect(within(dialog).getByText("Season: Winter")).toBeVisible()
      expect(within(dialog).getByTestId("item-dialog")).toHaveAttribute(
        "data-existing-id",
        "jumper"
      )
      expect(within(dialog).getByTestId("delete-button")).toHaveAttribute(
        "data-item-id",
        "jumper"
      )
    })

    it("passes the categories to the edit dialog", async () => {
      const user = userEvent.setup()
      renderGrid()
      const dialog = await openCard(user, "Blue Tee")
      const attr = within(dialog)
        .getByTestId("item-dialog")
        .getAttribute("data-categories")
      expect(JSON.parse(attr!)).toEqual(categories)
    })

    it("opens the item that was clicked when several exist", async () => {
      const user = userEvent.setup()
      renderGrid()
      const dialog = await openCard(user, "Black Jeans")
      expect(
        within(dialog).getByRole("heading", { name: "Black Jeans" })
      ).toBeVisible()
      expect(
        within(dialog).queryByRole("heading", { name: "Blue Tee" })
      ).toBeNull()
    })

    it("opens from a filtered list", async () => {
      const user = userEvent.setup()
      renderGrid(items, "seasons=winter")
      const dialog = await openCard(user, "Red Jumper")
      expect(within(dialog).getByTestId("item-dialog")).toHaveAttribute(
        "data-existing-id",
        "jumper"
      )
    })

    it("closes with Escape and leaves the grid in place", async () => {
      const user = userEvent.setup()
      renderGrid()
      await openCard(user, "Blue Tee")
      await user.keyboard("{Escape}")
      await closed()
      expect(cardNames()).toEqual(["Blue Tee", "Black Jeans", "Red Jumper"])
    })

    it("closes with the Close button", async () => {
      const user = userEvent.setup()
      renderGrid()
      const dialog = await openCard(user, "Blue Tee")
      await user.click(within(dialog).getByRole("button", { name: "Close" }))
      await closed()
    })

    it("opens a different item after closing the first", async () => {
      const user = userEvent.setup()
      renderGrid()
      await openCard(user, "Blue Tee")
      await user.keyboard("{Escape}")
      await closed()

      const dialog = await openCard(user, "Black Jeans")
      expect(
        within(dialog).getByRole("heading", { name: "Black Jeans" })
      ).toBeVisible()
    })

    it("reopens the same item after closing it", async () => {
      const user = userEvent.setup()
      renderGrid()
      await openCard(user, "Blue Tee")
      await user.keyboard("{Escape}")
      await closed()
      const dialog = await openCard(user, "Blue Tee")
      expect(
        within(dialog).getByRole("heading", { name: "Blue Tee" })
      ).toBeVisible()
    })
  })

  describe("while an item is open", () => {
    it("shows updated details when the item changes", async () => {
      const user = userEvent.setup()
      const { rerender } = renderGrid()
      const dialog = await openCard(user, "Blue Tee")

      rerender(
        <WardrobeGrid
          items={[{ ...tee, name: "Navy Tee" }, jeans, jumper]}
          categories={categories}
        />
      )
      expect(
        await within(dialog).findByRole("heading", { name: "Navy Tee" })
      ).toBeVisible()
    })

    it("closes when the item disappears, for example after being deleted", async () => {
      const user = userEvent.setup()
      const { rerender } = renderGrid()
      await openCard(user, "Blue Tee")

      rerender(<WardrobeGrid items={[jeans, jumper]} categories={categories} />)
      await closed()
      expect(cardNames()).toEqual(["Black Jeans", "Red Jumper"])
    })

    it("closes and shows the empty message when the last item is deleted", async () => {
      const user = userEvent.setup()
      const { rerender } = renderGrid([tee])
      await openCard(user, "Blue Tee")
      rerender(<WardrobeGrid items={[]} categories={categories} />)
      await closed()
      expect(screen.getByText(/Your wardrobe is empty/)).toBeVisible()
    })

    it("stays open when the filters change to hide the open item", async () => {
      const user = userEvent.setup()
      const { rerender } = renderGrid()
      const dialog = await openCard(user, "Blue Tee")

      setParams("seasons=winter")
      rerender(<WardrobeGrid items={items} categories={categories} />)
      expect(
        within(dialog).getByRole("heading", { name: "Blue Tee" })
      ).toBeVisible()
    })
  })
})
