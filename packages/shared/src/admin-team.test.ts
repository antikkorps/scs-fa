import { describe, expect, it } from "vitest"
import { adminInvitationRequestSchema, adminRoleChangeSchema } from "./admin-team.js"
import { BACK_OFFICE_ROLES, isBackOfficeRole } from "./constants.js"

describe("adminInvitationRequestSchema (request Franck 2026-11-04)", () => {
  const who = { email: "Lea@Example.fr", firstname: "Léa", lastname: "Bernard" }

  it("takes who to invite with the inviting admin's password and code", () => {
    expect(adminInvitationRequestSchema.parse({ ...who, password: "secret", code: "123 456" })).toEqual({
      email: "lea@example.fr",
      firstname: "Léa",
      lastname: "Bernard",
      role: "admin",
      password: "secret",
      code: "123 456",
    })
  })

  it("refuses an invitation without the password", () => {
    expect(adminInvitationRequestSchema.safeParse(who).success).toBe(false)
  })

  it("invites a read-only admin when asked (request Franck 2026-12-13)", () => {
    expect(adminInvitationRequestSchema.parse({ ...who, password: "secret", role: "admin_readonly" }).role).toBe(
      "admin_readonly",
    )
  })

  it("refuses any role outside the back-office, and anything else", () => {
    expect(adminInvitationRequestSchema.safeParse({ ...who, password: "secret", role: "customer" }).success).toBe(false)
    expect(adminInvitationRequestSchema.safeParse({ ...who, password: "secret", isAdmin: true }).success).toBe(false)
  })
})

// Request Franck 2026-12-13 — a read-only admin becomes a full one when needed, and back.
describe("adminRoleChangeSchema", () => {
  it("takes the new back-office role with the acting admin's password and code", () => {
    expect(adminRoleChangeSchema.parse({ role: "admin", password: "secret", code: "123456" })).toEqual({
      role: "admin",
      password: "secret",
      code: "123456",
    })
  })

  it("refuses a role outside the back-office, or no role", () => {
    expect(adminRoleChangeSchema.safeParse({ role: "customer", password: "secret" }).success).toBe(false)
    expect(adminRoleChangeSchema.safeParse({ password: "secret" }).success).toBe(false)
  })
})

describe("isBackOfficeRole", () => {
  it("lets full and read-only admins into the back-office, nobody else", () => {
    expect(BACK_OFFICE_ROLES).toEqual(["admin", "admin_readonly"])
    expect(isBackOfficeRole("admin")).toBe(true)
    expect(isBackOfficeRole("admin_readonly")).toBe(true)
    for (const role of ["customer", "vendor", "", null, undefined]) expect(isBackOfficeRole(role)).toBe(false)
  })
})
