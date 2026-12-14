import { MAX_ARTWORK_IMAGE_SIZE_BYTES } from "@armurier/shared"
import fastifyCors from "@fastify/cors"
import fastifyHelmet from "@fastify/helmet"
import fastifyJwt from "@fastify/jwt"
import fastifyMultipart from "@fastify/multipart"
import fastifyRateLimit from "@fastify/rate-limit"
import Fastify, { type FastifyInstance } from "fastify"
import { startInactiveAccountPurge } from "./account-data/inactivity.js"
import { startUnconfirmedAccountPurge } from "./account-data/unconfirmed.js"
import { addressRoutes } from "./addresses/index.js"
import { adminAncientWeaponRoutes } from "./ancient-weapons/admin.js"
import { ancientWeaponRoutes } from "./ancient-weapons/index.js"
import { artistRoutes } from "./artists/index.js"
import { adminArtworkRoutes } from "./artworks/admin.js"
import { adminArtworkEditorialRoutes } from "./artworks/admin-editorial.js"
import { adminArtworkImageRoutes, artworkImageRoutes } from "./artworks/images.js"
import { artworkRoutes } from "./artworks/index.js"
import { adminArtworkPricingRoutes } from "./artworks/pricing.js"
import { runWithRequestContext } from "./audit/context.js"
import { startAuditPurgeScheduler } from "./audit/retention.js"
import { adminTeamRoutes } from "./auth/admin-team.js"
import { adminTwoFactorRoutes } from "./auth/admin-two-factor.js"
import { authRoutes } from "./auth/index.js"
import { startLoginChallengePurgeScheduler } from "./auth/login-code.js"
import { adminBlogRoutes } from "./blog/admin.js"
import { adminBlogImageRoutes, blogImageRoutes } from "./blog/images.js"
import { blogRoutes } from "./blog/index.js"
import { cartRoutes } from "./cart/index.js"
import { adminCatalogImportRoutes } from "./catalog-import/admin.js"
import { clientErrorRoutes } from "./client-errors/index.js"
import { startContactMessagePurge } from "./contact/retention.js"
import { adminContactRoutes, contactRoutes } from "./contact/routes.js"
import { deliveryWebhookRoutes } from "./email-delivery/webhook.js"
import { env } from "./env.js"
import type { HenrriClient } from "./henrri/client.js"
import { henrriClientFromEnv, startHenrriScheduler } from "./henrri/queue.js"
import { legalCategoryRoutes } from "./legal-categories/index.js"
import { adminLegalDocumentRoutes } from "./legal-documents/admin.js"
import { startLegalDocExpiryScheduler } from "./legal-documents/expiry.js"
import { legalDocumentRoutes } from "./legal-documents/index.js"
import { startLegalDocSlaScheduler } from "./legal-documents/sla.js"
import { buildLoggerOptions, genReqId, setupErrorAlerting } from "./logging/index.js"
import { adminMediaRoutes, mediaRoutes } from "./media/index.js"
import { adminMenuRoutes } from "./menu/admin.js"
import { menuRoutes } from "./menu/index.js"
import { adminMetricsRoutes } from "./metrics/admin.js"
import { isInternalCall, rateLimitKey, trustDirectPrivatePeer } from "./net/client-ip.js"
import { adminNewsletterRoutes } from "./newsletter/admin.js"
import { newsletterRoutes } from "./newsletter/index.js"
import { startNewsletterPurgeScheduler } from "./newsletter/retention.js"
import { adminNoteRoutes } from "./notes/admin.js"
import { adminOrderRoutes } from "./orders/admin.js"
import { startOrderConfirmationScheduler } from "./orders/confirmation.js"
import { startUnpaidOrderSweep } from "./orders/expiry.js"
import { orderRoutes } from "./orders/index.js"
import { adminOrganisationRoutes } from "./organisations/admin.js"
import { organisationRoutes } from "./organisations/index.js"
import { adminPaymentRoutes } from "./payments/admin.js"
import { paymentRoutes, stripeWebhookRoutes } from "./payments/index.js"
import { adminPayoutRoutes } from "./payouts/index.js"
import { adminQuoteRequestRoutes } from "./pro/admin-quotes.js"
import { proRoutes } from "./pro/index.js"
import { startQuoteExpiryScheduler } from "./pro/quote-expiry.js"
import { startQuoteRequestPurgeScheduler } from "./pro/retention.js"
import { productCategoryRoutes } from "./product-categories/index.js"
import { adminProductRoutes } from "./products/admin.js"
import { productRoutes } from "./products/index.js"
import { searchRoutes } from "./search/index.js"
import { seoRoutes } from "./seo/index.js"
import { adminShipmentRoutes } from "./shipments/admin.js"
import { startShipmentTrackingScheduler } from "./shipments/tracking/sync.js"
import { adminShippingRateRoutes } from "./shipping-rates/admin.js"
import { adminShopIdentityRoutes, shopIdentityRoutes } from "./shop-identity/routes.js"
import { adminShopSettingsRoutes } from "./shop-settings/admin.js"
import { shopStatusRoutes } from "./shop-settings/public.js"
import { adminSupplierRoutes } from "./suppliers/admin.js"
import { adminTagRoutes } from "./tags/admin.js"
import { tagRoutes } from "./tags/index.js"
import { adminUserRoutes } from "./users/admin.js"

