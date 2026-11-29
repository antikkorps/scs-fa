// @vitest-environment nuxt
import { mockNuxtImport, mountSuspended } from "@nuxt/test-utils/runtime"
import { flushPromises } from "@vue/test-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"
import ProductForm from "./[id].vue"

const { apiMock, routeId } = vi.hoisted(() => ({ apiMock: vi.fn(), routeId: { value: "nouveau" } }))
mockNuxtImport("useApi", () => () => apiMock)
mockNuxtImport("useRoute", () => () => ({ params: { id: routeId.value } }))

const DETAIL = {
  id: "p1",
  sku: "ARM-1",
  slug: "carabine",
  name: "Carabine",
  description: null,
  longDescription: null,
  categorySlug: "arme-longue",
  categoryName: "Armes longues",
  subcategorySlug: "carabines",
  subcategoryName: "Carabines",
  legalCategory: "C",
  priceHt: 800,
  vatPct: 20,
  stockQty: 3,
  trackStock: true,
  featured: false,
  featuredImageUrl: null,
  published: true,
  audience: "public",
  metaTitle: null,
  metaDescription: null,
  variants: [
    {
      id: "v1",
      skuVariant: "ARM-1-A",
      finition: "Bronzé",
      munition: null,
      couleur: null,
      priceDeltaHt: 0,
      stockQty: 2,
    },
  ],
  tagSlugs: ["occasion"],
}

function routeApi(url: string) {
  // The forms now embed the media gallery (story 7.5b); it asks for its own list.
  if (String(url).includes("/admin/media")) return Promise.resolve({ data: [] })
  // …and the beneficiary picker of story 11.10.
  if (String(url).includes("/beneficiary-options")) {
    return Promise.resolve({ data: [{ id: "ben1", name: "Florian", kind: "advisor", defaultSharePct: 10 }] })
  }
  if (String(url).includes("/product-categories")) {
    return Promise.resolve({
      data: [
        {
          slug: "arme-longue",
          name: "Armes longues",
          subcategories: [
            { slug: "fusils", name: "Fusils" },
            { slug: "carabines", name: "Carabines" },
          ],
        },
        { slug: "munition", name: "Munitions", subcategories: [{ slug: "munitions-canon-raye", name: "Canon rayé" }] },
        { slug: "arme-defense", name: "Armes de défense", subcategories: [] },
        { slug: "gun-art", name: "Gun Art", subcategories: [] },
      ],
    })
  }
  if (String(url).includes("/admin/tags")) {
    return Promise.resolve({
      data: [
        { slug: "occasion", name: "Occasion", facet: "etat" },
        { slug: "arme-ancienne", name: "Arme ancienne", facet: "epoque" },
      ],
    })
  }
  return Promise.resolve({ data: DETAIL })
}

beforeEach(() => {
  apiMock.mockReset()
  apiMock.mockImplementation(routeApi)
})

function mountEdit() {
  routeId.value = "p1"
  return mountSuspended(ProductForm)
}
function mountNew() {
  routeId.value = "nouveau"
  return mountSuspended(ProductForm)
}

