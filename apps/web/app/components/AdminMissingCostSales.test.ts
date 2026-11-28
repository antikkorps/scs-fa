// @vitest-environment nuxt
import { mountSuspended } from "@nuxt/test-utils/runtime"
import { describe, expect, it } from "vitest"
import AdminMissingCostSales from "./AdminMissingCostSales.vue"

const SALES = [
  { orderId: "11111111-aaaa-4aaa-8aaa-111111111111", reference: "CMD-11111111", label: "Carabine Winchester" },
  { orderId: "22222222-bbbb-4bbb-8bbb-222222222222", reference: "CMD-22222222", label: "Lunette 3-9x40" },
]

// Franck and Fred, 2026-11-28: a sale whose purchase price was unknown counts as
// no margin in the commission, and the dashboard says which ones.
describe("AdminMissingCostSales", () => {
  it("lists each sale with a link to its order", async () => {
    const wrapper = await mountSuspended(AdminMissingCostSales, { props: { sales: SALES } })
    const links = wrapper.findAll("li a")
    expect(links.map((link) => link.attributes("href"))).toEqual(SALES.map((sale) => `/admin/orders/${sale.orderId}`))
    expect(wrapper.find("li").text()).toContain("CMD-11111111")
    expect(wrapper.find("li").text()).toContain("Carabine Winchester")
  })

  it("says how many there are and what it means for the commission", async () => {
    const wrapper = await mountSuspended(AdminMissingCostSales, { props: { sales: SALES } })
    expect(wrapper.find("h2").text()).toBe("Ventes sans prix d'achat (2)")
    expect(wrapper.text()).toContain("comptées sans marge")
  })

  it("shows nothing when every sale had its purchase price", async () => {
    const wrapper = await mountSuspended(AdminMissingCostSales, { props: { sales: [] } })
    expect(wrapper.find("section").exists()).toBe(false)
  })
})
