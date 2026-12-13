// Request Franck 2026-11-04 — the back-office's admin team: Fred and Steph
// invite the people who help them, as full admins, and take the access back.
// Every change asks the acting admin's password and code (a stolen session
// alone must not add or remove an admin) and is journaled under their name.
// Removing an access applies at once: the role is read from the account on
// every request (auth/authenticate.ts), and the sessions are closed.

import {
  type AdminTeamMember,
  accountReauthSchema,
  adminInvitationRequestSchema,
  adminRoleChangeSchema,
  BACK_OFFICE_ROLES,
  type BackOfficeRole,
  uuidParamSchema,
} from "@armurier/shared"
import { and, asc, eq, gt, inArray, isNull, max, sql } from "drizzle-orm"
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify"
import { recordAuditEvent } from "../audit/record.js"
import { db } from "../db/client.js"
import { loginChallenges, passwordResetTokens, refreshTokens, users } from "../db/schema.js"
import { validationError } from "../http.js"
import { AdminAlreadyActiveError, AdminRoleMismatchError, inviteAdmin, NotAnAdminError } from "./admin-invite.js"
import { authenticate } from "./authenticate.js"
import { reauthenticate, sendReauthRefusal } from "./reauth.js"
import { requireBackOffice } from "./require-role.js"

const CHANGE_RATE_LIMIT = { rateLimit: { max: 5, timeWindow: "1 minute" } }

// Full and read-only admins alike: the team the screen lists and manages.
const inBackOffice = inArray(users.role, [...BACK_OFFICE_ROLES])

/** Request Franck 2026-12-13: nobody lowers nor removes their own rights; another admin does. */
const refuseOwnAccount = (reply: FastifyReply) =>
  reply.code(409).send({ error: "OwnAccount", message: "Another admin changes your own access" })

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
type TeamChange = "done" | "not_found" | "actor_demoted"

/**
 * Review 2026-12-13 — whether the acting admin is still a full one, every full
 * admin's row locked until the change commits. Two admins demoting each other
 * at once then run one after the other, and the second finds it can no longer
 * act: the team always keeps a full admin (nobody changes their own role).
 */
async function actorStillFullAdmin(tx: Tx, actorId: string): Promise<boolean> {
  const fullAdmins = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "admin"), isNull(users.deletedAt)))
    // One locking order for every caller, so two changes queue instead of deadlocking.
    .orderBy(asc(users.id))
    .for("update")
  return fullAdmins.some((admin) => admin.id === actorId)
}

const sendTeamChangeRefusal = (reply: FastifyReply, outcome: TeamChange) =>
  outcome === "actor_demoted"
    ? reply.code(403).send({ error: "ReadOnlyAdmin", message: "Your account can no longer change the team" })
    : reply.code(404).send({ error: "NotFound", message: "No admin with this id" })

/** The admin's new back-office role, journaled under the acting admin. */
async function changeRole(id: string, role: BackOfficeRole, request: FastifyRequest): Promise<TeamChange> {
  return db.transaction(async (tx) => {
    if (!(await actorStillFullAdmin(tx, request.user.sub))) return "actor_demoted"
    const [target] = await tx
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(and(eq(users.id, id), inBackOffice, isNull(users.deletedAt)))
      .for("update")
    if (!target) return "not_found"
    if (target.role === role) return "done"
    await tx.update(users).set({ role, updatedAt: new Date() }).where(eq(users.id, id))
    await recordAuditEvent(
      {
        userId: request.user.sub,
        userRole: request.user.role,
        entityType: "user",
        entityId: id,
        action: "user.admin_role_changed",
        oldValue: { role: target.role },
        newValue: { role },
        ipAddress: request.ip,
        userAgent: request.headers["user-agent"] ?? null,
      },
      tx,
    )
    return "done"
  })
}

const inviterOf = (request: FastifyRequest) => ({
  id: request.user.sub,
  ipAddress: request.ip,
  userAgent: request.headers["user-agent"] ?? null,
})

