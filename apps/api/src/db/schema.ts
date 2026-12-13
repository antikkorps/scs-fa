// apps/api/src/db/schema.ts
// Schéma complet Drizzle ORM pour armurier e-commerce
// Stack: PostgreSQL + Drizzle + TypeScript

import type { MenuFilterKey } from "@armurier/shared"
import { relations, sql } from "drizzle-orm"
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  customType,
  date,
  decimal,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSequence,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"

// Postgres full-text search vector (no native Drizzle type)
const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector"
  },
})

// Immutable snapshot of an address book entry, frozen onto an order
export interface OrderAddressSnapshot {
  firstName: string
  lastName: string
  line1: string
  line2: string | null
  postal: string
  city: string
  country: string
  phone: string | null
}

// One share of the delivery at one VAT rate, frozen onto an order (story 12.6):
// the invoice bills it as is, without recomputing the split of story 12.3.
export interface OrderShippingPortion {
  amountTtc: number
  priceHt: number
  vatAmount: number
  vatPct: number
}

// ============================================================================
// ENUMS (Catégories légales FR, rôles, statuts, etc.)
// ============================================================================

export const userRoleEnum = pgEnum("user_role", ["customer", "vendor", "admin", "admin_readonly"])
export const addressTypeEnum = pgEnum("address_type", ["shipping", "billing", "both"])
export const legalCategoryEnum = pgEnum("legal_category", ["A", "B", "C", "D", "none"])
// Issue d'un événement d'audit (story 12.7b)
export const auditResultEnum = pgEnum("audit_result", ["success", "failure"])
// Story 12.8b — pro accounts (values mirror ORGANISATION_TYPES / _STATUSES in shared).
// Story 12.8c — values mirror QUOTE_REQUEST_STATUSES in shared.
export const quoteRequestStatusEnum = pgEnum("quote_request_status", [
  "requested",
  "in_review",
  "sent",
  "accepted",
  "declined",
  "expired",
  "converted",
  "cancelled",
])
export const productAudienceEnum = pgEnum("product_audience", ["public", "pro"])
export const organisationTypeEnum = pgEnum("organisation_type", ["armurier", "club", "securite_privee", "administration"])
export const organisationStatusEnum = pgEnum("organisation_status", ["pending", "approved", "rejected", "suspended"])
// What the company registry said of the SIRET at signup; only `verified` is an open establishment.
export const organisationRegistryCheckEnum = pgEnum("organisation_registry_check", [
  "verified",
  "inactive",
  "not_found",
  "unavailable",
])
// Expédition (story 11.9) — reflets exacts de SHIPMENT_STATUSES / ORDER_SHIPPING_STATUSES (@armurier/shared)
export const shipmentStatusEnum = pgEnum("shipment_status", ["preparing", "shipped", "delivered"])
export const orderShippingStatusEnum = pgEnum("order_shipping_status", [
  "unshipped",
  "partially_shipped",
  "shipped",
  "delivered",
])
// Story 12.8e — what a login challenge waits for.
export const loginChallengeMethodEnum = pgEnum("login_challenge_method", ["email_code", "totp", "totp_enrollment"])

export const docTypeEnum = pgEnum("doc_type", [
  "cni",
  "permis_chasse",
  // I7 (2026-11-04) — the alternative to the hunting licence in category C.
  "licence_tir",
  "autorisation_det",
  "sia",
  "expertise",
  // Story 12.8d — an organisation's documents, judged by SCS on its quotes.
  "agrement_armurier",
  "autorisation_commerce",
  "affiliation_federale",
  "autorisation_prefectorale",
  "autorisation_cnaps",
  "bon_de_commande",
])
export const docVerificationEnum = pgEnum("doc_verification_status", [
  "pending",
  "approved",
  "rejected",
  "expired",
])
export const docScanEnum = pgEnum("doc_scan_status", [
  "pending", // uploaded, antivirus scan not yet run
  "clean", // scan passed — document is usable
  "infected", // scan flagged the file — quarantined
])
export const orderLegalStatusEnum = pgEnum("order_legal_status", [
  "pending", // attente upload docs
  "docs_verifying", // en cours de vérif
  "docs_verified", // docs OK
  "docs_rejected", // docs rejetés, peut réupload
  "payment_pending", // docs OK, attente paiement
  "completed", // complètement traité (paiement + livraison)
])
// Story 12.8d — an organisation "on invoice" pays 30 days after the invoice.
export const orderPaymentTermsEnum = pgEnum("order_payment_terms", ["immediate", "net30"])
export const paymentStatusEnum = pgEnum("payment_status", [
  "pending",
  "awaiting_transfer",
  "transfer_claimed",
  "received",
  "reconciled",
  "failed",
  "cancelled",
  "partially_refunded",
  "refunded",
])
// Refund channel mirrors the two payment buckets: card (Stripe) and bank transfer
// (recorded manually — the actual wire-back happens out of band).
export const refundChannelEnum = pgEnum("refund_channel", ["carte", "virement"])
// A card refund may settle asynchronously (pending → succeeded via webhook); a
// manually-recorded virement refund is asserted succeeded by the admin.
export const refundStatusEnum = pgEnum("refund_status", ["pending", "succeeded", "failed", "cancelled"])
// Story 12.6 — ce que rembourse un remboursement décide de son avoir (décisions
// 2026-10-14) : retour d'articles, geste commercial, ou trop-perçu (sans avoir).
export const refundKindEnum = pgEnum("refund_kind", ["goods_return", "goodwill", "overpayment"])
// Story 12.6 — documents comptables poussés dans Henrri. `blocked` attend un humain
// (commande non facturable, total Henrri différent du nôtre, refus métier).
export const henrriDocumentKindEnum = pgEnum("henrri_document_kind", ["invoice", "credit_note", "quotation"])
export const henrriDocumentStatusEnum = pgEnum("henrri_document_status", ["pending", "draft", "finalized", "blocked"])
export const printStatusEnum = pgEnum("print_status", [
  "available",
  "in_cart",
  "sold",
  "reserved",
  "cancelled",
])
// Nature d'un produit — UNE seule par produit, structurelle (pilote la nav, le
// méga-menu et les URLs `?category=` déjà indexées). Les états et époques
// (occasion, arme ancienne, historique de guerre) sont des TAGS, pas des
// catégories : ils se cumulent, une arme historique étant nécessairement
// d'occasion (story 11.1).
export const productCategoryEnum = pgEnum("product_category", [
  "arme_longue",
  "arme_poing",
  "arme_defense",
  "munition",
  "accessoire_tireur",
  "aide_visee",
  "accessoire_autre",
  "gun_art",
  // Story 12.13 — the knife universe: a product type of its own.
  "coutellerie",
])

// ============================================================================
// 1. UTILISATEURS & AUTHENTIFICATION
// ============================================================================

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: varchar("email", { length: 255 }).unique().notNull(),
    passwordHash: varchar("password_hash", { length: 255 }).notNull(),

    // Profil
    firstname: varchar("firstname", { length: 100 }),
    lastname: varchar("lastname", { length: 100 }),
    phone: varchar("phone", { length: 20 }),

    // Rôles
    role: userRoleEnum("role").notNull().default("customer"),
    // Story 12.8b — a pro is a customer attached to an organisation (one person each, for now).
    // The annotation breaks the users ↔ organisations type cycle.
    organisationId: uuid("organisation_id").references((): AnyPgColumn => organisations.id),

    // Statut légal
    legalVerifiedAt: timestamp("legal_verified_at"),
    legalVerifiedBy: uuid("legal_verified_by"),
    legalRejectionReason: text("legal_rejection_reason"),
    legalRejectionAt: timestamp("legal_rejection_at"),

    // VIP (illimité après 1ère arme neuve)
    vipStatus: varchar("vip_status"), // null | 'premium' | 'elite' | 'custom'
    vipDiscountPct: decimal("vip_discount_pct", { precision: 5, scale: 2 }).default("0"),
    vipEligibleSince: timestamp("vip_eligible_since"), // date du 1er achat arme neuve
    vipActive: boolean("vip_active").default(false),

    // Client Henrri de l'acheteur (story 12.6), créé à sa première facture.
    henrriCustomerId: integer("henrri_customer_id").unique(),
    // Empreinte du nom + adresse envoyés à Henrri : la fiche n'est réécrite que s'ils changent.
    henrriCustomerFingerprint: text("henrri_customer_fingerprint"),

    // Story 12.8e — the authenticator app: secret encrypted (TOTP_ENCRYPTION_KEY),
    // the last step accepted (a code serves once), the secret of an enrolment
    // not confirmed yet.
    totpSecretEncrypted: text("totp_secret_encrypted"),
    totpEnabledAt: timestamp("totp_enabled_at"),
    totpLastStep: bigint("totp_last_step", { mode: "number" }),
    totpPendingSecretEncrypted: text("totp_pending_secret_encrypted"),

    // Adresse
    addressStreet: varchar("address_street", { length: 255 }),
    addressPostal: varchar("address_postal", { length: 10 }),
    addressCity: varchar("address_city", { length: 100 }),
    addressCountry: varchar("address_country", { length: 2 }).default("FR"),

    // Métadonnées
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
    lastLoginAt: timestamp("last_login_at"),
    // Audit 2026-11-15 (M1) — when the owner proved the mailbox is theirs: the
    // mailed login code, a password-reset link or an admin invite. Until then a
    // login asks for the code, and nothing is matched to the account by address.
    emailVerifiedAt: timestamp("email_verified_at"),
    deletedAt: timestamp("deleted_at"), // Soft delete RGPD
    // Story 12.11 — when the "unused for 3 years" warning left; anonymised 30 days
    // later unless a login came in between.
    inactivityWarnedAt: timestamp("inactivity_warned_at"),

    // Brute-force protection
    failedLoginAttempts: integer("failed_login_attempts").notNull().default(0),
    lockedUntil: timestamp("locked_until"),
    // Last failed login: failures older than the counting window no longer
    // count towards the lockout (the counter used to accumulate forever).
    lastFailedLoginAt: timestamp("last_failed_login_at"),

    // RGPD consent (recorded at registration; version tracks ToS revision)
    rgpdConsentAt: timestamp("rgpd_consent_at"),
    rgpdConsentVersion: varchar("rgpd_consent_version", { length: 20 }),
  },
  (t) => [
     index("idx_users_email").on(t.email).where(sql`${t.deletedAt} IS NULL`),
     index("idx_users_role").on(t.role),
     index("idx_users_vip_status").on(t.vipStatus),
     foreignKey({
      columns: [t.legalVerifiedBy],
      foreignColumns: [t.id],
    }),
    // Unique while an organisation has a single buyer: dropping it is all several buyers will need.
    uniqueIndex("uq_users_organisation").on(t.organisationId),
  ],
)

export const usersRelations = relations(users, ({ many, one }) => ({
  legalDocuments: many(legalDocuments),
  addresses: many(addresses),
  orders: many(orders),
  cartItems: many(cartItems),
  artworkCartItems: many(artworkCartItems),
  auditLogs: many(auditLogs),
  refreshTokens: many(refreshTokens),
  verifiedByLogs: many(auditLogs, { relationName: "verifiedBy" }),
  legalVerifiedByUser: one(users, {
    fields: [users.legalVerifiedBy],
    references: [users.id],
  }),
  organisation: one(organisations, {
    fields: [users.organisationId],
    references: [organisations.id],
  }),
}))

// ============================================================================
// Story 12.8b — organisations (pro accounts), approved by hand in the back-office
// ============================================================================

export const organisations = pgTable(
  "organisations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    legalName: varchar("legal_name", { length: 255 }).notNull(),
    siret: varchar("siret", { length: 14 }).notNull(),
    type: organisationTypeEnum("type").notNull(),
    status: organisationStatusEnum("status").notNull().default("pending"),

    // The registry's answer at signup, kept so SCS judges on what it said then.
    registryCheck: organisationRegistryCheckEnum("registry_check").notNull(),
    registrySnapshot: jsonb("registry_snapshot"),
    registryCheckedAt: timestamp("registry_checked_at").notNull().defaultNow(),

    // Last approval, refusal or suspension; the reason is mailed on a refusal or a suspension.
    reviewedBy: uuid("reviewed_by"),
    reviewedAt: timestamp("reviewed_at"),
    reviewReason: text("review_reason"),

    // Commercial terms, set by SCS (decision 2026-10-19).
    discountPct: decimal("discount_pct", { precision: 5, scale: 2 }).notNull().default("0"),
    net30Allowed: boolean("net30_allowed").notNull().default(false),
    showPrices: boolean("show_prices").notNull().default(false),

    // Billing address (story 12.8d): prefilled from the registry, set by SCS;
    // a quote cannot be sent without it.
    billingLine1: varchar("billing_line1", { length: 255 }),
    billingLine2: varchar("billing_line2", { length: 255 }),
    billingPostal: varchar("billing_postal", { length: 10 }),
    billingCity: varchar("billing_city", { length: 100 }),
    billingCountry: varchar("billing_country", { length: 2 }).notNull().default("FR"),

    // The organisation's Henrri customer (a company), created with its first quote.
    henrriCustomerId: integer("henrri_customer_id").unique(),
    // Name, SIRET and address sent to Henrri: the record is rewritten only when they change.
    henrriCustomerFingerprint: text("henrri_customer_fingerprint"),

    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    // Story 12.9g — only a validated organisation (approved, or suspended for a
    // while) holds its SIRET: requests under review may share one, so a first
    // claimant cannot lock the real company out. SCS validates one of them.
    uniqueIndex("uq_organisations_siret_validated")
      .on(t.siret)
      .where(sql`${t.status} in ('approved', 'suspended')`),
    index("idx_organisations_status").on(t.status),
    foreignKey({ columns: [t.reviewedBy], foreignColumns: [users.id] }).onDelete("set null"),
    check("chk_organisations_discount_pct", sql`${t.discountPct} >= 0 AND ${t.discountPct} <= 100`),
  ],
)

