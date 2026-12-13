import { describe, expect, it } from "vitest"
import {
  adminInvitationSchema,
  adminNewsletterQuerySchema,
  adminUserSearchQuerySchema,
  blogArticleCreateSchema,
  blogArticleUpdateSchema,
  blogQuerySchema,
  cartItemSchema,
  createAncientWeaponSchema,
  createOrderSchema,
  createRefundSchema,
  createSupplierSchema,
  legalDocumentMetaSchema,
  loginSchema,
  newsletterSubscribeSchema,
  newsletterUnsubscribeSchema,
  payoutPeriodQuerySchema,
  productSlugSchema,
  refreshSchema,
  registerSchema,
  updateProductSchema,
  updateSupplierSchema,
} from "./validation.js"

describe("registerSchema", () => {
  const base = {
    email: "jean@example.fr",
    password: "MotDePasseTresLong123",
    firstName: "Jean",
    lastName: "Dupont",
    rgpdConsent: true as const,
  }

  it("accepts valid input", () => {
    expect(registerSchema.safeParse(base).success).toBe(true)
  })

  it("accepts optional phone", () => {
    expect(registerSchema.safeParse({ ...base, phone: "+33 6 12 34 56 78" }).success).toBe(true)
  })

  it("rejects short password (<12)", () => {
    expect(registerSchema.safeParse({ ...base, password: "court1" }).success).toBe(false)
  })

  it("rejects invalid email", () => {
    expect(registerSchema.safeParse({ ...base, email: "pas-un-email" }).success).toBe(false)
  })

  it("rejects missing RGPD consent", () => {
    const { rgpdConsent: _omit, ...withoutConsent } = base
    expect(registerSchema.safeParse(withoutConsent).success).toBe(false)
  })

  it("rejects rgpdConsent=false", () => {
    expect(registerSchema.safeParse({ ...base, rgpdConsent: false }).success).toBe(false)
  })

  it("rejects malformed phone", () => {
    expect(registerSchema.safeParse({ ...base, phone: "abc-def" }).success).toBe(false)
  })
})

describe("loginSchema", () => {
  it("requires non-empty password", () => {
    const r = loginSchema.safeParse({ email: "jean@example.fr", password: "" })
    expect(r.success).toBe(false)
  })

  it("accepts optional deviceLabel", () => {
    const r = loginSchema.safeParse({
      email: "jean@example.fr",
      password: "x",
      deviceLabel: "MacBook Pro",
    })
    expect(r.success).toBe(true)
  })
})

describe("refreshSchema", () => {
  it("rejects short tokens", () => {
    expect(refreshSchema.safeParse({ refreshToken: "short" }).success).toBe(false)
  })

  it("accepts a 32-byte base64url-like token", () => {
    expect(refreshSchema.safeParse({ refreshToken: "a".repeat(43) }).success).toBe(true)
  })
})

describe("cartItemSchema", () => {
  it("requires exactly one of variantId / printId", () => {
    const both = cartItemSchema.safeParse({
      variantId: "00000000-0000-0000-0000-000000000000",
      printId: "00000000-0000-0000-0000-000000000001",
      qty: 1,
    })
    expect(both.success).toBe(false)

    const neither = cartItemSchema.safeParse({ qty: 1 })
    expect(neither.success).toBe(false)

    const variantOnly = cartItemSchema.safeParse({
      variantId: "00000000-0000-0000-0000-000000000000",
      qty: 1,
    })
    expect(variantOnly.success).toBe(true)
  })

  it("rejects qty <= 0 or > 10", () => {
    expect(cartItemSchema.safeParse({ variantId: "00000000-0000-0000-0000-000000000000", qty: 0 }).success).toBe(false)
    expect(cartItemSchema.safeParse({ variantId: "00000000-0000-0000-0000-000000000000", qty: 11 }).success).toBe(false)
  })
})

