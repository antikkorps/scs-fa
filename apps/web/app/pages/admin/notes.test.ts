// @vitest-environment nuxt
import type { AdminNote } from "@armurier/shared"
import { mockNuxtImport, mountSuspended } from "@nuxt/test-utils/runtime"
import { flushPromises } from "@vue/test-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { clearNuxtData } from "#imports"
import Notes from "./notes.vue"

const { apiMock, isReadOnlyAdmin } = await vi.hoisted(async () => {
  const { ref } = await import("vue")
  return { apiMock: vi.fn(), isReadOnlyAdmin: ref(false) }
})
mockNuxtImport("useApi", () => () => apiMock)
// The whole shape the app reads at start-up (the launch plugin asks isAdmin).
mockNuxtImport("useAuth", () => () => ({ user: { value: null }, isAdmin: { value: true }, isReadOnlyAdmin }))

const NOTE: AdminNote = {
  id: "n1",
  subject: "Europarm",
  body: "Rappeler pour les prix\nlundi",
  author: "Fred Martin",
  createdAt: "2026-12-13T17:00:00Z",
}

async function mountPage() {
  const wrapper = await mountSuspended(Notes, { route: "/admin/notes" })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  clearNuxtData()
  isReadOnlyAdmin.value = false
  apiMock.mockReset()
  apiMock.mockImplementation(async (url: string) => (url === "/admin/notes" ? { data: [NOTE] } : { data: {} }))
})

// Request Fred via Franck, 2026-12-13: short notes the team leaves itself.
describe("admin/notes.vue", () => {
  it("lists the notes with their subject, text, author and date", async () => {
    const wrapper = await mountPage()
    const note = wrapper.find("article.note")
    expect(note.find("h2").text()).toBe("Europarm")
    expect(note.text()).toContain("Rappeler pour les prix")
    expect(note.text()).toContain("Fred Martin")
  })

  it("writes a note, then lists them again", async () => {
    const wrapper = await mountPage()
    apiMock.mockClear()
    await wrapper.find("input[name=note-subject]").setValue(" Vitrine ")
    await wrapper.find("textarea[name=note-body]").setValue("Changer la photo")
    await wrapper.find("form.compose").trigger("submit")
    await flushPromises()

    expect(apiMock).toHaveBeenCalledWith("/admin/notes", {
      method: "POST",
      body: { subject: "Vitrine", body: "Changer la photo" },
    })
    expect(apiMock).toHaveBeenCalledWith("/admin/notes")
  })

  it("deletes a note once confirmed", async () => {
    const wrapper = await mountPage()
    await wrapper.find("article.note button.delete").trigger("click")
    await wrapper.find("article.note button.confirm-delete").trigger("click")
    await flushPromises()
    expect(apiMock).toHaveBeenCalledWith("/admin/notes/n1", { method: "DELETE" })
  })

  it("only shows the notes to a read-only admin", async () => {
    isReadOnlyAdmin.value = true
    const wrapper = await mountPage()
    expect(wrapper.find("article.note").exists()).toBe(true)
    expect(wrapper.find("form.compose").exists()).toBe(false)
    expect(wrapper.find("button.delete").exists()).toBe(false)
  })
})