// ============================================================================
// Story 12.8c — quote requests: a pro's basket becomes a request SCS answers
// with a quote (12.8d). No public price ever leaves for the pro.
// ============================================================================

/** The pro's basket being prepared: what and how many, never a price. */
export const quoteBasketItems = pgTable(
  "quote_basket_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    variantId: uuid("variant_id").notNull(),
    qty: integer("qty").notNull(),
    addedAt: timestamp("added_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_quote_basket_line").on(t.userId, t.variantId),
    foreignKey({ columns: [t.userId], foreignColumns: [users.id] }).onDelete("cascade"),
    foreignKey({ columns: [t.variantId], foreignColumns: [productVariants.id] }).onDelete("cascade"),
    check("chk_quote_basket_qty", sql`${t.qty} BETWEEN 1 AND 9999`),
  ],
)

/** Numbers DR-<year>-<n>: one sequence, never reset (a request is no accounting document). */
export const quoteRequestNumberSeq = pgSequence("quote_request_number_seq")

export const quoteRequests = pgTable(
  "quote_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    number: varchar("number", { length: 20 }).notNull().unique(),
    organisationId: uuid("organisation_id").notNull(),
    requestedBy: uuid("requested_by").notNull(),
    message: text("message"),
    status: quoteRequestStatusEnum("status").notNull().default("requested"),
    // The quote (12.8d): delivery split by VAT rate as on an order, the TTC
    // total frozen when it is sent, and SCS's call on the organisation's documents.
    validUntil: timestamp("valid_until"),
    shippingPortions: jsonb("shipping_portions").$type<OrderShippingPortion[]>(),
    totalTtc: decimal("total_ttc", { precision: 10, scale: 2 }),
    documentsSufficientAt: timestamp("documents_sufficient_at"),
    documentsSufficientBy: uuid("documents_sufficient_by"),
    sentAt: timestamp("sent_at"),
    // Acceptance (12.8d-2): who, when, from where — Henrri's quote validation asks for them.
    acceptedAt: timestamp("accepted_at"),
    acceptedBy: uuid("accepted_by"),
    acceptedIp: varchar("accepted_ip", { length: 45 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    // Last activity: a request never converted is purged 3 years after it.
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_quote_requests_organisation").on(t.organisationId, t.createdAt),
    index("idx_quote_requests_status").on(t.status),
    foreignKey({ columns: [t.organisationId], foreignColumns: [organisations.id] }),
    foreignKey({ columns: [t.requestedBy], foreignColumns: [users.id] }),
    foreignKey({ columns: [t.acceptedBy], foreignColumns: [users.id] }),
  ],
)

/** The lines as asked, frozen: a product edited or deleted later leaves them as they were. */
export const quoteRequestItems = pgTable(
  "quote_request_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    quoteRequestId: uuid("quote_request_id").notNull(),
    position: integer("position").notNull(),
    productId: uuid("product_id"),
    variantId: uuid("variant_id"),
    productName: varchar("product_name", { length: 255 }).notNull(),
    productSku: varchar("product_sku", { length: 100 }).notNull(),
    variantSku: varchar("variant_sku", { length: 150 }),
    variantLabel: varchar("variant_label", { length: 255 }),
    legalCategory: legalCategoryEnum("legal_category"),
    qty: integer("qty").notNull(),
    // For SCS only: the public price the quote starts from.
    publicPriceHt: decimal("public_price_ht", { precision: 10, scale: 2 }).notNull(),
    vatPct: decimal("vat_pct", { precision: 4, scale: 2 }).notNull(),
    // The quote's own figures (12.8d).
    quotedPriceHt: decimal("quoted_price_ht", { precision: 10, scale: 2 }),
    lineDiscountPct: decimal("line_discount_pct", { precision: 5, scale: 2 }),
  },
  (t) => [
    index("idx_quote_request_items_request").on(t.quoteRequestId, t.position),
    foreignKey({ columns: [t.quoteRequestId], foreignColumns: [quoteRequests.id] }).onDelete("cascade"),
    foreignKey({ columns: [t.productId], foreignColumns: [products.id] }).onDelete("set null"),
    foreignKey({ columns: [t.variantId], foreignColumns: [productVariants.id] }).onDelete("set null"),
    check("chk_quote_request_items_qty", sql`${t.qty} BETWEEN 1 AND 9999`),
  ],
)

// ============================================================================
// Address book (multiple saved shipping/billing addresses per user)
// ============================================================================

export const addresses = pgTable(
  "addresses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),

    label: varchar("label", { length: 100 }), // e.g. "Domicile", "Bureau"
    type: addressTypeEnum("type").notNull().default("both"),

    firstName: varchar("first_name", { length: 100 }).notNull(),
    lastName: varchar("last_name", { length: 100 }).notNull(),
    line1: varchar("line1", { length: 255 }).notNull(),
    line2: varchar("line2", { length: 255 }),
    postal: varchar("postal", { length: 10 }).notNull(),
    city: varchar("city", { length: 100 }).notNull(),
    country: varchar("country", { length: 2 }).notNull().default("FR"),
    phone: varchar("phone", { length: 20 }),

    isDefault: boolean("is_default").notNull().default(false),

    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
    index("idx_addresses_user").on(t.userId),
    foreignKey({
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete("cascade"),
  ],
)

export const addressesRelations = relations(addresses, ({ one }) => ({
  user: one(users, {
    fields: [addresses.userId],
    references: [users.id],
  }),
}))

// ============================================================================
// Password reset tokens (single-use, 1h TTL)
// ============================================================================

export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    expiresAt: timestamp("expires_at").notNull(),
    usedAt: timestamp("used_at"),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [
    index("idx_password_reset_tokens_user").on(t.userId),
    index("idx_password_reset_tokens_expires").on(t.expiresAt),
    foreignKey({
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete("cascade"),
  ],
)

// Story 12.8a — the second step of a login for the accounts that need it:
// a 6-digit code mailed after the right password. The challenge token tells
// the two requests apart without exposing the account; both it and the code
// are kept as digests only (the code keyed with a server secret, since a
// million values would not resist an offline search of a leaked table).
/** Story 12.8e — single-use codes that stand in for the app (lost phone); kept hashed. */
export const recoveryCodes = pgTable(
  "recovery_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    codeHash: varchar("code_hash", { length: 64 }).notNull(),
    usedAt: timestamp("used_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_recovery_codes_user").on(t.userId),
    uniqueIndex("uq_recovery_codes_hash").on(t.userId, t.codeHash),
    foreignKey({ columns: [t.userId], foreignColumns: [users.id] }).onDelete("cascade"),
  ],
)

export const loginChallenges = pgTable(
  "login_challenges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    // Story 12.8e — what opens the session: a mailed code, the app's code, or
    // the app being enrolled (an admin without it).
    method: loginChallengeMethodEnum("method").notNull().default("email_code"),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    // The mailed code's HMAC; none for the app, which computes its own.
    codeHash: varchar("code_hash", { length: 64 }),
    expiresAt: timestamp("expires_at").notNull(),
    attempts: integer("attempts").notNull().default(0),
    sendCount: integer("send_count").notNull().default(1),
    lastSentAt: timestamp("last_sent_at").notNull().defaultNow(),
    // Set by the right code, and by the last wrong one: either way, spent.
    consumedAt: timestamp("consumed_at"),
    deviceLabel: varchar("device_label", { length: 255 }),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [
    index("idx_login_challenges_user").on(t.userId),
    index("idx_login_challenges_expires").on(t.expiresAt),
    foreignKey({ columns: [t.userId], foreignColumns: [users.id] }).onDelete("cascade"),
  ],
)

export const passwordResetTokensRelations = relations(passwordResetTokens, ({ one }) => ({
  user: one(users, {
    fields: [passwordResetTokens.userId],
    references: [users.id],
  }),
}))

// ============================================================================
// Refresh tokens (multi-device sessions; one row per active refresh token)
// ============================================================================

export const refreshTokens = pgTable(
  "refresh_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    expiresAt: timestamp("expires_at").notNull(),
    deviceLabel: varchar("device_label", { length: 255 }),
    lastUsedAt: timestamp("last_used_at").defaultNow(),
    createdAt: timestamp("created_at").defaultNow(),
    // Refresh-token rotation with reuse detection (RTR): all rotations of one
    // session share a family_id; a consumed token is kept with revoked_at set so
    // that replaying it is detectable as theft → the whole family is revoked.
    familyId: uuid("family_id").notNull().defaultRandom(),
    revokedAt: timestamp("revoked_at"),
    // Story 12.8a — an absolute end to the session, set at login and copied
    // onto every rotation, for the accounts whose session is capped (admins,
    // and the pro accounts of 12.8b). NULL: the sliding expiry alone applies.
    sessionExpiresAt: timestamp("session_expires_at"),
    // Story 12.9f — the token this one was rotated into, sealed with this
    // token's own value (AES-GCM): refreshes racing on it within the grace get
    // that same successor instead of forking the session. Never in clear.
    successorSealed: text("successor_sealed"),
  },
  (t) => [
    index("idx_refresh_tokens_user").on(t.userId),
    index("idx_refresh_tokens_expires").on(t.expiresAt),
    index("idx_refresh_tokens_family").on(t.familyId),
    foreignKey({
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete("cascade"),
  ],
)

export const refreshTokensRelations = relations(refreshTokens, ({ one }) => ({
  user: one(users, {
    fields: [refreshTokens.userId],
    references: [users.id],
  }),
}))

// ============================================================================
export const legalDocuments = pgTable(
  "legal_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // A person's document, or (story 12.8d) an organisation's: exactly one of the two.
    userId: uuid("user_id"),
    organisationId: uuid("organisation_id"),

    // Type document
    docType: docTypeEnum("doc_type").notNull(), // 'cni', 'permis_chasse', 'autorisation_det', 'sia'
    docNumber: varchar("doc_number", { length: 100 }),

    // Stockage S3
    s3Key: varchar("s3_key", { length: 512 }).notNull(),
    s3Url: varchar("s3_url", { length: 512 }).notNull(),
    mimeType: varchar("mime_type", { length: 50 }),
    fileSize: integer("file_size"),

    // Antivirus
    scanStatus: docScanEnum("scan_status").notNull().default("pending"),
    scannedAt: timestamp("scanned_at"),

    // Validité
    issuedAt: date("issued_at"),
    expiresAt: date("expires_at"),

    // Statut vérification
    verificationStatus: docVerificationEnum("verification_status")
      .notNull()
      .default("pending"),
    verifiedAt: timestamp("verified_at"),
    verifiedBy: uuid("verified_by"),
    verificationNotes: text("verification_notes"),
    rejectionReason: varchar("rejection_reason", { length: 50 }), // standardized code (LEGAL_DOC_REJECTION_REASONS)
    verificationDeadline: timestamp("verification_deadline"), // pour SLA 48h
    slaBreachNotifiedAt: timestamp("sla_breach_notified_at"), // SLA 4.4 : alerte breach envoyée une seule fois

    // Métadonnées
    uploadedAt: timestamp("uploaded_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
     index("idx_legal_docs_user").on(t.userId),
     index("idx_legal_docs_status").on(t.verificationStatus),
     index("idx_legal_docs_expires").on(t.expiresAt),
     // SLA 4.4 : scan ciblé des docs en attente jamais encore alertés
     index("idx_legal_docs_sla_breach")
      .on(t.verificationDeadline)
      .where(sql`${t.verificationStatus} = 'pending' AND ${t.slaBreachNotifiedAt} IS NULL`),
     uniqueIndex("uniq_user_doc_type")
      .on(t.userId, t.docType)
      .where(sql`${t.verificationStatus} = 'approved'`),
     uniqueIndex("uniq_organisation_doc_type")
      .on(t.organisationId, t.docType)
      .where(sql`${t.verificationStatus} = 'approved'`),
     index("idx_legal_docs_organisation").on(t.organisationId),
     check("chk_legal_docs_owner", sql`(${t.userId} IS NULL) <> (${t.organisationId} IS NULL)`),
     foreignKey({
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete("cascade"),
     foreignKey({
      columns: [t.organisationId],
      foreignColumns: [organisations.id],
    }).onDelete("cascade"),
     foreignKey({
      columns: [t.verifiedBy],
      foreignColumns: [users.id],
    }),
  ],
)

export const legalDocumentsRelations = relations(legalDocuments, ({ one }) => ({
  user: one(users, {
    fields: [legalDocuments.userId],
    references: [users.id],
  }),
  verifiedByUser: one(users, {
    fields: [legalDocuments.verifiedBy],
    references: [users.id],
    relationName: "verifiedByLegalDocs",
  }),
}))

// ============================================================================
// 2. CATÉGORIES & TYPES D'ARMES
// ============================================================================

export const productCategories = pgTable("product_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: varchar("slug", { length: 100 }).unique().notNull(),
  name: varchar("name", { length: 100 }).notNull(),
  category: productCategoryEnum("category").notNull(),
  displayOrder: integer("display_order").default(0),
  description: text("description"),
  createdAt: timestamp("created_at").defaultNow(),
})

export const productCategoriesRelations = relations(productCategories, ({ many }) => ({
  products: many(products),
  subcategories: many(productSubcategories),
}))

// Story 12.15a — one level under the category (Fusils, Carabines under Armes
// longues). A table of its own rather than a parent in product_categories: the
// category stays what a product IS, read as before by the age check, parcels,
// quotes and the cart; the subcategory only narrows it for browsing.
export const productSubcategories = pgTable(
  "product_subcategories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    categoryId: uuid("category_id").notNull(),
    slug: varchar("slug", { length: 100 }).unique().notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    displayOrder: integer("display_order").notNull().default(0),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.categoryId], foreignColumns: [productCategories.id] }),
    index("idx_product_subcategories_category").on(t.categoryId, t.displayOrder),
    // Target of the products' (subcategory, category) key: a product's
    // subcategory always belongs to its category.
    unique("uq_product_subcategories_id_category").on(t.id, t.categoryId),
  ],
)

