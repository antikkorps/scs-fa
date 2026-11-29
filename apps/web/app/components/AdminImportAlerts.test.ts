// @vitest-environment nuxt
import { mountSuspended } from "@nuxt/test-utils/runtime"
import { describe, expect, it } from "vitest"
import AdminImportAlerts from "./AdminImportAlerts.vue"

const kinds = [
  { kind: "Catégorie légale obligatoire", count: 74, firstLine: 2 },
  { kind: "Catégorie inconnue", count: 15, firstLine: 76 },
  { kind: "EAN invalide : « … »", count: 1, firstLine: 80 },
]

// Fred, 2026-11-29: what went wrong with his import, said at the top of the preview.
describe("AdminImportAlerts", () => {
  it("warns that rows hidden in Excel are imported too, and how to leave them out", async () => {
    const wrapper = await mountSuspended(AdminImportAlerts, { props: { hidden: 74, kinds: [] } })
    const text = wrapper.find(".alerts__hidden").text()
    expect(text).toContain("74 lignes")
    expect(text).toMatch(/masquées dans Excel/)
    // Read, not imported: a hidden row in error stays out like any other.
    expect(text).toMatch(/les lit quand même/)
    expect(text).toMatch(/« non »/)
  })

  it("sums up the errors by kind, with a line to look at", async () => {
    const wrapper = await mountSuspended(AdminImportAlerts, { props: { hidden: 0, kinds } })
    expect(wrapper.find(".alerts__hidden").exists()).toBe(false)
    const items = wrapper.findAll(".alerts__kinds li").map((item) => item.text().replace(/\s+/g, " "))
    expect(items).toEqual([
      "Catégorie légale obligatoire 74 lignes (dont la ligne 2)",
      "Catégorie inconnue 15 lignes (dont la ligne 76)",
      "EAN invalide : « … » 1 ligne (ligne 80)",
    ])
  })

  // It appears after the upload: a screen reader must hear that it did.
  it("is announced when it appears", async () => {
    const wrapper = await mountSuspended(AdminImportAlerts, { props: { hidden: 2, kinds } })
    expect(wrapper.find(".alerts").attributes("role")).toBe("status")
  })

  it("shows nothing when all is well", async () => {
    const wrapper = await mountSuspended(AdminImportAlerts, { props: { hidden: 0, kinds: [] } })
    expect(wrapper.find(".alerts").exists()).toBe(false)
  })
})
