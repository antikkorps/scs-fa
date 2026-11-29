// @vitest-environment nuxt
import { mockNuxtImport, mountSuspended } from "@nuxt/test-utils/runtime"
import { flushPromises } from "@vue/test-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"
import AncientWeaponForm from "./[id].vue"

const { apiMock, routeId } = vi.hoisted(() => ({ apiMock: vi.fn(), routeId: { value: "nouvelle" } }))
mockNuxtImport("useApi", () => () => apiMock)
mockNuxtImport("useRoute", () => () => ({ params: { id: routeId.value } }))

const DETAIL = {
  id: "w1",
  sku: "ANC-1",
  slug: "pistolet-a-silex",
  name: "Pistolet à silex",
  description: null,
  longDescription: null,
  categorySlug: "arme-poing",
  legalCategory: "D",
  priceHt: 1500,
  featuredImageUrl: null,
  published: true,
  tags: [],
  condition: "bon",
}

function routeApi(url: string) {
  if (String(url).startsWith("/admin/ancient-weapons/")) return Promise.resolve({ data: DETAIL })
  return Promise.resolve({ data: [] })
}

beforeEach(() => {
  apiMock.mockReset()
  apiMock.mockImplementation(routeApi)
})

async function mountWith(id: string) {
  routeId.value = id
  const wrapper = await mountSuspended(AncientWeaponForm)
  await flushPromises()
  return wrapper
}

// Story 12.16n: the API makes the address from the name; nobody types a slug.
describe("admin ancient weapon form — page address", () => {
  it("asks for no slug on a new piece", async () => {
    const wrapper = await mountWith("nouvelle")
    const labels = wrapper.findAll(".field__label").map((label) => label.text())
    expect(labels.some((label) => /slug|adresse/i.test(label))).toBe(false)
  })

  it("shows an existing piece's page address, read only", async () => {
    const wrapper = await mountWith("w1")
    expect(wrapper.find('a[href="/boutique/pistolet-a-silex"]').text()).toBe("/boutique/pistolet-a-silex")
  })

  it("sends no slug when creating", async () => {
    const wrapper = await mountWith("nouvelle")
    apiMock.mockResolvedValueOnce({ data: { ...DETAIL, id: "w2" } })
    await wrapper.find(".btn-primary").trigger("click")
    await flushPromises()
    const post = apiMock.mock.calls.find(
      ([url, options]) => url === "/admin/ancient-weapons" && options?.method === "POST",
    )
    expect(post).toBeDefined()
    expect(post?.[1].body).not.toHaveProperty("slug")
  })
})