describe("blogArticleCreateSchema", () => {
  const base = { slug: "histoire-du-luger-p08", title: "Histoire du Luger P08", content: "<p>Texte.</p>" }

  it("accepts a minimal valid post and defaults published/featured to false", () => {
    const r = blogArticleCreateSchema.safeParse(base)
    expect(r.success).toBe(true)
    if (r.success) {
      expect(r.data.published).toBe(false)
      expect(r.data.featured).toBe(false)
    }
  })

  it("rejects an invalid slug, empty content and unknown keys", () => {
    expect(blogArticleCreateSchema.safeParse({ ...base, slug: "Pas Valide" }).success).toBe(false)
    expect(blogArticleCreateSchema.safeParse({ ...base, content: "" }).success).toBe(false)
    expect(blogArticleCreateSchema.safeParse({ ...base, authorId: "x" }).success).toBe(false)
  })

  it("rejects a non-URL featured image", () => {
    expect(blogArticleCreateSchema.safeParse({ ...base, featuredImageUrl: "not-a-url" }).success).toBe(false)
  })
})

describe("blogArticleUpdateSchema", () => {
  it("accepts a partial update", () => {
    expect(blogArticleUpdateSchema.safeParse({ published: true }).success).toBe(true)
  })

  it("rejects an empty object", () => {
    expect(blogArticleUpdateSchema.safeParse({}).success).toBe(false)
  })
})

describe("blogQuerySchema", () => {
  it("coerces the published string to a boolean and defaults pagination", () => {
    const r = blogQuerySchema.safeParse({ published: "true" })
    expect(r.success).toBe(true)
    if (r.success) {
      expect(r.data.published).toBe(true)
      expect(r.data.page).toBe(1)
      expect(r.data.limit).toBe(20)
    }
  })

  it("rejects a non-boolean published filter", () => {
    expect(blogQuerySchema.safeParse({ published: "maybe" }).success).toBe(false)
  })
})

describe("newsletterSubscribeSchema", () => {
  const base = { email: "client@example.test", segments: ["armurerie"], consent: true, filledInMs: 8000 }

  it("accepts an opt-in on one universe", () => {
    expect(newsletterSubscribeSchema.safeParse(base).success).toBe(true)
  })

  it("carries the robot traps: the hidden field, and the fill time it requires", () => {
    expect(newsletterSubscribeSchema.safeParse({ ...base, website: "" }).success).toBe(true)
    expect(newsletterSubscribeSchema.safeParse({ ...base, filledInMs: undefined }).success).toBe(false)
    expect(newsletterSubscribeSchema.safeParse({ ...base, filledInMs: -1 }).success).toBe(false)
  })

  it("refuses an unticked consent box — no coercion of a 'no' into a 'yes'", () => {
    expect(newsletterSubscribeSchema.safeParse({ ...base, consent: false }).success).toBe(false)
    expect(newsletterSubscribeSchema.safeParse({ ...base, consent: "true" }).success).toBe(false)
  })

  it("refuses an empty selection rather than subscribing to everything", () => {
    expect(newsletterSubscribeSchema.safeParse({ ...base, segments: [] }).success).toBe(false)
  })

  it("collapses duplicate segments", () => {
    const r = newsletterSubscribeSchema.safeParse({ ...base, segments: ["gun_art", "gun_art"] })
    expect(r.success).toBe(true)
    if (r.success) expect(r.data.segments).toEqual(["gun_art"])
  })

  it("keeps the consent source to a site path, never a full URL or a query string", () => {
    expect(newsletterSubscribeSchema.safeParse({ ...base, source: "/boutique" }).success).toBe(true)
    expect(newsletterSubscribeSchema.safeParse({ ...base, source: "https://evil.test/x" }).success).toBe(false)
    expect(newsletterSubscribeSchema.safeParse({ ...base, source: "/boutique?email=a@b.c" }).success).toBe(false)
  })
})

