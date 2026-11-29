// @vitest-environment nuxt
import { mountSuspended } from "@nuxt/test-utils/runtime"
import { afterEach, describe, expect, it } from "vitest"
import { nextTick } from "vue"
import type { GalleryPhoto } from "~/utils/gallery"
import ProductGallery from "./ProductGallery.vue"

const photo = (alt: string): GalleryPhoto => ({
  image: { src: `/${alt}.jpg`, fallback: "/placeholder.jpg", avifSrcset: null, webpSrcset: null },
  alt,
  width: 1200,
  height: 800,
})
const THREE = [photo("face"), photo("droite"), photo("gauche")]

const mainAlt = (wrapper: Awaited<ReturnType<typeof mountSuspended>>) =>
  wrapper.find(".gallery__main img").attributes("alt")
const lightbox = () => document.body.querySelector<HTMLElement>(".lb")

// Unmounted before the next test, so no overlay is left teleported in <body>.
const mounted: Array<{ unmount: () => void }> = []
async function mountGallery(photos: GalleryPhoto[]) {
  const wrapper = await mountSuspended(ProductGallery, { props: { photos }, attachTo: document.body })
  mounted.push(wrapper)
  return wrapper
}

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  // A closing overlay waits for a transition end jsdom never fires.
  for (const overlay of document.body.querySelectorAll(".lb")) overlay.remove()
})

// Story 12.16o: every photo of the product, browsable.
describe("ProductGallery", () => {
  it("shows neither thumbnails nor counter for a single photo", async () => {
    const wrapper = await mountGallery([photo("face")])
    expect(wrapper.findAll(".gallery__thumb")).toHaveLength(0)
    expect(wrapper.find(".gallery__count").exists()).toBe(false)
  })

  it("offers a labelled thumbnail per photo and shows the one picked", async () => {
    const wrapper = await mountGallery(THREE)
    const thumbs = wrapper.findAll(".gallery__thumb")
    expect(thumbs.map((thumb) => thumb.attributes("aria-label"))).toEqual([
      "Photo 1 sur 3",
      "Photo 2 sur 3",
      "Photo 3 sur 3",
    ])
    await thumbs[1]?.trigger("click")
    expect(mainAlt(wrapper)).toBe("droite")
    expect(thumbs[1]?.attributes("aria-current")).toBe("true")
    expect(wrapper.find(".gallery__count").text()).toBe("2 / 3")
  })

  it("moves to the next photo on a leftward swipe, and back on a rightward one", async () => {
    const wrapper = await mountGallery(THREE)
    const main = wrapper.find(".gallery__main")
    await main.trigger("touchstart", { changedTouches: [{ clientX: 300, clientY: 100 }] })
    await main.trigger("touchend", { changedTouches: [{ clientX: 200, clientY: 105 }] })
    expect(mainAlt(wrapper)).toBe("droite")
    await main.trigger("touchstart", { changedTouches: [{ clientX: 100, clientY: 100 }] })
    await main.trigger("touchend", { changedTouches: [{ clientX: 220, clientY: 100 }] })
    expect(mainAlt(wrapper)).toBe("face")
  })

  it("browses the photos in the enlarged view, with the buttons and the arrow keys, round the ends", async () => {
    const wrapper = await mountGallery(THREE)
    await wrapper.find(".gallery__main").trigger("click")
    await nextTick()
    expect(lightbox()?.querySelector(".lb__count")?.textContent).toBe("1 / 3")

    lightbox()?.querySelector<HTMLButtonElement>(".lb__prev")?.click()
    await nextTick()
    expect(lightbox()?.querySelector("img")?.getAttribute("alt")).toBe("gauche")

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }))
    await nextTick()
    expect(lightbox()?.querySelector("img")?.getAttribute("alt")).toBe("face")
  })

  it("has no previous/next in the enlarged view of a single photo", async () => {
    const wrapper = await mountSuspended(ProductGallery, {
      props: { photos: [photo("face")] },
      attachTo: document.body,
    })
    await wrapper.find(".gallery__main").trigger("click")
    await nextTick()
    expect(lightbox()?.querySelector(".lb__next")).toBeNull()
  })

  it("leaves the photo alone on a short or mostly vertical move, and never opens the enlarged view on a swipe", async () => {
    const wrapper = await mountGallery(THREE)
    const main = wrapper.find(".gallery__main")
    await main.trigger("touchstart", { changedTouches: [{ clientX: 300, clientY: 100 }] })
    await main.trigger("touchend", { changedTouches: [{ clientX: 280, clientY: 100 }] })
    await main.trigger("touchstart", { changedTouches: [{ clientX: 300, clientY: 100 }] })
    await main.trigger("touchend", { changedTouches: [{ clientX: 250, clientY: 300 }] })
    expect(mainAlt(wrapper)).toBe("face")

    await main.trigger("touchstart", { changedTouches: [{ clientX: 300, clientY: 100 }] })
    await main.trigger("touchend", { changedTouches: [{ clientX: 200, clientY: 100 }] })
    await main.trigger("click")
    await nextTick()
    expect(mainAlt(wrapper)).toBe("droite")
    expect(lightbox()).toBeNull()
  })

  it("closes the enlarged view on Escape and gives the focus back to the photo", async () => {
    const wrapper = await mountGallery(THREE)
    await wrapper.find(".gallery__main").trigger("click")
    await nextTick()
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
    await nextTick()
    await nextTick()
    expect(lightbox()).toBeNull()
    expect(document.activeElement).toBe(wrapper.find(".gallery__main").element)
  })

  it("loads only the first photo eagerly, the thumbnails lazily", async () => {
    const wrapper = await mountGallery(THREE)
    expect(wrapper.find(".gallery__main img").attributes()).toMatchObject({ loading: "eager", fetchpriority: "high" })
    const thumbs = wrapper.findAll(".gallery__thumb img")
    expect(thumbs.every((img) => img.attributes("loading") === "lazy")).toBe(true)
  })

  it("keeps the live counter outside the button, where screen readers announce it", async () => {
    const wrapper = await mountGallery(THREE)
    expect(wrapper.find(".gallery__main .gallery__count").exists()).toBe(false)
    expect(wrapper.find(".gallery__count").attributes("aria-live")).toBe("polite")
  })
})