export const productSubcategoriesRelations = relations(productSubcategories, ({ one, many }) => ({
  category: one(productCategories, {
    fields: [productSubcategories.categoryId],
    references: [productCategories.id],
  }),
  products: many(products),
}))

// ============================================================================
// TAGS TRANSVERSES (story 11.1)
// ============================================================================
// Un produit porte UNE catégorie (sa nature) et AUTANT DE TAGS que nécessaire.
// C'est ce qui permet à une arme d'être à la fois « historique » et
// « d'occasion » — ce qu'une catégorie unique ne pouvait pas exprimer.
//
// La FACETTE regroupe les tags pour le filtrage : **OU à l'intérieur d'une
// facette, ET entre facettes**. Cocher un second état élargit donc le résultat,
// tandis qu'ajouter une époque le restreint — le comportement attendu d'un
// filtre à facettes. Les facettes sont structurelles (peu nombreuses, stables,
// elles pilotent la requête) et vivent donc dans un enum ; les tags sont
// éditoriaux (nombreux, renommables depuis le backoffice sans migration).
// Story 12.13 — "usage": what a product is for (chasse), across categories.
export const tagFacetEnum = pgEnum("tag_facet", ["etat", "epoque", "caracteristique", "usage", "calibre"])

export const tags = pgTable(
  "tags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 100 }).unique().notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    facet: tagFacetEnum("facet").notNull(),
    description: text("description"),
    displayOrder: integer("display_order").default(0),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [index("idx_tags_facet").on(t.facet, t.displayOrder)],
)

// Pivot n-n. Clé primaire composite = un tag ne peut être posé deux fois sur le
// même produit ; les deux FK cascadent, donc supprimer un tag le retire partout
// sans laisser de ligne orpheline.
export const productTags = pgTable(
  "product_tags",
  {
    productId: uuid("product_id").notNull(),
    tagId: uuid("tag_id").notNull(),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.tagId] }),
    foreignKey({ columns: [t.productId], foreignColumns: [products.id] }).onDelete("cascade"),
    foreignKey({ columns: [t.tagId], foreignColumns: [tags.id] }).onDelete("cascade"),
    // L'index sur product_id est déjà fourni par la PK composite (colonne de
    // tête) ; celui-ci sert le sens inverse : « tous les produits de ce tag ».
    index("idx_product_tags_tag").on(t.tagId),
  ],
)

export const tagsRelations = relations(tags, ({ many }) => ({
  products: many(productTags),
}))

export const productTagsRelations = relations(productTags, ({ one }) => ({
  product: one(products, {
    fields: [productTags.productId],
    references: [products.id],
  }),
  tag: one(tags, {
    fields: [productTags.tagId],
    references: [tags.id],
  }),
}))

// ============================================================================
// MENU DE LA BOUTIQUE (story 12.15b)
// ============================================================================
// The shop menu is a tree of its own, edited from the back-office: each entry
// is a SAVED FILTER over the catalogue (category, subcategory, tags, legal
// category), a group heading, or a link to a page. A product is described
// once and shows up under every entry whose filter it matches — no double
// filing. Each entry carries its whole filter (no inheritance from the
// parent): « Chasse › Armes longues › Munitions » is not a long gun.
export const menuEntryKindEnum = pgEnum("menu_entry_kind", ["filter", "group", "link"])

export const menuEntries = pgTable(
  "menu_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    parentId: uuid("parent_id"),
    // One URL segment: the entry's address is its path in the tree (D4).
    slug: varchar("slug", { length: 100 }).notNull(),
    label: varchar("label", { length: 100 }).notNull(),
    position: integer("position").notNull().default(0),
    kind: menuEntryKindEnum("kind").notNull().default("filter"),
    linkUrl: varchar("link_url", { length: 500 }),
    categoryId: uuid("category_id"),
    subcategoryId: uuid("subcategory_id"),
    legalCategory: legalCategoryEnum("legal_category"),
    // Story 12.15c — the entry's page: meta description and introduction.
    description: varchar("description", { length: 160 }),
    intro: text("intro"),
    // Story 12.15e — the filters the entry's page and its branch's leave out.
    hiddenFilters: text("hidden_filters").array().$type<MenuFilterKey[]>().notNull().default(sql`'{}'::text[]`),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
    foreignKey({ name: "fk_menu_entries_parent", columns: [t.parentId], foreignColumns: [t.id] }).onDelete("cascade"),
    foreignKey({ name: "fk_menu_entries_category", columns: [t.categoryId], foreignColumns: [productCategories.id] }),
    // As on products: an entry's subcategory belongs to its category.
    foreignKey({
      name: "fk_menu_entries_subcategory_category",
      columns: [t.subcategoryId, t.categoryId],
      foreignColumns: [productSubcategories.id, productSubcategories.categoryId],
    }),
    // Siblings never share a slug, top-level entries included: they share a URL prefix.
    unique("uq_menu_entries_parent_slug").on(t.parentId, t.slug).nullsNotDistinct(),
    index("idx_menu_entries_parent").on(t.parentId, t.position),
    // MATCH SIMPLE skips the composite key when the category is null.
    check("chk_menu_entries_subcategory_category", sql`${t.subcategoryId} IS NULL OR ${t.categoryId} IS NOT NULL`),
    check("chk_menu_entries_link", sql`(${t.kind} = 'link') = (${t.linkUrl} IS NOT NULL)`),
    check(
      "chk_menu_entries_filter",
      sql`${t.kind} = 'filter' OR (${t.categoryId} IS NULL AND ${t.legalCategory} IS NULL)`,
    ),
  ],
)

export const menuEntryTags = pgTable(
  "menu_entry_tags",
  {
    entryId: uuid("entry_id").notNull(),
    tagId: uuid("tag_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.entryId, t.tagId] }),
    foreignKey({ name: "fk_menu_entry_tags_entry", columns: [t.entryId], foreignColumns: [menuEntries.id] }).onDelete(
      "cascade",
    ),
    // RESTRICT: a deleted tag would silently widen every entry filtering on it
    // (one criterion fewer). The tag API names those entries instead.
    foreignKey({ name: "fk_menu_entry_tags_tag", columns: [t.tagId], foreignColumns: [tags.id] }).onDelete("restrict"),
    index("idx_menu_entry_tags_tag").on(t.tagId),
  ],
)

// ============================================================================
export const legalCategories = pgTable("legal_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  category: legalCategoryEnum("category").notNull().unique(), // A, B, C, D, none
  name: varchar("name", { length: 100 }).notNull(),
  description: text("description"),
  requiresVerification: boolean("requires_verification").notNull().default(true),
  minAge: integer("min_age").default(18),
  // Each entry a document type, or a group of alternatives of which one is
  // enough (I7): ["cni", ["permis_chasse", "licence_tir"]]. Read with parseRequiredDocEntries.
  requiredDocTypes: jsonb("required_doc_types").$type<Array<string | string[]>>().default(sql`'[]'::jsonb`),
  createdAt: timestamp("created_at").defaultNow(),
})

export const legalCategoriesRelations = relations(legalCategories, ({ many }) => ({
  products: many(products),
}))

// ============================================================================
// 3. PRODUITS & VARIANTES
// ============================================================================

export const suppliers = pgTable(
  "suppliers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 255 }).notNull(),
    contactEmail: varchar("contact_email", { length: 255 }),
    contactPhone: varchar("contact_phone", { length: 20 }),
    defaultMarginPct: decimal("default_margin_pct", { precision: 5, scale: 2 }).default("30"),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  // L'import de catalogue (story 12.2) désigne un fournisseur par son nom :
  // « BGM Winfield » et « bgm winfield » doivent être le même, jamais deux.
  (t) => [uniqueIndex("uq_suppliers_name_ci").on(sql`lower(${t.name})`)],
)

// Request Fred via Franck, 2026-12-13 — short notes the back-office team
// leaves itself; shared by every admin. A note outlives its author's account.
export const adminNotes = pgTable(
  "admin_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    subject: varchar("subject", { length: 120 }).notNull(),
    body: text("body").notNull(),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("idx_admin_notes_created").on(t.createdAt)],
)

export const suppliersRelations = relations(suppliers, ({ many }) => ({
  products: many(products),
}))

// ============================================================================
// ============================================================================
// BÉNÉFICIAIRES (story 11.10)
// ============================================================================
// Déclarée ICI, avant `products` et `artists`, parce que les deux la référencent
// — une table Drizzle ne peut pointer que vers une table déjà déclarée. La table
// des reversements, elle, vit plus bas : elle référence `orders`.
export const beneficiaryKindEnum = pgEnum("beneficiary_kind", ["artist", "advisor"])

export const beneficiaries = pgTable(
  "beneficiaries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 255 }).unique().notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    kind: beneficiaryKindEnum("kind").notNull(),

    /** Taux par défaut, redéfinissable article par article quand c'est négocié. */
    defaultSharePct: decimal("default_share_pct", { precision: 5, scale: 2 }).notNull().default("0"),

    contactEmail: varchar("contact_email", { length: 255 }),
    // ⚠️ Volontairement PAS d'IBAN : ce serait une donnée bancaire de plus à
    // protéger pour un besoin que rien n'exige encore. Une note libre suffit
    // tant que les versements se font hors du site.
    paymentNotes: text("payment_notes"),

    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [index("idx_beneficiaries_active").on(t.active, t.name)],
)

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    // Identifiants
    sku: varchar("sku", { length: 100 }).unique().notNull(),
    slug: varchar("slug", { length: 255 }).unique().notNull(),

    // Infos
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description"),
    longDescription: text("long_description"),

    // Catégorisation
    categoryId: uuid("category_id").notNull(),
    // Story 12.15a — optional: a product can stay at its category's level.
    subcategoryId: uuid("subcategory_id"),
    legalCategoryId: uuid("legal_category_id"), // null pour gun art, 'none' pour accessoires

    // Fournisseur
    supplierId: uuid("supplier_id"),
    supplierSku: varchar("supplier_sku", { length: 100 }),
    supplierPrice: decimal("supplier_price_ht", { precision: 10, scale: 2 }),
    // Import de catalogue (story 12.2) : ce que la fiche du fournisseur apporte
    // et que le formulaire produit ne portait pas.
    brand: varchar("brand", { length: 100 }),
    ean: varchar("ean", { length: 14 }),
    sourceUrl: varchar("source_url", { length: 1024 }),

    // Pricing
    priceHt: decimal("price_ht", { precision: 10, scale: 2 }).notNull(),
    marginPct: decimal("margin_pct", { precision: 5, scale: 2 }).default("30"),
    costPrice: decimal("cost_price_ht", { precision: 10, scale: 2 }),

    // Charges d'un article (story 11.10) : en pourcentage OU en montant, les
    // deux étant laissés vides quand le défaut global de configuration suffit.
    // ⚠️ Strictement administratif — aucune route publique ne les expose.
    chargesPct: decimal("charges_pct", { precision: 5, scale: 2 }),
    chargesAmountHt: decimal("charges_amount_ht", { precision: 10, scale: 2 }),

    // Reversement (story 11.10) : qui touche une part sur la vente de cet
    // article, et à quel taux si le défaut du bénéficiaire est renégocié ici.
    beneficiaryId: uuid("beneficiary_id"),
    beneficiarySharePct: decimal("beneficiary_share_pct", { precision: 5, scale: 2 }),

    // Expédition (story 11.9) : en combien de colis part UNE unité de l'article —
    // une arme de catégorie B se livre en 2 (arme et éléments séparés). Ne sert
    // qu'à SUGGÉRER un découpage : chaque colis réel fige le sien.
    parcelCount: integer("parcel_count").notNull().default(1),

    // TVA
    vatPct: decimal("vat_pct", { precision: 4, scale: 2 }).default("20"),

    // Stock
    stockQty: integer("stock_qty").default(0),
    stockAlertLevel: integer("stock_alert_level").default(5),
    trackStock: boolean("track_stock").default(true),

    // Attributs légaux
    requiresLegalVerification: boolean("requires_legal_verification").notNull(),
    ageMinRequired: integer("age_min_required"),
    hasAccessoryRestrictions: boolean("has_accessory_restrictions").default(false),
    accessoryRestrictionNotes: text("accessory_restriction_notes"),

    // Média
    featuredImageUrl: varchar("featured_image_url", { length: 512 }),

    // SEO
    metaTitle: varchar("meta_title", { length: 255 }),
    metaDescription: varchar("meta_description", { length: 500 }),
    keywords: varchar("keywords", { length: 500 }),

    // Statuts
    published: boolean("published").default(true),
    // Story 12.8c — `pro`: shown only to approved pro accounts, never on the public side.
    audience: productAudienceEnum("audience").notNull().default("public"),
    featured: boolean("featured").default(false),
    // Archivé (story 12.4) : retiré du catalogue sans être effacé — les
    // commandes passées gardent leur référence, et « Réactiver » le ramène.
    // Un produit archivé est toujours hors ligne.
    archivedAt: timestamp("archived_at"),

    // Recherche full-text (généré: name pondéré A, description B, longDescription C)
    searchVector: tsvector("search_vector").generatedAlwaysAs(
      sql`setweight(to_tsvector('french', coalesce(name, '')), 'A') || setweight(to_tsvector('french', coalesce(description, '')), 'B') || setweight(to_tsvector('french', coalesce(long_description, '')), 'C')`,
    ),

    // Métadonnées
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
     index("idx_products_category").on(t.categoryId),
     index("idx_products_subcategory").on(t.subcategoryId),
     index("idx_products_legal_category").on(t.legalCategoryId),
     index("idx_products_slug").on(t.slug),
     index("idx_products_published").on(t.published),
     index("idx_products_archived").on(t.archivedAt),
     index("idx_products_requires_legal").on(
      t.requiresLegalVerification,
    ),
     index("idx_products_search").using("gin", t.searchVector),
     // Clé de l'import de catalogue (story 12.2) : ré-importer une référence
     // met la fiche à jour au lieu de la dupliquer. Les produits sans
     // fournisseur (NULL) ne se gênent pas : NULL n'est jamais égal à NULL.
     uniqueIndex("uq_products_supplier_sku").on(t.supplierId, t.supplierSku),
     index("idx_products_ean").on(t.ean),
     check("chk_products_parcel_count", sql`parcel_count BETWEEN 1 AND 5`),
     // Un bénéficiaire supprimé ne doit pas laisser de référence morte sur un
     // article : le lien se vide, l'article reste vendable.
     foreignKey({ columns: [t.beneficiaryId], foreignColumns: [beneficiaries.id] }).onDelete("set null"),
     foreignKey({
      columns: [t.categoryId],
      foreignColumns: [productCategories.id],
    }),
     // Story 12.15a — the pair, not the subcategory alone: the database refuses
     // a Carabine filed under Munitions. A NULL subcategory skips the check.
     foreignKey({
      name: "fk_products_subcategory_category",
      columns: [t.subcategoryId, t.categoryId],
      foreignColumns: [productSubcategories.id, productSubcategories.categoryId],
    }),
     foreignKey({
      columns: [t.legalCategoryId],
      foreignColumns: [legalCategories.id],
    }),
     foreignKey({
      columns: [t.supplierId],
      foreignColumns: [suppliers.id],
    }),
  ],
)

