// @vitest-environment nuxt
import { mockNuxtImport, mountSuspended } from "@nuxt/test-utils/runtime"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ref } from "vue"
import BookingInvite from "./BookingInvite.vue"

const { consent } = vi.hoisted(() => ({ consent: { bannerVisible: false } }))
mockNuxtImport("useConsent", () => () => ({ bannerVisible: ref(consent.bannerVisible) }))

// jsdom has no IntersectionObserver: this one hands the test its callback.
let report: (entry: Partial<IntersectionObserverEntry>) => void = () => {}
class FakeObserver {
  constructor(callback: IntersectionObserverCallback) {
    report = (entry) => callback([entry as IntersectionObserverEntry], this as unknown as IntersectionObserver)
  }
  observe() {}
  disconnect() {}
}

const mounted = (url: string | null) =>
  mountSuspended(BookingInvite, {
    props: { url, note: "Fiche : Carabine .22 LR (RIFLE-1)", watched: document.body },
  })

beforeEach(() => {
  consent.bannerVisible = false
  vi.stubGlobal("IntersectionObserver", FakeObserver)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

// Story 12.16j: « Vous avez un projet ? Parlons-en », once the purchase is scrolled past.
describe("BookingInvite", () => {
  it("shows nothing while the shop has no booking page", async () => {
    const wrapper = await mounted(null)
    report({ isIntersecting: false, boundingClientRect: { top: -400 } as DOMRectReadOnly })
    await wrapper.vm.$nextTick()
    expect(wrapper.find("a").exists()).toBe(false)
  })

  it("stays hidden while the purchase is on screen: it never covers « Ajouter au panier »", async () => {
    const wrapper = await mounted("https://cal.eu/scs-firearms")
    report({ isIntersecting: true, boundingClientRect: { top: 120 } as DOMRectReadOnly })
    await wrapper.vm.$nextTick()
    expect(wrapper.find("a").exists()).toBe(false)
  })

  it("appears once the purchase is scrolled past, with the product in the booking's note", async () => {
    const wrapper = await mounted("https://cal.eu/scs-firearms")
    report({ isIntersecting: false, boundingClientRect: { top: -400 } as DOMRectReadOnly })
    await wrapper.vm.$nextTick()
    const link = wrapper.find("a.booking")
    expect(link.text()).toContain("Parlons-en")
    expect(new URL(link.attributes("href") as string).searchParams.get("notes")).toContain("RIFLE-1")
    expect(link.attributes("target")).toBe("_blank")
    expect(link.attributes("rel")).toContain("noopener")
    // The label still says where it leads when only the icon shows (phones).
    // …and contains what it shows, for voice control (WCAG 2.5.3).
    expect(link.attributes("aria-label")).toMatch(/Parlons-en.*rendez-vous.*nouvel onglet/)
    // The page keeps focused elements clear of it (WCAG 2.4.11).
    expect(document.documentElement.style.scrollPaddingBottom).not.toBe("")
  })

  it("waits while the consent banner holds the same corner", async () => {
    consent.bannerVisible = true
    const wrapper = await mounted("https://cal.eu/scs-firearms")
    report({ isIntersecting: false, boundingClientRect: { top: -400 } as DOMRectReadOnly })
    await wrapper.vm.$nextTick()
    expect(wrapper.find("a").exists()).toBe(false)
  })
})
