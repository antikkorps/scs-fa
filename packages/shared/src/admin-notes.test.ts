import { describe, expect, it } from "vitest"
import { ADMIN_NOTE_BODY_MAX, adminNoteSchema } from "./admin-notes.js"

// Request Fred via Franck, 2026-12-13: short notes the team leaves itself.
describe("adminNoteSchema", () => {
  it("takes a subject and a short text, trimmed", () => {
    expect(adminNoteSchema.parse({ subject: "  Europarm ", body: " Rappeler pour les prix \n" })).toEqual({
      subject: "Europarm",
      body: "Rappeler pour les prix",
    })
  })

  it("refuses an empty subject or text, a text too long, and anything else", () => {
    expect(adminNoteSchema.safeParse({ subject: " ", body: "x" }).success).toBe(false)
    expect(adminNoteSchema.safeParse({ subject: "x", body: "" }).success).toBe(false)
    expect(adminNoteSchema.safeParse({ subject: "x", body: "a".repeat(ADMIN_NOTE_BODY_MAX + 1) }).success).toBe(false)
    expect(adminNoteSchema.safeParse({ subject: "x", body: "y", authorId: "z" }).success).toBe(false)
  })
})
