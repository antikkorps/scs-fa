import { type AdminNote, adminNoteSchema, uuidParamSchema } from "@armurier/shared"
import { desc, eq } from "drizzle-orm"
import type { FastifyPluginAsync } from "fastify"
import { authenticate } from "../auth/authenticate.js"
import { requireBackOffice } from "../auth/require-role.js"
import { db } from "../db/client.js"
import { adminNotes, users } from "../db/schema.js"
import { validationError } from "../http.js"

// Request Fred via Franck, 2026-12-13 — the back-office team's short notes:
// write one, read them all (newest first), delete one once done. Shared by
// every admin; a read-only admin reads them (the gate refuses the rest).

// Never more on the screen: older notes are the ones to delete.
const LISTED_NOTES = 200

const NOTE_COLUMNS = {
  id: adminNotes.id,
  subject: adminNotes.subject,
  body: adminNotes.body,
  createdAt: adminNotes.createdAt,
  firstname: users.firstname,
  lastname: users.lastname,
  email: users.email,
} as const

type NoteRow = { id: string; subject: string; body: string; createdAt: Date } & {
  firstname: string | null
  lastname: string | null
  email: string | null
}

function toNote({ firstname, lastname, email, createdAt, ...note }: NoteRow): AdminNote {
  const name = [firstname, lastname].filter(Boolean).join(" ")
  return { ...note, author: name || email, createdAt: createdAt.toISOString() }
}

export const adminNoteRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", authenticate)
  fastify.addHook("preHandler", requireBackOffice)

  fastify.get("/", async (_request, reply) => {
    const rows = await db
      .select(NOTE_COLUMNS)
      .from(adminNotes)
      .leftJoin(users, eq(users.id, adminNotes.authorId))
      .orderBy(desc(adminNotes.createdAt), desc(adminNotes.id))
      .limit(LISTED_NOTES)
    return reply.send({ data: rows.map(toNote) })
  })

  fastify.post("/", async (request, reply) => {
    const parsed = adminNoteSchema.safeParse(request.body)
    if (!parsed.success) return reply.code(400).send(validationError(parsed.error.issues))
    const [created] = await db
      .insert(adminNotes)
      .values({ ...parsed.data, authorId: request.user.sub })
      .returning({ id: adminNotes.id })
    const [row] = await db
      .select(NOTE_COLUMNS)
      .from(adminNotes)
      .leftJoin(users, eq(users.id, adminNotes.authorId))
      .where(eq(adminNotes.id, created?.id ?? ""))
    if (!row) throw new Error("The note could not be read back")
    return reply.code(201).send({ data: toNote(row) })
  })

  fastify.delete("/:id", async (request, reply) => {
    const params = uuidParamSchema.safeParse(request.params)
    if (!params.success) return reply.code(400).send(validationError(params.error.issues))
    const [deleted] = await db
      .delete(adminNotes)
      .where(eq(adminNotes.id, params.data.id))
      .returning({ id: adminNotes.id })
    if (!deleted) return reply.code(404).send({ error: "NotFound", message: "Note introuvable." })
    return reply.code(204).send()
  })
}
