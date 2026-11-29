// @vitest-environment nuxt
import { mountSuspended } from "@nuxt/test-utils/runtime"
import { describe, expect, it } from "vitest"
import type { AncientWeaponDetail } from "~/types/product"
import ProductHistory from "./ProductHistory.vue"

const piece: AncientWeaponDetail = {
  period: "Second Empire",
  periodStartYear: 1852,
  periodEndYear: 1870,
  provenance: null,
  makerName: "Manufacture de Saint-Étienne",
  makerLocation: "Saint-Étienne",
  condition: "bon",
  conditionDescription: null,
  restorationInfo: null,
  isAuthentic: true,
  expertName: "J. Martin",
  expertDate: null,
  historicalInfo: { battles: ["Solférino"], events: ["Guerre de 1870"] },
  isUnique: true,
}

// Story 11.2, moved out of the product page by story 12.16p.
describe("ProductHistory", () => {
  it("dates the period, lists the battles then the events, and names the expert", async () => {
    const wrapper = await mountSuspended(ProductHistory, { props: { ancient: piece } })
    expect(wrapper.text()).toContain("Second Empire (1852–1870)")
    expect(wrapper.findAll(".hist__events li").map((item) => item.text())).toEqual(["Solférino", "Guerre de 1870"])
    expect(wrapper.text()).toContain("Authentifiée par J. Martin")
    expect(wrapper.find(".hist__unique").exists()).toBe(true)
  })

  it("gives a single year when the period does not span several", async () => {
    const wrapper = await mountSuspended(ProductHistory, {
      props: { ancient: { ...piece, periodEndYear: 1852, isUnique: false, historicalInfo: null } },
    })
    expect(wrapper.text()).toContain("Second Empire (1852)")
    expect(wrapper.find(".hist__events").exists()).toBe(false)
    expect(wrapper.find(".hist__unique").exists()).toBe(false)
  })
})
