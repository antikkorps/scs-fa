// Catégories légales françaises (Classification préfectorale)
export const LEGAL_CATEGORIES = ["A", "B", "C", "D", "none"] as const

// Story 12.8c — who may see a product: everyone, or only approved pro accounts
// (a bulletproof vest for a police force). A `pro` product never surfaces on
// the public side.
export const PRODUCT_AUDIENCES = ["public", "pro"] as const
export type ProductAudience = (typeof PRODUCT_AUDIENCES)[number]
export type LegalCategory = (typeof LEGAL_CATEGORIES)[number]

export const USER_ROLES = ["customer", "vendor", "admin", "admin_readonly"] as const
export type UserRole = (typeof USER_ROLES)[number]

// Request Franck 2026-12-13 — the roles that open the back-office. A read-only
// admin sees everything a full admin sees and changes nothing: helpers who
// should browse without touching the site.
export const BACK_OFFICE_ROLES = ["admin", "admin_readonly"] as const
export type BackOfficeRole = (typeof BACK_OFFICE_ROLES)[number]

export function isBackOfficeRole(role: string | null | undefined): role is BackOfficeRole {
  return (BACK_OFFICE_ROLES as readonly string[]).includes(role ?? "")
}

export const ADDRESS_TYPES = ["shipping", "billing", "both"] as const
export type AddressType = (typeof ADDRESS_TYPES)[number]

export const PRODUCT_CATEGORIES = ["firearm", "ammunition", "accessory", "gun_art"] as const
export type ProductCategoryType = (typeof PRODUCT_CATEGORIES)[number]

export const ORDER_LEGAL_STATUS = [
  "pending_docs",
  "docs_under_review",
  "docs_approved",
  "docs_rejected",
  "ready_to_ship",
] as const
export type OrderLegalStatus = (typeof ORDER_LEGAL_STATUS)[number]

export const PAYMENT_STATUS = ["pending", "partial_paid", "paid", "refunded", "failed"] as const
export type PaymentStatus = (typeof PAYMENT_STATUS)[number]

// SLA validation admin docs légaux (heures)
export const LEGAL_DOC_REVIEW_SLA_HOURS = 48

/**
 * How long a unique piece (story 11.2) or a Gun Art print (story 12.9a) stays
 * held for the shopper who put it in their cart. Long enough to gather identity
 * documents and pick an address, short enough that an abandoned cart doesn't
 * take a one-off item off the market for a day. Shared because the CGV state
 * it and the cart shows the countdown.
 */
export const CART_HOLD_MINUTES = 30

/**
 * How long an unpaid order holds its stock, prints and unique pieces before it
 * is cancelled (story 12.9a, Franck 2026-10-22). A card payment is done in
 * minutes or abandoned; a bank transfer needs banking days, so an order with a
 * transfer part gets a week — card part included — and a reminder on day 4.
 * Shared because the CGV and the e-mails state them.
 */
export const UNPAID_CARD_ORDER_MINUTES = 60
export const UNPAID_TRANSFER_ORDER_DAYS = 7
export const TRANSFER_REMINDER_DAYS = 4

// Standardized rejection reasons for legal documents (admin review).
// "other" requires a free-text note explaining the decision.
export const LEGAL_DOC_REJECTION_REASONS = [
  "document_expired",
  "document_illegible",
  "wrong_document_type",
  "information_mismatch",
  "document_incomplete",
  "underage",
  "suspected_fraud",
  "other",
] as const
export type LegalDocRejectionReason = (typeof LEGAL_DOC_REJECTION_REASONS)[number]

// Verification lifecycle (matches the `doc_verification_status` DB enum)
export const LEGAL_DOC_VERIFICATION_STATUS = ["pending", "approved", "rejected", "expired"] as const
export type LegalDocVerificationStatus = (typeof LEGAL_DOC_VERIFICATION_STATUS)[number]

// Customer-facing state of a required document on an order's legal checklist
export const ORDER_REQUIRED_DOC_STATUS = [
  "missing", // nothing uploaded for this doc type
  "pending_scan", // uploaded, antivirus scan in progress
  "infected", // scan flagged the file — re-upload needed
  "pending_review", // clean, awaiting admin review
  "approved",
  "rejected", // re-upload allowed (clarification D1)
] as const
export type OrderRequiredDocStatus = (typeof ORDER_REQUIRED_DOC_STATUS)[number]

// Legal document types a customer can upload (matches the `doc_type` DB enum)
// licence_tir: the sport-shooting licence, the alternative to the hunting licence in category C (I7, 2026-11-04).
export const LEGAL_DOC_TYPES = ["cni", "permis_chasse", "licence_tir", "autorisation_det", "sia", "expertise"] as const
export type LegalDocType = (typeof LEGAL_DOC_TYPES)[number]

