import { describe, expect, it, vi } from "vitest"
import { db } from "./client.js"
import { INITIAL_MENU, insertEntries } from "./seed-menu.js"

// Story 12.15b — the initial menu on a server where a reference went missing.
describe("insertEntries", () => {
  it("skips an entry naming a missing category, with its branch, and lays the rest", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    let count = -1
    // Rolled back: the shared test database keeps its own menu.
    await expect(
      db.transaction(async (tx) => {
        count = await insertEntries(
          [
            { slug: "testseed-ko", label: "Ko", category: "inexistante", children: [{ slug: "x", label: "X" }] },
            { slug: "testseed-ok", label: "Ok", children: [{ slug: "y", label: "Y" }] },
          ],
          null,
          tx,
        )
        throw new Error("rollback")
      }),
    ).rejects.toThrow("rollback")
    expect(count).toBe(2)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("testseed-ko"))
    warn.mockRestore()
  })
})

// Fred, 2026-12-13: carabines under Tir sportif too, and the shooter's
// accessories there as under Chasse.
describe("the initial menu", () => {
  const branch = (...slugs: string[]) =>
    slugs.reduce<(typeof INITIAL_MENU)[number] | undefined>(
      (entry, slug, index) => (index === 0 ? INITIAL_MENU : entry?.children)?.find((child) => child.slug === slug),
      undefined,
    )

  it("offers the carabines under Chasse and under Tir sportif", () => {
    expect(branch("chasse", "armes-longues", "carabines")).toMatchObject({ subcategory: "carabines", tags: ["chasse"] })
    expect(branch("tir-sportif", "armes-longues", "carabines")).toMatchObject({
      subcategory: "carabines",
      tags: ["tir-sportif"],
    })
  })

  it("gives Tir sportif the shooter's accessories: cleaning, safety and transport", () => {
    const accessories = branch("tir-sportif", "accessoires")
    expect(accessories).toMatchObject({ label: "Accessoires du tireur", category: "accessoire-tireur" })
    expect(accessories?.children?.map((child) => [child.label, child.category, child.subcategory])).toEqual([
      ["Nettoyage", "accessoire-tireur", "nettoyage"],
      ["Sécurité & transport", "accessoire-tireur", "securite-transport"],
    ])
  })
})