describe("newsletterUnsubscribeSchema", () => {
  const token = "c".repeat(32)

  it("treats an omitted segment list as a full withdrawal", () => {
    const r = newsletterUnsubscribeSchema.safeParse({ token })
    expect(r.success).toBe(true)
    if (r.success) expect(r.data.segments).toBeUndefined()
  })

  it("rejects an unknown segment and a malformed token", () => {
    expect(newsletterUnsubscribeSchema.safeParse({ token, segments: ["boutique"] }).success).toBe(false)
    expect(newsletterUnsubscribeSchema.safeParse({ token: "short" }).success).toBe(false)
    expect(newsletterUnsubscribeSchema.safeParse({ token: `${token}<script>` }).success).toBe(false)
  })
})

describe("toPatchSchema (correctif 2026-09-18)", () => {
  /**
   * ⚠️ Bug trouvé en écrivant les tests de la 11.8 : `.partial()` seul laisse
   * zod appliquer les valeurs par défaut du schéma de création. Un PATCH qui ne
   * portait qu'une catégorie légale **dépubliait** l'article (`published: false`)
   * et effaçait ses déclinaisons et ses tags.
   */
  it("n'invente aucun champ que la requête ne portait pas", () => {
    const patch = updateProductSchema.parse({ legalCategory: "D" })
    expect(Object.keys(patch)).toEqual(["legalCategory"])
    expect("published" in patch).toBe(false)
    expect("variants" in patch).toBe(false)
  })

  it("laisse passer ce que la requête porte vraiment, valeur fausse comprise", () => {
    const patch = updateProductSchema.parse({ published: false, stockQty: 0 })
    expect(patch).toEqual({ published: false, stockQty: 0 })
  })

  /** Conséquence directe : un corps vide n'est plus silencieusement accepté. */
  it("refuse enfin un patch vide", () => {
    expect(updateProductSchema.safeParse({}).success).toBe(false)
  })
})

describe("reserved product slugs (story 9.6)", () => {
  it("refuses a product slug that a static /boutique page would shadow", () => {
    expect(productSlugSchema.safeParse("categorie").success).toBe(false)
    expect(productSlugSchema.safeParse("carabine-22lr").success).toBe(true)
  })

  it("applies to ancient weapons too, which are served under /boutique as well", () => {
    const base = { sku: "AW-1", name: "Mousqueton", categorySlug: "arme-longue", legalCategory: "D", priceHt: 100 }
    const reserved = createAncientWeaponSchema.safeParse({ ...base, slug: "categorie" })
    expect(reserved.success).toBe(false)
    expect(reserved.error?.issues.some((i) => i.path.join(".") === "slug")).toBe(true)
  })
})

describe("createOrderSchema (story 12.1)", () => {
  const base = { shippingAddressId: "0b7d1f3e-8a51-4c1e-9d0a-2f6b1c3e4d5f", acceptedTermsVersion: "2026-09-29" }

  it("accepts an order that carries the accepted CGV version", () => {
    expect(createOrderSchema.safeParse(base).success).toBe(true)
  })

  it("refuses an order that does not say which CGV were accepted", () => {
    const { acceptedTermsVersion: _, ...withoutTerms } = base
    expect(createOrderSchema.safeParse(withoutTerms).success).toBe(false)
    expect(createOrderSchema.safeParse({ ...base, acceptedTermsVersion: "" }).success).toBe(false)
  })

  // Story 12.13c (Fred 2026-11-15): a ticked box, not a date of birth.
  it("takes the adult declaration as a ticked box, and nothing else", () => {
    expect(createOrderSchema.safeParse({ ...base, adultDeclaration: true }).success).toBe(true)
    expect(createOrderSchema.safeParse({ ...base, adultDeclaration: false }).success).toBe(false)
    expect(createOrderSchema.safeParse({ ...base, birthDate: "1980-05-17" }).success).toBe(false)
  })
})