// Story 12.8d — what an organisation files on its own account, judged by SCS
// on the quotes with category A, B or C items (indicative list, to correct in use).
export const ORGANISATION_DOC_TYPES = [
  "agrement_armurier",
  "autorisation_commerce",
  "affiliation_federale",
  "autorisation_prefectorale",
  "autorisation_cnaps",
  "bon_de_commande",
] as const
export type OrganisationDocType = (typeof ORGANISATION_DOC_TYPES)[number]

/** Every value of the `doc_type` DB enum: a person's types and an organisation's. */
export type AnyLegalDocType = LegalDocType | OrganisationDocType

/**
 * A document's name as its holder reads it, on the site and in e-mails (UX
 * audit 2026-11-01, I2): the back-office's short codes ("CNI", "SIA") meant
 * nothing to customers. A passport counts as an identity document (decision
 * Franck 2026-11-02).
 */
export const LEGAL_DOC_LABELS: Record<AnyLegalDocType, string> = {
  cni: "Pièce d'identité (carte d'identité ou passeport)",
  permis_chasse: "Permis de chasser validé",
  licence_tir: "Licence de tir sportif",
  autorisation_det: "Autorisation préfectorale de détention",
  sia: "Numéro de détenteur SIA",
  expertise: "Certificat d'expertise",
  agrement_armurier: "Agrément d'armurier",
  autorisation_commerce: "Autorisation de commerce (AFCI)",
  affiliation_federale: "Affiliation fédérale",
  autorisation_prefectorale: "Autorisation préfectorale",
  autorisation_cnaps: "Autorisation CNAPS",
  bon_de_commande: "Bon de commande signé",
}

/** What the document is or what to send, where its name is not enough. */
export const LEGAL_DOC_HELP: Partial<Record<AnyLegalDocType, string>> = {
  cni: "Carte d'identité recto verso, ou passeport, en cours de validité.",
  permis_chasse: "Le permis de chasser et sa validation pour la saison en cours.",
  licence_tir: "La licence de la Fédération française de tir pour la saison en cours.",
  autorisation_det: "L'autorisation délivrée par la préfecture pour détenir une arme de catégorie B.",
  sia: "Le Système d'information sur les armes (SIA) est le service en ligne du ministère de l'Intérieur où chaque détenteur d'arme a un compte personnel ; son numéro figure dans votre espace SIA.",
}

// Antivirus scan lifecycle (matches the `doc_scan_status` DB enum)
export const LEGAL_DOC_SCAN_STATUS = ["pending", "clean", "infected"] as const
export type LegalDocScanStatus = (typeof LEGAL_DOC_SCAN_STATUS)[number]

// Accepted upload formats and size cap for legal documents
export const ALLOWED_LEGAL_DOC_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const
export type AllowedLegalDocMimeType = (typeof ALLOWED_LEGAL_DOC_MIME_TYPES)[number]

export const MAX_LEGAL_DOC_SIZE_BYTES = 10 * 1024 * 1024 // 10 MB

// Gun Art originals are print-grade files, so they get their own (larger) cap:
// raising the global multipart limit instead would have weakened the guard on
// legal-document uploads, which have no reason to be that big.
export const MAX_ARTWORK_IMAGE_SIZE_BYTES = 30 * 1024 * 1024 // 30 MB

// Blog illustrations are web-sized; they have no reason to reach the artwork cap.
export const MAX_BLOG_IMAGE_SIZE_BYTES = 10 * 1024 * 1024 // 10 MB

// Gun Art - tirage limité
export const GUN_ART_MAX_PRINTS = 25

// Tag facets (matches the `tag_facet` DB enum). A facet groups tags for
// filtering: within a facet the selection is a union (OR), across facets an
// intersection (AND). Facets are structural — adding one is a migration —
// whereas the tags inside them are editable from the backoffice.
// "calibre" (story 12.15e) is a single choice, shown as a drop-down.
export const TAG_FACETS = ["etat", "epoque", "caracteristique", "usage", "calibre"] as const
export type TagFacet = (typeof TAG_FACETS)[number]

// Cap on how many tags a single query may filter on. Each distinct facet in the
// selection adds an EXISTS sub-query, so this bounds the work a crafted URL can
// ask the database to do.
export const MAX_TAG_FILTERS = 20

// Catalogue media (story 7.5b). Sits between the blog cap (10 MB) and the Gun
// Art original cap (30 MB): a gallery photo is not a print-grade file, but an
// artwork visual uploaded here still becomes one.
export const MAX_MEDIA_SIZE_BYTES = 30 * 1024 * 1024 // 30 MB