export const adminTeamRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", authenticate)
  fastify.addHook("preHandler", requireBackOffice)

  /** GET / — every admin, with where their access stands. */
  fastify.get("/", async (request, reply) => {
    const liveInvitation = db
      .select({ userId: passwordResetTokens.userId, expiresAt: max(passwordResetTokens.expiresAt).as("expires_at") })
      .from(passwordResetTokens)
      .where(and(isNull(passwordResetTokens.usedAt), gt(passwordResetTokens.expiresAt, new Date())))
      .groupBy(passwordResetTokens.userId)
      .as("live_invitation")

    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        firstname: users.firstname,
        lastname: users.lastname,
        role: users.role,
        totpEnabled: sql<boolean>`${users.totpEnabledAt} is not null`,
        invitationExpiresAt: liveInvitation.expiresAt,
      })
      .from(users)
      .leftJoin(liveInvitation, eq(liveInvitation.userId, users.id))
      .where(and(inBackOffice, isNull(users.deletedAt)))
      .orderBy(asc(users.lastname), asc(users.firstname), asc(users.email))

    const data: AdminTeamMember[] = rows.map((row) => ({
      ...row,
      role: row.role as BackOfficeRole,
      // An enrolled admin's reset link is no invitation.
      invitationExpiresAt: row.totpEnabled || !row.invitationExpiresAt ? null : row.invitationExpiresAt.toISOString(),
      isMe: row.id === request.user.sub,
    }))
    return reply.send({ data })
  })

  /** POST /invitations — a new admin, or a new link for one who has not finished. */
  fastify.post("/invitations", { config: CHANGE_RATE_LIMIT }, async (request, reply) => {
    const parsed = adminInvitationRequestSchema.safeParse(request.body)
    if (!parsed.success) return reply.code(400).send(validationError(parsed.error.issues))
    const { password, code, ...who } = parsed.data

    const reauth = await reauthenticate(request.user.sub, { password, code }, new Date())
    if ("refusal" in reauth) return sendReauthRefusal(reply, reauth.refusal)

    try {
      const invitation = await inviteAdmin(who, new Date(), inviterOf(request))
      return reply.code(201).send({
        data: {
          email: invitation.email,
          created: invitation.created,
          emailSent: invitation.emailSent,
          // The link is a credential: shown only when the e-mail could not carry it.
          ...(!invitation.emailSent && { link: invitation.link }),
        },
      })
    } catch (error) {
      if (error instanceof NotAnAdminError) {
        return reply
          .code(409)
          .send({ error: "NotAnAdmin", message: "This e-mail belongs to an account that is not an admin" })
      }
      if (error instanceof AdminRoleMismatchError) {
        return reply.code(409).send({
          error: "AdminRoleMismatch",
          message: "This admin has another role: change it from the team list",
        })
      }
      if (error instanceof AdminAlreadyActiveError) {
        return reply.code(409).send({
          error: "AdminAlreadyActive",
          message: "This admin is already active; reset their authenticator app first if they lost access",
        })
      }
      throw error
    }
  })

  /**
   * PATCH /:id/role — request Franck 2026-12-13: a read-only admin becomes a
   * full one when needed, and back. Never one's own role: another admin does it.
   * Applies at once, the role being read from the account on every request.
   */
  fastify.patch("/:id/role", { config: CHANGE_RATE_LIMIT }, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params)
    if (!params.success) return reply.code(400).send(validationError(params.error.issues))
    const parsed = adminRoleChangeSchema.safeParse(request.body ?? {})
    if (!parsed.success) return reply.code(400).send(validationError(parsed.error.issues))
    if (params.data.id === request.user.sub) return refuseOwnAccount(reply)

    const { role, ...confirmation } = parsed.data
    const reauth = await reauthenticate(request.user.sub, confirmation, new Date())
    if ("refusal" in reauth) return sendReauthRefusal(reply, reauth.refusal)

    const outcome = await changeRole(params.data.id, role, request)
    if (outcome !== "done") return sendTeamChangeRefusal(reply, outcome)
    return reply.send({ data: { role } })
  })

  /** POST /:id/revoke — the admin becomes a plain account: back-office, sessions and links gone. */
  fastify.post("/:id/revoke", { config: CHANGE_RATE_LIMIT }, async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params)
    if (!params.success) return reply.code(400).send(validationError(params.error.issues))
    const confirmation = accountReauthSchema.safeParse(request.body ?? {})
    if (!confirmation.success) return reply.code(400).send(validationError(confirmation.error.issues))
    if (params.data.id === request.user.sub) return refuseOwnAccount(reply)

    const reauth = await reauthenticate(request.user.sub, confirmation.data, new Date())
    if ("refusal" in reauth) return sendReauthRefusal(reply, reauth.refusal)

    const outcome = await db.transaction(async (tx): Promise<TeamChange> => {
      if (!(await actorStillFullAdmin(tx, request.user.sub))) return "actor_demoted"
      const [demoted] = await tx
        .select({ id: users.id, role: users.role })
        .from(users)
        .where(and(eq(users.id, params.data.id), inBackOffice))
        .for("update")
      if (!demoted) return "not_found"
      await tx.update(users).set({ role: "customer", updatedAt: new Date() }).where(eq(users.id, demoted.id))
      await tx.delete(refreshTokens).where(eq(refreshTokens.userId, demoted.id))
      await tx.delete(loginChallenges).where(eq(loginChallenges.userId, demoted.id))
      await tx
        .update(passwordResetTokens)
        .set({ usedAt: new Date() })
        .where(and(eq(passwordResetTokens.userId, demoted.id), isNull(passwordResetTokens.usedAt)))
      await recordAuditEvent(
        {
          userId: request.user.sub,
          userRole: "admin",
          entityType: "user",
          entityId: demoted.id,
          action: "user.admin_revoked",
          oldValue: { role: demoted.role },
          newValue: { role: "customer" },
          ipAddress: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        },
        tx,
      )
      return "done"
    })
    if (outcome !== "done") return sendTeamChangeRefusal(reply, outcome)
    return reply.send({ data: { revoked: true } })
  })
}
