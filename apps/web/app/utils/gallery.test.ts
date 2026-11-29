import { describe, expect, it } from "vitest"
import { galleryPhotos } from "./gallery"

const MEDIA = "/media/0b8a3f6e-1c2d-4e5f-8a9b-0c1d2e3f4a5b/960.webp"

// Story 12.16o: the product page shows every photo, not only the first.
describe("galleryPhotos", () => {
  it("keeps the gallery's order and each photo's own alt text", () => {
    const photos = galleryPhotos({
      slug: "carabine",
      name: "Carabine",
      featuredImageUrl: MEDIA,
      images: [
        { url: MEDIA, alt: "Vue de face", width: 1200, height: 800 },
        { url: MEDIA.replace("0b8a", "1c9b"), alt: "Côté droit", width: 800, height: 1200 },
      ],
    })
    expect(photos.map((photo) => photo.alt)).toEqual(["Vue de face", "Côté droit"])
    expect(photos[1]?.image.src).toBe(MEDIA.replace("0b8a", "1c9b"))
    expect(photos[1]).toMatchObject({ width: 800, height: 1200 })
  })

  it("falls back on the featured image, named after the product, when there is no gallery", () => {
    const photos = galleryPhotos({
      slug: "carabine",
      name: "Carabine",
      featuredImageUrl: "https://example.test/a.jpg",
      images: [],
    })
    expect(photos).toHaveLength(1)
    expect(photos[0]).toMatchObject({ alt: "Carabine" })
    expect(photos[0]?.image.src).toBe("https://example.test/a.jpg")
  })

  it("still shows the placeholder for a product without any image", () => {
    const photos = galleryPhotos({ slug: "carabine", name: "Carabine", featuredImageUrl: null, images: [] })
    expect(photos).toHaveLength(1)
    expect(photos[0]?.image.src).toBe(photos[0]?.image.fallback)
  })

  // Story 12.16p: the product frame is 4/3, so is the placeholder that fills it.
  it("sizes the placeholder to the product frame", () => {
    const [photo] = galleryPhotos({ slug: "carabine", name: "Carabine", featuredImageUrl: null, images: [] })
    expect(photo).toMatchObject({ width: 1200, height: 900 })
  })
})