describe("admin product form (story 7.5a)", () => {
  it("never offers Gun Art as a category: those pieces have their own screen", async () => {
    const wrapper = await mountNew()
    const options = wrapper
      .findAll("select")[0]
      ?.findAll("option")
      .map((o) => o.text())
    expect(options).toContain("Armes longues")
    expect(options).not.toContain("Gun Art")
  })

  // Story 12.16n: the API makes the address from the name; nobody types a slug.
  it("asks for no slug on a new product", async () => {
    const wrapper = await mountNew()
    const labels = wrapper.findAll(".field__label").map((label) => label.text())
    expect(labels.some((label) => /slug|adresse/i.test(label))).toBe(false)
  })

  it("shows an existing product's page address, read only", async () => {
    const wrapper = await mountEdit()
    const link = wrapper.find('a[href="/boutique/carabine"]')
    expect(link.text()).toBe("/boutique/carabine")
    expect(wrapper.find('input[value="carabine"]').exists()).toBe(false)
  })

  it("sends no slug when creating", async () => {
    const wrapper = await mountNew()
    await flushPromises()
    apiMock.mockResolvedValueOnce({ data: { ...DETAIL, id: "p2" } })
    await wrapper.find(".btn-primary").trigger("click")
    await flushPromises()
    const post = apiMock.mock.calls.find(([url, options]) => url === "/admin/products" && options?.method === "POST")
    expect(post).toBeDefined()
    expect(post?.[1].body).not.toHaveProperty("slug")
  })

  it("gives the address of an unpublished product as text: its page is not online", async () => {
    apiMock.mockImplementation((url: string) =>
      url === "/admin/products/p1" ? Promise.resolve({ data: { ...DETAIL, published: false } }) : routeApi(url),
    )
    const wrapper = await mountEdit()
    await flushPromises()
    expect(wrapper.find('a[href="/boutique/carabine"]').exists()).toBe(false)
    expect(wrapper.find(".address").text()).toBe("/boutique/carabine")
  })

  // Story 12.15a — the subcategory, among the chosen category's only.
  describe("subcategory", () => {
    const select = (wrapper: Awaited<ReturnType<typeof mountEdit>>) => wrapper.find('select[name="subcategorySlug"]')
    const patchBody = () =>
      (
        apiMock.mock.calls.find(([, o]) => (o as { method?: string })?.method === "PATCH")?.[1] as
          | { body: Record<string, unknown> }
          | undefined
      )?.body

    it("offers the category's subcategories, with the product's selected", async () => {
      const wrapper = await mountEdit()
      expect(
        select(wrapper)
          .findAll("option")
          .map((o) => o.text()),
      ).toEqual(["— aucune —", "Fusils", "Carabines"])
      expect((select(wrapper).element as HTMLSelectElement).value).toBe("carabines")
    })

    it("sends the chosen subcategory, and null for none", async () => {
      const wrapper = await mountEdit()
      await select(wrapper).setValue("fusils")
      apiMock.mockResolvedValueOnce({ data: DETAIL })
      await wrapper.find(".btn-primary").trigger("click")
      await flushPromises()
      expect(patchBody()?.subcategorySlug).toBe("fusils")

      apiMock.mockClear()
      await select(wrapper).setValue("")
      apiMock.mockResolvedValueOnce({ data: DETAIL })
      await wrapper.find(".btn-primary").trigger("click")
      await flushPromises()
      expect(patchBody()?.subcategorySlug).toBeNull()
    })

    it("empties the subcategory when the category changes", async () => {
      const wrapper = await mountEdit()
      await wrapper.findAll("select")[0]?.setValue("munition")
      expect((select(wrapper).element as HTMLSelectElement).value).toBe("")
      expect(
        select(wrapper)
          .findAll("option")
          .map((o) => o.text()),
      ).toEqual(["— aucune —", "Canon rayé"])
    })

    // Review of 12.15a: an empty list once meant "not one of the category's",
    // and the next save wiped the product's subcategory.
    it("keeps the product's subcategory when the category list fails to load", async () => {
      apiMock.mockImplementation((url: string) =>
        String(url).includes("/product-categories") ? Promise.reject(new Error("down")) : routeApi(url),
      )
      const wrapper = await mountEdit()
      apiMock.mockResolvedValueOnce({ data: DETAIL })
      await wrapper.find(".btn-primary").trigger("click")
      await flushPromises()
      expect(patchBody()?.subcategorySlug).toBe("carabines")
    })

    it("hides the choice for a category without subcategories", async () => {
      const wrapper = await mountEdit()
      await wrapper.findAll("select")[0]?.setValue("arme-defense")
      expect(select(wrapper).exists()).toBe(false)
    })
  })

  /** Mirrors the server: the flag is derived from the legal category, never typed in. */
  it("states that a regulated category will demand documents", async () => {
    const wrapper = await mountEdit()
    expect(wrapper.text()).toContain("Vérification des documents exigée")
  })

  it("loads the variants and the tags already set", async () => {
    const wrapper = await mountEdit()
    expect(wrapper.findAll(".variant")).toHaveLength(1)
    expect(wrapper.findAll(".tag--on").map((t) => t.text())).toEqual(["Occasion"])
  })

  it("toggles a tag on and off", async () => {
    const wrapper = await mountEdit()
    const tags = wrapper.findAll(".tag")
    await tags[1]?.trigger("click")
    expect(wrapper.findAll(".tag--on")).toHaveLength(2)
    await tags[0]?.trigger("click")
    expect(wrapper.findAll(".tag--on").map((t) => t.text())).toEqual(["Arme ancienne"])
  })

  /**
   * A variant id travels through carts and order lines, so an existing variant
   * is sent back with its id — the server updates it in place instead of
   * dropping and re-creating it.
   */
  it("keeps the id of an existing variant in the payload", async () => {
    const wrapper = await mountEdit()
    apiMock.mockResolvedValueOnce({ data: DETAIL })
    await wrapper.find(".btn-primary").trigger("click")
    await flushPromises()

    const call = apiMock.mock.calls.find(([, o]) => (o as { method?: string })?.method === "PATCH")
    const body = (call?.[1] as { body: { variants: Array<Record<string, unknown>> } } | undefined)?.body
    expect(body?.variants[0]).toMatchObject({ id: "v1", skuVariant: "ARM-1-A", finition: "Bronzé" })
    // Empty attributes are omitted, not sent as empty strings.
    expect(body?.variants[0]).not.toHaveProperty("munition")
  })

  // Story 12.16s: the stock lives in the variants. A product without a choice to
  // offer has one « Standard » variant, which the form shows as the product's stock.
  describe("the stock", () => {
    const STANDARD = { id: "v0", skuVariant: "ARM-1-STD", finition: "Standard", munition: null, couleur: null }
    const withVariants = (variants: object[], stockQty: number) => {
      apiMock.mockImplementation((url: string) =>
        String(url).endsWith("/admin/products/p1")
          ? Promise.resolve({ data: { ...DETAIL, stockQty, variants } })
          : routeApi(url),
      )
    }
    const patchBody = () =>
      (
        apiMock.mock.calls.find(([, o]) => (o as { method?: string })?.method === "PATCH")?.[1] as {
          body: Record<string, unknown>
        }
      )?.body

    it("shows a lone « Standard » variant as the product's stock, not as a variant", async () => {
      withVariants([{ ...STANDARD, priceDeltaHt: 0, stockQty: 7 }], 7)
      const wrapper = await mountEdit()
      expect(wrapper.findAll(".variant")).toHaveLength(0)
      expect((wrapper.find('input[name="stockQty"]').element as HTMLInputElement).value).toBe("7")
    })

    it("saves that stock with no variant, for the server to put it on the « Standard » one", async () => {
      withVariants([{ ...STANDARD, priceDeltaHt: 0, stockQty: 7 }], 7)
      const wrapper = await mountEdit()
      await wrapper.find('input[name="stockQty"]').setValue(12)
      await wrapper.find(".btn-primary").trigger("click")
      await flushPromises()
      expect(patchBody()).toMatchObject({ stockQty: 12, variants: [] })
    })

    it("still shows it as the product's stock once saved", async () => {
      withVariants([{ ...STANDARD, priceDeltaHt: 0, stockQty: 7 }], 7)
      const wrapper = await mountEdit()
      await wrapper.find(".btn-primary").trigger("click")
      await flushPromises()
      expect(wrapper.findAll(".variant")).toHaveLength(0)
      expect(wrapper.find('input[name="stockQty"]').exists()).toBe(true)
    })

    it("adds up the named variants, set one by one", async () => {
      withVariants(
        [
          { ...DETAIL.variants[0], stockQty: 2 },
          { ...DETAIL.variants[0], id: "v2", skuVariant: "ARM-1-B", finition: "Inox", stockQty: 3 },
        ],
        5,
      )
      const wrapper = await mountEdit()
      expect(wrapper.find('input[name="stockQty"]').exists()).toBe(false)
      expect(wrapper.find(".stock-sum").text()).toContain("5")
    })
  })

  it("reserves a product for pros from its page (story 12.8c)", async () => {
    const wrapper = await mountEdit()
    const box = wrapper.find('input[name="proOnly"]')
    expect((box.element as HTMLInputElement).checked).toBe(false)

    await box.setValue(true)
    apiMock.mockResolvedValueOnce({ data: DETAIL })
    await wrapper.find(".btn-primary").trigger("click")
    await flushPromises()

    const call = apiMock.mock.calls.find(([, o]) => (o as { method?: string })?.method === "PATCH")
    expect((call?.[1] as { body: { audience: string } } | undefined)?.body.audience).toBe("pro")
  })

  it("adds a variant without an id, so the server inserts it", async () => {
    const wrapper = await mountEdit()
    await wrapper.find(".add").trigger("click")
    expect(wrapper.findAll(".variant")).toHaveLength(2)

    apiMock.mockResolvedValueOnce({ data: DETAIL })
    await wrapper.find(".btn-primary").trigger("click")
    await flushPromises()

    const call = apiMock.mock.calls.find(([, o]) => (o as { method?: string })?.method === "PATCH")
    const body = (call?.[1] as { body: { variants: Array<Record<string, unknown>> } } | undefined)?.body
    expect(body?.variants).toHaveLength(2)
    expect(body?.variants[1]).not.toHaveProperty("id")
  })

  it("relays the server's refusal to remove a variant that is on an order", async () => {
    const wrapper = await mountEdit()
    apiMock.mockRejectedValueOnce({
      data: { message: "Variant ARM-1-A appears on an order and cannot be removed — set its stock to 0 instead" },
    })
    await wrapper.find(".btn-primary").trigger("click")
    await flushPromises()
    expect(wrapper.find(".alert").text()).toContain("set its stock to 0")
  })
})
