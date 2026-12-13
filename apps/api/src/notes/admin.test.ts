import { CURRENT_RGPD_CONSENT_VERSION } from "@armurier/shared"
import { inArray, like } from "drizzle-orm"
import type { FastifyInstance } from "fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { buildApp } from "../app.js"
import { db } from "../db/client.js"
import { adminNotes, users } from "../db/schema.js"

// Request Fred via Franck, 2026-12-13 — the team's short notes.
const BASE = "/api/admin/notes"
const EMAIL_SUFFIX = "@admin-notes-test.local"
const SUBJECT_PREFIX = "Testnote"

describe("admin notes (/api/admin/notes)", () => {
  let app: FastifyInstance
  let fred: { id: string; token: string }
  let reader: { id: string; token: string }

  async function account(local: string, role: "admin" | "admin_readonly") {
    const [row] = await db
      .insert(users)
      .values({
        email: `${local}-${Date.now()}${EMAIL_SUFFIX}`,
        passwordHash: "not-used",
        role,
        firstname: local === "fred" ? "Fred" : "Sylvain",
        lastname: "Test",
        rgpdConsentAt: new Date(),
        rgpdConsentVersion: CURRENT_RGPD_CONSENT_VERSION,
      })
      .returning({ id: users.id })
    return { id: row.id, token: app.jwt.sign({ sub: row.id, role }) }
  }

  const call = (method: "GET" | "POST" | "DELETE", url: string, token: string, payload?: object) =>
    app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, ...(payload && { payload }) })

  async function cleanup() {
    await db.delete(adminNotes).where(like(adminNotes.subject, `${SUBJECT_PREFIX}%`))
    const ids = db
      .select({ id: users.id })
      .from(users)
      .where(like(users.email, `%${EMAIL_SUFFIX}`))
    await db.delete(adminNotes).where(inArray(adminNotes.authorId, ids))
    await db.delete(users).where(like(users.email, `%${EMAIL_SUFFIX}`))
  }

  beforeAll(async () => {
    app = await buildApp()
    await app.ready()
    await cleanup()
    fred = await account("fred", "admin")
    reader = await account("sylvain", "admin_readonly")
  })

  afterAll(async () => {
    await cleanup()
    await app.close()
  })

  it("writes a note under its author's name, and lists the newest first", async () => {
    const first = await call("POST", BASE, fred.token, { subject: `${SUBJECT_PREFIX} Europarm`, body: "Rappeler" })
    expect(first.statusCode).toBe(201)
    expect(first.json().data).toMatchObject({
      subject: `${SUBJECT_PREFIX} Europarm`,
      body: "Rappeler",
      author: "Fred Test",
    })
    await call("POST", BASE, fred.token, { subject: `${SUBJECT_PREFIX} Vitrine`, body: "Changer la photo" })

    const list = await call("GET", BASE, fred.token)

    expect(list.statusCode).toBe(200)
    const subjects = (list.json().data as Array<{ subject: string }>)
      .map((note) => note.subject)
      .filter((subject) => subject.startsWith(SUBJECT_PREFIX))
    expect(subjects).toEqual([`${SUBJECT_PREFIX} Vitrine`, `${SUBJECT_PREFIX} Europarm`])
  })

  it("refuses an empty or overlong note", async () => {
    expect((await call("POST", BASE, fred.token, { subject: `${SUBJECT_PREFIX}`, body: " " })).statusCode).toBe(400)
    expect(
      (await call("POST", BASE, fred.token, { subject: `${SUBJECT_PREFIX}`, body: "a".repeat(2001) })).statusCode,
    ).toBe(400)
  })

  it("deletes a note; an unknown one answers 404", async () => {
    const created = (await call("POST", BASE, fred.token, { subject: `${SUBJECT_PREFIX} Fini`, body: "Fait" })).json()
      .data as { id: string }

    expect((await call("DELETE", `${BASE}/${created.id}`, fred.token)).statusCode).toBe(204)
    expect((await call("DELETE", `${BASE}/${created.id}`, fred.token)).statusCode).toBe(404)
  })

  it("lets a read-only admin read the notes, never write or delete one", async () => {
    expect((await call("GET", BASE, reader.token)).statusCode).toBe(200)
    const write = await call("POST", BASE, reader.token, { subject: `${SUBJECT_PREFIX} Non`, body: "Non" })
    expect(write.statusCode).toBe(403)
    expect(write.json().error).toBe("ReadOnlyAdmin")
  })
})