export interface BuildAppOptions {
  /**
   * The Henrri client (story 12.6). Defaults to the configured one — none under
   * test, where suites pass the in-memory fake instead.
   */
  henrri?: HenrriClient | null
}

declare module "fastify" {
  interface FastifyInstance {
    /** Henrri invoicing, or null while it is not configured (story 12.6). */
    henrri: HenrriClient | null
  }
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const fastify = Fastify({
    logger: buildLoggerOptions(env),
    genReqId: (req) => genReqId(req),
    // One hop, and only a private one: see src/net/client-ip.ts.
    trustProxy: trustDirectPrivatePeer,
  })

  fastify.decorate("henrri", options.henrri === undefined ? henrriClientFromEnv() : options.henrri)

  // Audit events learn the request id from here, wherever they are written (story 12.7b).
  fastify.addHook("onRequest", (request, _reply, done) => runWithRequestContext({ reqId: request.id }, done))

  // Centralised error handling + throttled admin alerting on 5xx (Story 7.2).
  setupErrorAlerting(fastify, env)

  await fastify.register(fastifyHelmet, {
    contentSecurityPolicy: env.NODE_ENV === "production" ? undefined : false,
  })

  if (env.NODE_ENV !== "test") {
    await fastify.register(fastifyRateLimit, {
      // Keyed on the visitor (request.ip), even when the Nuxt server calls on
      // their behalf — by /64 on IPv6 (story 12.9f). Those calls get a larger
      // budget: one server-rendered page fans out into several API requests.
      keyGenerator: (request) => rateLimitKey(request.ip),
      max: (request) => (isInternalCall(request, env.INTERNAL_API_SECRET) ? 300 : 100),
      timeWindow: "1 minute",
    })
  }

  await fastify.register(fastifyCors, {
    origin: env.NODE_ENV === "production" ? env.WEB_BASE_URL : "http://localhost:3000",
    credentials: true,
  })

  await fastify.register(fastifyJwt, {
    secret: env.JWT_SECRET,
    // Pin the algorithm on both sign and verify so a token can never be accepted
    // under an unexpected algorithm (defence-in-depth vs. alg-confusion).
    sign: { algorithm: "HS256", expiresIn: env.JWT_EXPIRES_IN },
    verify: { algorithms: ["HS256"] },
  })

  // App-wide ceiling = the largest upload any route legitimately accepts (Gun Art
  // originals are print-grade). It is a backstop, NOT the per-feature limit: each
  // upload route passes its own, tighter `limits` to `request.parts()` — legal
  // documents and blog images stay at 10 MB and have tests pinning that.
  await fastify.register(fastifyMultipart, {
    limits: { fileSize: MAX_ARTWORK_IMAGE_SIZE_BYTES, files: 1, fields: 10 },
  })

  fastify.get("/health", async () => ({
    status: "ok",
    timestamp: new Date().toISOString(),
  }))

