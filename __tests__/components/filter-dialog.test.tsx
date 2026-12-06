import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useSearchParams } from "next/navigation"
import { FilterDialog } from "@/components/filter-dialog"
import { COLOUR_NAMES } from "@/lib/constants"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)

const categories = [
  { id: "cat-1", name: "tops" },
  { id: "cat-2", name: "bottoms" },
  { id: "cat-3", name: "outerwear" },
]

type User = ReturnType<typeof userEvent.setup>

let replaceState: jest.SpyInstance

function setParams(query = "") {
  jest
    .mocked(useSearchParams)
    .mockReturnValue(new URLSearchParams(query) as never)
}

function renderFilter(query = "") {
  setParams(query)
  return render(<FilterDialog categories={categories} />)
}

async function openDialog(user: User) {
  await user.click(screen.getByRole("button", { name: /^Filter/ }))
  const dialog = await screen.findByRole("dialog", { name: "Filter Items" })
  await waitFor(() =>
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
  )
  return dialog
}

async function chooseOptions(
  user: User,
  dialog: HTMLElement,
  field: RegExp,
  options: string[]
) {
  await user.click(within(dialog).getByRole("combobox", { name: field }))
  const listbox = await screen.findByRole("listbox")
  for (const name of options) {
    await user.click(within(listbox).getByRole("option", { name }))
  }
  await user.keyboard("{Escape}")
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull())
}

function triggerOf(dialog: HTMLElement, field: RegExp) {
  return within(dialog).getByRole("combobox", { name: field })
}

