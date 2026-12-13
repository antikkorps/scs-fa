import { z } from "zod"
import { accountReauthSchema } from "./account-data.js"
import { BACK_OFFICE_ROLES, type BackOfficeRole } from "./constants.js"
import { adminInvitationSchema } from "./validation.js"

// Request Franck 2026-11-04 — inviting a helper from the back-office asks the
// inviting admin's own password and code, like every change to the team.
export const adminInvitationRequestSchema = adminInvitationSchema.extend(accountReauthSchema.shape).strict()
export type AdminInvitationRequest = z.input<typeof adminInvitationRequestSchema>

// Request Franck 2026-12-13 — a read-only admin becomes a full one when
// needed, and back; confirmed like every other change to the team.
export const adminRoleChangeSchema = accountReauthSchema.extend({ role: z.enum(BACK_OFFICE_ROLES) }).strict()
export type AdminRoleChange = z.infer<typeof adminRoleChangeSchema>

/** One admin as the team screen lists them; no secret leaves the API. */
export interface AdminTeamMember {
  id: string
  email: string
  firstname: string | null
  lastname: string | null
  role: BackOfficeRole
  totpEnabled: boolean
  /** The end of a live invitation link, or null when none is waiting. */
  invitationExpiresAt: string | null
  isMe: boolean
}
