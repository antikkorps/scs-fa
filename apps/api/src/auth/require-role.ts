import type { UserRole } from "@armurier/shared"
import type { FastifyReply, FastifyRequest } from "fastify"

/**
 * preHandler factory enforcing a role from the (already verified) JWT.
 * Must run after `authenticate` — it reads `request.user`.
 */
export function requireRole(role: UserRole) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (request.user.role !== role) {
      return reply.code(403).send({
        error: "Forbidden",
        message: "Insufficient permissions",
      })
    }
  }
}

// Read-only requests: what a read-only admin may send (request Franck 2026-12-13).
const READING_METHODS = new Set(["GET", "HEAD"])

/**
 * The back-office's gate. A full admin does everything; a read-only admin only
 * reads, and every change answers `ReadOnlyAdmin` for the back-office to
 * explain. Checked on the method, not route by route: a forgotten button can
 * never let a change through. Must run after `authenticate`.
 */
export async function requireBackOffice(request: FastifyRequest, reply: FastifyReply) {
  const { role } = request.user
  if (role === "admin") return
  if (role === "admin_readonly") {
    if (READING_METHODS.has(request.method)) return
    return reply
      .code(403)
      .send({ error: "ReadOnlyAdmin", message: "This account can read the back-office, not change it" })
  }
  return reply.code(403).send({ error: "Forbidden", message: "Insufficient permissions" })
}