export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(productCategories, {
    fields: [products.categoryId],
    references: [productCategories.id],
  }),
  subcategory: one(productSubcategories, {
    fields: [products.subcategoryId],
    references: [productSubcategories.id],
  }),
  legalCategory: one(legalCategories, {
    fields: [products.legalCategoryId],
    references: [legalCategories.id],
  }),
  supplier: one(suppliers, {
    fields: [products.supplierId],
    references: [suppliers.id],
  }),
  variants: many(productVariants),
  tags: many(productTags),
  // Deux relations vers la même table : Drizzle a besoin d'un nom pour les
  // distinguer de part et d'autre (story 11.8).
  crossSells: many(productCrossSells, { relationName: "crossSellSource" }),
  suggestedOn: many(productCrossSells, { relationName: "crossSellAccessory" }),
  ancientWeapon: one(ancientWeapons),
  artwork: one(artworks),
  orderItems: many(orderItems),
}))

// ============================================================================
export const productVariants = pgTable(
  "product_variants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id").notNull(),

    // SKU variant
    skuVariant: varchar("sku_variant", { length: 150 }).unique().notNull(),

    // Attributs
    finition: varchar("finition", { length: 100 }),
    munition: varchar("munition", { length: 100 }),
    couleur: varchar("couleur", { length: 100 }),

    // Stock & prix
    stockQty: integer("stock_qty").default(0),
    priceDeltaHt: decimal("price_delta_ht", { precision: 8, scale: 2 }).default("0"),

    // Réservation panier des PIÈCES UNIQUES (story 11.2). Une arme de collection
    // n'existe qu'en un exemplaire : sans blocage à l'ajout au panier, deux
    // clients peuvent la préparer en parallèle et le second n'apprend qu'à la
    // validation qu'elle est partie. Même intention que la réservation des
    // tirages Gun Art (story 5.2), transposée au stock d'une variante.
    //
    // Une réservation **expirée n'est jamais balayée** : elle est ignorée à la
    // lecture (`reserved_until < now()`). Pas de tâche planifiée à maintenir, et
    // aucune fenêtre pendant laquelle une pièce libre paraîtrait encore prise.
    reservedBy: uuid("reserved_by"),
    reservedUntil: timestamp("reserved_until"),

    // Métadonnées
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
     index("idx_variants_product").on(t.productId),
     index("idx_variants_sku").on(t.skuVariant),
     foreignKey({
      columns: [t.productId],
      foreignColumns: [products.id],
    }).onDelete("cascade"),
     foreignKey({
      columns: [t.reservedBy],
      foreignColumns: [users.id],
      // A deleted account must not keep a piece hostage.
    }).onDelete("set null"),
     check(
      "chk_variant_attrs",
      sql`finition IS NOT NULL OR munition IS NOT NULL OR couleur IS NOT NULL`,
    ),
  ],
)

export const productVariantsRelations = relations(productVariants, ({ one, many }) => ({
  product: one(products, {
    fields: [productVariants.productId],
    references: [products.id],
  }),
  cartItems: many(cartItems),
  orderItems: many(orderItems),
  stockMovements: many(stockMovements),
}))

// Cross-sell « fréquemment achetés ensemble » (story 11.8). L'association est
// DIRIGÉE : la fiche d'une arme (`product_id`) suggère un accessoire
// (`accessory_id`), jamais l'inverse — une fiche d'accessoire ne renvoie pas
// vers une arme. Les paires sont saisies à la main : au lancement il n'y a
// aucun historique de co-achats, et surtout les restrictions d'accessoires ne
// sont qu'une note en texte libre qu'aucune règle ne sait lire.
export const productCrossSells = pgTable(
  "product_cross_sells",
  {
    productId: uuid("product_id").notNull(),
    accessoryId: uuid("accessory_id").notNull(),
    // Ordre voulu par l'admin, et non l'ordre d'insertion : la première
    // suggestion est celle qui compte.
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.accessoryId] }),
    foreignKey({ columns: [t.productId], foreignColumns: [products.id] }).onDelete("cascade"),
    foreignKey({ columns: [t.accessoryId], foreignColumns: [products.id] }).onDelete("cascade"),
    // Le couple se lit aussi à l'envers en administration (« où cet accessoire
    // est-il suggéré ? ») ; la PK composite ne sert que le sens direct.
    index("idx_product_cross_sells_accessory").on(t.accessoryId),
    check("chk_product_cross_sells_not_self", sql`product_id <> accessory_id`),
  ],
)

export const productCrossSellsRelations = relations(productCrossSells, ({ one }) => ({
  product: one(products, {
    fields: [productCrossSells.productId],
    references: [products.id],
    relationName: "crossSellSource",
  }),
  accessory: one(products, {
    fields: [productCrossSells.accessoryId],
    references: [products.id],
    relationName: "crossSellAccessory",
  }),
}))

// ============================================================================
// 4. ARMES ANCIENNES (spécialisées)
// ============================================================================

export const ancientWeapons = pgTable(
  "ancient_weapons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id").notNull().unique(),

    // Historique
    period: varchar("period", { length: 100 }),
    periodStartYear: integer("period_start_year"),
    periodEndYear: integer("period_end_year"),
    provenance: varchar("provenance", { length: 500 }),
    makerName: varchar("maker_name", { length: 255 }),
    makerLocation: varchar("maker_location", { length: 255 }),

    // Condition
    condition: varchar("condition", { length: 50 }).notNull(), // 'excellent', 'bon', 'moyen', 'restauré'
    conditionDescription: text("condition_description"),
    restorationInfo: text("restoration_info"),

    // Authenticité & expertise
    isAuthentic: boolean("is_authentic").notNull().default(false),
    expertName: varchar("expert_name", { length: 255 }),
    expertCertificationUrl: varchar("expert_certification_url", { length: 512 }),
    expertDate: date("expert_date"),

    // Historique JSONB
    historicalInfo: jsonb("historical_info")
      .$type<{
        battles?: string[]
        owners?: string[]
        events?: string[]
        notes?: string
      }>()
      .default({}),

    // Unicité
    isUnique: boolean("is_unique").default(false),

    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
     foreignKey({
      columns: [t.productId],
      foreignColumns: [products.id],
    }).onDelete("cascade"),
     index("idx_ancient_period").on(t.periodStartYear, t.periodEndYear),
     index("idx_ancient_authentic").on(t.isAuthentic),
  ],
)

export const ancientWeaponsRelations = relations(ancientWeapons, ({ one }) => ({
  product: one(products, {
    fields: [ancientWeapons.productId],
    references: [products.id],
  }),
}))

// ============================================================================
// MÉDIAS (story 7.5b)
// ============================================================================
// Une seule table pour TOUS les visuels du catalogue, parce qu'il y a déjà
// quatre porteurs — produit, œuvre, série, artiste — et qu'il y en aura
// d'autres. Quatre tables quasi identiques auraient voulu dire quatre CRUD et
// une cinquième à chaque nouveau porteur.
//
// ⚠️ Le prix assumé du polymorphisme : **aucune FK ne garantit que `owner_id`
// existe encore**. La suppression du porteur ne cascade donc pas toute seule —
// le nettoyage est explicite dans `media/service.ts` et verrouillé par un test.
export const mediaOwnerTypeEnum = pgEnum("media_owner_type", ["product", "artwork", "artwork_series", "artist"])

export const media = pgTable(
  "media",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    ownerType: mediaOwnerTypeEnum("owner_type").notNull(),
    ownerId: uuid("owner_id").notNull(),

    // Rang dans la galerie. La position 0 est l'image principale : c'est elle
    // qui alimente `featuredImageUrl` (ou son équivalent) du porteur.
    position: integer("position").notNull().default(0),

    // Obligatoire à l'upload (a11y + SEO) : une galerie d'images sans alt est
    // une galerie inaccessible.
    alt: varchar("alt", { length: 500 }).notNull(),

    // Largeurs réellement disponibles, en px. Une petite image n'est jamais
    // agrandie, donc la liste varie d'un fichier à l'autre et ne peut pas être
    // devinée côté front.
    widths: jsonb("widths").$type<number[]>().notNull().default(sql`'[]'::jsonb`),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    sizeBytes: integer("size_bytes").notNull().default(0),

    // ⚠️ Vrai pour les œuvres : le fichier servi porte le filigrane de la 11.5 et
    // sa résolution est plafonnée. Stocké plutôt que déduit du type de porteur,
    // pour qu'un visuel protégé le reste même si la règle évolue.
    watermarked: boolean("watermarked").notNull().default(false),

    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
    index("idx_media_owner").on(t.ownerType, t.ownerId, t.position),
  ],
)

// ============================================================================
// 5. GUN ART (Tableaux, Photos, Tirages limités)
// ============================================================================

// --- Éditorial Gun Art (story 11.6) -----------------------------------------
// L'œuvre isolée ne suffit pas : Sylvain travaille par SÉRIES, chacune adossée à
// un THÈME (un film, un univers de référence) et signée par un ARTISTE. Ces
// trois notions sont des tables et non des colonnes, pour trois raisons :
//   - un thème doit pouvoir porter sa propre page indexable, avec un libellé
//     unique qui ne dérive pas d'une saisie à l'autre ;
//   - la bio de l'artiste vivait dupliquée sur CHAQUE œuvre — une page artiste
//     n'aurait eu aucune source de vérité à lire ;
//   - le modèle ne présume pas d'un artiste unique, même si le client n'en a
//     qu'un aujourd'hui.

export const artists = pgTable(
  "artists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 255 }).unique().notNull(),
    name: varchar("name", { length: 255 }).notNull(),

    // Éditorial
    headline: varchar("headline", { length: 255 }), // accroche sous le nom
    bio: text("bio"),
    journey: text("journey"), // parcours
    portraitUrl: varchar("portrait_url", { length: 512 }),

    // Livre de l'artiste (lien affilié : rendu en rel="sponsored noopener").
    // En base et non en configuration, pour que le lien se change depuis le
    // backoffice plutôt que par un déploiement.
    bookTitle: varchar("book_title", { length: 255 }),
    bookUrl: varchar("book_url", { length: 512 }),

    published: boolean("published").default(false),

    // Identité FINANCIÈRE de l'artiste (story 11.10), tenue à part de sa fiche
    // éditoriale : ce ne sont ni les mêmes données ni les mêmes personnes qui
    // les saisissent.
    beneficiaryId: uuid("beneficiary_id"),

    // SEO
    metaTitle: varchar("meta_title", { length: 255 }),
    metaDescription: varchar("meta_description", { length: 500 }),

    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
    index("idx_artists_slug").on(t.slug),
    foreignKey({ columns: [t.beneficiaryId], foreignColumns: [beneficiaries.id] }).onDelete("set null"),
  ],
)

export const artworkThemes = pgTable(
  "artwork_themes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 100 }).unique().notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    description: text("description"),
    displayOrder: integer("display_order").default(0),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [index("idx_artwork_themes_order").on(t.displayOrder)],
)

