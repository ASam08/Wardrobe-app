import { act, renderHook } from "@testing-library/react"
import { useSearchParams } from "next/navigation"
import { useItemFilters } from "@/hooks/use-item-filters"
import { filtersFromSearchParams } from "@/lib/filter-functions"

jest.mock("next/navigation", () => ({
  useSearchParams: jest.fn(),
}))
jest.mock("@/lib/filter-functions", () => {
  const actual = jest.requireActual("@/lib/filter-functions")
  return {
    ...actual,
    filtersFromSearchParams: jest.fn(actual.filtersFromSearchParams),
  }
})

const categories = [{ id: "cat-1" }, { id: "cat-2" }]

const setQuery = (query: string) =>
  jest
    .mocked(useSearchParams)
    .mockReturnValue(
      new URLSearchParams(query) as ReturnType<typeof useSearchParams>
    )

beforeEach(() => {
  setQuery("")
})

describe("filters", () => {
  it("are empty when the URL has no filter params", () => {
    const { result } = renderHook(() => useItemFilters(categories))
    expect(result.current.filters).toEqual({
      categoryIds: [],
      seasons: [],
      colours: [],
    })
  })

  it("are read from the URL", () => {
    setQuery("categoryIds=cat-1,cat-2&seasons=summer,winter&colours=Blue,Red")
    const { result } = renderHook(() => useItemFilters(categories))
    expect(result.current.filters).toEqual({
      categoryIds: ["cat-1", "cat-2"],
      seasons: ["summer", "winter"],
      colours: ["Blue", "Red"],
    })
  })

  it("ignore params that are not filters", () => {
    setQuery("page=2&sort=name&seasons=spring")
    const { result } = renderHook(() => useItemFilters(categories))
    expect(result.current.filters).toEqual({
      categoryIds: [],
      seasons: ["spring"],
      colours: [],
    })
  })

  it("drop category ids that are not in the given categories", () => {
    setQuery("categoryIds=cat-1,deleted,cat-2")
    const { result } = renderHook(() => useItemFilters(categories))
    expect(result.current.filters.categoryIds).toEqual(["cat-1", "cat-2"])
  })

  it("drop every category id when there are no categories", () => {
    setQuery("categoryIds=cat-1")
    const { result } = renderHook(() => useItemFilters([]))
    expect(result.current.filters.categoryIds).toEqual([])
  })

  it("drop unknown seasons and colours", () => {
    setQuery("seasons=summer,monsoon&colours=Blue,Chartreuse")
    const { result } = renderHook(() => useItemFilters(categories))
    expect(result.current.filters).toMatchObject({
      seasons: ["summer"],
      colours: ["Blue"],
    })
  })

  it("update when the URL changes", () => {
    setQuery("seasons=summer")
    const { result, rerender } = renderHook(() => useItemFilters(categories))
    expect(result.current.filters.seasons).toEqual(["summer"])
    setQuery("seasons=winter&colours=Red")
    rerender()
    expect(result.current.filters).toMatchObject({
      seasons: ["winter"],
      colours: ["Red"],
    })
  })

  it("update when the categories change", () => {
    setQuery("categoryIds=cat-1,cat-3")
    const { result, rerender } = renderHook(
      ({ cats }) => useItemFilters(cats),
      { initialProps: { cats: categories } }
    )
    expect(result.current.filters.categoryIds).toEqual(["cat-1"])
    rerender({ cats: [...categories, { id: "cat-3" }] })
    expect(result.current.filters.categoryIds).toEqual(["cat-1", "cat-3"])
  })

  it("keep the same object between renders when nothing changed", () => {
    setQuery("seasons=summer")
    const { result, rerender } = renderHook(() => useItemFilters(categories))
    const first = result.current.filters
    rerender()
    expect(result.current.filters).toBe(first)
  })

  it("are recomputed when the search params object changes", () => {
    setQuery("seasons=summer")
    const { result, rerender } = renderHook(() => useItemFilters(categories))
    const first = result.current.filters
    setQuery("seasons=summer")
    rerender()
    expect(result.current.filters).not.toBe(first)
    expect(result.current.filters).toEqual(first)
  })
})

