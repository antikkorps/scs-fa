import { describe, expect, it } from "vitest"
import { bookingLink } from "./booking"

// Story 12.16j: the shop's booking page, with what the visitor was looking at.
describe("bookingLink", () => {
  it("is the booking page itself without a note", () => {
    expect(bookingLink("https://cal.eu/scs-firearms")).toBe("https://cal.eu/scs-firearms")
  })

  it("carries the note the booking form fills in, encoded", () => {
    const link = new URL(bookingLink("https://cal.eu/scs-firearms/rappel", "Fiche : Carabine .22 LR (RIFLE-1)"))
    expect(link.pathname).toBe("/scs-firearms/rappel")
    expect(link.searchParams.get("notes")).toBe("Fiche : Carabine .22 LR (RIFLE-1)")
  })

  it("falls back on the address as given when it cannot be read, rather than break the page", () => {
    expect(bookingLink("https://[x", "note")).toBe("https://[x")
  })

  it("keeps the parameters the address already has", () => {
    const link = new URL(bookingLink("https://cal.eu/scs?duration=15", "x"))
    expect(link.searchParams.get("duration")).toBe("15")
  })
})
