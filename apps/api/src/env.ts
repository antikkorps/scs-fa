import "dotenv/config"
import { z } from "zod"
import { sampleValueProblems } from "./env-guard.js"
import { missingBankDetails } from "./payments/bank-details.js"

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),

  // API
  API_PORT: z.coerce.number().default(8080),
  API_HOST: z.string().default("0.0.0.0"),

  // DB
  DATABASE_URL: z.string().url(),

  // JWT
  JWT_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  // Story 12.8e — encrypts the authenticator-app secrets at rest (AES-256-GCM).
  TOTP_ENCRYPTION_KEY: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default("1h"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),

  // Storage (provider-agnostic; "memory" uses an in-process store for tests/CI)
  STORAGE_DRIVER: z.enum(["s3", "memory"]).optional(),
  S3_ENDPOINT: z.string().url(),
  S3_ACCESS_KEY: z.string(),
  S3_SECRET_KEY: z.string(),
  S3_BUCKET: z.string(),
  S3_REGION: z.string(),
  // Needed for S3-compatible providers (MinIO, some Scaleway setups)
  S3_FORCE_PATH_STYLE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),

  // SMTP
  SMTP_HOST: z.string(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string(),
  SMTP_PASS: z.string(),
  SMTP_FROM: z.string().email(),

  // Stripe (card payments). Webhook secret signs the events Stripe POSTs us.
  STRIPE_SECRET_KEY: z.string().min(1),
  STRIPE_WEBHOOK_SECRET: z.string().min(1),

  // Bank transfer (virement) — the SCS receiving account printed on the RIB we
  // hand the customer for regulated-firearm orders (Story 6.2). Snapshotted onto
  // each payment_virement row at order creation, so changing these later does
  // not rewrite instructions already issued. OPTIONAL, all four or none: until
  // they are set, orders that need a transfer are refused (payments/bank-details.ts).
  VIREMENT_IBAN: z.string().optional(),
  VIREMENT_BIC: z.string().optional(),
  VIREMENT_BANK_NAME: z.string().optional(),
  VIREMENT_ACCOUNT_HOLDER: z.string().optional(),

  // Legal doc SLA breach scheduler — in-process check every N minutes (0 disables;
  // disabled in tests regardless). External cron can call the sla CLI instead.
  SLA_CHECK_INTERVAL_MINUTES: z.coerce.number().int().min(0).default(60),

  // Order confirmation retry (story 12.1): every N minutes, re-send the
  // confirmations the provider refused at checkout (0 disables; disabled in
  // tests regardless). External cron can call the orders:confirmations CLI instead.
  ORDER_CONFIRMATION_RETRY_MINUTES: z.coerce.number().int().min(0).default(15),

  // Henrri invoicing (story 12.6). OPTIONAL like the carriers below: with no
  // credentials, paid orders simply queue their invoice until Henrri is set up,
  // so a laptop and CI boot unchanged. Sandbox: https://api-sandbox.henrri.io,
  // production: https://api.henrri.io. The webhook secret verifies the HMAC
  // signature of the events Henrri POSTs us.
  // https only: the client secret travels in the authentication call.
  HENRRI_BASE_URL: z
    .string()
    .url()
    .refine((url) => url.startsWith("https://"), "HENRRI_BASE_URL must be an https:// URL")
    .optional(),
  HENRRI_CLIENT_ID: z.string().optional(),
  HENRRI_CLIENT_SECRET: z.string().optional(),
  HENRRI_WEBHOOK_SECRET: z.string().optional(),
  // In-process queue pass every N minutes (0 disables; disabled in tests
  // regardless). External cron can call the henrri:sync CLI instead.
  HENRRI_SYNC_INTERVAL_MINUTES: z.coerce.number().int().min(0).default(5),

  // Automatic carrier tracking (Story 11.9b). Both providers are OPTIONAL: with
  // no credentials the sync simply does nothing and "delivered" stays a manual
  // admin action, exactly as before — a laptop, CI and a launch without carrier
  // accounts all boot unchanged.
  //
  // One La Poste key ("Okapi") covers Colissimo AND Chronopost: the Suivi v2
  // service harmonises them behind a single tracking number.
  LAPOSTE_OKAPI_KEY: z.string().optional(),
  // Mondial Relay's SOAP tracing service. The private key signs each call (MD5).
  MONDIAL_RELAY_ENSEIGNE: z.string().optional(),
  MONDIAL_RELAY_PRIVATE_KEY: z.string().optional(),
  // In-process poll of the parcels in transit, every N minutes (0 disables;
  // disabled in tests regardless). Three hours is plenty: a parcel changes hands
  // a few times a day, and a carrier API is a quota to spend sparingly. External
  // cron can call the tracking CLI instead.
  TRACKING_POLL_INTERVAL_MINUTES: z.coerce.number().int().min(0).default(180),

  // Cross-sell « fréquemment achetés ensemble » (Story 11.8). ⚠️ ÉTEINT PAR
  // DÉFAUT : le client a demandé un bloc « activé à la demande, pas forcément au
  // début ». Éteint, aucune fiche publique ne renvoie la moindre suggestion —
  // l'administration reste utilisable pour préparer les associations à l'avance.
  CROSS_SELL_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),

  // Observability (Story 7.2). LOG_LEVEL overrides the per-env default (silent in
  // test, info in prod, debug locally). Server errors (5xx) email the admins,
  // throttled per error signature to avoid alert storms; alerts are off outside
  // production unless explicitly enabled (so dev/staging don't hit SMTP).
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).optional(),
  ERROR_ALERT_COOLDOWN_MINUTES: z.coerce.number().int().min(0).default(15),
  ERROR_ALERTS_ENABLED: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),

  // Antivirus (Story 8.6). Uploaded legal documents are streamed to a ClamAV
  // daemon (clamd) over TCP. Disabled by default so dev/test/CI need no daemon;
  // MUST be enabled in production. When enabled and the daemon is unreachable the
  // scan resolves to "error" → the document stays unusable (never silently clean).
  CLAMAV_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  CLAMAV_HOST: z.string().default("clamav"),
  CLAMAV_PORT: z.coerce.number().int().positive().default(3310),

  // Franck's commission rate (Story 7.3). Shown on the admin metrics dashboard as a
  // share of the period's margin, after the third parties' shares. Percent, default 5%.
  COMMISSION_RATE_PCT: z.coerce.number().min(0).max(100).default(5),

  // Default charges on an article (Story 11.10): overheads that eat into the
  // margin — packaging, handling, payment fees. Percent of the selling price,
  // overridable article by article (in percent OR as a flat amount). Kept in
  // configuration rather than in the database because it is a house-wide
  // setting, like the commission rate above.
  DEFAULT_CHARGES_PCT: z.coerce.number().min(0).max(100).default(0),

  // After-sales provision (Fred, 2026-11-29): about 6 returns a year at 70 € HT,
  // spread over the sales, is ~2 % of the turnover. Percent of every sold line,
  // taken off the margin before the advisor's share and Franck's commission.
  AFTER_SALES_PROVISION_PCT: z.coerce.number().min(0).max(100).default(2),

  // The e-mail provider behind SMTP_HOST (story 12.7c): picks the adapter that
  // tags each e-mail with our tracking id and reads its delivery reports
  // (src/email-delivery/). Unset = no tracking header, the webhook answers 503.
  EMAIL_PROVIDER: z.enum(["mailjet"]).optional(),
  // The shared secret the provider presents on POST /api/webhooks/email.
  EMAIL_WEBHOOK_SECRET: z.string().min(24).optional(),

  // Newsletter (Story 11.4). The provider is spoken to through NewsletterService;
  // "memory" is an in-process driver for tests/CI/local (default outside
  // production). Segments map onto the provider's lists purely through these ids,
  // so a list can be repointed without a code deploy. Keys and ids are optional
  // at the schema level and checked by the driver at startup, so a laptop with
  // no provider account still boots.
  NEWSLETTER_DRIVER: z.enum(["mailjet", "memory"]).optional(),
  NEWSLETTER_LIST_ID_ARMURERIE: z.coerce.number().int().positive().optional(),
  NEWSLETTER_LIST_ID_COLLECTION: z.coerce.number().int().positive().optional(),
  NEWSLETTER_LIST_ID_GUN_ART: z.coerce.number().int().positive().optional(),
  // Mailjet REST API keys (newsletter lists, GDPR erasure).
  MAILJET_API_KEY: z.string().optional(),
  MAILJET_SECRET_KEY: z.string().optional(),

  // Gun Art image protection (Story 11.5). The watermark is burnt in server-side
  // — the only measure that survives a screenshot — and the HD original is never
  // served publicly. Position/opacity/scale are configuration because the
  // aesthetic call belongs to the artist: "bottom-right" is a discreet
  // signature, "tiled" an assumed, crop-proof mark across the whole piece.
  ARTWORK_WATERMARK_TEXT: z.string().min(1).max(60).default("SCS FIREARM"),
  ARTWORK_WATERMARK_POSITION: z.enum(["bottom-right", "center", "tiled"]).default("bottom-right"),
  ARTWORK_WATERMARK_OPACITY: z.coerce.number().min(0).max(1).default(0.35),
  ARTWORK_WATERMARK_SCALE: z.coerce.number().min(0.05).max(1).default(0.28),
  // Longest edge of the public file. Print-grade pixels stay in the private
  // bucket, reachable only by an admin processing an order.
  ARTWORK_PUBLIC_MAX_WIDTH: z.coerce.number().int().min(400).max(4000).default(1400),

  // Canonical public front URL. Used for the CORS origin in production and for
  // the links embedded in transactional emails. Override per environment.
  WEB_BASE_URL: z.string().url().default("https://www.scs-firearms.com"),

  // Shared with the Nuxt server (story 9.6). A call carrying it comes from the
  // front's own server — SSR, BFF proxy — on behalf of a visitor whose IP it
  // forwards; it gets a larger rate-limit budget, since one page render fans out
  // into several API calls. Unset, those calls are simply limited like any other.
  INTERNAL_API_SECRET: z.string().min(32).optional(),
})

