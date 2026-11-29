// Shapes consumed by the admin dashboard (mirror the API responses).

import type {
  NewsletterSegment,
  NewsletterSubscriptionStatus,
  ShipGate,
  SuggestedParcel,
  UserRole,
} from "@armurier/shared"

export interface AuthUser {
  id: string
  email: string
  firstName: string
  lastName: string
  role: "customer" | "vendor" | "admin"
}

export interface OrderCustomer {
  id: string
  email: string
  firstname: string | null
  lastname: string | null
}

export interface AdminOrderListItem {
  id: string
  createdAt: string
  updatedAt: string
  legalVerificationStatus: string
  paymentStatus: string
  shippingStatus: string
  totalTtc: number
  itemCount: number
  user: OrderCustomer
}

// Story 11.9 — a parcel as the admin sees it (internal notes included).
export interface AdminShipmentItem {
  id: string
  variantId: string | null
  printId: string | null
  label: string
  qty: number
  part: number
  parts: number
}

export interface AdminShipment {
  id: string
  orderId: string
  position: number
  carrier: string
  carrierLabel: string
  trackingNumber: string | null
  trackingUrl: string | null
  status: string
  shippedAt: string | null
  deliveredAt: string | null
  notifiedAt: string | null
  /** Suivi automatique (11.9b) : dernière interrogation du transporteur et sa réponse. */
  trackingCheckedAt: string | null
  trackingLabel: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
  items: AdminShipmentItem[]
}

export interface OrderItem {
  variantId?: string
  printId?: string
  qty: number
  priceHt: number
  name: string
  sku: string
  category: string
  legalCategory?: string | null
  requiresPaymentVirement: boolean
}

export interface AddressSnapshot {
  firstName: string
  lastName: string
  line1: string
  line2: string | null
  postal: string
  city: string
  country: string
  phone: string | null
}

export interface RefundRow {
  id: string
  channel: "carte" | "virement"
  /** Story 12.6: what was refunded decides the credit note. */
  kind: "goods_return" | "goodwill" | "overpayment"
  lines: Array<{ item: number; qty: number }> | null
  includesShipping: boolean
  amountTtc: string
  status: string
  reason: string | null
  stripeRefundId: string | null
  createdAt: string
}

export interface PaymentCarte {
  id: string
  amountTtc: string
  currency: string | null
  paymentStatus: string
  stripePaymentIntentId: string | null
  last4: string | null
  brand: string | null
}

export interface PaymentVirement {
  id: string
  amountExpectedTtc: string
  amountReceivedTtc: string | null
  currency: string | null
  paymentReference: string | null
  paymentStatus: string
  receivedFromIban: string | null
  reconciliationNotes: string | null
}

export interface AdminOrderDetail {
  id: string
  createdAt: string
  updatedAt: string
  legalVerificationStatus: string
  legalRejectionReason: string | null
  paymentStatus: string
  shippingStatus: string
  shipGate: ShipGate
  shipments: AdminShipment[]
  suggestedParcels: SuggestedParcel[]
  subtotalHt: number
  vatAmount: number
  totalTtc: number
  vipDiscountAmount: number
  /** Delivery frozen on the order (story 12.3): TTC and HT, inside the totals. */
  shippingCost: number
  shippingHt: number
  items: OrderItem[]
  shippingAddress: AddressSnapshot | null
  billingAddress: AddressSnapshot | null
  user: OrderCustomer
  payment: {
    carte: PaymentCarte | null
    virement: PaymentVirement | null
    refunds: RefundRow[]
  }
  /** The order's Henrri invoice and credit notes (story 12.6), invoice first. */
  henrri: HenrriDocumentRow[]
  /** Story 12.8d — an order born of a pro quote. */
  quoteRequestId?: string | null
  paymentTerms?: "immediate" | "net30"
  /** On invoice: due 30 days after the invoice issued at dispatch. */
  paymentDueAt?: string | null
  /** On invoice, past its due date, unpaid. */
  paymentLate?: boolean
  chorusServiceCode?: string | null
  /** The customer's commitments (CGV accepted, adult declaration — story 12.13c). */
  termsVersion?: string | null
  termsAcceptedAt?: string | null
  adultDeclaredAt?: string | null
  chorusCommitmentNumber?: string | null
}