describe("activeCount", () => {
  it("is zero with no filters", () => {
    const { result } = renderHook(() => useItemFilters(categories))
    expect(result.current.activeCount).toBe(0)
  })

  it("counts each selected category, season and colour", () => {
    setQuery("categoryIds=cat-1,cat-2&seasons=summer&colours=Blue,Red,Black")
    const { result } = renderHook(() => useItemFilters(categories))
    expect(result.current.activeCount).toBe(6)
  })

  it("counts a single kind of filter on its own", () => {
    setQuery("categoryIds=cat-1")
    expect(
      renderHook(() => useItemFilters(categories)).result.current.activeCount
    ).toBe(1)
    setQuery("seasons=spring,autumn")
    expect(
      renderHook(() => useItemFilters(categories)).result.current.activeCount
    ).toBe(2)
    setQuery("colours=Navy")
    expect(
      renderHook(() => useItemFilters(categories)).result.current.activeCount
    ).toBe(1)
  })

  it("does not count values that were filtered out as invalid", () => {
    setQuery("categoryIds=deleted&seasons=monsoon&colours=Chartreuse")
    const { result } = renderHook(() => useItemFilters(categories))
    expect(result.current.activeCount).toBe(0)
  })

  it("treats filter lists that are missing as empty", () => {
    jest
      .mocked(filtersFromSearchParams)
      .mockReturnValueOnce({ seasons: ["summer"] })
    const { result } = renderHook(() => useItemFilters(categories))
    expect(result.current.activeCount).toBe(1)
  })

  it("is zero when every filter list is missing", () => {
    jest.mocked(filtersFromSearchParams).mockReturnValueOnce({})
    const { result } = renderHook(() => useItemFilters(categories))
    expect(result.current.activeCount).toBe(0)
  })

  it("counts each list that is present when the others are missing", () => {
    jest
      .mocked(filtersFromSearchParams)
      .mockReturnValueOnce({ categoryIds: ["cat-1"] })
      .mockReturnValueOnce({ colours: ["Red", "Blue"] })
    expect(
      renderHook(() => useItemFilters(categories)).result.current.activeCount
    ).toBe(1)
    expect(
      renderHook(() => useItemFilters(categories)).result.current.activeCount
    ).toBe(2)
  })

  it("follows the URL", () => {
    setQuery("seasons=summer")
    const { result, rerender } = renderHook(() => useItemFilters(categories))
    expect(result.current.activeCount).toBe(1)
    setQuery("")
    rerender()
    expect(result.current.activeCount).toBe(0)
  })
})

describe("clearFilters", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/")
    jest.restoreAllMocks()
  })

  it("replaces the URL with the bare path", () => {
    window.history.replaceState(null, "", "/home?seasons=summer&colours=Blue")
    const replaceState = jest.spyOn(window.history, "replaceState")
    const { result } = renderHook(() => useItemFilters(categories))
    act(() => result.current.clearFilters())
    expect(replaceState).toHaveBeenCalledTimes(1)
    expect(replaceState).toHaveBeenCalledWith(null, "", "/home")
    expect(window.location.pathname).toBe("/home")
    expect(window.location.search).toBe("")
  })

  it("drops other query params and the hash too", () => {
    window.history.replaceState(
      null,
      "",
      "/home/admin?page=3&seasons=winter#top"
    )
    const { result } = renderHook(() => useItemFilters(categories))
    act(() => result.current.clearFilters())
    expect(window.location.pathname).toBe("/home/admin")
    expect(window.location.search).toBe("")
    expect(window.location.hash).toBe("")
  })

  it("replaces rather than pushes a history entry", () => {
    window.history.replaceState(null, "", "/home?seasons=summer")
    const push = jest.spyOn(window.history, "pushState")
    const lengthBefore = window.history.length
    const { result } = renderHook(() => useItemFilters(categories))
    act(() => result.current.clearFilters())
    expect(push).not.toHaveBeenCalled()
    expect(window.history.length).toBe(lengthBefore)
  })

  it("keeps the same function between renders", () => {
    const { result, rerender } = renderHook(() => useItemFilters(categories))
    const first = result.current.clearFilters
    rerender()
    expect(result.current.clearFilters).toBe(first)
  })
})
