// @vitest-environment nuxt
import { mockNuxtImport, mountSuspended } from "@nuxt/test-utils/runtime"
import { flushPromises } from "@vue/test-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { computed, ref } from "vue"
import BookingInvite from "~/components/BookingInvite.vue"
import type { ProductImage } from "~/types/product"
import ProductPage from "./[slug].vue"

const { product, addVariantMock, navigateToMock, auth, launch, shop } = vi.hoisted(() => ({
  shop: { bookingUrl: null as string | null },
  launch: { salesOpen: true },
  product: {
    id: "p1",
    sku: "RIFLE-1",
    slug: "carabine-22",
    name: "Carabine .22 LR",
    description: "Carabine de tir sportif.",
    longDescription: null,
    priceHt: 500,
    vatPct: 20,
    priceTtc: 600,
    stockQty: 4,
    featuredImageUrl: null,
    images: [] as ProductImage[],
    brand: "CZ",
    ean: "8594003181238",
    category: { slug: "carabines", name: "Carabines" },
    tags: [],
    legalCategory: {
      category: "C",
      name: "Catégorie C",
      description: null,
      requiresVerification: true,
      minAge: 18,
      // I7 (2026-11-04): an identity document and either licence.
      requiredDocTypes: ["cni", ["permis_chasse", "licence_tir"]],
    },
    ageMinRequired: null,
    hasAccessoryRestrictions: false,
    accessoryRestrictionNotes: null,
    ancientWeapon: null,
    seo: { metaTitle: null, metaDescription: null },
    variants: [
      { id: "v-blue", skuVariant: "R-B", finition: "Bronzée", munition: null, couleur: null, stockQty: 2 },
      { id: "v-inox", skuVariant: "R-I", finition: "Inox", munition: null, couleur: null, stockQty: 2 },
      { id: "v-gone", skuVariant: "R-G", finition: "Camo", munition: null, couleur: null, stockQty: 0 },
    ].map((variant) => ({ ...variant, priceDeltaHt: 0, priceHt: 500, priceTtc: 600 })),
  },
  addVariantMock: vi.fn(),
  navigateToMock: vi.fn(),
  auth: { authenticated: true },
}))

mockNuxtImport("useApiFetch", () => () => ({ data: ref(product), error: ref(null) }))
mockNuxtImport("useCart", () => () => ({ addVariant: addVariantMock }))
mockNuxtImport("useAuth", () => () => ({ isAuthenticated: ref(auth.authenticated), isAdmin: ref(false) }))
mockNuxtImport("useLaunch", () => () => ({ salesOpen: ref(launch.salesOpen), recheckAdmin: vi.fn() }))
mockNuxtImport("useProAccess", () => () => ({ isApprovedPro: computed(() => false), load: vi.fn() }))
mockNuxtImport("navigateTo", () => navigateToMock)
mockNuxtImport("loadShopIdentity", () => async () => computed(() => ({ bookingUrl: shop.bookingUrl })))

// Each page's head (its JSON-LD) stays in the document until it is unmounted.
const pages: Array<{ unmount: () => void }> = []
const mounted = async (route = "/boutique/carabine-22") => {
  const wrapper = await mountSuspended(ProductPage, { route })
  pages.push(wrapper)
  await flushPromises()
  return wrapper
}

afterEach(() => {
  for (const page of pages.splice(0)) page.unmount()
})

const variantButton = (wrapper: Awaited<ReturnType<typeof mounted>>, label: string) =>
  wrapper.findAll("button.variants__opt").find((button) => button.text() === label)

beforeEach(() => {
  launch.salesOpen = true
  addVariantMock.mockReset().mockResolvedValue({ summary: { itemCount: 1 } })
  navigateToMock.mockReset()
  auth.authenticated = true
  shop.bookingUrl = null
})

