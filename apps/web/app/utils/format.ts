// Pure presentation helpers — unit-tested in format.test.ts.

import { type ArtworkOrientation, isMediaOgUrl, MEDIA_OG_SIZE, mediaOgImage, mediaSrcset } from "@armurier/shared"

/** NaN counts as absent: a failed computation must not print "NaN". */
function isMissing(value: number | null | undefined): value is null | undefined {
  return value === null || value === undefined || Number.isNaN(value)
}

const EUROS = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" })

/** Format an amount as EUR (fr-FR), or an em dash when absent. */
export function formatEuros(amount: number | null | undefined): string {
  if (isMissing(amount)) return "—"
  return EUROS.format(amount)
}

const PERCENT = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 2 })
const NUMBER = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 })

/** "12 produits" / "1 produit" / "0 produit": the noun agrees with the count, French style. */
export function plural(n: number, singular: string, pluralForm = `${singular}s`): string {
  return `${n.toLocaleString("fr-FR")} ${n > 1 ? pluralForm : singular}`
}

/** Format a percentage expressed as 0–100 (the API's `…Pct` fields), e.g. "66,67 %". */
export function formatPercent(pct: number | null | undefined): string {
  if (isMissing(pct)) return "—"
  return PERCENT.format(pct / 100)
}

/** Format a plain number in fr-FR (decimal comma, grouped thousands), or an em dash when absent. */
export function formatNumber(value: number | null | undefined): string {
  if (isMissing(value)) return "—"
  return NUMBER.format(value)
}

const DATETIME = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" })
const DATE = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" })

/** Format an ISO date string as a fr-FR date+time, or an em dash when absent/invalid. */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—"
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "—" : DATETIME.format(d)
}

/** Format an ISO date string as a fr-FR date (no time), or an em dash when absent/invalid. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—"
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "—" : DATE.format(d)
}

const TIME = new Intl.DateTimeFormat("fr-FR", { timeStyle: "short" })

/** Format an ISO date string as a fr-FR time of day ("10:12"), or an em dash when absent/invalid. */
export function formatTime(iso: string | null | undefined): string {
  if (!iso) return "—"
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "—" : TIME.format(d)
}

/** A remaining duration as "m:ss", rounded up to the second and never negative (story 12.9a). */
export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, "0")}`
}

/** Small deterministic string hash (FNV-ish) used to vary the placeholder accent. */
function seedHash(seed: string): number {
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (Math.imul(h, 31) + seed.charCodeAt(i)) >>> 0
  return h
}

/**
 * Deterministic, self-contained placeholder for an artwork without an image yet.
 * Returns an inline SVG data URI (no network) on the dark "gallery" palette with
 * a brass aperture/target motif — on-brand and reliable offline, unlike a remote
 * photo service. The accent shade varies per seed for subtle variety.
 */
export function fallbackImage(seed: string, w = 800, h = 1000): string {
  const hash = seedHash(seed)
  const lightness = 40 + (hash % 12) // brass-ish, 40–51%
  const accent = `hsl(40 46% ${lightness}%)`
  const cx = Math.round(w / 2)
  const cy = Math.round(h / 2)
  const r = Math.round(Math.min(w, h) * 0.2)
  const arm = Math.round(r * 1.5)
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<defs><radialGradient id="g" cx="50%" cy="42%" r="78%">` +
    `<stop offset="0%" stop-color="#1c1c21"/><stop offset="100%" stop-color="#0e0e10"/>` +
    `</radialGradient></defs>` +
    `<rect width="${w}" height="${h}" fill="url(#g)"/>` +
    `<g fill="none" stroke="${accent}" stroke-opacity="0.5">` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" stroke-width="2"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${Math.round(r * 0.58)}" stroke-width="1.5"/>` +
    `<line x1="${cx}" y1="${cy - arm}" x2="${cx}" y2="${cy + arm}" stroke-width="1"/>` +
    `<line x1="${cx - arm}" y1="${cy}" x2="${cx + arm}" y2="${cy}" stroke-width="1"/>` +
    `</g></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

/**
 * Absolute URL for an `og:image`, or `undefined` when there is no real image.
 *
 * ⚠️ Never pass `artworkImage().src` here. When a piece has no visual that is
 * the inline SVG placeholder — a `data:` URI, which every crawler ignores, so
 * the page ships a share card that looks configured and renders as nothing.
 * Omitting the tag is the honest state. Open Graph also requires an absolute
 * URL, which `featuredImageUrl` (site-relative) is not on its own.
 *
 * An uploaded visual is shared through its 1200×630 JPEG card rather than its
 * raw WebP: the size networks crop to, in the format all of them read.
 */
export function ogImageUrl(featuredImageUrl: string | null | undefined, siteUrl: string): string | undefined {
  if (!featuredImageUrl) return undefined
  const image = mediaOgImage(featuredImageUrl) ?? featuredImageUrl
  return image.startsWith("http") ? image : `${siteUrl}${image}`
}