export const artworkSeries = pgTable(
  "artwork_series",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 255 }).unique().notNull(),
    title: varchar("title", { length: 255 }).notNull(),

    // Le texte de présentation : ce qui fait de la série une unité éditoriale
    // et non un simple regroupement.
    intro: text("intro"),
    // Le film ou l'univers dont la série s'inspire, en clair.
    reference: varchar("reference", { length: 255 }),

    themeId: uuid("theme_id"),
    artistId: uuid("artist_id"),

    coverImageUrl: varchar("cover_image_url", { length: 512 }),
    displayOrder: integer("display_order").default(0),
    published: boolean("published").default(false),

    // SEO
    metaTitle: varchar("meta_title", { length: 255 }),
    metaDescription: varchar("meta_description", { length: 500 }),

    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
    index("idx_artwork_series_slug").on(t.slug),
    index("idx_artwork_series_theme").on(t.themeId, t.displayOrder),
    index("idx_artwork_series_published").on(t.published),
    // Une série survit à la suppression de son thème ou de son artiste : elle
    // reste publiable, seule sa navigation éditoriale se vide.
    foreignKey({ columns: [t.themeId], foreignColumns: [artworkThemes.id] }).onDelete("set null"),
    foreignKey({ columns: [t.artistId], foreignColumns: [artists.id] }).onDelete("set null"),
  ],
)

export const artistsRelations = relations(artists, ({ many }) => ({
  series: many(artworkSeries),
  artworks: many(artworks),
}))

export const artworkThemesRelations = relations(artworkThemes, ({ many }) => ({
  series: many(artworkSeries),
}))

export const artworkSeriesRelations = relations(artworkSeries, ({ one, many }) => ({
  theme: one(artworkThemes, { fields: [artworkSeries.themeId], references: [artworkThemes.id] }),
  artist: one(artists, { fields: [artworkSeries.artistId], references: [artists.id] }),
  artworks: many(artworks),
}))

export const artworks = pgTable(
  "artworks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id").notNull().unique(),

    // Identifiants
    slug: varchar("slug", { length: 255 }).unique().notNull(),
    sku: varchar("sku", { length: 100 }).unique().notNull(),

    // Infos
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description"),
    longDescription: text("long_description"),

    // Artiste & série (story 11.6) — la bio de l'artiste vivait ici, dupliquée
    // sur chaque œuvre ; elle vit désormais dans `artists`, source unique.
    artistId: uuid("artist_id"),
    seriesId: uuid("series_id"),
    // Rang de l'œuvre DANS sa série : une série se lit dans un ordre voulu.
    seriesOrder: integer("series_order").default(0),

    // Série
    editionLimit: integer("edition_limit").notNull(), // 25 max pour photos
    editionYear: integer("edition_year"),

    // Formats disponibles pour cette oeuvre
    // Format: [{ name: 'A4', width: 21, height: 29.7 }, { name: 'A3', width: 29.7, height: 42 }, ...]
    availableFormats: jsonb("available_formats")
      .$type<
        Array<{
          id: string
          name: string
          widthCm: number
          heightCm: number
          priceFactor: number // 1.0, 1.5, 2.0, etc.
        }>
      >()
      .notNull()
      .default(sql`'[]'::jsonb`),

    // Pricing dynamique
    basePriceHt: decimal("base_price_ht", { precision: 10, scale: 2 }).notNull(), // prix pour 1er tirage petit format
    priceIncrementHt: decimal("price_increment_ht", { precision: 8, scale: 2 }).notNull(), // augmentation par tirage restant
    // Formule: basePriceHt * formatPriceFactor + (priceIncrementHt * (editionLimit - printNumber))

    vatPct: decimal("vat_pct", { precision: 4, scale: 2 }).default("20"),

    // Rentabilité (story 11.10). Le bénéficiaire d'une œuvre n'est pas répété
    // ici : c'est celui de son ARTISTE (`artists.beneficiary_id`). Seul le taux
    // peut être renégocié pièce par pièce.
    costPriceHt: decimal("cost_price_ht", { precision: 10, scale: 2 }),
    chargesPct: decimal("charges_pct", { precision: 5, scale: 2 }),
    chargesAmountHt: decimal("charges_amount_ht", { precision: 10, scale: 2 }),
    beneficiarySharePct: decimal("beneficiary_share_pct", { precision: 5, scale: 2 }),

    // Certificat
    certificateTemplateUrl: varchar("certificate_template_url", { length: 512 }),
    includeCertificate: boolean("include_certificate").default(true),

    // Médias
    featuredImageUrl: varchar("featured_image_url", { length: 512 }),
    // Orientation de l'image ("portrait" | "landscape" | "square") — pilote le
    // ratio des cartes et du détail côté front. Propriété de l'image, pas du
    // format papier, donc stockée explicitement (cf. shared/artwork.ts).
    orientation: varchar("orientation", { length: 16 }).notNull().default("portrait"),

    // Disponibilité
    availableFrom: timestamp("available_from"),
    availableUntil: timestamp("available_until"),

    // Statuts
    published: boolean("published").default(false),
    featured: boolean("featured").default(false),

    // SEO
    metaTitle: varchar("meta_title", { length: 255 }),
    metaDescription: varchar("meta_description", { length: 500 }),
    keywords: varchar("keywords", { length: 500 }),

    // Recherche full-text (généré: title pondéré A, artist_name B, description C)
    // ⚠️ Une colonne générée ne peut lire que SA propre ligne : le nom de
    // l'artiste ayant quitté la table, il ne peut plus être indexé ici. La
    // recherche globale le rattrape en joignant `artists` (cf. search/global.ts),
    // donc « Sylvain » retrouve toujours ses œuvres.
    searchVector: tsvector("search_vector").generatedAlwaysAs(
      sql`setweight(to_tsvector('french', coalesce(title, '')), 'A') || setweight(to_tsvector('french', coalesce(description, '')), 'C')`,
    ),

    // Métadonnées
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
     index("idx_artworks_slug").on(t.slug),
     index("idx_artworks_published").on(t.published),
     index("idx_artworks_available").on(t.availableFrom, t.availableUntil),
     index("idx_artworks_search").using("gin", t.searchVector),
     index("idx_artworks_series").on(t.seriesId, t.seriesOrder),
     index("idx_artworks_artist").on(t.artistId),
     foreignKey({
      columns: [t.productId],
      foreignColumns: [products.id],
    }).onDelete("cascade"),
     // Une œuvre survit à la suppression de sa série ou de son artiste : elle
     // reste vendable, elle perd seulement son rattachement éditorial.
     foreignKey({ columns: [t.artistId], foreignColumns: [artists.id] }).onDelete("set null"),
     foreignKey({ columns: [t.seriesId], foreignColumns: [artworkSeries.id] }).onDelete("set null"),
  ],
)

export const artworksRelations = relations(artworks, ({ one, many }) => ({
  product: one(products, {
    fields: [artworks.productId],
    references: [products.id],
  }),
  artist: one(artists, { fields: [artworks.artistId], references: [artists.id] }),
  series: one(artworkSeries, { fields: [artworks.seriesId], references: [artworkSeries.id] }),
  prints: many(artworkPrints),
}))

// ============================================================================
export const artworkPrints = pgTable(
  "artwork_prints",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    artworkId: uuid("artwork_id").notNull(),

    // Numérotation & format
    printNumber: integer("print_number").notNull(), // 1, 2, 3, ...
    totalPrints: integer("total_prints").notNull(), // snapshot de edition_limit
    printDesignation: varchar("print_designation", { length: 50 }).notNull(), // "1/25", "2/25", etc.
    formatId: varchar("format_id", { length: 100 }).notNull(), // référence à artwork.availableFormats[].id

    // Prix
    priceHtUnit: decimal("price_ht_unit", { precision: 10, scale: 2 }).notNull(), // calculé à la création

    // Statut du tirage
    status: printStatusEnum("status").notNull().default("available"),

    // Vente
    orderId: uuid("order_id"),
    soldAt: timestamp("sold_at"),
    soldPriceTtc: decimal("sold_price_ttc", { precision: 10, scale: 2 }),

    // Certificat
    certificateNumber: varchar("certificate_number", { length: 100 }).unique(),
    certificateUrl: varchar("certificate_url", { length: 512 }),
    certificateGeneratedAt: timestamp("certificate_generated_at"),

    // Métadonnées
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
     index("idx_prints_artwork").on(t.artworkId),
     index("idx_prints_status").on(t.status),
     index("idx_prints_sold").on(t.orderId),
     uniqueIndex("uniq_print_per_artwork").on(t.artworkId, t.printNumber),
     foreignKey({
      columns: [t.artworkId],
      foreignColumns: [artworks.id],
    }).onDelete("cascade"),
     foreignKey({
      columns: [t.orderId],
      foreignColumns: [orders.id],
    }),
     check(
      "chk_print_number",
      sql`print_number >= 1 AND print_number <= total_prints`,
    ),
  ],
)

export const artworkPrintsRelations = relations(artworkPrints, ({ one, many }) => ({
  artwork: one(artworks, {
    fields: [artworkPrints.artworkId],
    references: [artworks.id],
  }),
  order: one(orders, {
    fields: [artworkPrints.orderId],
    references: [orders.id],
  }),
  cartItems: many(artworkCartItems),
}))

// ============================================================================
// 6. PANIER
// ============================================================================

