/**
 * Story 12.16j: the shop's booking page (Cal.com), with an optional note that
 * the booking form shows prefilled — the product the visitor was looking at, so
 * the shop knows what the call is about. `notes` is Cal.com's prefill parameter;
 * a booking page that does not know it ignores it.
 */
export function bookingLink(url: string, note?: string): string {
  // An address the browser cannot read is linked as given: never break the page for a note.
  if (!note || !URL.canParse(url)) return url
  const link = new URL(url)
  link.searchParams.set("notes", note)
  return link.toString()
}
