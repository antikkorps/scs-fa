import { z } from "zod"

// Request Fred via Franck, 2026-12-13 — short notes the back-office team
// leaves itself on a subject (a supplier to call back, a product to check).
// Shared by every admin; kept short on purpose: a reminder, not a document.
export const ADMIN_NOTE_SUBJECT_MAX = 120
export const ADMIN_NOTE_BODY_MAX = 2000

export const adminNoteSchema = z
  .object({
    subject: z.string().trim().min(1).max(ADMIN_NOTE_SUBJECT_MAX),
    body: z.string().trim().min(1).max(ADMIN_NOTE_BODY_MAX),
  })
  .strict()
export type AdminNoteInput = z.infer<typeof adminNoteSchema>

/** A note as the back-office lists it. */
export interface AdminNote {
  id: string
  subject: string
  body: string
  /** Who wrote it; null once their account is gone. */
  author: string | null
  createdAt: string
}
