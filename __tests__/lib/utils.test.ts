import { capitalise, cn, getPaginationItems } from "@/lib/utils"

describe("cn", () => {
  it("joins class names", () => {
    expect(cn("a", "b")).toBe("a b")
  })

  it("returns an empty string when given nothing", () => {
    expect(cn()).toBe("")
  })

  it("drops falsy values", () => {
    expect(cn("a", undefined, null, false, "", "b")).toBe("a b")
  })

  it("includes object keys whose value is truthy", () => {
    expect(cn("a", { b: true, c: false })).toBe("a b")
  })

  it("flattens arrays", () => {
    expect(cn(["a", ["b", null]], "c")).toBe("a b c")
  })

  it("lets the later Tailwind class win a conflict", () => {
    expect(cn("px-2", "px-4")).toBe("px-4")
    expect(cn("text-red-500", "text-blue-500")).toBe("text-blue-500")
  })

  it("keeps Tailwind classes that do not conflict", () => {
    expect(cn("px-2", "py-4", "text-sm")).toBe("px-2 py-4 text-sm")
  })

  it("lets a caller override a component's default classes", () => {
    const base = "rounded-md bg-primary p-4"
    const override = "bg-destructive"
    expect(cn(base, override)).toBe("rounded-md p-4 bg-destructive")
  })
})

describe("capitalise", () => {
  it("uppercases the first letter", () => {
    expect(capitalise("summer")).toBe("Summer")
  })

  it("returns an empty string unchanged", () => {
    expect(capitalise("")).toBe("")
  })

  it("handles a single character", () => {
    expect(capitalise("a")).toBe("A")
  })

  it("leaves an already capitalised word alone", () => {
    expect(capitalise("Winter")).toBe("Winter")
  })

  it("does not change the rest of the string", () => {
    expect(capitalise("hELLO wORLD")).toBe("HELLO wORLD")
  })

  it("only capitalises the first word", () => {
    expect(capitalise("light blue")).toBe("Light blue")
  })

  it("leaves a leading non-letter alone", () => {
    expect(capitalise("1st")).toBe("1st")
    expect(capitalise(" a")).toBe(" a")
  })

  it("handles accented letters", () => {
    expect(capitalise("éte")).toBe("Éte")
  })
})

describe("getPaginationItems", () => {
  it("returns nothing when there are no pages", () => {
    expect(getPaginationItems(1, 0)).toEqual([])
  })

  it("returns nothing for a negative page count", () => {
    expect(getPaginationItems(1, -3)).toEqual([])
  })

  it("returns a single page", () => {
    expect(getPaginationItems(1, 1)).toEqual([1])
  })

  it("lists every page when there are only a few", () => {
    expect(getPaginationItems(1, 2)).toEqual([1, 2])
    expect(getPaginationItems(2, 3)).toEqual([1, 2, 3])
    expect(getPaginationItems(3, 5)).toEqual([1, 2, 3, 4, 5])
  })

  it("collapses the far end when on the first page", () => {
    expect(getPaginationItems(1, 10)).toEqual([1, 2, "ellipsis", 10])
  })

  it("collapses the near end when on the last page", () => {
    expect(getPaginationItems(10, 10)).toEqual([1, "ellipsis", 9, 10])
  })

  it("collapses both sides when in the middle", () => {
    expect(getPaginationItems(5, 10)).toEqual([
      1,
      "ellipsis",
      4,
      5,
      6,
      "ellipsis",
      10,
    ])
  })

  it("has no ellipsis when the window touches the first page", () => {
    expect(getPaginationItems(2, 10)).toEqual([1, 2, 3, "ellipsis", 10])
  })

  it("has no ellipsis when the window is adjacent to the first page", () => {
    expect(getPaginationItems(3, 10)).toEqual([1, 2, 3, 4, "ellipsis", 10])
  })

  it("has no ellipsis when the window is adjacent to the last page", () => {
    expect(getPaginationItems(8, 10)).toEqual([1, "ellipsis", 7, 8, 9, 10])
  })

  it("has no ellipsis when the window touches the last page", () => {
    expect(getPaginationItems(9, 10)).toEqual([1, "ellipsis", 8, 9, 10])
  })

  it("uses an ellipsis even when it hides a single page", () => {
    expect(getPaginationItems(4, 10)).toEqual([
      1,
      "ellipsis",
      3,
      4,
      5,
      "ellipsis",
      10,
    ])
  })

  it("shows only the first and last page for a current page below range", () => {
    expect(getPaginationItems(0, 5)).toEqual([1, "ellipsis", 5])
    expect(getPaginationItems(-4, 5)).toEqual([1, "ellipsis", 5])
  })

  it("shows only the first and last page for a current page above range", () => {
    expect(getPaginationItems(99, 5)).toEqual([1, "ellipsis", 5])
  })

  it("keeps the current page and its neighbours for every position", () => {
    for (let total = 1; total <= 30; total++) {
      for (let current = 1; current <= total; current++) {
        const items = getPaginationItems(current, total)
        const pages = items.filter((i): i is number => i !== "ellipsis")
        const expected = new Set(
          [1, total, current - 1, current, current + 1].filter(
            (p) => p >= 1 && p <= total
          )
        )
        expect(new Set(pages)).toEqual(expected)
      }
    }
  })

  it("always lists pages in ascending order without duplicates", () => {
    for (let total = 1; total <= 30; total++) {
      for (let current = 1; current <= total; current++) {
        const pages = getPaginationItems(current, total).filter(
          (i): i is number => i !== "ellipsis"
        )
        expect(pages).toEqual([...new Set(pages)].sort((a, b) => a - b))
      }
    }
  })

  it("places an ellipsis exactly where pages are skipped", () => {
    for (let total = 1; total <= 30; total++) {
      for (let current = 1; current <= total; current++) {
        const items = getPaginationItems(current, total)
        expect(items[0]).toBe(1)
        expect(items[items.length - 1]).toBe(total)
        items.forEach((item, i) => {
          if (item !== "ellipsis") return
          const before = items[i - 1] as number
          const after = items[i + 1] as number
          expect(after - before).toBeGreaterThan(1)
        })
        const numbers = items.filter((i): i is number => i !== "ellipsis")
        const gaps = numbers.filter((p, i) => i > 0 && p - numbers[i - 1] > 1)
        expect(items.filter((i) => i === "ellipsis")).toHaveLength(gaps.length)
      }
    }
  })
})
