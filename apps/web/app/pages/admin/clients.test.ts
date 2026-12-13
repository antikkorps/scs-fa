// @vitest-environment nuxt
import { mockNuxtImport, mountSuspended } from "@nuxt/test-utils/runtime"
import { flushPromises } from "@vue/test-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { AdminUserRow } from "~/types/admin"
import Clients from "./clients.vue"

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }))
mockNuxtImport("useApi", () => () => apiMock)

const JEANNE: AdminUserRow = {
  id: "u1",
  email: "jeanne@example.fr",
  firstname: "Jeanne",
  lastname: "Armand",
  role: "customer",
  isPro: false,
  totpEnabled: true,
  createdAt: "2026-10-21T10:00:00Z",
}
const PAUL: AdminUserRow = { ...JEANNE, id: "u2", email: "paul@example.fr", firstname: "Paul", totpEnabled: false }

async function searchFor(text: string) {
  const wrapper = await mountSuspended(Clients, { route: "/admin/clients" })
  await wrapper.find("input[type=search]").setValue(text)
  await wrapper.find("form").trigger("submit")
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  apiMock.mockReset()
  apiMock.mockImplementation(async () => ({ data: [{ ...JEANNE }, { ...PAUL }] }))
})

/** Opens the confirmation for the first row and confirms with the admin's password and code. */
async function confirmReset(wrapper: Awaited<ReturnType<typeof searchFor>>) {
  await wrapper.find(".reset-totp").trigger("click")
  await wrapper.find(".totp-reset-confirm input[type=password]").setValue("MonMotDePasse")
  await wrapper.find(".totp-reset-confirm input[autocomplete=one-time-code]").setValue("123456")
  await wrapper.find(".totp-reset-confirm form").trigger("submit")
  await flushPromises()
}

describe("admin/clients.vue — find a customer, reset their authenticator app", () => {
  it("lists nothing before a search, and asks for three characters", async () => {
    const wrapper = await searchFor("je")
    expect(apiMock).not.toHaveBeenCalledWith(expect.stringContaining("/admin/users"))
    expect(wrapper.text()).toContain("3 caractères")
  })

  it("tells a read-only admin apart (request Franck 2026-12-13)", async () => {
    apiMock.mockImplementation(async () => ({ data: [{ ...JEANNE, role: "admin_readonly" }] }))
    const wrapper = await searchFor("jeanne")
    expect(wrapper.find("tbody tr").text()).toContain("Administrateur (lecture seule)")
  })

  it("searches the accounts and shows who has the app", async () => {
    const wrapper = await searchFor("  armand ")
    expect(apiMock).toHaveBeenCalledWith("/admin/users?q=armand")
    const lines = wrapper.findAll("tbody tr").map((line) => line.text())
    expect(lines[0]).toContain("Jeanne Armand")
    expect(lines[0]).toContain("jeanne@example.fr")
    expect(lines[0]).toContain("Activée")
    expect(lines[1]).toContain("Désactivée")
    expect(wrapper.findAll("tbody tr")[1]?.find(".reset-totp").exists()).toBe(false)
  })

  it("resets the app once the admin confirms with password and code, and the row follows", async () => {
    const wrapper = await searchFor("armand")
    apiMock.mockResolvedValueOnce({ data: { enabled: false } })
    await wrapper.find(".reset-totp").trigger("click")
    expect(wrapper.find(".totp-reset-confirm").text()).toContain("jeanne@example.fr")
    await confirmReset(wrapper)
    expect(apiMock).toHaveBeenCalledWith("/admin/users/u1/totp/reset", {
      method: "POST",
      body: { password: "MonMotDePasse", code: "123456" },
    })
    expect(wrapper.find("tbody tr").text()).toContain("Désactivée")
    expect(wrapper.find("[role=status]").text()).toContain("jeanne@example.fr")
    expect(wrapper.find(".totp-reset-confirm").exists()).toBe(false)
  })

  it("does nothing when the admin cancels", async () => {
    const wrapper = await searchFor("armand")
    await wrapper.find(".reset-totp").trigger("click")
    await wrapper.find(".totp-reset-confirm button.cancel").trigger("click")
    await flushPromises()
    expect(wrapper.find(".totp-reset-confirm").exists()).toBe(false)
    expect(apiMock).not.toHaveBeenCalledWith(expect.stringContaining("/totp/reset"), expect.anything())
  })

  it("explains that an admin's own app goes through another admin", async () => {
    const wrapper = await searchFor("armand")
    apiMock.mockRejectedValueOnce({ data: { error: "OwnAccount" } })
    await confirmReset(wrapper)
    expect(wrapper.find("[role=alert]").text()).toContain("autre administrateur")
  })

  it("says so when nobody matches", async () => {
    apiMock.mockImplementation(async () => ({ data: [] }))
    const wrapper = await searchFor("personne")
    expect(wrapper.text()).toContain("Aucun compte")
  })
})
