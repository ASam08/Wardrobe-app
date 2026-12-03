import type { ColourName } from "@/lib/constants"
import type { Season, WardrobeItem } from "@/lib/definitions"
import { applyFilters, filtersFromSearchParams } from "@/lib/filter-functions"

let nextId = 0

const item = (over: Partial<WardrobeItem> = {}): WardrobeItem => ({
  id: `item-${nextId++}`,
  name: "Shirt",
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
  userId: "user-1",
  season: null,
  categoryId: null,
  colours: null,
  notes: null,
  category: null,
  thumbUrl: null,
  fullUrl: null,
  imageId: null,
  ...over,
})

const ids = (items: WardrobeItem[]) => items.map((i) => i.id)

describe("filtersFromSearchParams", () => {
  const valid = new Set(["cat-1", "cat-2", "cat-3"])
  const parse = (query: string, categories = valid) =>
    filtersFromSearchParams(new URLSearchParams(query), categories)

  it("returns empty lists when no filters are in the URL", () => {
    expect(parse("")).toEqual({ categoryIds: [], seasons: [], colours: [] })
  })

  it("reads comma-separated values for each filter", () => {
    expect(
      parse("categoryIds=cat-1,cat-2&seasons=summer,winter&colours=Red,Blue")
    ).toEqual({
      categoryIds: ["cat-1", "cat-2"],
      seasons: ["summer", "winter"],
      colours: ["Red", "Blue"],
    })
  })

  it("reads a single value", () => {
    expect(parse("seasons=autumn")).toEqual({
      categoryIds: [],
      seasons: ["autumn"],
      colours: [],
    })
  })

  it("keeps the order given in the URL", () => {
    expect(parse("colours=Blue,Red,Black").colours).toEqual([
      "Blue",
      "Red",
      "Black",
    ])
  })

  it("ignores empty segments", () => {
    expect(parse("seasons=summer,,winter,").seasons).toEqual([
      "summer",
      "winter",
    ])
    expect(parse("seasons=,").seasons).toEqual([])
    expect(parse("seasons=").seasons).toEqual([])
  })

  it("drops category ids that are not in the valid set", () => {
    expect(parse("categoryIds=cat-1,gone,cat-3").categoryIds).toEqual([
      "cat-1",
      "cat-3",
    ])
  })

  it("drops every category when none are valid", () => {
    expect(parse("categoryIds=cat-1,cat-2", new Set()).categoryIds).toEqual([])
  })

  it("drops unknown seasons", () => {
    expect(parse("seasons=summer,monsoon,winter").seasons).toEqual([
      "summer",
      "winter",
    ])
  })

  it("drops unknown colours", () => {
    expect(parse("colours=Red,Chartreuse,Blue").colours).toEqual([
      "Red",
      "Blue",
    ])
  })

  it("matches seasons and colours case-sensitively", () => {
    expect(parse("seasons=Summer").seasons).toEqual([])
    expect(parse("colours=red,RED").colours).toEqual([])
    expect(parse("colours=Red").colours).toEqual(["Red"])
  })

  it("does not trim whitespace around values", () => {
    expect(parse("seasons=summer, winter").seasons).toEqual(["summer"])
  })

  it("ignores unrelated parameters", () => {
    expect(parse("page=2&sort=name&season=summer&colour=Red")).toEqual({
      categoryIds: [],
      seasons: [],
      colours: [],
    })
  })

  it("only needs a get method, like Next's read-only search params", () => {
    const params = {
      get: (key: string) => (key === "seasons" ? "winter" : null),
    }
    expect(filtersFromSearchParams(params, valid)).toEqual({
      categoryIds: [],
      seasons: ["winter"],
      colours: [],
    })
  })

  it("reads the first value when a parameter is repeated", () => {
    expect(parse("seasons=summer&seasons=winter").seasons).toEqual(["summer"])
  })
})

