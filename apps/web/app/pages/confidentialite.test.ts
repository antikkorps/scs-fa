// @vitest-environment nuxt
import { EMPTY_SHOP_IDENTITY } from "@armurier/shared"
import { mockNuxtImport, mountSuspended } from "@nuxt/test-utils/runtime"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { ref } from "vue"
import Confidentialite from "./confidentialite.vue"

const { identity } = vi.hoisted(() => ({ identity: { value: {} as Record<string, string | null> } }))
mockNuxtImport("useFetch", () => () => ({ data: ref({ data: identity.value }), error: ref(null) }))

beforeEach(() => {
  clearNuxtState("shop-identity")
})

// Story 12.16j: a visitor who books a call gives Cal.com their name, e-mail and phone.
describe("confidentialite.vue — the booking provider", () => {
  it("names Cal.com among the providers while the shop links to it", async () => {
    identity.value = { ...EMPTY_SHOP_IDENTITY, bookingUrl: "https://cal.eu/scs-firearms" }
    const wrapper = await mountSuspended(Confidentialite, { route: "/confidentialite" })
    const providers = wrapper.findAll("li").map((item) => item.text())
    expect(providers.some((text) => /Cal\.com.*rendez-vous.*téléphone/s.test(text))).toBe(true)
  })

  it("does not name it while there is no booking link", async () => {
    identity.value = { ...EMPTY_SHOP_IDENTITY }
    const wrapper = await mountSuspended(Confidentialite, { route: "/confidentialite" })
    expect(wrapper.text()).not.toContain("Cal.com")
  })
})