/**
 * The images a page's structured data names (SEO audit 2026-11-15, finding 8):
 * the stored URL is the widest rendition, so it goes first, at full
 * resolution; the letterboxed share card follows as a landscape alternative.
 * Absolute, and nothing rather than a placeholder.
 */
export function jsonLdImages(
  featuredImageUrl: string | null | undefined,
  siteUrl: string,
  // Story 12.16o: the whole gallery; the main visual in it is not repeated.
  gallery: readonly string[] = [],
): string[] | undefined {
  if (!featuredImageUrl) return undefined
  const absolute = (url: string) => (url.startsWith("http") ? url : `${siteUrl}${url}`)
  const card = mediaOgImage(featuredImageUrl)
  const main = card ? [featuredImageUrl, card] : [featuredImageUrl]
  const others = gallery.filter((url) => url !== featuredImageUrl)
  return [...main, ...others].map(absolute)
}

/** The `og:image` size when it is known — a share card's; stating a wrong one is worse than none. */
export function ogImageSize(url: string | undefined): { width: number; height: number } | undefined {
  return isMediaOgUrl(url) ? { ...MEDIA_OG_SIZE } : undefined
}

/**
 * Artwork image: the backend-provided URL when set, else a deterministic
 * placeholder — plus that placeholder, so a caller can hand it to
 * `v-img-fallback`.
 *
 * ⚠️ An absent URL and a URL that fails to load are two different states, and
 * only the first one used to be handled. A stored image the storage can no
 * longer serve (object gone, credentials rotated, provider down) left the
 * browser rendering the alt text across the grid. Both states must land on the
 * same placeholder, which is why the fallback travels with the src.
 */
export function artworkImage(
  featuredImageUrl: string | null | undefined,
  seed: string,
  w = 1200,
  h = 1500,
): ImageSource {
  const fallback = fallbackImage(seed, w, h)
  const src = featuredImageUrl && featuredImageUrl.length > 0 ? featuredImageUrl : fallback
  // Story 9.6: every width the upload produced, in AVIF and WebP, so the
  // browser fetches the file the layout needs — not the 1400px one on a phone.
  return { src, fallback, avifSrcset: mediaSrcset(src, "avif"), webpSrcset: mediaSrcset(src, "webp") }
}

/**
 * What an image component needs: the default `src`, the placeholder for when
 * it fails, and — for a catalogue rendition — one `srcset` per format (null for
 * a placeholder, a legacy upload or an external URL, which have none).
 */
export interface ImageSource {
  src: string
  fallback: string
  avifSrcset: string | null
  webpSrcset: string | null
}

/**
 * Display geometry for an artwork orientation: the CSS `aspect-ratio` plus the
 * intrinsic `width`/`height` to set on the <img> (avoids layout shift and sizes
 * the placeholder/`artworkImage` request to match). The catalogue mixes portrait
 * and landscape pieces, so the media adapts instead of cropping into a fixed box.
 */
export function artworkGeometry(orientation: ArtworkOrientation): {
  ratio: string
  width: number
  height: number
} {
  switch (orientation) {
    case "landscape":
      return { ratio: "3 / 2", width: 1200, height: 800 }
    case "square":
      return { ratio: "1 / 1", width: 1000, height: 1000 }
    default:
      return { ratio: "4 / 5", width: 800, height: 1000 }
  }
}

/**
 * Uniform geometry for catalogue cards. Every card shares one ratio so the grid
 * reads as an even gallery hang; the image fills it with `object-fit: cover`
 * (mixed orientations are cropped to the card box). The detail page keeps each
 * piece's true orientation via {@link artworkGeometry}.
 */
export const CARD_GEOMETRY = { ratio: "4 / 5", width: 800, height: 1000 } as const

/**
 * `sizes` of the layouts that show catalogue images (story 9.6), so the browser
 * fetches the width it will actually display. Cards: one column on a phone, two
 * from 560px, three from 960px in a container capped near 1150px. Detail media:
 * full width, then one of two columns from 960px.
 */
export const IMAGE_SIZES = {
  card: "(min-width: 960px) 370px, (min-width: 560px) 50vw, 100vw",
  detail: "(min-width: 960px) 50vw, 100vw",
  thumb: "(min-width: 760px) 240px, 50vw",
  /** Story 12.16p: the product photo, full width, then ~55 % of the capped container from 980px. */
  product: "(min-width: 980px) 640px, 100vw",
  /** Story 12.16o: the product gallery's 64px thumbnail strip. */
  strip: "64px",
  portrait: "(min-width: 760px) 300px, 100vw",
  full: "100vw",
} as const

/** Human availability label for a limited edition. */
export function availabilityLabel(availableCount: number, editionLimit: number): string {
  if (availableCount <= 0) return "Édition épuisée"
  if (availableCount === 1) return "Dernier exemplaire"
  return `${availableCount} / ${editionLimit} disponibles`
}

/** An IBAN grouped by four, as a bank prints it, so it can be read and compared. */
export function formatIban(iban: string): string {
  const compact = iban.replace(/\s+/g, "").toUpperCase()
  return compact.match(/.{1,4}/g)?.join(" ") ?? compact
}
