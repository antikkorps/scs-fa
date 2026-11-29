// @vitest-environment nuxt
import { mockNuxtImport, mountSuspended } from "@nuxt/test-utils/runtime"
import { flushPromises } from "@vue/test-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"
import Produits from "./index.vue"

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }))
mockNuxtImport("useApi", () => () => apiMock)

const product = (id: string, name: string, extra: object = {}) => ({
  id,
  sku: `SKU-${id}`,
  slug: `produit-${id}`,
  name,
  priceHt: 100,
  stockQty: 1,
  published: true,
  audience: "public",
  archivedAt: null,
  featured: false,
  featuredImageUrl: null,
  categorySlug: "aide-visee",
  categoryName: "Aide à la visée",
  legalCategory: null,
  supplierName: "BGM Winfield",
  brand: null,
  supplierSku: null,
  variantCount: 0,
  ...extra,
})

const PRODUCTS = [
  product("1", "92 FS Inox", { brand: "Beretta" }),
  product("2", "Lunette Réglable", { supplierSku: "BGM-00123" }),
  product("3", "Lunette Fixe", { supplierName: "Cor Caroli" }),
]

beforeEach(() => {
  apiMock.mockReset()
  apiMock.mockResolvedValue({ data: PRODUCTS })
})

async function mountPage() {
  const wrapper = await mountSuspended(Produits, { route: "/admin/produits" })
  await flushPromises()
  return wrapper
}

const names = (wrapper: Awaited<ReturnType<typeof mountPage>>) => wrapper.findAll("tbody tr").map((line) => line.text())

// Story 12.16m: find a product among 1 880 without scrolling the whole list.
describe("admin/produits/index.vue — search", () => {
  it("narrows the list to the products matching what is typed", async () => {
    const wrapper = await mountPage()
    expect(names(wrapper)).toHaveLength(3)

    await wrapper.find('input[type="search"]').setValue("00123")

    expect(names(wrapper)).toHaveLength(1)
    expect(names(wrapper)[0]).toContain("Lunette Réglable")
    expect(wrapper.find('[aria-live="polite"]').text()).toBe("1 produit trouvé")
  })

  it("searches within the supplier chosen", async () => {
    const wrapper = await mountPage()
    await wrapper.find(".filter select").setValue("Cor Caroli")
    await wrapper.find('input[type="search"]').setValue("lunette")

    expect(names(wrapper)).toHaveLength(1)
    expect(names(wrapper)[0]).toContain("Lunette Fixe")
  })

  it("says so when nothing matches, even within a supplier", async () => {
    const wrapper = await mountPage()
    await wrapper.find(".filter select").setValue("Cor Caroli")
    await wrapper.find('input[type="search"]').setValue("glock")
    expect(wrapper.text()).toContain("Aucun produit ne correspond à cette recherche.")
  })
})