  await fastify.register(authRoutes, { prefix: "/api/auth" })
  await fastify.register(organisationRoutes, { prefix: "/api/organisations" })
  await fastify.register(proRoutes, { prefix: "/api/pro" })
  await fastify.register(productRoutes, { prefix: "/api/products" })
  await fastify.register(productCategoryRoutes, { prefix: "/api/product-categories" })
  await fastify.register(tagRoutes, { prefix: "/api/tags" })
  await fastify.register(menuRoutes, { prefix: "/api/menu" })
  await fastify.register(ancientWeaponRoutes, { prefix: "/api/ancient-weapons" })
  await fastify.register(artworkRoutes, { prefix: "/api/artworks" })
  await fastify.register(artworkImageRoutes, { prefix: "/api/artworks/images" })
  await fastify.register(artistRoutes, { prefix: "/api/artists" })
  await fastify.register(mediaRoutes, { prefix: "/api/media" })
  await fastify.register(blogRoutes, { prefix: "/api/blog" })
  await fastify.register(blogImageRoutes, { prefix: "/api/blog/images" })
  await fastify.register(newsletterRoutes, { prefix: "/api/newsletter" })
  await fastify.register(searchRoutes, { prefix: "/api/search" })
  await fastify.register(seoRoutes, { prefix: "/api/seo" })
  await fastify.register(shopStatusRoutes, { prefix: "/api/shop-status" })
  await fastify.register(shopIdentityRoutes, { prefix: "/api/shop-identity" })
  await fastify.register(contactRoutes, { prefix: "/api/contact" })
  await fastify.register(legalCategoryRoutes, { prefix: "/api/legal-categories" })
  await fastify.register(cartRoutes, { prefix: "/api/cart" })
  await fastify.register(addressRoutes, { prefix: "/api/addresses" })
  await fastify.register(orderRoutes, { prefix: "/api/orders" })
  await fastify.register(paymentRoutes, { prefix: "/api/payments" })
  await fastify.register(stripeWebhookRoutes, { prefix: "/api/webhooks/stripe" })
  await fastify.register(deliveryWebhookRoutes, { prefix: "/api/webhooks/email" })
  await fastify.register(clientErrorRoutes, { prefix: "/api/client-errors" })
  await fastify.register(legalDocumentRoutes, { prefix: "/api/legal-documents" })
  await fastify.register(adminLegalDocumentRoutes, { prefix: "/api/admin/legal-documents" })
  await fastify.register(adminPaymentRoutes, { prefix: "/api/admin/payments" })
  await fastify.register(adminOrderRoutes, { prefix: "/api/admin/orders" })
  await fastify.register(adminOrganisationRoutes, { prefix: "/api/admin/organisations" })
  await fastify.register(adminTeamRoutes, { prefix: "/api/admin/admins" })
  await fastify.register(adminTwoFactorRoutes, { prefix: "/api/admin/users" })
  await fastify.register(adminUserRoutes, { prefix: "/api/admin/users" })
  await fastify.register(adminNewsletterRoutes, { prefix: "/api/admin/newsletter" })
  await fastify.register(adminQuoteRequestRoutes, { prefix: "/api/admin/quote-requests" })
  await fastify.register(adminShipmentRoutes, { prefix: "/api/admin/shipments" })
  await fastify.register(adminShippingRateRoutes, { prefix: "/api/admin/shipping-rates" })
  await fastify.register(adminShopSettingsRoutes, { prefix: "/api/admin/shop-settings" })
  await fastify.register(adminShopIdentityRoutes, { prefix: "/api/admin/shop-identity" })
  await fastify.register(adminContactRoutes, { prefix: "/api/admin/contact-messages" })
  await fastify.register(adminBlogRoutes, { prefix: "/api/admin/blog" })
  await fastify.register(adminBlogImageRoutes, { prefix: "/api/admin/blog/images" })
  await fastify.register(adminMetricsRoutes, { prefix: "/api/admin/metrics" })
  await fastify.register(adminAncientWeaponRoutes, { prefix: "/api/admin/ancient-weapons" })
  await fastify.register(adminArtworkImageRoutes, { prefix: "/api/admin/artworks" })
  await fastify.register(adminArtworkPricingRoutes, { prefix: "/api/admin/artworks" })
  await fastify.register(adminArtworkRoutes, { prefix: "/api/admin/artworks" })
  await fastify.register(adminArtworkEditorialRoutes, { prefix: "/api/admin/gun-art" })
  await fastify.register(adminProductRoutes, { prefix: "/api/admin/products" })
  await fastify.register(adminTagRoutes, { prefix: "/api/admin/tags" })
  await fastify.register(adminMenuRoutes, { prefix: "/api/admin/menu" })
  await fastify.register(adminMediaRoutes, { prefix: "/api/admin/media" })
  await fastify.register(adminPayoutRoutes, { prefix: "/api/admin/finance" })
  await fastify.register(adminCatalogImportRoutes, { prefix: "/api/admin/catalog-imports" })
  await fastify.register(adminSupplierRoutes, { prefix: "/api/admin/suppliers" })
  await fastify.register(adminNoteRoutes, { prefix: "/api/admin/notes" })

  // SLA 4.4: in-process breach alerting (no-op under tests / when interval is 0)
  startLegalDocSlaScheduler(fastify)
  startLegalDocExpiryScheduler(fastify)
  startAuditPurgeScheduler(fastify)
  startNewsletterPurgeScheduler(fastify)
  startInactiveAccountPurge(fastify)
  startUnconfirmedAccountPurge(fastify)
  startContactMessagePurge(fastify)
  startLoginChallengePurgeScheduler(fastify)
  startQuoteRequestPurgeScheduler(fastify)
  startQuoteExpiryScheduler(fastify)
  startOrderConfirmationScheduler(fastify)
  startUnpaidOrderSweep(fastify)
  startHenrriScheduler(fastify)
  startShipmentTrackingScheduler(fastify)

  return fastify
}
