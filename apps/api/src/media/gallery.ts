// Story 12.16o — an owner's photos for its public page, main one first.
import { MEDIA_WIDTHS } from "@armurier/shared"
import { and, asc, eq } from "drizzle-orm"
import { db } from "../db/client.js"
import { media } from "../db/schema.js"
import { type MediaOwnerType, mediaUrl } from "./service.js"

export interface GalleryImage {
  /** The widest rendition; the front derives its srcset from it. */
  url: string
  alt: string
  width: number
  height: number
}

export async function publicGallery(ownerType: MediaOwnerType, ownerId: string): Promise<GalleryImage[]> {
  const rows = await db
    .select({ id: media.id, widths: media.widths, alt: media.alt, width: media.width, height: media.height })
    .from(media)
    .where(and(eq(media.ownerType, ownerType), eq(media.ownerId, ownerId)))
    // The same order as the featured image (syncOwnerFeaturedImage): position 0 leads.
    .orderBy(asc(media.position), asc(media.createdAt))
  return rows.map((row) => ({
    url: mediaUrl(row.id, row.widths.at(-1) ?? MEDIA_WIDTHS[0]),
    alt: row.alt,
    width: row.width,
    height: row.height,
  }))
}
