// @vitest-environment nuxt
import { mockNuxtImport, mountSuspended } from "@nuxt/test-utils/runtime"
import { describe, expect, it, vi } from "vitest"
import { reactive } from "vue"
import AdminLayout from "./admin.vue"

// The admin pages sit behind the `admin` middleware, which bounces a test
// navigation to the login screen: the route is stubbed instead.
// A real ref: the template unwraps it as it does the composable's computed.
const { current, isReadOnlyAdmin } = await vi.hoisted(async () => {
  const { ref } = await import("vue")
  return { current: { path: "/admin", fullPath: "/admin" }, isReadOnlyAdmin: ref(false) }
})
mockNuxtImport("useRoute", () => () => reactive(current))

mockNuxtImport("useAuth", () => () => ({
  user: { value: { firstName: "Fred", lastName: "Admin" } },
  isReadOnlyAdmin,
  logout: () => {},
}))

async function mountAt(path: string) {
  Object.assign(current, { path, fullPath: path })
  return mountSuspended(AdminLayout)
}

describe("admin layout sidebar", () => {
  it("files every screen under a titled group, the dashboard alone on top", async () => {
    const wrapper = await mountAt("/admin")
    expect(wrapper.findAll(".nav__heading").map((h) => h.text())).toEqual([
      "Ventes",
      "Catalogue",
      "Gun Art",
      "Finance",
      "Contenu",
    ])
    const links = wrapper.findAll(".nav__link").map((a) => a.attributes("href"))
    expect(links[0]).toBe("/admin")
    expect(links).toHaveLength(29) // the team's notes, 2026-12-13
    // No screen lost or listed twice in the regrouping.
    expect(new Set(links).size).toBe(links.length)
    expect(links).toEqual(
      expect.arrayContaining([
        "/admin/livraison",
        "/admin/reglages",
        "/admin/identite",
        "/admin/administrateurs",
        "/admin/messages",
        "/admin/metrics",
        "/admin/blog",
        "/admin/notes",
        "/admin/fournisseurs",
        "/admin/clients",
        "/admin/organisations",
        "/admin/newsletter",
        "/admin/menu",
      ]),
    )
  })

  it("highlights the current screen only — the dashboard matches exactly", async () => {
    const wrapper = await mountAt("/admin/gun-art/series")
    const active = wrapper.findAll(".nav__link--active").map((a) => a.attributes("href"))
    expect(active).toEqual(["/admin/gun-art/series"])
  })

  it("heads the sidebar with the brand logo", async () => {
    const wrapper = await mountAt("/admin")
    expect(wrapper.find(".brand img.logo").attributes("alt")).toBe("SCS Firearms")
  })

  it("leads back to the site from every admin screen (Franck, 2026-11-01)", async () => {
    const wrapper = await mountAt("/admin/orders")
    const back = wrapper.find("a.account__site")
    expect(back.attributes("href")).toBe("/")
    expect(back.text()).toBe("Retour au site")
  })
})

// Request Franck 2026-12-13 — helpers who browse the back-office without changing it.
describe("admin layout for a read-only admin", () => {
  it("says on every screen that nothing can be changed", async () => {
    isReadOnlyAdmin.value = true
    const wrapper = await mountAt("/admin/produits")
    expect(wrapper.find('[role="status"].readonly').text()).toContain("Lecture seule")
    isReadOnlyAdmin.value = false
  })

  it("shows nothing of the kind to a full admin", async () => {
    const wrapper = await mountAt("/admin/produits")
    expect(wrapper.find(".readonly").exists()).toBe(false)
  })
})
