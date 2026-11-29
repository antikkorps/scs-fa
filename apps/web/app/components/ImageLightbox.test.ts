// @vitest-environment nuxt
import { mountSuspended } from "@nuxt/test-utils/runtime"
import { afterEach, describe, expect, it } from "vitest"
import { nextTick } from "vue"
import ImageLightbox from "./ImageLightbox.vue"

const IMAGE = { src: "/a.jpg", fallback: "/placeholder.jpg", avifSrcset: null, webpSrcset: null }

afterEach(() => {
  document.body.innerHTML = ""
})

// Story 12.16o: browsing is opt-in; a single image (Gun Art) stays as it was.
describe("ImageLightbox without a position", () => {
  it("shows no previous/next and ignores the arrow keys", async () => {
    const wrapper = await mountSuspended(ImageLightbox, {
      props: { modelValue: true, image: IMAGE, alt: "Œuvre" },
      attachTo: document.body,
    })
    await nextTick()
    expect(document.body.querySelector(".lb__next")).toBeNull()
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }))
    expect(wrapper.emitted("next")).toBeUndefined()
  })
})