describe("applyFilters", () => {
  const summerRed = item({
    name: "Summer red",
    season: "summer",
    categoryId: "tops",
    colours: ["Red"],
  })
  const winterBlue = item({
    name: "Winter blue",
    season: "winter",
    categoryId: "coats",
    colours: ["Blue", "Black"],
  })
  const bare = item({ name: "Bare" })
  const all = [summerRed, winterBlue, bare]

  it("returns every item when no filter is set", () => {
    expect(applyFilters(all, {})).toEqual(all)
    expect(
      applyFilters(all, { categoryIds: [], seasons: [], colours: [] })
    ).toEqual(all)
  })

  it("treats undefined lists as no filter", () => {
    expect(
      applyFilters(all, {
        categoryIds: undefined,
        seasons: undefined,
        colours: undefined,
      })
    ).toEqual(all)
  })

  it("returns a new array and leaves the input untouched", () => {
    const input = [...all]
    const result = applyFilters(input, { seasons: ["summer"] })
    expect(result).not.toBe(input)
    expect(input).toEqual(all)
    expect(applyFilters(input, {})).not.toBe(input)
  })

  it("returns an empty list for no items", () => {
    expect(applyFilters([], { seasons: ["summer"] })).toEqual([])
  })

  describe("by category", () => {
    it("keeps items in the chosen category", () => {
      expect(ids(applyFilters(all, { categoryIds: ["tops"] }))).toEqual([
        summerRed.id,
      ])
    })

    it("keeps items in any of several chosen categories", () => {
      expect(
        ids(applyFilters(all, { categoryIds: ["tops", "coats"] }))
      ).toEqual([summerRed.id, winterBlue.id])
    })

    it("excludes uncategorised items", () => {
      expect(applyFilters([bare], { categoryIds: ["tops"] })).toEqual([])
    })

    it("excludes items in other categories", () => {
      expect(applyFilters(all, { categoryIds: ["shoes"] })).toEqual([])
    })
  })

  describe("by season", () => {
    it("keeps items in the chosen season", () => {
      expect(ids(applyFilters(all, { seasons: ["winter"] }))).toEqual([
        winterBlue.id,
      ])
    })

    it("keeps items in any of several chosen seasons", () => {
      expect(ids(applyFilters(all, { seasons: ["summer", "winter"] }))).toEqual(
        [summerRed.id, winterBlue.id]
      )
    })

    it("excludes items with no season", () => {
      expect(applyFilters([bare], { seasons: ["summer"] })).toEqual([])
    })

    it("excludes items in other seasons", () => {
      expect(applyFilters(all, { seasons: ["spring" as Season] })).toEqual([])
    })
  })

  describe("by colour", () => {
    it("keeps items that have the chosen colour", () => {
      expect(ids(applyFilters(all, { colours: ["Red"] }))).toEqual([
        summerRed.id,
      ])
    })

    it("matches an item with several colours on any one of them", () => {
      expect(ids(applyFilters(all, { colours: ["Black"] }))).toEqual([
        winterBlue.id,
      ])
      expect(ids(applyFilters(all, { colours: ["Blue"] }))).toEqual([
        winterBlue.id,
      ])
    })

    it("keeps items that have any of several chosen colours", () => {
      expect(ids(applyFilters(all, { colours: ["Red", "Black"] }))).toEqual([
        summerRed.id,
        winterBlue.id,
      ])
    })

    it("excludes items with no matching colour", () => {
      expect(applyFilters(all, { colours: ["Green" as ColourName] })).toEqual(
        []
      )
    })

    it("excludes items whose colours are null or empty", () => {
      const empty = item({ colours: [] })
      expect(applyFilters([bare, empty], { colours: ["Red"] })).toEqual([])
    })
  })

  describe("combined", () => {
    it("requires every active filter to match", () => {
      expect(
        ids(
          applyFilters(all, {
            categoryIds: ["tops"],
            seasons: ["summer"],
            colours: ["Red"],
          })
        )
      ).toEqual([summerRed.id])
    })

    it("excludes an item that matches only some of the filters", () => {
      expect(
        applyFilters(all, {
          categoryIds: ["tops"],
          seasons: ["winter"],
        })
      ).toEqual([])
      expect(
        applyFilters(all, { seasons: ["summer"], colours: ["Blue"] })
      ).toEqual([])
      expect(
        applyFilters(all, { categoryIds: ["coats"], colours: ["Red"] })
      ).toEqual([])
    })

    it("only applies the filters that are set", () => {
      expect(
        ids(applyFilters(all, { seasons: ["summer", "winter"], colours: [] }))
      ).toEqual([summerRed.id, winterBlue.id])
    })

    it("keeps the original order of the items", () => {
      const reversed = [winterBlue, summerRed]
      expect(
        ids(applyFilters(reversed, { seasons: ["summer", "winter"] }))
      ).toEqual([winterBlue.id, summerRed.id])
    })
  })
})

describe("filtering from a URL", () => {
  it("applies the filters parsed from search params", () => {
    const tops = item({
      season: "summer",
      categoryId: "cat-1",
      colours: ["Red"],
    })
    const coat = item({
      season: "winter",
      categoryId: "cat-2",
      colours: ["Red"],
    })
    const filters = filtersFromSearchParams(
      new URLSearchParams(
        "categoryIds=cat-1,stale&seasons=summer,bogus&colours=Red"
      ),
      new Set(["cat-1", "cat-2"])
    )
    expect(ids(applyFilters([tops, coat], filters))).toEqual([tops.id])
  })

  it("shows everything when the URL holds only invalid values", () => {
    const items = [item({ season: "summer" }), item({ season: "winter" })]
    const filters = filtersFromSearchParams(
      new URLSearchParams("seasons=bogus&colours=nope&categoryIds=stale"),
      new Set()
    )
    expect(applyFilters(items, filters)).toEqual(items)
  })
})