export const cartItems = pgTable(
  "cart_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    variantId: uuid("variant_id").notNull(),

    // Quantité & prix
    qty: integer("qty").notNull().default(1),
    priceHtAtTime: decimal("price_ht_at_time", { precision: 10, scale: 2 }).notNull(),

    // Métadonnées
    addedAt: timestamp("added_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
     index("idx_cart_user").on(t.userId),
     // One line per article: adding it again raises the quantity. Without it, two
     // clicks racing could insert two lines that the order then carried twice.
     uniqueIndex("uq_cart_user_variant").on(t.userId, t.variantId),
     foreignKey({
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete("cascade"),
     foreignKey({
      columns: [t.variantId],
      foreignColumns: [productVariants.id],
    }).onDelete("cascade"),
  ],
)

export const cartItemsRelations = relations(cartItems, ({ one }) => ({
  user: one(users, {
    fields: [cartItems.userId],
    references: [users.id],
  }),
  variant: one(productVariants, {
    fields: [cartItems.variantId],
    references: [productVariants.id],
  }),
}))

// ============================================================================
export const artworkCartItems = pgTable(
  "artwork_cart_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    printId: uuid("print_id").notNull(),

    // Prix
    priceHtAtTime: decimal("price_ht_at_time", { precision: 10, scale: 2 }).notNull(),

    // Métadonnées
    addedAt: timestamp("added_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
     index("idx_art_cart_user").on(t.userId),
     uniqueIndex("uniq_print_per_user_cart").on(t.userId, t.printId),
     foreignKey({
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete("cascade"),
     foreignKey({
      columns: [t.printId],
      foreignColumns: [artworkPrints.id],
    }).onDelete("cascade"),
  ],
)

export const artworkCartItemsRelations = relations(artworkCartItems, ({ one }) => ({
  user: one(users, {
    fields: [artworkCartItems.userId],
    references: [users.id],
  }),
  print: one(artworkPrints, {
    fields: [artworkCartItems.printId],
    references: [artworkPrints.id],
  }),
}))

// ============================================================================
// 7. COMMANDES
// ============================================================================

/**
 * Grille des frais de port (story 12.3) — UNE seule ligne (`id` = 1, contrainte),
 * modifiée depuis le back-office sans déploiement. Montants TTC, tels que le
 * client les lit. La migration insère la grille par défaut ; elle est à remplacer
 * par celle du client. Le calcul vit dans `@armurier/shared` (`computeShippingCost`).
 */
export const shippingRates = pgTable(
  "shipping_rates",
  {
    id: integer("id").primaryKey().default(1),
    firearmParcelTtc: decimal("firearm_parcel_ttc", { precision: 8, scale: 2 }).notNull(),
    smallParcelTtc: decimal("small_parcel_ttc", { precision: 8, scale: 2 }).notNull(),
    // NULL = les petits colis ne sont jamais offerts.
    smallParcelFreeFromTtc: decimal("small_parcel_free_from_ttc", { precision: 10, scale: 2 }),
    printTtc: decimal("print_ttc", { precision: 8, scale: 2 }).notNull(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  () => [
    check("chk_shipping_rates_singleton", sql`id = 1`),
    check(
      "chk_shipping_rates_non_negative",
      sql`firearm_parcel_ttc >= 0 AND small_parcel_ttc >= 0 AND print_ttc >= 0 AND (small_parcel_free_from_ttc IS NULL OR small_parcel_free_from_ttc >= 0)`,
    ),
  ],
)

/**
 * Réglages de la boutique (story 12.9e) — UNE seule ligne (`id` = 1, contrainte),
 * modifiée depuis le back-office ; qui l'a changée et depuis quoi est dans
 * `audit_logs`. Aujourd'hui : la part de la marge rendue au client VIP (50 %
 * par défaut, `DEFAULT_VIP_MARGIN_SHARE_PCT`). Une commande garde le taux figé.
 */
// Story 12.10 — LAUNCH_STAGES in @armurier/shared.
export const shopLaunchStageEnum = pgEnum("shop_launch_stage", ["coming_soon", "showcase", "open"])

export const shopSettings = pgTable(
  "shop_settings",
  {
    id: integer("id").primaryKey().default(1),
    vipMarginSharePct: decimal("vip_margin_share_pct", { precision: 5, scale: 2 }).notNull().default("50"),
    // Story 12.10 — a fresh database starts closed and unindexed: opening is a decision.
    launchStage: shopLaunchStageEnum("launch_stage").notNull().default("coming_soon"),
    indexingEnabled: boolean("indexing_enabled").notNull().default(false),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  () => [
    check("chk_shop_settings_singleton", sql`id = 1`),
    check("chk_shop_settings_vip_share", sql`vip_margin_share_pct >= 0 AND vip_margin_share_pct <= 100`),
  ],
)

// Audit 2026-11-01 (I8b) — messages sent through the contact form: the admins'
// inbox ("à traiter" / "traité"). Kept 1 year after handling, or after receipt
// if never handled (daily purge, contact/retention.ts). CONTACT_SUBJECTS /
// CONTACT_STATUSES in @armurier/shared.
export const contactSubjectEnum = pgEnum("contact_subject", ["order", "product", "gun_art", "pro_account", "other"])
export const contactStatusEnum = pgEnum("contact_status", ["new", "handled"])

export const contactMessages = pgTable(
  "contact_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 100 }).notNull(),
    email: varchar("email", { length: 255 }).notNull(),
    phone: varchar("phone", { length: 20 }),
    subject: contactSubjectEnum("subject").notNull(),
    orderReference: varchar("order_reference", { length: 40 }),
    message: text("message").notNull(),
    status: contactStatusEnum("status").notNull().default("new"),
    handledAt: timestamp("handled_at"),
    handledBy: uuid("handled_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_contact_messages_status_created").on(t.status, t.createdAt),
    index("idx_contact_messages_email_created").on(t.email, t.createdAt),
    foreignKey({ columns: [t.handledBy], foreignColumns: [users.id] }).onDelete("set null"),
  ],
)

// Audit 2026-11-01 (I8) — who the shop is (the legal facts every legal page,
// the CGV and the order e-mail state) and how to reach it (/contact): ONE row,
// filled by the admins in the back-office. Null = not supplied yet.
export const shopIdentity = pgTable(
  "shop_identity",
  {
    id: integer("id").primaryKey().default(1),
    companyName: varchar("company_name", { length: 200 }),
    legalForm: varchar("legal_form", { length: 100 }),
    shareCapital: varchar("share_capital", { length: 100 }),
    registration: varchar("registration", { length: 200 }),
    siret: varchar("siret", { length: 14 }),
    vatNumber: varchar("vat_number", { length: 50 }),
    address: varchar("address", { length: 300 }),
    email: varchar("email", { length: 255 }),
    privacyEmail: varchar("privacy_email", { length: 255 }),
    phone: varchar("phone", { length: 20 }),
    publicationDirector: varchar("publication_director", { length: 200 }),
    firearmsTradeAuthorisation: varchar("firearms_trade_authorisation", { length: 300 }),
    mediatorName: varchar("mediator_name", { length: 200 }),
    mediatorUrl: varchar("mediator_url", { length: 500 }),
    contactHours: varchar("contact_hours", { length: 300 }),
    contactNote: varchar("contact_note", { length: 500 }),
    /** Story 12.16j: the booking page (Cal.com); null hides every « Parlons-en » link. */
    bookingUrl: varchar("booking_url", { length: 500 }),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  () => [check("chk_shop_identity_singleton", sql`id = 1`)],
)

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),

    // Workflow légal (seules armes réglementées requis)
    legalVerificationStatus: orderLegalStatusEnum("legal_verification_status")
      .notNull()
      .default("pending"),
    legalVerifiedAt: timestamp("legal_verified_at"),
    legalVerifiedBy: uuid("legal_verified_by"),
    legalRejectionReason: text("legal_rejection_reason"),
    legalVerificationDeadline: timestamp("legal_verification_deadline"), // SLA 48h

    // Paiement
    paymentStatus: paymentStatusEnum("payment_status").notNull().default("pending"),
    // Story 12.8d — a pro order born of a quote: its terms, its due date once
    // invoiced "on invoice", and the Chorus Pro references the invoice carries.
    quoteRequestId: uuid("quote_request_id"),
    paymentTerms: orderPaymentTermsEnum("payment_terms").notNull().default("immediate"),
    paymentDueAt: timestamp("payment_due_at"),
    chorusServiceCode: varchar("chorus_service_code", { length: 100 }),
    chorusCommitmentNumber: varchar("chorus_commitment_number", { length: 100 }),
    // Rappel « virement non reçu » envoyé (story 12.9a, J+4) : posé avant l'envoi,
    // il garantit un seul rappel par commande, même si deux balayages se croisent.
    paymentReminderSentAt: timestamp("payment_reminder_sent_at"),

    // CGV acceptées à la commande (story 12.1) : quelle version, et quand.
    // Nulles sur les commandes antérieures à la story, jamais réécrites ensuite.
    termsVersion: varchar("terms_version", { length: 32 }),
    termsAcceptedAt: timestamp("terms_accepted_at"),
    // Story 12.13c (Franck and Fred, 2026-11-15): when the customer certified on
    // their honour being of age, for an order holding an article reserved to
    // adults; null when none did.
    adultDeclaredAt: timestamp("adult_declared_at"),
    // Confirmation de commande envoyée (L221-13). Posée AVANT l'envoi (réclamation)
    // et remise à null en cas d'échec : la relance reprend les commandes restées nulles.
    confirmationSentAt: timestamp("confirmation_sent_at"),

    // Snapshot items (immuable)
    itemsJson: jsonb("items_json")
      .$type<
        Array<{
          variantId?: string
          printId?: string
          qty: number
          priceHt: number
          name: string
          sku: string
          category: string
          // Tag slugs at purchase time (story 11.1). Absent on pre-11.1 orders,
          // whose state was carried by `category` — see isNewFirearmQualifying.
          tags?: string[]
          legalCategory?: string | null
          requiresPaymentVirement: boolean
          // VAT rate and VIP discount (HT, whole line) at purchase time (story 12.6).
          // Absent on older orders, which therefore cannot be invoiced.
          vatPct?: number
          discountHt?: number
        }>
      >()
      .notNull()
      .default(sql`'[]'::jsonb`),

    // Totaux
    subtotalHt: decimal("subtotal_ht", { precision: 10, scale: 2 }).notNull(),
    vatAmount: decimal("vat_amount", { precision: 10, scale: 2 }).notNull(),
    totalTtc: decimal("total_ttc", { precision: 10, scale: 2 }).notNull(),

    // Réductions
    vipDiscountAppliedPct: decimal("vip_discount_applied_pct", {
      precision: 5,
      scale: 2,
    }).default("0"),
    vipDiscountAmount: decimal("vip_discount_amount", {
      precision: 10,
      scale: 2,
    }).default("0"),
    promoCode: varchar("promo_code", { length: 100 }),
    promoDiscountAmount: decimal("promo_discount_amount", {
      precision: 10,
      scale: 2,
    }).default("0"),

    // Livraison
    shippingMethod: varchar("shipping_method", { length: 50 }), // 'std', 'express', 'retirait'
    // Story 12.3 : frais de port FIGÉS à la commande (TTC + leur HT). Leur TVA est
    // comprise dans `vat_amount`, et `total_ttc` les inclut.
    shippingCost: decimal("shipping_cost", { precision: 8, scale: 2 }).default("0"),
    shippingHt: decimal("shipping_ht", { precision: 8, scale: 2 }).notNull().default("0"),
    shippingAddressStreet: varchar("shipping_address_street", { length: 255 }),
    shippingAddressPostal: varchar("shipping_address_postal", { length: 10 }),
    shippingAddressCity: varchar("shipping_address_city", { length: 100 }),
    // Story 12.6 : répartition des frais de port entre taux de TVA, figée pour la
    // facture. Nulle sur les commandes antérieures (non facturables).
    shippingPortions: jsonb("shipping_portions").$type<OrderShippingPortion[]>(),

    // Immutable address snapshots taken from the address book at order time
    shippingAddress: jsonb("shipping_address").$type<OrderAddressSnapshot>(),
    billingAddress: jsonb("billing_address").$type<OrderAddressSnapshot>(),

    // Statut d'expédition agrégé (story 11.9) : DÉRIVÉ des colis et écrit par
    // `recomputeOrderShippingStatus` seulement. Stocké pour filtrer la liste admin.
    shippingStatus: orderShippingStatusEnum("shipping_status").notNull().default("unshipped"),

    // Métadonnées
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
     index("idx_orders_user").on(t.userId),
     index("idx_orders_legal_status").on(t.legalVerificationStatus),
     index("idx_orders_payment_status").on(t.paymentStatus),
     index("idx_orders_created").on(t.createdAt),
     index("idx_orders_shipping_status").on(t.shippingStatus),
     // One live order per quote; a cancelled one leaves the quote open again.
     uniqueIndex("uq_orders_quote_request_live")
      .on(t.quoteRequestId)
      .where(sql`${t.paymentStatus} <> 'cancelled'`),
     foreignKey({ columns: [t.quoteRequestId], foreignColumns: [quoteRequests.id] }).onDelete("set null"),
     foreignKey({
      columns: [t.userId],
      foreignColumns: [users.id],
    }),
     foreignKey({
      columns: [t.legalVerifiedBy],
      foreignColumns: [users.id],
    }),
  ],
)

export const ordersRelations = relations(orders, ({ one, many }) => ({
  user: one(users, {
    fields: [orders.userId],
    references: [users.id],
  }),
  legalVerifiedByUser: one(users, {
    fields: [orders.legalVerifiedBy],
    references: [users.id],
    relationName: "verifiedByOrders",
  }),
  items: many(orderItems),
  shipments: many(shipments),
  paymentVirement: one(paymentVirement),
  paymentCarte: one(paymentCarte),
  henrriDocuments: many(henrriDocuments),
  prints: many(artworkPrints),
  auditLogs: many(auditLogs),
}))

// ============================================================================
export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id").notNull(),

    // Produit
    productId: uuid("product_id").notNull(),
    variantId: uuid("variant_id"),

    // Snapshot
    productName: varchar("product_name", { length: 255 }).notNull(),
    productSku: varchar("product_sku", { length: 100 }).notNull(),
    variantSku: varchar("variant_sku", { length: 150 }),

    // Pricing
    qty: integer("qty").notNull(),
    priceHtUnit: decimal("price_ht_unit", { precision: 10, scale: 2 }).notNull(),
    priceHtTotal: decimal("price_ht_total", { precision: 10, scale: 2 }).notNull(),
    vatPct: decimal("vat_pct", { precision: 4, scale: 2 }).notNull(),

    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [
     index("idx_order_items_order").on(t.orderId),
     foreignKey({
      columns: [t.orderId],
      foreignColumns: [orders.id],
    }).onDelete("cascade"),
     foreignKey({
      columns: [t.productId],
      foreignColumns: [products.id],
    }),
     foreignKey({
      columns: [t.variantId],
      foreignColumns: [productVariants.id],
    }),
  ],
)

// ============================================================================
// BÉNÉFICIAIRES & REVERSEMENTS (story 11.10)
// ============================================================================
// Deux tiers sont rémunérés sur les ventes, et la mécanique est la même :
//   - **Sylvain** (artiste Gun Art) : le site vend **pour son compte**, il touche
//     une part de chaque tirage vendu ;
//   - **Florian** (conseil) : Fred et Steph achètent les armes de collection sur
//     ses conseils et lui reversent une commission **sur la marge** (2026-11-28).
// Un seul aujourd'hui de chaque côté, plusieurs possibles demain — d'où une
// entité dédiée plutôt que deux champs taillés sur mesure.
//
// La fiche `artists` (11.6) reste **éditoriale** (bio, parcours, livre) et pointe
// vers son identité **financière** ici : les deux ne se gèrent pas au même
// endroit ni par les mêmes personnes.
export const payoutStatusEnum = pgEnum("payout_status", ["pending", "due", "paid", "cancelled"])

/**
 * Ce qui est dû à un bénéficiaire sur une vente.
 *
 * ⚠️ Le taux, la base et le montant sont **figés à la commande** — même principe
 * que l'instantané `orders.items_json` : changer un taux demain ne doit jamais
 * réécrire ce qui était dû sur une vente d'hier.
 *
 * ⚠️ Les lignes de commande ne vivent PAS dans `order_items` (inutilisée au
 * tunnel) mais dans `orders.items_json`. Une ligne de reversement désigne donc
 * la sienne par `variant_id` (armurerie) ou `print_id` (Gun Art), et en conserve
 * le libellé.
 */
export const beneficiaryPayouts = pgTable(
  "beneficiary_payouts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id").notNull(),
    beneficiaryId: uuid("beneficiary_id").notNull(),

    variantId: uuid("variant_id"),
    printId: uuid("print_id"),
    label: varchar("label", { length: 255 }).notNull(),

    sharePct: decimal("share_pct", { precision: 5, scale: 2 }).notNull(),
    /** Assiette HT, nette de remboursement — la TVA n'est pas du chiffre d'affaires. */
    baseHt: decimal("base_ht", { precision: 10, scale: 2 }).notNull(),
    amountHt: decimal("amount_ht", { precision: 10, scale: 2 }).notNull(),

    // pending : la commande n'est pas payée, rien n'est encore dû.
    // due     : encaissée, le reversement est exigible.
    // paid    : versé.
    // cancelled : commande annulée ou intégralement remboursée.
    status: payoutStatusEnum("status").notNull().default("pending"),
    paidAt: timestamp("paid_at"),
    paidNotes: text("paid_notes"),

    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
    index("idx_payouts_beneficiary").on(t.beneficiaryId, t.status),
    index("idx_payouts_order").on(t.orderId),
    foreignKey({ columns: [t.orderId], foreignColumns: [orders.id] }).onDelete("cascade"),
    foreignKey({ columns: [t.beneficiaryId], foreignColumns: [beneficiaries.id] }),
  ],
)

/**
 * What each sold line cost the shop, frozen when the order is placed: the
 * advisor's share and Franck's commission are computed on the margin.
 *
 * ⚠️ Admin only. It is NOT in `orders.items_json`, which the customer reads on
 * their order page: they must never see what the shop paid.
 *
 * Amounts are for the whole line, excl. VAT. `cost_ht` is null when nobody had
 * entered the purchase price: the line then counts as no margin and the metrics
 * screen lists it.
 */
export const orderLineCosts = pgTable(
  "order_line_costs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id").notNull(),
    variantId: uuid("variant_id"),
    printId: uuid("print_id"),
    label: varchar("label", { length: 255 }).notNull(),
    qty: integer("qty").notNull(),
    /** What the customer paid for the line, VIP discount taken off. */
    saleHt: decimal("sale_ht", { precision: 10, scale: 2 }).notNull(),
    costHt: decimal("cost_ht", { precision: 10, scale: 2 }),
    chargesHt: decimal("charges_ht", { precision: 10, scale: 2 }).notNull(),
    /** After-sales provision (Fred, 2026-11-29); 0 on the sales frozen before it. */
    afterSalesHt: decimal("after_sales_ht", { precision: 10, scale: 2 }).notNull().default("0"),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [
    index("idx_order_line_costs_order").on(t.orderId),
    foreignKey({ columns: [t.orderId], foreignColumns: [orders.id] }).onDelete("cascade"),
  ],
)