describe("supplier schemas (story 12.5)", () => {
  it("needs a name, trimmed, and takes the contact details as optional", () => {
    expect(createSupplierSchema.parse({ name: "  BGM Winfield  " })).toEqual({ name: "BGM Winfield" })
    expect(
      createSupplierSchema.parse({
        name: "Cor Caroli",
        contactEmail: "pro@corcaroli.fr",
        contactPhone: "+33 1 23 45 67 89",
      }),
    ).toMatchObject({ contactEmail: "pro@corcaroli.fr", contactPhone: "+33 1 23 45 67 89" })
    expect(createSupplierSchema.safeParse({ name: "   " }).success).toBe(false)
    expect(createSupplierSchema.safeParse({}).success).toBe(false)
  })

  it("refuses a malformed e-mail or phone, and any field it does not know", () => {
    expect(createSupplierSchema.safeParse({ name: "Toro", contactEmail: "pas-un-mail" }).success).toBe(false)
    expect(createSupplierSchema.safeParse({ name: "Toro", contactPhone: "appelez-moi" }).success).toBe(false)
    expect(createSupplierSchema.safeParse({ name: "Toro", defaultMarginPct: 30 }).success).toBe(false)
  })

  it("patches any field, but never with nothing", () => {
    expect(updateSupplierSchema.parse({ contactEmail: "contact@toro.fr" })).toEqual({ contactEmail: "contact@toro.fr" })
    expect(updateSupplierSchema.safeParse({}).success).toBe(false)
  })
})

describe("createRefundSchema (story 12.6, decisions 2026-10-14)", () => {
  it("reads a goods return: the articles and quantities that came back, the delivery maybe", () => {
    expect(
      createRefundSchema.parse({
        kind: "goods_return",
        channel: "carte",
        lines: [{ item: 2, qty: 1 }],
        includesShipping: true,
      }),
    ).toEqual({ kind: "goods_return", channel: "carte", lines: [{ item: 2, qty: 1 }], includesShipping: true })
  })

  it("reads a goodwill gesture as an amount, and an older call without a kind as one", () => {
    expect(createRefundSchema.parse({ channel: "carte", amount: 40 })).toEqual({
      kind: "goodwill",
      channel: "carte",
      amount: 40,
    })
  })

  it("accepts an overpayment refund on the bank transfer only", () => {
    expect(createRefundSchema.safeParse({ kind: "overpayment", channel: "virement", amount: 5 }).success).toBe(true)
    expect(createRefundSchema.safeParse({ kind: "overpayment", channel: "carte", amount: 5 }).success).toBe(false)
  })

  it.each([
    { kind: "goods_return", channel: "carte", lines: [{ item: 0, qty: 0 }] },
    { kind: "goods_return", channel: "carte", lines: [{ item: -1, qty: 1 }] },
    { kind: "goods_return", channel: "carte", lines: [{ item: 0, qty: 1.5 }] },
    { kind: "goods_return", channel: "carte", lines: [{ item: 0, qty: 1 }], amount: 10 },
    { kind: "goodwill", channel: "carte" },
  ])("refuses %o", (input) => {
    expect(createRefundSchema.safeParse(input).success).toBe(false)
  })
})

describe("adminUserSearchQuerySchema (back-office customer search)", () => {
  it("trims the search and needs three characters", () => {
    expect(adminUserSearchQuerySchema.parse({ q: "  jea  " })).toEqual({ q: "jea" })
    expect(adminUserSearchQuerySchema.safeParse({ q: " je " }).success).toBe(false)
    expect(adminUserSearchQuerySchema.safeParse({}).success).toBe(false)
  })

  it("refuses an overlong search", () => {
    expect(adminUserSearchQuerySchema.safeParse({ q: "a".repeat(256) }).success).toBe(false)
  })
})