describe("boutique/[slug].vue — add to cart", () => {
  it("adds the selected variant", async () => {
    const wrapper = await mounted()
    await variantButton(wrapper, "Inox")?.trigger("click")
    await wrapper.find("button.buy").trigger("click")
    await flushPromises()
    expect(addVariantMock).toHaveBeenCalledWith("v-inox", 1)
  })

  // UX audit 2026-11-01 (I3): the item used to be lost on the way through the login.
  it("sends a visitor without an account to the login, with the variant to add in the way back", async () => {
    auth.authenticated = false
    const wrapper = await mounted()
    await variantButton(wrapper, "Inox")?.trigger("click")
    await wrapper.find("button.buy").trigger("click")
    await flushPromises()
    expect(addVariantMock).not.toHaveBeenCalled()
    expect(navigateToMock).toHaveBeenCalledWith(
      "/connexion?redirect=%2Fboutique%2Fcarabine-22%3Fajouter%3Dv-inox&motif=panier",
    )
  })
})

describe("boutique/[slug].vue — back from the login", () => {
  it("adds the variant chosen before signing in, once, and clears it from the address", async () => {
    const wrapper = await mounted("/boutique/carabine-22?ajouter=v-inox")
    expect(addVariantMock).toHaveBeenCalledOnce()
    expect(addVariantMock).toHaveBeenCalledWith("v-inox", 1)
    expect(navigateToMock).toHaveBeenCalledWith({ path: "/boutique/carabine-22", query: {} }, { replace: true })
    expect(variantButton(wrapper, "Inox")?.attributes("aria-pressed")).toBe("true")
  })

  it("says so when that variant ran out meanwhile, and adds nothing", async () => {
    const wrapper = await mounted("/boutique/carabine-22?ajouter=v-gone")
    expect(addVariantMock).not.toHaveBeenCalled()
    expect(wrapper.find("[role='alert']").text()).toMatch(/n'est plus disponible/)
  })

  it("ignores an id that is not one of this product's variants", async () => {
    const wrapper = await mounted("/boutique/carabine-22?ajouter=someone-else")
    expect(addVariantMock).not.toHaveBeenCalled()
    expect(wrapper.find("[role='alert']").text()).toMatch(/n'est plus disponible/)
  })
})

// Story 12.16p: the product fits one screen, the rest comes below it.
describe("boutique/[slug].vue — one screen, then the rest", () => {
  // True when every selector's element comes after the previous one in the document.
  const inOrder = (wrapper: Awaited<ReturnType<typeof mounted>>, selectors: string[]) =>
    selectors.slice(1).every((selector, index) => {
      const previous = wrapper.find(selectors[index] as string).element
      const next = wrapper.find(selector).element
      return Boolean(previous.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING)
    })

  it("keeps in the buy box the title, the price, the variants and the purchase, in that order", async () => {
    const wrapper = await mounted()
    const blocks = wrapper.findAll(".detail__info > *").map((block) => block.classes())
    const position = (name: string) => blocks.findIndex((classes) => classes.includes(name))
    expect(position("detail__title")).toBeLessThan(position("detail__price"))
    expect(position("detail__price")).toBeLessThan(position("variants"))
    expect(position("variants")).toBeLessThan(position("detail__cta"))
  })

  it("reads the title and the purchase before the photos (keyboard, screen readers)", async () => {
    const wrapper = await mounted()
    expect(inOrder(wrapper, ["h1", ".detail__cta", ".gallery"])).toBe(true)
  })

  it("moves the text, the rules and the tags under the product", async () => {
    product.tags = [{ slug: "occasion", name: "Occasion" }] as never
    try {
      const wrapper = await mounted()
      const info = wrapper.find(".detail__info")
      for (const selector of [".desc", "#reglementation", ".detail__taglinks"]) {
        expect(info.find(selector).exists()).toBe(false)
      }
      expect(inOrder(wrapper, [".detail__grid", ".desc", "#reglementation", ".detail__taglinks"])).toBe(true)
    } finally {
      product.tags = []
    }
  })

  it("points from the purchase to the rules, in one line", async () => {
    const wrapper = await mounted()
    const link = wrapper.find(".detail__info a.detail__rules")
    expect(link.attributes("href")).toBe("#reglementation")
    expect(link.text()).toContain("Catégorie C · 18 ans · pièces requises")
  })

  it("offers the stock alert under the product, reached from the purchase", async () => {
    const wrapper = await mounted()
    await variantButton(wrapper, "Camo")?.trigger("click")
    expect(wrapper.find(".detail__cta a.detail__notify").attributes("href")).toBe("#alerte")
    expect(wrapper.find(".detail__info .detail__news").exists()).toBe(false)
    expect(wrapper.find("#alerte .detail__news").exists()).toBe(true)
  })

  it("offers no stock alert for an article in stock", async () => {
    const wrapper = await mounted()
    expect(wrapper.find("a.detail__notify").exists()).toBe(false)
    expect(wrapper.find("#alerte").exists()).toBe(false)
  })

  it("offers no stock alert before the opening, when nothing is sold", async () => {
    launch.salesOpen = false
    const wrapper = await mounted()
    await variantButton(wrapper, "Camo")?.trigger("click")
    expect(wrapper.find("a.detail__notify").exists()).toBe(false)
    expect(wrapper.find("#alerte").exists()).toBe(false)
  })

  it("titles the box of purchase conditions « Réglementation »", async () => {
    const wrapper = await mounted()
    expect(wrapper.find("#legal-h").text()).toBe("Réglementation")
  })
})

// I7 — decision Franck 2026-11-04: category C asks either licence.
describe("product page — the documents a category C weapon asks", () => {
  it("lists the identity document and either licence, as one line", async () => {
    const wrapper = await mounted()
    const docs = wrapper.findAll(".legal__docs li").map((item) => item.text())
    expect(docs).toEqual([
      "Pièce d'identité (carte d'identité ou passeport)",
      "Permis de chasser validé ou licence de tir sportif",
    ])
  })
})

describe("boutique/[slug].vue — structured data (SEO audit 2026-11-15)", () => {
  // The head is written to the document after the render, not during it.
  const productLd = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50))
    const scripts = [...document.head.querySelectorAll('script[type="application/ld+json"]')]
    // The document outlives each mount: the current page's script is the last one.
    return scripts.map((script) => JSON.parse(script.textContent ?? "{}")).findLast((ld) => ld["@type"] === "Product")
  }

  it("names the brand and the barcode, and states the offer while the shop sells", async () => {
    await mounted()
    const ld = await productLd()
    expect(ld.brand).toEqual({ "@type": "Brand", name: "CZ" })
    expect(ld.gtin13).toBe("8594003181238")
    expect(ld.offers).toMatchObject({ availability: "https://schema.org/InStock" })
  })

  it("states no offer in the showcase stage, when the page sells nothing", async () => {
    launch.salesOpen = false
    await mounted()
    expect(await productLd()).not.toHaveProperty("offers")
  })
})