describe("FilterDialog", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/wardrobe")
    replaceState = jest.spyOn(window.history, "replaceState")
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  describe("trigger", () => {
    it("shows a closed dialog with an outline Filter button and no Clear button when nothing is active", () => {
      renderFilter()
      expect(screen.getByRole("button", { name: /^Filter/ })).toBeVisible()
      expect(screen.queryByRole("dialog")).toBeNull()
      expect(screen.queryByRole("button", { name: /Clear/ })).toBeNull()
    })

    it("uses the outline variant when there are no active filters", () => {
      renderFilter()
      const button = screen.getByRole("button", { name: /^Filter/ })
      expect(button.className).toContain("bg-background")
      expect(button.className).not.toContain("bg-primary")
    })

    it("uses the default variant when filters are active", () => {
      renderFilter("seasons=summer")
      const button = screen.getByRole("button", { name: /^Filter/ })
      expect(button.className).toContain("bg-primary")
      expect(button.className).not.toContain("bg-background")
    })

    it.each([
      ["categories", "categoryIds=cat-1"],
      ["seasons", "seasons=winter"],
      ["colours", "colours=Red"],
    ])("treats active %s as an active filter", (_label, query) => {
      renderFilter(query)
      expect(screen.getByRole("button", { name: /Clear/ })).toBeVisible()
    })

    it("ignores unknown filter values in the URL", () => {
      renderFilter("categoryIds=nope&seasons=monsoon&colours=Chartreuse")
      expect(screen.queryByRole("button", { name: /Clear/ })).toBeNull()
    })
  })

  describe("opening and closing", () => {
    it("opens the dialog with the three filter fields and their placeholders", async () => {
      const user = userEvent.setup()
      renderFilter()
      const dialog = await openDialog(user)
      expect(
        within(dialog).getByRole("heading", { name: "Filter Items" })
      ).toBeVisible()
      expect(triggerOf(dialog, /Categories/)).toHaveTextContent(
        "Select categories"
      )
      expect(triggerOf(dialog, /Seasons/)).toHaveTextContent("Select seasons")
      expect(triggerOf(dialog, /Colours/)).toHaveTextContent("Select colours")
      expect(
        within(dialog).getByRole("button", { name: "Reset" })
      ).toBeVisible()
      expect(
        within(dialog).getByRole("button", { name: "Apply Filters" })
      ).toBeVisible()
    })

    it("closes the dialog with the Close button without changing the URL", async () => {
      const user = userEvent.setup()
      renderFilter()
      const dialog = await openDialog(user)
      await user.click(within(dialog).getByRole("button", { name: "Close" }))
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
      expect(replaceState).not.toHaveBeenCalled()
    })

    it("closes the dialog with Escape without changing the URL", async () => {
      const user = userEvent.setup()
      renderFilter()
      await openDialog(user)
      await user.keyboard("{Escape}")
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
      expect(replaceState).not.toHaveBeenCalled()
    })

    it("prefills the fields from the current URL filters", async () => {
      const user = userEvent.setup()
      renderFilter("categoryIds=cat-2&seasons=summer&colours=Red")
      const dialog = await openDialog(user)
      expect(triggerOf(dialog, /Categories/)).toHaveTextContent("Bottoms")
      expect(triggerOf(dialog, /Seasons/)).toHaveTextContent("Summer")
      expect(triggerOf(dialog, /Colours/)).toHaveTextContent("Red")
    })

    it("shows every category, season and colour as an option", async () => {
      const user = userEvent.setup()
      renderFilter()
      const dialog = await openDialog(user)

      await user.click(triggerOf(dialog, /Categories/))
      let listbox = await screen.findByRole("listbox")
      expect(
        within(listbox)
          .getAllByRole("option")
          .map((o) => o.textContent)
      ).toEqual(["Tops", "Bottoms", "Outerwear"])
      await user.keyboard("{Escape}")
      await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull())

      await user.click(triggerOf(dialog, /Seasons/))
      listbox = await screen.findByRole("listbox")
      expect(
        within(listbox)
          .getAllByRole("option")
          .map((o) => o.textContent)
      ).toEqual(["Spring", "Summer", "Autumn", "Winter"])
      await user.keyboard("{Escape}")
      await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull())

      await user.click(triggerOf(dialog, /Colours/))
      listbox = await screen.findByRole("listbox")
      expect(
        within(listbox)
          .getAllByRole("option")
          .map((o) => o.textContent)
      ).toEqual([...COLOUR_NAMES])
    })

    it("renders a coloured dot beside each colour option", async () => {
      const user = userEvent.setup()
      renderFilter()
      const dialog = await openDialog(user)
      await user.click(triggerOf(dialog, /Colours/))
      const listbox = await screen.findByRole("listbox")
      const dot = within(listbox)
        .getByRole("option", { name: "Navy" })
        .querySelector("span.rounded-full") as HTMLElement
      expect(dot).not.toBeNull()
      expect(dot.style.backgroundColor).toBe("rgb(0, 0, 128)")
    })

    it("discards unapplied selections when the dialog is closed and reopened", async () => {
      const user = userEvent.setup()
      renderFilter()
      let dialog = await openDialog(user)
      await chooseOptions(user, dialog, /Seasons/, ["Winter"])
      expect(triggerOf(dialog, /Seasons/)).toHaveTextContent("Winter")
      await user.keyboard("{Escape}")
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())

      dialog = await openDialog(user)
      expect(triggerOf(dialog, /Seasons/)).toHaveTextContent("Select seasons")
    })

    it("resets to the current URL filters rather than blank when reopened", async () => {
      const user = userEvent.setup()
      renderFilter("seasons=summer")
      let dialog = await openDialog(user)
      await user.click(within(dialog).getByRole("button", { name: "Reset" }))
      expect(triggerOf(dialog, /Seasons/)).toHaveTextContent("Select seasons")
      await user.keyboard("{Escape}")
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())

      dialog = await openDialog(user)
      expect(triggerOf(dialog, /Seasons/)).toHaveTextContent("Summer")
    })
  })

  describe("selecting", () => {
    it("supports selecting several options in a field", async () => {
      const user = userEvent.setup()
      renderFilter()
      const dialog = await openDialog(user)
      await chooseOptions(user, dialog, /Categories/, ["Tops", "Outerwear"])
      expect(triggerOf(dialog, /Categories/)).toHaveTextContent(
        "Tops, Outerwear"
      )
    })

    it("marks selected options as selected and deselects on a second click", async () => {
      const user = userEvent.setup()
      renderFilter()
      const dialog = await openDialog(user)
      await user.click(triggerOf(dialog, /Seasons/))
      const listbox = await screen.findByRole("listbox")
      const summer = within(listbox).getByRole("option", { name: "Summer" })
      await user.click(summer)
      await waitFor(() =>
        expect(summer).toHaveAttribute("aria-selected", "true")
      )
      await user.click(summer)
      await waitFor(() =>
        expect(summer).toHaveAttribute("aria-selected", "false")
      )
    })

    it("does not touch the URL until the filters are applied", async () => {
      const user = userEvent.setup()
      renderFilter()
      const dialog = await openDialog(user)
      await chooseOptions(user, dialog, /Colours/, ["Red"])
      expect(replaceState).not.toHaveBeenCalled()
      expect(window.location.search).toBe("")
    })
  })

  describe("applying", () => {
    it("writes all selected filters to the query string and closes the dialog", async () => {
      const user = userEvent.setup()
      renderFilter()
      const dialog = await openDialog(user)
      await chooseOptions(user, dialog, /Categories/, ["Tops", "Bottoms"])
      await chooseOptions(user, dialog, /Seasons/, ["Summer", "Winter"])
      await chooseOptions(user, dialog, /Colours/, ["Red", "Navy"])
      await user.click(
        within(dialog).getByRole("button", { name: "Apply Filters" })
      )

      await waitFor(() => expect(replaceState).toHaveBeenCalledTimes(1))
      const params = new URLSearchParams(window.location.search)
      expect(params.get("categoryIds")).toBe("cat-1,cat-2")
      expect(params.get("seasons")).toBe("summer,winter")
      expect(params.get("colours")).toBe("Red,Navy")
      expect(window.location.pathname).toBe("/wardrobe")
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    })

    it("calls replaceState with a null state and a query-string-only URL", async () => {
      const user = userEvent.setup()
      renderFilter()
      const dialog = await openDialog(user)
      await chooseOptions(user, dialog, /Seasons/, ["Spring"])
      await user.click(
        within(dialog).getByRole("button", { name: "Apply Filters" })
      )
      await waitFor(() =>
        expect(replaceState).toHaveBeenCalledWith(null, "", "?seasons=spring")
      )
    })

    it.each([
      ["categories", /Categories/, "Tops", "?categoryIds=cat-1"],
      ["seasons", /Seasons/, "Autumn", "?seasons=autumn"],
      ["colours", /Colours/, "Mustard", "?colours=Mustard"],
    ])(
      "only includes %s when only that field is set",
      async (_label, field, option, expected) => {
        const user = userEvent.setup()
        renderFilter()
        const dialog = await openDialog(user)
        await chooseOptions(user, dialog, field, [option])
        await user.click(
          within(dialog).getByRole("button", { name: "Apply Filters" })
        )
        await waitFor(() =>
          expect(replaceState).toHaveBeenCalledWith(null, "", expected)
        )
      }
    )

    it("uses the bare pathname when nothing is selected", async () => {
      const user = userEvent.setup()
      renderFilter()
      const dialog = await openDialog(user)
      await user.click(
        within(dialog).getByRole("button", { name: "Apply Filters" })
      )
      await waitFor(() =>
        expect(replaceState).toHaveBeenCalledWith(null, "", "/wardrobe")
      )
      expect(window.location.search).toBe("")
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    })

    it("applies the existing URL filters unchanged when nothing is edited", async () => {
      const user = userEvent.setup()
      renderFilter("categoryIds=cat-2,cat-3&seasons=summer&colours=Red,Blue")
      const dialog = await openDialog(user)
      await user.click(
        within(dialog).getByRole("button", { name: "Apply Filters" })
      )
      await waitFor(() => expect(replaceState).toHaveBeenCalledTimes(1))
      const params = new URLSearchParams(window.location.search)
      expect(params.get("categoryIds")).toBe("cat-2,cat-3")
      expect(params.get("seasons")).toBe("summer")
      expect(params.get("colours")).toBe("Red,Blue")
    })

    it("drops a field from the query string when it is cleared by deselecting", async () => {
      const user = userEvent.setup()
      renderFilter("seasons=summer&colours=Red")
      const dialog = await openDialog(user)
      await chooseOptions(user, dialog, /Seasons/, ["Summer"])
      await user.click(
        within(dialog).getByRole("button", { name: "Apply Filters" })
      )
      await waitFor(() =>
        expect(replaceState).toHaveBeenCalledWith(null, "", "?colours=Red")
      )
    })

    it("preserves the current pathname when clearing everything", async () => {
      window.history.replaceState(null, "", "/wardrobe/items")
      replaceState.mockClear()
      const user = userEvent.setup()
      renderFilter("seasons=summer")
      const dialog = await openDialog(user)
      await user.click(within(dialog).getByRole("button", { name: "Reset" }))
      await user.click(
        within(dialog).getByRole("button", { name: "Apply Filters" })
      )
      await waitFor(() =>
        expect(replaceState).toHaveBeenCalledWith(null, "", "/wardrobe/items")
      )
    })

    it("submits with the Enter key from a field", async () => {
      const user = userEvent.setup()
      renderFilter()
      const dialog = await openDialog(user)
      await chooseOptions(user, dialog, /Seasons/, ["Winter"])
      within(dialog).getByRole("button", { name: "Apply Filters" }).focus()
      await user.keyboard("{Enter}")
      await waitFor(() =>
        expect(replaceState).toHaveBeenCalledWith(null, "", "?seasons=winter")
      )
    })
  })

  describe("reset", () => {
    it("clears every field in the form without applying anything", async () => {
      const user = userEvent.setup()
      renderFilter("categoryIds=cat-1&seasons=summer&colours=Red")
      const dialog = await openDialog(user)
      await user.click(within(dialog).getByRole("button", { name: "Reset" }))

      expect(triggerOf(dialog, /Categories/)).toHaveTextContent(
        "Select categories"
      )
      expect(triggerOf(dialog, /Seasons/)).toHaveTextContent("Select seasons")
      expect(triggerOf(dialog, /Colours/)).toHaveTextContent("Select colours")
      expect(replaceState).not.toHaveBeenCalled()
      expect(screen.getByRole("dialog")).toBeVisible()
    })

    it("does not submit the form", async () => {
      const user = userEvent.setup()
      renderFilter()
      const dialog = await openDialog(user)
      await user.click(within(dialog).getByRole("button", { name: "Reset" }))
      expect(replaceState).not.toHaveBeenCalled()
    })

    it("clears selections made in the dialog", async () => {
      const user = userEvent.setup()
      renderFilter()
      const dialog = await openDialog(user)
      await chooseOptions(user, dialog, /Seasons/, ["Winter"])
      await chooseOptions(user, dialog, /Colours/, ["Red"])
      await user.click(within(dialog).getByRole("button", { name: "Reset" }))
      expect(triggerOf(dialog, /Seasons/)).toHaveTextContent("Select seasons")
      expect(triggerOf(dialog, /Colours/)).toHaveTextContent("Select colours")
    })

    it("lets reset-then-apply produce a clean URL", async () => {
      const user = userEvent.setup()
      renderFilter("categoryIds=cat-1&seasons=summer&colours=Red")
      const dialog = await openDialog(user)
      await user.click(within(dialog).getByRole("button", { name: "Reset" }))
      await chooseOptions(user, dialog, /Colours/, ["Blue"])
      await user.click(
        within(dialog).getByRole("button", { name: "Apply Filters" })
      )
      await waitFor(() =>
        expect(replaceState).toHaveBeenCalledWith(null, "", "?colours=Blue")
      )
    })
  })

  describe("clear button", () => {
    it("strips the query string, keeping the pathname", async () => {
      const user = userEvent.setup()
      window.history.replaceState(null, "", "/wardrobe?seasons=summer")
      replaceState.mockClear()
      renderFilter("seasons=summer")
      await user.click(screen.getByRole("button", { name: /Clear/ }))
      expect(replaceState).toHaveBeenCalledTimes(1)
      expect(replaceState).toHaveBeenCalledWith(null, "", "/wardrobe")
      expect(window.location.search).toBe("")
    })

    it("does not open the dialog", async () => {
      const user = userEvent.setup()
      renderFilter("colours=Red")
      await user.click(screen.getByRole("button", { name: /Clear/ }))
      expect(screen.queryByRole("dialog")).toBeNull()
    })
  })
})