describe("adminNewsletterQuerySchema (back-office subscriber list)", () => {
  it("defaults to the first page with no filter", () => {
    expect(adminNewsletterQuerySchema.parse({})).toEqual({ page: 1, limit: 20 })
  })

  it("keeps a known segment, status and a trimmed search", () => {
    expect(
      adminNewsletterQuerySchema.parse({ segment: "gun_art", status: "confirmed", search: "  jeanne ", page: "2" }),
    ).toEqual({ segment: "gun_art", status: "confirmed", search: "jeanne", page: 2, limit: 20 })
  })

  it("refuses an unknown segment or status, and an overlong search", () => {
    expect(adminNewsletterQuerySchema.safeParse({ segment: "tout" }).success).toBe(false)
    expect(adminNewsletterQuerySchema.safeParse({ status: "bounced" }).success).toBe(false)
    expect(adminNewsletterQuerySchema.safeParse({ search: "a".repeat(256) }).success).toBe(false)
    expect(adminNewsletterQuerySchema.safeParse({ limit: "101" }).success).toBe(false)
  })
})

describe("payoutPeriodQuerySchema (accounting export of the payouts)", () => {
  const beneficiaryId = "8f14e45f-ceea-4e7a-9f6b-1c2d3e4f5a6b"

  it("takes a period of ISO days, and an optional beneficiary", () => {
    expect(payoutPeriodQuerySchema.parse({ from: "2026-09-01", to: "2026-09-30" })).toEqual({
      from: "2026-09-01",
      to: "2026-09-30",
    })
    expect(payoutPeriodQuerySchema.parse({ from: "2026-09-01", to: "2026-09-01", beneficiaryId }).beneficiaryId).toBe(
      beneficiaryId,
    )
  })

  it("refuses a missing bound, a reversed period or an unknown field", () => {
    expect(payoutPeriodQuerySchema.safeParse({ from: "2026-09-01" }).success).toBe(false)
    expect(payoutPeriodQuerySchema.safeParse({ from: "2026-09-30", to: "2026-09-01" }).success).toBe(false)
    expect(payoutPeriodQuerySchema.safeParse({ from: "2026-09-01", to: "2026-09-30", status: "paid" }).success).toBe(
      false,
    )
  })
})

// Decision 2026-11-04 — inviting an admin (server command and back-office).
describe("adminInvitationSchema", () => {
  it("takes an e-mail and a name, trimmed and the e-mail lower-cased", () => {
    expect(
      adminInvitationSchema.parse({ email: " Fred@Example.FR ", firstname: " Fred ", lastname: " Martin " }),
    ).toEqual({ email: "fred@example.fr", firstname: "Fred", lastname: "Martin", role: "admin" })
  })

  it("refuses a missing name or a malformed e-mail", () => {
    expect(
      adminInvitationSchema.safeParse({ email: "fred@example.fr", firstname: "", lastname: "Martin" }).success,
    ).toBe(false)
    expect(
      adminInvitationSchema.safeParse({ email: "pas-un-email", firstname: "Fred", lastname: "Martin" }).success,
    ).toBe(false)
  })
})

// Audit 2026-11-15, B2: a season licence declared valid until 2099 would never
// expire once approved, skipping the yearly check of category C.
describe("legalDocumentMetaSchema — season licences", () => {
  const inMonths = (months: number) => {
    const date = new Date()
    date.setMonth(date.getMonth() + months)
    return date.toISOString().slice(0, 10)
  }

  it("accepts a hunting permit valid for the coming season", () => {
    expect(legalDocumentMetaSchema.safeParse({ docType: "permis_chasse", expiresAt: inMonths(10) }).success).toBe(true)
  })

  it("refuses a validity end more than 18 months away", () => {
    const res = legalDocumentMetaSchema.safeParse({ docType: "licence_tir", expiresAt: "2099-12-31" })
    expect(res.success).toBe(false)
    expect(legalDocumentMetaSchema.safeParse({ docType: "permis_chasse", expiresAt: inMonths(19) }).success).toBe(false)
  })

  it("leaves the documents without a season alone", () => {
    expect(legalDocumentMetaSchema.safeParse({ docType: "cni", expiresAt: "2034-06-30" }).success).toBe(true)
  })
})
