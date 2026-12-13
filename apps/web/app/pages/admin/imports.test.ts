// @vitest-environment nuxt
import { mockNuxtImport, mountSuspended } from "@nuxt/test-utils/runtime"
import { flushPromises } from "@vue/test-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { CatalogImportPreview } from "~/types/admin"
import Imports from "./imports.vue"

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }))
mockNuxtImport("useApi", () => () => apiMock)

const PREVIEW: CatalogImportPreview = {
  fileName: "catalogue.xlsx",
  fileSha256: "abc",
  overwrite: false,
  archiveMissing: false,
  summary: { create: 2, update: 0, invalid: 0, skipped: 0, images: 0, publish: 0, unpublish: 0, archive: 0, hidden: 0 },
  toArchive: [],
  rows: [1, 2].map((line) => ({
    line,
    action: "create",
    errors: [],
    warnings: [],
    supplier: "Europarm",
    supplierSku: `E-${line}`,
    name: `Produit ${line}`,
    sku: null,
    images: 0,
  })),
}

beforeEach(() => {
  apiMock.mockReset()
  apiMock.mockImplementation(async (url: string) => (url.endsWith("/preview") ? { data: PREVIEW } : { data: [] }))
})

async function previewed() {
  const wrapper = await mountSuspended(Imports, { route: "/admin/imports" })
  await flushPromises()
  const input = wrapper.find("#catalog-file")
  Object.defineProperty(input.element, "files", { value: [new File(["x"], "catalogue.xlsx")] })
  await input.trigger("change")
  await wrapper
    .findAll("button")
    .find((button) => button.text() === "Prévisualiser")
    ?.trigger("click")
  await flushPromises()
  return wrapper
}

// Fred, 2026-12-13: with thousands of rows, the import button sat out of sight at the bottom.
describe("admin/imports.vue — the import button", () => {
  it("comes before the list of rows, not after it", async () => {
    const wrapper = await previewed()
    const html = wrapper.find("section[aria-labelledby=step-preview]").html()
    const button = html.indexOf("Importer 2 produits")
    expect(button).toBeGreaterThan(-1)
    expect(button).toBeLessThan(html.indexOf("<table"))
  })
})