// Story 12.16o: every photo of the product, not only the first.
describe("boutique/[slug].vue — gallery", () => {
  it("offers a thumbnail per photo of the product", async () => {
    product.images = [
      { url: "/api/media/0b7d1f3e-1111-4222-8333-444455556666/960.webp", alt: "Vue de face", width: 1200, height: 800 },
      { url: "/api/media/1c8e1f3e-1111-4222-8333-444455556666/960.webp", alt: "Culasse", width: 1200, height: 800 },
    ]
    try {
      const wrapper = await mounted()
      expect(wrapper.findAll(".gallery__thumb")).toHaveLength(2)
      expect(wrapper.find(".gallery__main img").attributes("alt")).toBe("Vue de face")
    } finally {
      product.images = []
    }
  })
})

// Story 12.16j: « Vous avez un projet ? Parlons-en », with the product in the booking's note.
describe("boutique/[slug].vue — booking invite", () => {
  it("hands the invite the shop's booking page, the product, and the buy box to wait for", async () => {
    shop.bookingUrl = "https://cal.eu/scs-firearms"
    const wrapper = await mounted()
    const invite = wrapper.findComponent(BookingInvite)
    expect(invite.props("url")).toBe("https://cal.eu/scs-firearms")
    // The chosen variant, when the product offers a choice.
    expect(invite.props("note")).toBe("Fiche : Carabine .22 LR (R-B)")
    expect(invite.props("watched")).toBe(wrapper.find(".detail__info").element)
  })
})
