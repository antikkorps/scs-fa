// Story 12.16o — the photos a product page shows, main one first.
import type { ProductImage } from "~/types/product"
import { artworkImage, type ImageSource } from "./format"

/** Story 12.16p: the product page frames its photos in 4/3, whole (no crop). */
export const PRODUCT_FRAME = { width: 1200, height: 900 } as const

export interface GalleryPhoto {
  image: ImageSource
  alt: string
  width: number
  height: number
}

interface PhotographedProduct {
  slug: string
  name: string
  featuredImageUrl: string | null
  images: ProductImage[]
}

/**
 * The gallery, or the featured image alone for a product without one (a
 * legacy URL, or none: the placeholder then stands in, as on the cards).
 */
export function galleryPhotos(product: PhotographedProduct): GalleryPhoto[] {
  if (product.images.length === 0) {
    const { width, height } = PRODUCT_FRAME
    return [
      { image: artworkImage(product.featuredImageUrl, product.slug, width, height), alt: product.name, width, height },
    ]
  }
  return product.images.map((photo) => ({
    image: artworkImage(photo.url, product.slug, photo.width, photo.height),
    alt: photo.alt,
    width: photo.width,
    height: photo.height,
  }))
}