export interface HenrriDocumentRow {
  id: string
  kind: "invoice" | "credit_note"
  status: "pending" | "draft" | "finalized" | "blocked"
  number: string | null
  amountTtc: number
  refundId: string | null
  lastError: string | null
  /** Issued, but held for an admin (payment refused or short). */
  held: boolean
  attempts: number
  finalizedAt: string | null
  paymentRecordedAt: string | null
  createdAt: string
}

// Story 6.3/6.4 admin payment actions
export interface VirementRow {
  id: string
  orderId: string
  amountExpectedTtc: string
  amountReceivedTtc: string | null
  currency: string | null
  paymentReference: string | null
  paymentStatus: string
  clientReportedIban: string | null
  clientReportedDate: string | null
  clientReportedAmount: string | null
  clientReportedRef: string | null
  clientNotes: string | null
  receivedAt: string | null
  receivedFromIban: string | null
  reconciledAt: string | null
  reconciliationNotes: string | null
  createdAt: string
  user: OrderCustomer
}

export interface BankImportLine {
  label: string
  amount: number
  reference: string | null
  outcome: "reconciled" | "amount_mismatch" | "unknown_reference" | "no_reference" | "not_a_credit"
  orderId?: string
  virementId?: string
  amountExpectedTtc?: string
}

export interface BankImportReport {
  total: number
  reconciled: number
  needsReview: number
  lines: BankImportLine[]
}

export interface OrdersSummary {
  totalOrders: number
  awaitingPayment: number
  paid: number
  refunded: number
  docsToReview: number
  docsRejected: number
  /** Henrri documents blocked, or still on their way an hour on (story 12.6). */
  invoicesNeedingAttention: number
  /** Unpaid orders past their payment deadline, left to SCS: money declared or partly in (story 12.9a). */
  overduePayments: number
  byPaymentStatus: Record<string, number>
  byLegalStatus: Record<string, number>
}

/** A paid sale whose purchase price was unknown: counted as no margin. */
export interface MissingCostSale {
  orderId: string
  reference: string
  label: string
}

export interface MetricsResult {
  period: { from: string; to: string }
  revenue: { grossTtc: number; refundedTtc: number; netTtc: number; paidOrders: number }
  /** Franck's share of the period's margin (2026-11-28). */
  commission: { ratePct: number; marginHt: number; amount: number; missingCost: MissingCostSale[] }
  funnel: {
    totalOrders: number
    paidOrders: number
    pendingOrders: number
    failedOrders: number
    refundedOrders: number
    conversionPct: number
  }
  legalSla: {
    reviewed: number
    withinSla: number
    withinSlaPct: number
    avgReviewHours: number | null
    pendingOverdue: number
  }
  timeseries: Array<{ date: string; grossTtc: number }>
}

export interface LegalDocQueueItem {
  id: string
  docType: string
  docNumber: string | null
  scanStatus: string
  verificationStatus: string
  verificationDeadline: string | null
  rejectionReason: string | null
  uploadedAt: string
  overdue: boolean
  /** A person's document, or (story 12.8d) an organisation's: the other is null. */
  user: OrderCustomer | null
  organisation: { id: string; legalName: string } | null
}

export interface LegalDocDetail extends LegalDocQueueItem {
  mimeType: string | null
  fileSize: number | null
  issuedAt: string | null
  expiresAt: string | null
  verificationNotes: string | null
  /** Null until the antivirus has passed the file. */
  downloadUrl: string | null
  /** The owner's open orders waiting for this kind of document (always empty for an organisation's). */
  orders: LegalDocWaitingOrder[]
}

export interface LegalDocWaitingOrder {
  id: string
  reference: string
  createdAt: string
  legalVerificationStatus: string
  paymentStatus: string
  /** Only the lines that ask for this document: the weapons it is for. */
  items: Array<{ name: string; legalCategory: string | null }>
}