// ============================================================================
// EXPÉDITION MULTI-COLIS (story 11.9)
// ============================================================================
/**
 * Un colis d'une commande. Il se PRÉPARE à tout moment, mais ne PART (`shipped`)
 * qu'une fois la commande payée et, pour une arme réglementée, le dossier légal
 * validé — cf. `canShipOrder`.
 *
 * Le transporteur est un code de la liste fermée `SHIPPING_CARRIERS` : texte en
 * base pour qu'ajouter un transporteur ne soit pas une migration. `tracking_url`
 * n'est renseigné que pour « autre » ; sinon le lien se construit à la lecture.
 *
 * `notified_at` rend l'e-mail « colis expédié » idempotent : repasser un colis
 * en préparation puis en expédié ne renvoie rien au client.
 */
export const shipments = pgTable(
  "shipments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id").notNull(),
    /** Rang du colis dans la commande (1, 2…), dans l'ordre de création. */
    position: integer("position").notNull(),

    carrier: varchar("carrier", { length: 50 }).notNull(),
    trackingNumber: varchar("tracking_number", { length: 100 }),
    trackingUrl: varchar("tracking_url", { length: 512 }),

    status: shipmentStatusEnum("status").notNull().default("preparing"),
    shippedAt: timestamp("shipped_at"),
    deliveredAt: timestamp("delivered_at"),
    notifiedAt: timestamp("notified_at"),

    /**
     * Suivi automatique (story 11.9b). `tracking_checked_at` date la dernière
     * question posée au transporteur, `tracking_label` garde sa réponse dans SES
     * mots — c'est ce qu'un admin lit quand un colis a l'air bloqué. Ni l'un ni
     * l'autre ne décide de quoi que ce soit : seul `status` fait foi.
     */
    trackingCheckedAt: timestamp("tracking_checked_at"),
    trackingLabel: varchar("tracking_label", { length: 255 }),

    /** Note interne — jamais montrée au client. */
    notes: text("notes"),
    createdBy: uuid("created_by"),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_shipments_order_position").on(t.orderId, t.position),
    index("idx_shipments_status").on(t.status),
    foreignKey({ columns: [t.orderId], foreignColumns: [orders.id] }).onDelete("cascade"),
    foreignKey({ columns: [t.createdBy], foreignColumns: [users.id] }).onDelete("set null"),
  ],
)

/**
 * Ce que contient un colis. Comme les reversements, une entrée désigne sa ligne
 * de `orders.items_json` par `variant_id` OU `print_id` (jamais les deux) et en
 * garde le libellé.
 *
 * `part` / `parts` décrivent un article scindé : une arme de catégorie B en deux
 * colis figure deux fois, en 1/2 et 2/2. Une unité n'est expédiée que lorsque
 * TOUTES ses parties le sont.
 */
export const shipmentItems = pgTable(
  "shipment_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shipmentId: uuid("shipment_id").notNull(),
    variantId: uuid("variant_id"),
    printId: uuid("print_id"),
    label: varchar("label", { length: 255 }).notNull(),
    qty: integer("qty").notNull(),
    part: integer("part").notNull().default(1),
    parts: integer("parts").notNull().default(1),
  },
  (t) => [
    index("idx_shipment_items_shipment").on(t.shipmentId),
    foreignKey({ columns: [t.shipmentId], foreignColumns: [shipments.id] }).onDelete("cascade"),
    check("chk_shipment_items_ref", sql`(variant_id IS NULL) <> (print_id IS NULL)`),
    check("chk_shipment_items_split", sql`qty >= 1 AND parts BETWEEN 1 AND 5 AND part BETWEEN 1 AND parts`),
  ],
)

export const shipmentsRelations = relations(shipments, ({ one, many }) => ({
  order: one(orders, { fields: [shipments.orderId], references: [orders.id] }),
  items: many(shipmentItems),
}))

export const shipmentItemsRelations = relations(shipmentItems, ({ one }) => ({
  shipment: one(shipments, { fields: [shipmentItems.shipmentId], references: [shipments.id] }),
}))

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  product: one(products, {
    fields: [orderItems.productId],
    references: [products.id],
  }),
  variant: one(productVariants, {
    fields: [orderItems.variantId],
    references: [productVariants.id],
  }),
}))

// ============================================================================
// 8. PAIEMENTS
// ============================================================================

export const paymentVirement = pgTable(
  "payment_virements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id").notNull().unique(),

    // Montant
    amountExpectedTtc: decimal("amount_expected_ttc", {
      precision: 10,
      scale: 2,
    }).notNull(),
    currency: varchar("currency", { length: 3 }).default("EUR"),

    // Instruction
    ibanRecipient: varchar("iban_recipient", { length: 50 }).notNull(),
    bicRecipient: varchar("bic_recipient", { length: 11 }),
    bankName: varchar("bank_name", { length: 255 }),
    accountHolderName: varchar("account_holder_name", { length: 255 }),
    paymentReference: varchar("payment_reference", { length: 100 }).unique(),

    // Suivi
    paymentStatus: paymentStatusEnum("payment_status")
      .notNull()
      .default("awaiting_transfer"),

    // Claim client
    clientReportedIban: varchar("client_reported_iban", { length: 50 }),
    clientReportedDate: date("client_reported_date"),
    clientReportedAmount: decimal("client_reported_amount", { precision: 10, scale: 2 }),
    clientReportedRef: varchar("client_reported_ref", { length: 100 }),
    clientNotes: text("client_notes"),

    // Réconciliation
    amountReceivedTtc: decimal("amount_received_ttc", { precision: 10, scale: 2 }),
    receivedAt: timestamp("received_at"),
    receivedFromIban: varchar("received_from_iban", { length: 50 }),
    reconciledAt: timestamp("reconciled_at"),
    reconciledBy: uuid("reconciled_by"),
    reconciliationNotes: text("reconciliation_notes"),

    // Métadonnées
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
     index("idx_payments_order").on(t.orderId),
     index("idx_payments_status").on(t.paymentStatus),
     foreignKey({
      columns: [t.orderId],
      foreignColumns: [orders.id],
    }).onDelete("cascade"),
     foreignKey({
      columns: [t.reconciledBy],
      foreignColumns: [users.id],
    }),
  ],
)

export const paymentVirementRelations = relations(paymentVirement, ({ one }) => ({
  order: one(orders, {
    fields: [paymentVirement.orderId],
    references: [orders.id],
  }),
  reconciledByUser: one(users, {
    fields: [paymentVirement.reconciledBy],
    references: [users.id],
  }),
}))

// ============================================================================
export const paymentCarte = pgTable(
  "payment_carte",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id").notNull().unique(),

    // Montant
    amountTtc: decimal("amount_ttc", { precision: 10, scale: 2 }).notNull(),
    currency: varchar("currency", { length: 3 }).default("EUR"),

    // Paiement
    paymentStatus: paymentStatusEnum("payment_status").notNull().default("pending"),
    stripePaymentIntentId: varchar("stripe_payment_intent_id", { length: 255 }),
    last4: varchar("last4", { length: 4 }),
    brand: varchar("brand", { length: 50 }),

    // Métadonnées
    processedAt: timestamp("processed_at"),
    failureReason: text("failure_reason"),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
     index("idx_payment_carte_order").on(t.orderId),
     index("idx_payment_carte_status").on(t.paymentStatus),
     foreignKey({
      columns: [t.orderId],
      foreignColumns: [orders.id],
    }).onDelete("cascade"),
  ],
)

export const paymentCarteRelations = relations(paymentCarte, ({ one }) => ({
  order: one(orders, {
    fields: [paymentCarte.orderId],
    references: [orders.id],
  }),
}))

// ============================================================================
// 8b. REMBOURSEMENTS (Story 6.4) — one row per refund action, on either bucket
// ============================================================================
export const refunds = pgTable(
  "refunds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id").notNull(),
    channel: refundChannelEnum("channel").notNull(),
    // Les remboursements antérieurs à la 12.6 sont des gestes : un montant, au prorata.
    kind: refundKindEnum("kind").notNull().default("goodwill"),
    // Retour d'articles : index de l'article dans le snapshot de la commande, et quantité revenue.
    lines: jsonb("lines").$type<Array<{ item: number; qty: number }>>(),
    includesShipping: boolean("includes_shipping").notNull().default(false),
    amountTtc: decimal("amount_ttc", { precision: 10, scale: 2 }).notNull(),
    currency: varchar("currency", { length: 3 }).default("EUR"),
    reason: varchar("reason", { length: 255 }),
    notes: text("notes"),

    status: refundStatusEnum("status").notNull().default("pending"),
    // Set for card refunds; null for manually-recorded bank-transfer refunds.
    stripeRefundId: varchar("stripe_refund_id", { length: 255 }).unique(),
    failureReason: text("failure_reason"),
    // Story 12.9g — the admin form's key for this refund: a repeated request
    // (double click, retry) is answered with this refund instead of a second one.
    idempotencyKey: varchar("idempotency_key", { length: 64 }).unique(),

    initiatedBy: uuid("initiated_by"),
    processedAt: timestamp("processed_at"),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
    index("idx_refunds_order").on(t.orderId),
    index("idx_refunds_status").on(t.status),
    foreignKey({ columns: [t.orderId], foreignColumns: [orders.id] }).onDelete("cascade"),
    foreignKey({ columns: [t.initiatedBy], foreignColumns: [users.id] }),
  ],
)

export const refundsRelations = relations(refunds, ({ one }) => ({
  order: one(orders, {
    fields: [refunds.orderId],
    references: [orders.id],
  }),
  initiatedByUser: one(users, {
    fields: [refunds.initiatedBy],
    references: [users.id],
  }),
}))

// ============================================================================
// 9. FACTURES & AVOIRS (Henrri)
// ============================================================================

// Une ligne par document comptable Henrri (story 12.6) : la facture d'une commande
// payée, ou l'avoir d'un remboursement. Henrri numérote ; le site ne garde que
// l'id du brouillon (posé dès sa création, c'est l'idempotence : l'API n'a aucun
// champ de référence externe) et le numéro définitif. Pas d'URL de PDF : Henrri
// la régénère à la demande, valable 10 minutes.
export const henrriDocuments = pgTable(
  "henrri_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Une facture ou un avoir vient d'une commande, un devis d'une demande de devis (12.8d).
    orderId: uuid("order_id"),
    quoteRequestId: uuid("quote_request_id"),
    // Renseigné pour l'avoir du remboursement seulement.
    refundId: uuid("refund_id").unique(),
    kind: henrriDocumentKindEnum("kind").notNull(),
    status: henrriDocumentStatusEnum("status").notNull().default("pending"),

    henrriDocumentId: integer("henrri_document_id").unique(),
    henrriNumber: varchar("henrri_number", { length: 50 }).unique(),
    // Montant TTC figé par le site : jamais finalisé si le total Henrri diffère.
    expectedTotalTtc: decimal("expected_total_ttc", { precision: 10, scale: 2 }).notNull(),

    // File de traitement, sur le modèle de `orders.confirmation_sent_at`.
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    claimedAt: timestamp("claimed_at"),
    // Jeton de la passe qui détient la ligne : toute écriture le vérifie, une passe
    // périmée (Henrri lent, réservation reprise) ne peut donc rien écraser.
    claimToken: uuid("claim_token"),
    // Document émis mais en attente d'un humain (règlement refusé ou incohérent) :
    // il reste émis, la file ne le reprend plus tant qu'un admin ne le relance pas.
    heldAt: timestamp("held_at"),
    finalizedAt: timestamp("finalized_at"),
    // Facture seulement : le règlement (CB / virement) enregistré chez Henrri,
    // après la finalisation — jamais sur un brouillon (il deviendrait indélébile).
    paymentRecordedAt: timestamp("payment_recorded_at"),
    // L'e-mail « facture / avoir disponible » parti (relancé au passage suivant sinon).
    customerNotifiedAt: timestamp("customer_notified_at"),
    // Devis seulement (12.8d-2) : la validation du client enregistrée chez Henrri.
    validatedAt: timestamp("validated_at"),
    // Facture « sur facture » seulement (12.8d) : l'échéance à 30 jours posée sur le jalon Henrri.
    dueDateRecordedAt: timestamp("due_date_recorded_at"),

    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
    index("idx_henrri_documents_order").on(t.orderId),
    index("idx_henrri_documents_status").on(t.status),
    // Une seule facture par commande ; les avoirs, eux, sont un par remboursement.
    uniqueIndex("uq_henrri_documents_order_invoice")
      .on(t.orderId)
      .where(sql`${t.kind} = 'invoice'`),
    check("henrri_documents_refund_matches_kind", sql`(${t.kind} = 'credit_note') = (${t.refundId} IS NOT NULL)`),
    // Facture et avoir viennent d'une commande, le devis d'une demande. Écrit sans
    // la valeur 'quotation' : une valeur d'enum neuve ne sert pas dans la migration qui l'ajoute.
    check(
      "henrri_documents_source_matches_kind",
      sql`(${t.kind} IN ('invoice', 'credit_note')) = (${t.orderId} IS NOT NULL)
        AND (${t.orderId} IS NULL) <> (${t.quoteRequestId} IS NULL)`,
    ),
    // Un seul devis en cours d'émission par demande ; une révision en émet un nouveau.
    uniqueIndex("uq_henrri_documents_quote_in_flight")
      .on(t.quoteRequestId)
      .where(sql`${t.status} IN ('pending', 'draft')`),
    // Pièces comptables conservées 10 ans : leur commande ou leur remboursement ne
    // peut pas être supprimé tant qu'elles existent.
    foreignKey({ columns: [t.orderId], foreignColumns: [orders.id] }).onDelete("restrict"),
    foreignKey({ columns: [t.refundId], foreignColumns: [refunds.id] }).onDelete("restrict"),
    // Un devis n'est pas une pièce comptable : il suit la conservation de sa demande.
    foreignKey({ columns: [t.quoteRequestId], foreignColumns: [quoteRequests.id] }).onDelete("cascade"),
  ],
)

