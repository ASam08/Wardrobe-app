import type { WardrobeItem } from "@/lib/definitions"

export function makeItem(over: Partial<WardrobeItem> = {}): WardrobeItem {
  return {
    id: "item-1",
    name: "Blue Tee",
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-02"),
    userId: "user-1",
    season: "summer",
    categoryId: "cat-1",
    colours: ["Blue"],
    notes: null,
    category: { id: "cat-1", name: "Tops" },
    thumbUrl: "https://s3.example/thumb-1.jpg",
    fullUrl: "https://s3.example/full-1.jpg",
    imageId: "img-1",
    ...over,
  }
}
