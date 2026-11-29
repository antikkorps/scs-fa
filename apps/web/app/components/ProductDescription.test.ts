// @vitest-environment nuxt
import { mountSuspended } from "@nuxt/test-utils/runtime"
import { describe, expect, it } from "vitest"
import ProductDescription from "./ProductDescription.vue"

const LONG = `<p>${"Une carabine éprouvée, au canon flotté. ".repeat(30)}</p>`

// Story 12.16p: the long text sits under the product, folded, but stays in the
// page for search engines.
describe("ProductDescription", () => {
  it("folds a long text behind « Lire la suite », and keeps it in the page", async () => {
    const wrapper = await mountSuspended(ProductDescription, {
      props: { description: "Carabine de tir sportif.", longDescription: LONG },
    })
    const toggle = wrapper.find("button.desc__more")
    expect(toggle.text()).toBe("Lire la suite")
    expect(toggle.attributes("aria-expanded")).toBe("false")
    expect(wrapper.find(".desc__long").text()).toContain("canon flotté")
    expect(wrapper.find(".desc__long").classes()).toContain("is-folded")
  })

  it("unfolds it on demand", async () => {
    const wrapper = await mountSuspended(ProductDescription, {
      props: { description: null, longDescription: LONG },
    })
    await wrapper.find("button.desc__more").trigger("click")
    expect(wrapper.find("button.desc__more").attributes("aria-expanded")).toBe("true")
    expect(wrapper.find("button.desc__more").text()).toBe("Réduire")
    expect(wrapper.find(".desc__long").classes()).not.toContain("is-folded")
  })

  // A keyboard user tabbing onto a link past the fold must see where they are.
  it("unfolds when focus goes into the folded text", async () => {
    const wrapper = await mountSuspended(ProductDescription, {
      props: { description: null, longDescription: `${LONG}<p><a href="/reglementation">La loi</a></p>` },
    })
    await wrapper.find(".desc__long a").trigger("focusin")
    expect(wrapper.find(".desc__long").classes()).not.toContain("is-folded")
    expect(wrapper.find("button.desc__more").attributes("aria-expanded")).toBe("true")
  })

  it("shows a short text whole, without a button", async () => {
    const wrapper = await mountSuspended(ProductDescription, {
      props: { description: null, longDescription: "<p>Livrée avec deux chargeurs.</p>" },
    })
    expect(wrapper.find("button.desc__more").exists()).toBe(false)
    expect(wrapper.find(".desc__long").classes()).not.toContain("is-folded")
  })

  it("renders nothing without any text", async () => {
    const wrapper = await mountSuspended(ProductDescription, {
      props: { description: null, longDescription: null },
    })
    expect(wrapper.find("section").exists()).toBe(false)
  })
})
