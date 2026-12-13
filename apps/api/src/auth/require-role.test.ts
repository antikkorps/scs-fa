import Fastify from "fastify"
import { describe, expect, it } from "vitest"
import { requireBackOffice } from "./require-role.js"

// Request Franck 2026-12-13 — the back-office's single gate: a full admin does
// everything, a read-only admin only reads, anyone else is refused.
async function gatedApp(role: string) {
  const app = Fastify()
  app.addHook("preHandler", async (request) => {
    request.user = { sub: "someone", role } as typeof request.user
  })
  app.addHook("preHandler", requireBackOffice)
  // Fastify answers HEAD from the GET route.
  for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"] as const) {
    app.route({ method, url: "/thing", handler: async () => ({ ok: true }) })
  }
  await app.ready()
  return app
}

describe("requireBackOffice", () => {
  it("lets a full admin do everything", async () => {
    const app = await gatedApp("admin")
    for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"] as const) {
      expect((await app.inject({ method, url: "/thing" })).statusCode).toBe(200)
    }
  })

  it("lets a read-only admin read, and refuses every change with a reason the back-office can show", async () => {
    const app = await gatedApp("admin_readonly")
    expect((await app.inject({ method: "GET", url: "/thing" })).statusCode).toBe(200)
    expect((await app.inject({ method: "HEAD", url: "/thing" })).statusCode).toBe(200)
    for (const method of ["POST", "PUT", "PATCH", "DELETE"] as const) {
      const res = await app.inject({ method, url: "/thing" })
      expect(res.statusCode).toBe(403)
      expect(res.json().error).toBe("ReadOnlyAdmin")
    }
  })

  it("refuses anyone outside the back-office, even to read", async () => {
    for (const role of ["customer", "vendor"]) {
      const app = await gatedApp(role)
      const res = await app.inject({ method: "GET", url: "/thing" })
      expect(res.statusCode).toBe(403)
      expect(res.json().error).toBe("Forbidden")
    }
  })
})