export const henrriDocumentsRelations = relations(henrriDocuments, ({ one }) => ({
  order: one(orders, {
    fields: [henrriDocuments.orderId],
    references: [orders.id],
  }),
  refund: one(refunds, {
    fields: [henrriDocuments.refundId],
    references: [refunds.id],
  }),
}))

// ============================================================================
// 10. AUDIT & LOGS
// ============================================================================

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    // Acteur
    userId: uuid("user_id"),
    userRole: varchar("user_role", { length: 50 }),

    // Action
    entityType: varchar("entity_type", { length: 100 }).notNull(),
    entityId: uuid("entity_id"),
    action: varchar("action", { length: 50 }).notNull(),

    // Modifications
    oldValue: jsonb("old_value"),
    newValue: jsonb("new_value"),

    // Contexte
    reason: text("reason"),
    ipAddress: varchar("ip_address", { length: 45 }),
    userAgent: text("user_agent"),

    // Historique de commande (story 12.7b) : la commande concernée, la requête
    // qui a produit l'événement (pour remonter aux logs techniques) et son issue.
    // `error` = code court, jamais de texte libre (données personnelles).
    orderId: uuid("order_id"),
    reqId: varchar("req_id", { length: 200 }),
    result: auditResultEnum("result").notNull().default("success"),
    error: varchar("error", { length: 100 }),
    // Story 12.7c : notre identifiant de suivi d'un e-mail, pour rattacher les retours du service d'envoi à son envoi.
    messageId: varchar("message_id", { length: 255 }),

    // clock_timestamp(), pas now() : les événements d'une même transaction
    // gardent leur ordre dans l'historique (now() = début de la transaction).
    createdAt: timestamp("created_at").default(sql`clock_timestamp()`),
  },
  (t) => [
    index("idx_audit_entity").on(t.entityType, t.entityId),
    index("idx_audit_user").on(t.userId),
    index("idx_audit_action").on(t.action),
    index("idx_audit_created").on(t.createdAt),
    index("idx_audit_order").on(t.orderId, t.createdAt),
    index("idx_audit_req").on(t.reqId),
    index("idx_audit_message").on(t.messageId),
    foreignKey({
      columns: [t.userId],
      foreignColumns: [users.id],
    }),
    // L'historique survit à la commande : seul le lien disparaît.
    foreignKey({ columns: [t.orderId], foreignColumns: [orders.id] }).onDelete("set null"),
  ],
)

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  user: one(users, {
    fields: [auditLogs.userId],
    references: [users.id],
  }),
}))

// ============================================================================
// 11. STOCK
// ============================================================================

export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    // Produit
    variantId: uuid("variant_id").notNull(),

    // Mouvement
    qtyChange: integer("qty_change").notNull(),
    movementType: varchar("movement_type", { length: 50 }).notNull(), // 'purchase', 'sale', 'return', 'adjustment', 'loss'

    // Référence
    referenceId: uuid("reference_id"),
    referenceType: varchar("reference_type", { length: 50 }),

    // Notes
    notes: text("notes"),

    createdBy: uuid("created_by"),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [
     index("idx_stock_variant").on(t.variantId),
     index("idx_stock_type").on(t.movementType),
     index("idx_stock_created").on(t.createdAt),
     foreignKey({
      columns: [t.variantId],
      foreignColumns: [productVariants.id],
    }),
     foreignKey({
      columns: [t.createdBy],
      foreignColumns: [users.id],
    }),
  ],
)

export const stockMovementsRelations = relations(stockMovements, ({ one }) => ({
  variant: one(productVariants, {
    fields: [stockMovements.variantId],
    references: [productVariants.id],
  }),
  createdByUser: one(users, {
    fields: [stockMovements.createdBy],
    references: [users.id],
  }),
}))

// ============================================================================
// 12. BLOG
// ============================================================================

export const blogPosts = pgTable(
  "blog_posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    slug: varchar("slug", { length: 255 }).unique().notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    excerpt: text("excerpt"),
    content: text("content").notNull(),

    // Auteur
    authorId: uuid("author_id"),

    // Catégorisation
    category: varchar("category", { length: 100 }),
    tags: varchar("tags", { length: 500 }),

    // Media
    featuredImageUrl: varchar("featured_image_url", { length: 512 }),

    // SEO
    metaTitle: varchar("meta_title", { length: 255 }),
    metaDescription: varchar("meta_description", { length: 500 }),

    // Statuts
    published: boolean("published").default(false),
    featured: boolean("featured").default(false),

    publishedAt: timestamp("published_at"),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
     index("idx_blog_slug").on(t.slug),
     index("idx_blog_published").on(t.published),
     index("idx_blog_category").on(t.category),
     foreignKey({
      columns: [t.authorId],
      foreignColumns: [users.id],
    }).onDelete("set null"),
  ],
)

export const blogPostsRelations = relations(blogPosts, ({ one }) => ({
  author: one(users, {
    fields: [blogPosts.authorId],
    references: [users.id],
  }),
}))

// ============================================================================
// 12. NEWSLETTER (story 11.4) — contact unique, N abonnements segmentés
// ============================================================================
//
// Modèle : **un contact porte N abonnements** (un par univers), et non un
// contact par liste. Le consentement est donc horodaté *par segment*, et un
// désabonnement peut viser un seul univers sans toucher aux autres.
//
// RGPD : l'adresse n'est conservée que tant qu'un consentement est actif. Au
// désabonnement total elle est **effacée** ; la ligne survit anonymisée (hash +
// horodatages) pour pouvoir prouver qu'un consentement a existé puis a été
// retiré, sans conserver de donnée personnelle exploitable.

export const newsletterSegmentEnum = pgEnum("newsletter_segment", ["armurerie", "collection", "gun_art"])
export const newsletterSubscriptionStatusEnum = pgEnum("newsletter_subscription_status", [
  "pending",
  "confirmed",
  "unsubscribed",
])
export const newsletterTokenPurposeEnum = pgEnum("newsletter_token_purpose", ["confirm", "unsubscribe"])

export const newsletterContacts = pgTable(
  "newsletter_contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Nullable **par conception** : purgée au désabonnement total. Postgres
    // autorise plusieurs NULL sous un index unique, donc les traces anonymisées
    // coexistent sans se marcher dessus.
    email: varchar("email", { length: 255 }),
    // SHA-256 de l'adresse normalisée. Clé d'identité stable : elle survit à la
    // purge, ce qui permet à la fois de retrouver un contact qui se réabonne et
    // de prouver l'historique de consentement sans stocker l'adresse.
    emailHash: varchar("email_hash", { length: 64 }).notNull().unique(),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
    // Renseigné quand plus aucun segment n'est actif (adresse purgée).
    unsubscribedAt: timestamp("unsubscribed_at"),
  },
  (t) => [uniqueIndex("uq_newsletter_contacts_email").on(t.email)],
)

export const newsletterSubscriptions = pgTable(
  "newsletter_subscriptions",
  {
    contactId: uuid("contact_id").notNull(),
    segment: newsletterSegmentEnum("segment").notNull(),
    status: newsletterSubscriptionStatusEnum("status").notNull().default("pending"),
    // Preuve de consentement, exigible par la CNIL : quand il a été donné, quand
    // il a été confirmé (double opt-in), d'où il vient et depuis quel navigateur.
    requestedAt: timestamp("requested_at").notNull().defaultNow(),
    confirmedAt: timestamp("confirmed_at"),
    unsubscribedAt: timestamp("unsubscribed_at"),
    consentSource: varchar("consent_source", { length: 255 }),
    consentIp: varchar("consent_ip", { length: 45 }),
    consentUserAgent: text("consent_user_agent"),
    // Dernière synchronisation réussie vers le fournisseur d'envoi. Notre base
    // reste la source de vérité : un échec du fournisseur ne bloque pas le consentement.
    providerSyncedAt: timestamp("provider_synced_at"),
  },
  (t) => [
    primaryKey({ columns: [t.contactId, t.segment] }),
    foreignKey({ columns: [t.contactId], foreignColumns: [newsletterContacts.id] }).onDelete("cascade"),
    index("idx_newsletter_subscriptions_segment").on(t.segment, t.status),
  ],
)

// Jetons de lien opaques, stockés **hachés** (comme les jetons de mot de passe) :
// une fuite de la base ne permet pas de confirmer ni de désabonner à la place
// d'un tiers. `expires_at` est nul pour un jeton de désabonnement, qui voyage
// dans chaque envoi et doit rester valable tant que l'adresse existe.
export const newsletterTokens = pgTable(
  "newsletter_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    contactId: uuid("contact_id").notNull(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    purpose: newsletterTokenPurposeEnum("purpose").notNull(),
    expiresAt: timestamp("expires_at"),
    usedAt: timestamp("used_at"),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [
    index("idx_newsletter_tokens_contact").on(t.contactId, t.purpose),
    foreignKey({ columns: [t.contactId], foreignColumns: [newsletterContacts.id] }).onDelete("cascade"),
  ],
)

export const newsletterContactsRelations = relations(newsletterContacts, ({ many }) => ({
  subscriptions: many(newsletterSubscriptions),
  tokens: many(newsletterTokens),
}))

export const newsletterSubscriptionsRelations = relations(newsletterSubscriptions, ({ one }) => ({
  contact: one(newsletterContacts, {
    fields: [newsletterSubscriptions.contactId],
    references: [newsletterContacts.id],
  }),
}))

export const newsletterTokensRelations = relations(newsletterTokens, ({ one }) => ({
  contact: one(newsletterContacts, {
    fields: [newsletterTokens.contactId],
    references: [newsletterContacts.id],
  }),
}))

// ============================================================================
// IMPORT DE CATALOGUES FOURNISSEURS (story 12.2)
// ============================================================================
// Un import est un lot relu puis confirmé par un admin : on garde qui l'a
// lancé, quel fichier (empreinte), et ce qu'il a fait. Les images, elles, sont
// téléchargées APRÈS la confirmation, en tâche de fond : une file persistée
// survit à un redémarrage et se reprend en ligne de commande.
export const catalogImports = pgTable(
  "catalog_imports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fileName: varchar("file_name", { length: 255 }).notNull(),
    fileSha256: varchar("file_sha256", { length: 64 }).notNull(),
    overwrite: boolean("overwrite").notNull().default(false),
    createdCount: integer("created_count").notNull().default(0),
    updatedCount: integer("updated_count").notNull().default(0),
    skippedCount: integer("skipped_count").notNull().default(0),
    // Story 12.4: products the file no longer listed, archived on request.
    archivedCount: integer("archived_count").notNull().default(0),
    suppliersCreated: integer("suppliers_created").notNull().default(0),
    createdBy: uuid("created_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_catalog_imports_created_at").on(t.createdAt),
    foreignKey({ columns: [t.createdBy], foreignColumns: [users.id] }).onDelete("set null"),
  ],
)

export const catalogImageStatusEnum = pgEnum("catalog_image_status", ["pending", "done", "failed"])

export const catalogImportImages = pgTable(
  "catalog_import_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    importId: uuid("import_id").notNull(),
    productId: uuid("product_id").notNull(),
    url: varchar("url", { length: 1024 }).notNull(),
    position: integer("position").notNull(),
    status: catalogImageStatusEnum("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    // Bail d'un travailleur : tant qu'il court, personne d'autre ne prend la
    // ligne. Sert aussi de date de nouvelle tentative après un échec passager.
    lockedUntil: timestamp("locked_until"),
    error: text("error"),
    mediaId: uuid("media_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    // Une même image n'est mise en file qu'une fois par produit, même si
    // l'import est rejoué.
    uniqueIndex("uq_catalog_import_images_product_url").on(t.productId, t.url),
    index("idx_catalog_import_images_status").on(t.status),
    foreignKey({ columns: [t.importId], foreignColumns: [catalogImports.id] }).onDelete("cascade"),
    foreignKey({ columns: [t.productId], foreignColumns: [products.id] }).onDelete("cascade"),
    foreignKey({ columns: [t.mediaId], foreignColumns: [media.id] }).onDelete("set null"),
  ],
)