// Story 9.4 — blog backoffice
export interface AdminBlogListItem {
  id: string
  slug: string
  title: string
  category: string | null
  published: boolean
  featured: boolean
  publishedAt: string | null
  updatedAt: string
  authorName: string | null
}

export interface AdminBlogArticle {
  id: string
  slug: string
  title: string
  excerpt: string | null
  content: string
  category: string | null
  tags: string | null
  featuredImageUrl: string | null
  metaTitle: string | null
  metaDescription: string | null
  published: boolean
  featured: boolean
  publishedAt: string | null
  authorId: string | null
  createdAt: string
  updatedAt: string
}

// Editable fields posted to create/update (mirrors the shared zod schemas).
export interface BlogFormValues {
  slug: string
  title: string
  excerpt: string
  content: string
  category: string
  tags: string
  featuredImageUrl: string
  metaTitle: string
  metaDescription: string
  published: boolean
  featured: boolean
}

// --- Import de catalogues fournisseurs (story 12.2) ---------------------------

export type CatalogImportAction = "create" | "update" | "invalid" | "skipped"

export interface CatalogImportPreviewRow {
  line: number
  action: CatalogImportAction
  errors: string[]
  warnings: string[]
  supplier: string | null
  supplierSku: string | null
  name: string | null
  sku: string | null
  images: number
}

/** A supplier offered by the per-supplier catalogue export (story 12.4). */
export interface CatalogExportSupplier {
  id: string
  name: string
  products: number
}

/** A product the file no longer lists, archived on commit when asked (story 12.4). */
export interface CatalogArchiveRow {
  id: string
  supplier: string
  supplierSku: string
  sku: string
  name: string
}

export interface CatalogImportPreview {
  fileName: string
  fileSha256: string
  overwrite: boolean
  archiveMissing: boolean
  summary: {
    create: number
    update: number
    invalid: number
    skipped: number
    images: number
    publish: number
    unpublish: number
    archive: number
    /** Rows marked « oui » that Excel hides (a filter): read all the same. */
    hidden: number
  }
  /** At most 500 listed; `summary.archive` is the exact count. */
  toArchive: CatalogArchiveRow[]
  rows: CatalogImportPreviewRow[]
}

export interface CatalogImportResult {
  importId: string
  created: number
  updated: number
  archived: number
  skipped: number
  invalid: number
  imagesQueued: number
}

export interface CatalogImportHistoryRow {
  id: string
  fileName: string
  overwrite: boolean
  createdCount: number
  updatedCount: number
  archivedCount: number
  skippedCount: number
  suppliersCreated: number
  createdAt: string
  images: { pending: number; done: number; failed: number }
}

export interface CatalogFailedImage {
  id: string
  url: string
  error: string | null
  attempts: number
  productId: string
  productName: string
  productSku: string
}

/** GET /admin/users?q= — an account found from the back-office, with its second factor. */
export interface AdminUserRow {
  id: string
  email: string
  firstname: string | null
  lastname: string | null
  role: UserRole
  isPro: boolean
  totpEnabled: boolean
  createdAt: string
}

// Back-office newsletter subscribers (read-only: letters are sent from the e-mail service).
export interface AdminNewsletterSubscription {
  segment: NewsletterSegment
  status: NewsletterSubscriptionStatus
  requestedAt: string
  confirmedAt: string | null
  unsubscribedAt: string | null
  consentSource: string | null
  consentIp: string | null
  /** Mirrored to the e-mail service; a confirmed subscription that is not will not receive letters yet. */
  synced: boolean
}

export interface AdminNewsletterContact {
  id: string
  email: string
  createdAt: string
  subscriptions: AdminNewsletterSubscription[]
}

export interface AdminNewsletterSummary {
  segments: Record<NewsletterSegment, Record<NewsletterSubscriptionStatus, number>>
  /** Contacts that still hold an address (anonymised traces excluded). */
  contacts: number
  /** Confirmed subscriptions not mirrored to the e-mail service yet. */
  awaitingSync: number
}