const parsed = envSchema.parse(process.env)

const missingBank = missingBankDetails(parsed)
if (missingBank.length > 0) {
  throw new Error(
    `The bank details are all-or-none. Set ${missingBank.join(", ")}, or leave all four VIREMENT_* empty.`,
  )
}

// Story 12.7c — production e-mails must be traceable: without the provider no
// tracking id travels with them, without the secret their reports are refused.
if (parsed.NODE_ENV === "production") {
  const missing = (["EMAIL_PROVIDER", "EMAIL_WEBHOOK_SECRET"] as const).filter((name) => !parsed[name])
  if (missing.length > 0) throw new Error(`Production needs its e-mail delivery reports. Set ${missing.join(", ")}.`)
}

// Story 12.9b — never run production on the sample values of the committed
// examples (a "CHANGE-ME…" JWT secret passes the schema and forges admin tokens).
if (parsed.NODE_ENV === "production") {
  const problems = sampleValueProblems(process.env)
  if (problems.length > 0) {
    throw new Error(
      `Production refuses the sample values of the committed .env examples. Set a real value for: ${problems.join(", ")}`,
    )
  }
}

export const env = parsed
// The production compose passes the API exactly these variables, by name, rather
// than the whole shared .env (deploy-files.test.ts keeps the two in step).
export const API_ENV_KEYS = Object.keys(envSchema.shape)
export type Env = z.infer<typeof envSchema>
