# BACKLOG — Armurier e-commerce

> Source unique de vérité du roadmap, partagée entre machines via git.
> Cocher les items au fur et à mesure. Ajouter nouvelles stories en bas de chaque phase.
> Format BMAD : chaque item = user story + critères d'acceptation + état.

## Principes transverses (à respecter sur chaque story)

- [ ] **TDD strict** (depuis le 2026-10-07) — Vitest. Les tests sont notre ceinture de sécurité contre les régressions. Pour chaque comportement et chaque bug :
  1. écrire le test ;
  2. le voir **échouer pour la bonne raison** ;
  3. écrire le code minimal ;
  4. refactorer, suite au vert.

  Pour un bug, le test qui le reproduit précède le correctif. Un test qui ne peut pas venir d'abord (pure mise en page, site tiers inconnu) est signalé et ajouté juste après. On n'affaiblit jamais un test pour le faire passer.
- [ ] **DRY et réutilisable** : types, validation et constantes dans `packages/shared`. On cherche ce qui existe avant d'écrire, et on factorise dès la deuxième copie.
- [ ] **Lisibilité humaine**, bonnes pratiques à l'état de l'art :
  - **pas de ternaire imbriqué** (`if` avec retour anticipé, `switch` ou table de correspondance) ;
  - **pas de variable d'une lettre**, paramètres de fonctions fléchées compris (`(row) =>`, pas `(r) =>`) ; seuls les indices de boucle `i` / `j` sont tolérés ;
  - fonctions courtes avec une seule responsabilité, noms qui disent l'intention, commentaires qui expliquent le **pourquoi** ;
  - on relit chaque diff avec ces règles avant de commiter : Biome ne vérifie pas tout.
- [ ] Biome clean (`pnpm lint && pnpm format:check`)
- [ ] Security by design : inputs validés (Zod), RBAC, audit log, secrets en env
- [ ] Doc mise à jour si décision non-triviale (`docs/`)
- [ ] BACKLOG mis à jour (item coché + nouvelles découvertes ajoutées)

---

## PHASE 0 — Scaffold & Infra (en cours)

- [x] Monorepo pnpm workspace (apps/api, apps/web, packages/shared)
- [x] Schema Drizzle copié + migré vers API moderne (0.45 : `(t) => [...]`, `foreignColumns`, chained `.onDelete()`, `sql\`\`` pour partial index)
- [x] Fastify entry point + env Zod validé + helmet + rate-limit
- [x] Nuxt 4 + PrimeVue Aura config
- [x] Shared package (constants, types, validation Zod) + tests
- [x] Docker compose dev (postgres 17-alpine, port hôte 5435)
- [x] `pnpm install` réussi (754 packages, toutes versions ≥90j)
- [x] Biome 2.4.4 configuré + scripts (`lint`, `format`, `check`, `verify`)
- [x] Vitest configuré (api + web + shared) + 1 test smoke par package (8 tests passants)
- [x] Postgres dev up + migrations appliquées + seeds OK (catégories légales + produits)
- [x] `GET /health` répond 200 en local (port 8081)
- [x] Page Nuxt minimale charge avec composant PrimeVue (validé en browser par Franck)
- [x] README racine avec quick start
- [x] Decision log initial dans `docs/ADR/0001-stack-and-drizzle-migration.md`
- [x] Init git repo + commit initial
- [x] `docs/schema.ts` supprimé (canonical = `apps/api/src/db/schema.ts`)
- [x] `docs/seeds_and_workflows.ts` marqué `@ts-nocheck` (référence pour portage workflows)
- [x] CI — sur Forgejo Actions et non GitHub (`.forgejo/workflows/ci.yml`)

## PHASE 1 — Auth (security-first)

**Story 1.1** — Inscription customer ✅

- [x] Critères : email unique (lowercase normalisé), password ≥12 chars, argon2id hash (OWASP 2024 params), RGPD consent stocké (`rgpd_consent_at` + `rgpd_consent_version`)
- [x] Tests : succès (201), email dupliqué (409), password faible (400), payload invalide (400), consent manquant (400), normalisation email
- [x] Endpoint : `POST /api/auth/register` (rate limit 5/min)
- [x] Audit log `user.registered` inséré (IP + user-agent)
- [x] Refactor : `buildApp()` factory pour tests via `fastify.inject`

**Story 1.2** — Login + JWT ✅

- [x] Critères : JWT access 1h + refresh 7d (opaque, sha256-hashé), rotation à chaque /refresh, rate limit 5/min login & 10/min refresh, multi-device (table `refresh_tokens`)
- [x] Lockout : 5 échecs → 15 min (auto-unlock), colonnes `failed_login_attempts` + `locked_until` sur `users`
- [x] 🐞 **Correctif 2026-10-03** : le compteur d'échecs **n'expirait jamais** (remis à zéro seulement par un succès ou un verrouillage) → des fautes de frappe d'il y a des semaines + 2 essais le jour même verrouillaient le compte (constaté sur l'admin de dev). Fenêtre glissante de **15 min** (`last_failed_login_at`, migration **0016**, comptage atomique en SQL) ; chaque échec et le verrouillage sont **journalisés** (`user.login_failed` / `user.login_locked`, nombre de tentatives — jamais le mot de passe tenté ; un e-mail inconnu n'est pas journalisé)
- [x] Tests : succès, mauvais password (timing-safe via DUMMY_HASH partagé), email inconnu (même 401, anti-énumération), lockout après 5 échecs (423), auto-unlock, refresh rotation + invalidation de l'ancien, refresh expiré (401), logout révoque, logout 204 même token inconnu
- [x] Endpoints : `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`
- [x] Audit logs : `user.login`, `user.token_refreshed`

**Story 1.3** — Profil ✅

- [x] Critères : `GET /api/auth/me` (RBAC via JWT authenticate preHandler), `PATCH /api/auth/me` (validation Zod stricte — firstName/lastName/phone/address only, rejects email/role changes)
- [x] Tests : GET success (200), GET sans JWT (401), GET token invalide (401), PATCH update name, PATCH update address, PATCH phone nullable, PATCH audit log, PATCH body vide (400), PATCH email interdit (400), PATCH role interdit (400), PATCH sans JWT (401), PATCH phone invalide (400)
- [x] Audit log `user.profile_updated` inséré (IP + user-agent + new values)

**Story 1.4** — Reset password (email token) ✅

- [x] Critères : token jetable (single-use) 1h TTL, SHA-256 hashé en DB (`password_reset_tokens`), rate limit forgot-password 3/15min, réponse constante anti-énumération email
- [x] Endpoints : `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`
- [x] Reset révoque tous les refresh tokens (re-login forcé sur chaque device), email via nodemailer (SMTP env)
- [x] Audit logs : `user.password_reset_requested`, `user.password_reset`
- [x] Tests (9) : forgot 200 + création token, forgot email inexistant (200 anti-énumération), forgot email invalide (400), reset succès, reset révoque refresh tokens, token expiré, token déjà utilisé, token bidon, password faible (400)

## PHASE 2 — Produits & Catégories

**Story 2.1** — Listing produits avec filtres ✅

- [x] Critères : pagination (page/limit, max 100), filtres catégorie (slug `product_categories`), prix (minPrice/maxPrice sur priceHt ; **TTC depuis le 2026-11-02**, cf. story 12.12), légale (enum A/B/C/D/none), search full-text Postgres
- [x] Endpoint public : `GET /api/products` (published-only, enveloppe `{ data, pagination }`, priceTtc calculé)
- [x] Full-text : colonne générée `products.search_vector` (tsvector `french`, name=A/description=B/longDescription=C) + index GIN, ranking via `ts_rank` + `websearch_to_tsquery` (appliqué via psql ALTER + reflété dans schema.ts)
- [x] Validation : `productFiltersSchema` (shared) — slug regex, refine maxPrice ≥ minPrice
- [x] Tests (11) : pagination, published-only, filtre catégorie/légale/prix min+max, search full-text, priceTtc, 400 (prix négatif, maxPrice<minPrice, slug invalide)
- Endpoint : `GET /api/products`

**Story 2.2** — Détail produit ✅

- [x] Endpoint public : `GET /api/products/:id` (UUID), published-only
- [x] Critères : détail enrichi vs listing — `longDescription`, `seo` (metaTitle/metaDescription/keywords), `ageMinRequired`, restrictions accessoires, objet `legalCategory` complet (name/description/requiresVerification/minAge/requiredDocTypes), `priceTtc` calculé
- [x] Validation : `productIdParamSchema` (shared) — param UUID, 400 si invalide ; 404 si inexistant ou non publié
- [x] DRY : helper `computePriceTtc` extrait dans `packages/shared` (réutilisé par listing 2.1)
- [x] Tests (7) : détail complet, priceTtc, objet légal complet, catégorie `none`, 404 non publié, 404 id inconnu, 400 id non-UUID
- Variantes produit : différées (hors périmètre, non seedées) — à traiter dans une story ultérieure

**Story 2.3** — Catégories légales (read-only public) ✅

- [x] Endpoint public : `GET /api/legal-categories` (données de référence, enveloppe `{ data }`, sans pagination — 5 lignes seedées)
- [x] Renvoie les 5 catégories A/B/C/D/none triées par ordre d'enum, avec name/description/requiresVerification/minAge/requiredDocTypes
- [x] Tests (3) : 200 + 5 catégories ordonnées, shape complète par catégorie, `none` → requiresVerification false + docs vides

## PHASE 3 — Panier & Commandes

**Story 3.1** — Panier (server-side, attaché user) ✅

- [x] Panier rattaché à l'utilisateur connecté (JWT) — pas de panier anonyme (`cart_items.user_id` notNull)
- [x] Gère les 2 types : variants produits (`cart_items`) ET tirages Gun Art (`artwork_cart_items`)
- [x] Endpoints : `GET /api/cart`, `POST /api/cart/items` (variant XOR print), `PATCH /api/cart/items/:id` (qty), `DELETE /api/cart/items/:id`, `DELETE /api/cart/artwork-items/:id`, `DELETE /api/cart`
- [x] Snapshot prix à l'ajout (`priceHtAtTime` = prix produit + delta variant ; tirage = `priceHtUnit`), TTC recalculé via `computePriceTtc`
- [x] Validation stock (qty ≤ stock variant → 400), ownership, published-only, tirage unique par user + disponibilité (409)
- [x] DRY : service `loadCart` réutilisé par la commande ; helpers `round2`/`computePriceTtc` + `updateCartItemSchema`/`uuidParamSchema` dans `shared`
- [x] Tests (15) : auth requise, panier vide, ajout+snapshot delta, incrément qty, stock dépassé, variant non publié, body invalide, update qty, update>stock, update inconnu, suppression, ajout tirage, doublon tirage (409), tirage indisponible (409), vidage

**Story 3.2** — Création commande (split paiement auto : virement armes / CB autres) ✅

- [x] `POST /api/orders` (JWT) — commande construite depuis le panier serveur (réutilise `loadCart`)
- [x] Split paiement auto (`calculateOrderPaymentSplit` dans `shared`) : virement (cat A/B/C) vs CB (cat D/none/Gun Art) → `virement_only` / `carte_only` / `mixed` — règle confirmée (isolée dans `requiresVirement()`)
- [x] Statut légal : `pending` si la commande contient un article à vérification légale, sinon `payment_pending`
- [x] Transaction atomique : insert commande (snapshot `itemsJson` + totaux + snapshot adresses) → décrément stock (garde anti-survente) → réservation tirages (`reserved` + orderId) → vidage panier ; rollback + 409 si stock/tirage indisponible
- [x] Adresse : `POST /api/orders` prend `shippingAddressId` (+ `billingAddressId?`) depuis le carnet (ownership → 404), snapshot immuable dans `orders.shipping_address`/`billing_address` (jsonb)
- [x] Audit log `order.created` (IP + user-agent)
- [x] Tests : 8 intégration (auth, body invalide, panier vide, adresse non possédée 404, virement_only + statut légal + décrément stock + snapshot adresse + panier vidé, carte_only, mixed + réservation tirage, rollback 409 stock) + 5 unitaires `shared` (requiresVirement, 3 types de split)
- Exécution paiement (RIB/IBAN, intent Stripe, lignes `payment_virement`/`payment_carte`) → Phase 6 (ordre roadmap, pas une coupe de scope)
- Cf. `docs/seeds_and_workflows.ts` → `calculateOrderPaymentSplit()`

**Story 3.x (découverte)** — Carnet d'adresses ✅

- [x] Table `addresses` (multi-adresses par user, type shipping/billing/both, `isDefault`) + colonnes snapshot `shipping_address`/`billing_address` (jsonb) sur `orders` — appliqué via `drizzle-kit push`
- [x] CRUD `GET/POST/PATCH/DELETE /api/addresses` (JWT, ownership) ; 1ère adresse ou `isDefault:true` → défaut unique
- [x] Validation `createAddressSchema`/`updateAddressSchema` (shared) ; helper HTTP `validationError` factorisé (`apps/api/src/http.ts`)
- [x] Tests (7) : auth, création + défaut auto, payload invalide, listing (défaut en tête + unicité), update, 404 inconnu, suppression

**Story 3.3** — Suivi commande customer ✅

- [x] `GET /api/orders` (JWT) — liste les commandes du user, plus récentes d'abord, enveloppe `{ data, pagination }` (`paginationSchema` partagé, max 100) ; résumé par commande (statuts légal/paiement, totaux, itemCount)
- [x] `GET /api/orders/:id` (JWT, ownership) — détail complet : items (snapshot `itemsJson`), totaux, statut légal + paiement, snapshots adresses livraison/facturation ; 404 si inconnu ou non possédé
- [x] Tests (6) : auth requise, listing paginé newest-first, pas de fuite inter-user, détail avec items + adresses, 404 inconnu, 404 commande d'un autre user

**Story 3.4** — Calcul VIP (1ère arme neuve débloque) ✅

- [x] Éligibilité : 1ère commande **payée** contenant une **arme neuve** (catégorie légale ∈ {B,C,D} ET catégorie produit hors `occasion`/`arme-ancienne`) → VIP illimité (`vipActive`, `vipStatus='premium'`, `vipEligibleSince`)
- [x] Service `recomputeVipStatus(userId)` (idempotent) — destiné à être appelé à la confirmation de paiement (Phase 6) ; testé en direct ; statuts payés = `received`/`reconciled` (`PAID_PAYMENT_STATUSES` partagé)
- [x] Remise VIP = **50% de la marge produit** (marge 30% → 15%), **hors munitions** ; appliquée par ligne dans `loadCart` (panier) et persistée sur la commande (`vipDiscountAmount`, `vipDiscountAppliedPct`, totaux nets) ; split paiement calculé sur les montants nets
- [x] Helpers `shared` : `isNewFirearmQualifying`, `calculateVipDiscount` ; statut VIP exposé sur `GET /api/auth/me`
- [x] Tests : 9 intégration (éligibilité payée/non-payée/occasion/munition, remise panier VIP, exclusion munition, non-VIP, persistance commande, `/me`) + 3 unitaires `shared`
- Cf. `calculateVipDiscount()` (réf. `docs/seeds_and_workflows.ts`)
- Activation réelle branchée à la confirmation de paiement en Phase 6 (le service est prêt)

## PHASE 4 — Workflow légal (différenciateur métier)

**Story 4.1** — Upload docs légaux (stockage objet S3-compatible) ✅

- [x] Critères : types validés (CNI, permis, etc.), antivirus scan async, chiffrement at-rest
- [x] Upload multipart `POST /api/legal-documents` (`@fastify/multipart`), JWT user-scoped ; validation type MIME (pdf/jpeg/png) + taille (≤ 10 Mo)
- [x] Abstraction stockage **provider-agnostique** `StorageService` (`put`/`getUrl`/`delete`) dans `apps/api/src/storage/` — impl S3-compatible (`@aws-sdk/client-s3`, marche AWS/Scaleway/MinIO via `endpoint`+`forcePathStyle`) + impl InMemory (tests/CI) ; pilotée par `STORAGE_DRIVER`
- [x] Chiffrement at-rest via SSE-S3 (AES256) ; lecture par URL présignée courte (`@aws-sdk/s3-request-presigner`) sur `GET /:id`
- [x] Antivirus = `scan_status` (pending/clean/infected) + hook async stubbé (`scanDocument` marque `clean` en dev ; ClamAV plus tard) ; upload → `pending`
- [x] `GET /api/legal-documents` (liste user), `GET /:id` (+ downloadUrl présignée, ownership), `DELETE /:id` (objet + ligne)
- [x] shared : `LEGAL_DOC_TYPES`, `ALLOWED_LEGAL_DOC_MIME_TYPES`, `MAX_LEGAL_DOC_SIZE_BYTES`, `legalDocumentMetaSchema` ; 13 tests d'intégration (multipart via `form-data`)

**Story 4.2** — Espace admin validation 48h SLA ✅

- [x] Critères : queue priorisée, motifs rejet standardisés (cf. `CLARIFICATIONS`), notification email
- [x] Guard `requireRole("admin")` (JWT `role`) ; routes `/api/admin/legal-documents`
- [x] `GET /` queue triée par `verification_deadline` croissante (NULLS LAST), flag `overdue`, filtre `?status=` (défaut `pending`, `all` possible), pagination, identité uploader jointe
- [x] `GET /:id` détail + URL présignée ; `POST /:id/approve` (exige scan antivirus `clean`) ; `POST /:id/reject` (motif standardisé + note, obligatoire si `other`) — 409 si déjà tranché (guard anti-concurrence dans le WHERE)
- [x] SLA : `verification_deadline = upload + 48h` (`LEGAL_DOC_REVIEW_SLA_HOURS`) ; colonne `rejection_reason` ajoutée
- [x] Motifs standardisés (réponse C1) : `document_expired`, `document_illegible`, `wrong_document_type`, `information_mismatch`, `document_incomplete`, `underage`, `suspected_fraud`, `other`
- [x] Audit trail (`audit_logs`) + emails `sendLegalDocApprovedEmail`/`sendLegalDocRejectedEmail` (best-effort) ; 18 tests d'intégration

**Story 4.3** — État légal commande visible customer ✅

- [x] `GET /api/orders/:id/legal` (JWT, ownership) — checklist actionnable : statut global + par doc requis `{ docType, status: missing|pending_scan|infected|pending_review|approved|rejected, rejectionReason?, documentId? }`
- [x] Docs requis dérivés des catégories légales de l'order (`itemsJson` × `legal_categories.required_doc_types`, union multi-catégories)
- [x] Service `recomputeOrderLegalStatus(userId)` (`apps/api/src/orders/legal-status.ts`) : les décisions admin font avancer les commandes — hooks sur upload, delete, résultat scan, approve/reject ; lecture self-healing sur `GET /:id/legal`
- [x] Transitions : pending → docs_verifying (dossier complet) → docs_verified (tout approuvé, `legalVerifiedAt/By`) / docs_rejected (motif copié sur l'order) ; `docs_verified` ne régresse jamais ; réupload après rejet → docs_verifying (réponse D1 : réupload autorisé)
- [x] shared : `ORDER_REQUIRED_DOC_STATUS` ; 14 tests d'intégration ; vitest API passe en `fileParallelism: false` (queue admin globale = état partagé entre fichiers)

**Story 4.4** — Alerte SLA dépassé (cron) ✅

- [x] Cœur testable `runLegalDocSlaBreachCheck(now)` (`apps/api/src/legal-documents/sla.ts`) : détecte les docs `pending` dont `verification_deadline < now` jamais encore alertés
- [x] Anti-spam idempotent : colonne `sla_breach_notified_at` + index partiel `idx_legal_docs_sla_breach` (pending & non alertés) ; un breach n'est notifié qu'une fois
- [x] Alerte = email **digest** aux admins (`role = 'admin'`) `sendLegalDocSlaBreachEmail` ; envoi **avant** le marquage (un échec de livraison réessaie au run suivant au lieu d'avaler l'alerte) ; pas d'admin → rien marqué (retry)
- [x] Audit trail : entrée `audit_logs` par breach (`action = 'legal_doc_sla_breached'`, acteur `system`/userId null, `newValue = { deadline, hoursOverdue }`) ; marquage + audit dans une transaction
- [x] Câblage : scheduler in-process `startLegalDocSlaScheduler` (`SLA_CHECK_INTERVAL_MINUTES`, défaut 60 ; 0 ou test = no-op ; `clearInterval` sur `onClose`) + CLI `sla-cli.ts` / script `sla:check` pour cron externe (Docker, Phase 8)
- [x] 7 tests d'intégration (breach détecté/marqué/audité/emailé, idempotence, deadline future ignorée, docs non-pending ignorés, sans-deadline ignorés, digest multi-docs/multi-admins, branche sans admin)

## PHASE 5 — Gun Art (tirage limité ≤25)

**Story 5.1** — Pricing dynamique par rareté (`calculateArtworkPrice`) ✅

- [x] Fonction pure `calculateArtworkPrice(basePriceHt, priceIncrementHt, editionLimit, printNumber, format)` dans `packages/shared/src/artwork.ts` : `base * format.priceFactor + increment * (editionLimit - printNumber)`, arrondi `round2` (cf. formule `docs/seeds_and_workflows.ts`)
- [x] Rareté = bonus décroissant : tirage 1/25 le plus cher, 25/25 = base seule ; le format ne scale que la base, jamais le bonus
- [x] Garde-fous (`RangeError`) : `printNumber` entier ∈ [1, editionLimit], `editionLimit ≥ 1`, `priceFactor > 0`, prix ≥ 0 (aligné sur `chk_print_number` en base)
- [x] `ArtworkFormat` (type partagé) + `calculateArtworkPriceBreakdown(...)` → `{ priceHt, priceTtc }` via `computePriceTtc`
- [x] 11 tests unitaires (exemples de référence 5/25, 25/25, 1/25, monotonie rareté, scaling format, arrondi, édition 1/1, bornes invalides)
- Building block branché en 5.2 (réservation atomique d'un tirage) / 5.3 (page collection), comme `calculateVipDiscount` l'a été en Phase 6
**Story 5.2** — Réservation atomique d'un numéro de tirage (transaction) ✅

- [x] Module `apps/api/src/artworks/reservation.ts` : `reservePrintForCart` (available→in_cart), `releasePrintFromCart` (in_cart→available), `reservePrintForOrder` (in_cart→reserved + orderId) — chacun en **compare-and-set** (garde de statut dans le WHERE), exécutable sur `db` ou une transaction (`DbExecutor`)
- [x] Correctif race : l'ajout panier réserve désormais le tirage **au moment de l'ajout** (avant, le statut restait `available` → 2 clients pouvaient détenir le même numéro et le 2ᵉ ne le découvrait qu'au checkout). Claim + insert ligne panier dans **une transaction** (rollback = pas de hold orphelin)
- [x] Libération : retrait d'une ligne (`DELETE /api/cart/artwork-items/:id`) et vidage (`DELETE /api/cart`) repassent le(s) tirage(s) `in_cart→available`, en transaction
- [x] Checkout (`POST /api/orders`) promeut le tirage `in_cart→reserved` via `reservePrintForOrder` (au lieu de `available→reserved`), garde anti-concurrence conservée
- [x] Tests : 5 nouveaux (`reservation.test.ts` : helpers compare-and-set, **2 acheteurs concurrents → un seul gagne**, blocage tant que non libéré) + cart.test enrichi (in_cart à l'ajout, libération au retrait/vidage) ; orders.test inchangé (statut `reserved` après commande)
**Story 5.3** — Page collection Gun Art (front) ✅

- [x] API publique lecture : `GET /api/artworks` (œuvres publiées, `availableCount`/`soldCount`/`priceFrom` HT+TTC agrégés) + `GET /api/artworks/:slug` (œuvre + tirages + formats), module `apps/api/src/artworks/public.ts` ; 4 tests d'intégration
- [x] Seed Gun Art : 6 œuvres + tirages (prix par rareté via `calculateArtworkPrice`, quelques exemplaires `sold`), images placeholder **Lorem Picsum** déterministes (`featuredImageUrl`, modifiable depuis le back) ; nettoyage du code mort dupliqué dans `seeds.ts` (DRY)
- [x] Front Nuxt 4 + PrimeVue : identité visuelle « galerie » sombre (laiton + serif Cormorant), **mobile-first** ; layout (header sticky + burger, footer), page d'accueil (hero), **page collection** (grille responsive 1→2→3 col), page détail (image + tirages dispo + prix)
- [x] SEO : SSR, `useSeoMeta` (title/description/OG) par page, canonical, **JSON-LD** (Organization, ItemList, VisualArtwork, BreadcrumbList), `lang=fr`, `robots.txt`, 404 réel sur slug inconnu
- [x] Perf/Lighthouse : images `width/height` + `aspect-ratio` (zéro CLS), `loading`/`fetchpriority` (LCP), `decoding=async`, polices `display=swap` + preconnect, `prefers-reduced-motion`, focus-visible
- [x] `format.ts` (helpers purs : `formatEuros`, `artworkImage`/fallback Picsum, `availabilityLabel`) + 5 tests unitaires ; override Biome pour les SFC `.vue` (faux positifs unused var/import, le lint script reste actif)
- Note : panier/checkout côté front = stories ultérieures (auth UI requise) ; le CTA « Acquérir » mène à la collection pour l'instant

## PHASE 6 — Paiements

**Story 6.1** — Intégration Stripe (CB) — webhooks signés ✅

- [x] Dépendance `stripe@20.4.1` (quarantaine 90j respectée), wrapper mince `apps/api/src/payments/stripe.ts` (`createPaymentIntent` / `retrievePaymentIntent` / `constructWebhookEvent`) — tout l'I/O réseau isolé derrière 3 fonctions → mockable, zéro clé en test
- [x] Env `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET` (validés `env.ts`, documentés `.env.example`, valeurs factices dans `vitest.config.ts`)
- [x] Persistance du bucket carte **à la création de commande** : ligne `payment_carte` (montant = `split.carte.amountTtc`) insérée dans la transaction (l'`itemsJson` immuable ne stocke pas la TVA par ligne → le montant carte est figé ici, pas recalculé)
- [x] `POST /api/payments/stripe/intent` (JWT, ownership 404) : crée/réutilise un PaymentIntent pour le montant carte, renvoie `clientSecret` ; **idempotent** (réutilise un intent encore en attente au lieu d'en empiler) ; 400 si commande virement-only, 409 si déjà payé
- [x] `POST /api/webhooks/stripe` (no-auth, **raw body** + vérif signature) : parser `application/json` en Buffer encapsulé au plugin ; `payment_intent.succeeded/payment_failed/canceled` → transition `payment_carte` ; signature KO/absente → 400
- [x] `recomputeOrderPaymentStatus` : la commande passe `received` **seulement quand tous les buckets dus sont réglés** (carte 6.1 + virement 6.2) → forward-compatible ; le flip déclenche `recomputeVipStatus` + `recomputeOrderLegalStatus`
- [x] 13 tests (`payments.test.ts`, Stripe mocké) : création→`payment_carte`, init (création/réutilisation/404/400/409/401), webhook (succeeded carte_only→received, mixed reste pending, failed, intent inconnu no-op, signature KO/absente)
- Note : UI de paiement (Stripe Elements) = **Phase 10** (tunnel d'achat, dépend de l'auth front) ; 6.1 = backend complet, consommable tel quel

**Story 6.2** — Virement : génération RIB + référence unique ✅

- [x] Helper pur `virementReferenceFromBytes` (`packages/shared/src/orders.ts`) : référence `SCS-XXXX-XXXX` en base32 **Crockford** (sans I/L/O/U → robuste à la saisie manuelle / dictée), entropie injectée par l'appelant (testable), unicité déléguée à la DB ; 4 tests unitaires
- [x] RIB de réception SCS en **variables d'env** (`VIREMENT_IBAN`/`BIC`/`BANK_NAME`/`ACCOUNT_HOLDER`, validées `env.ts`, documentées `.env.example`, valeurs factices dans `vitest.config.ts`) — cohérent avec le pattern `STRIPE_*`
- [x] Schéma : colonne `bic_recipient` ajoutée à `payment_virements` + **contrainte UNIQUE** sur `payment_reference` (appliquées en base via `ALTER TABLE`)
- [x] Persistance du bucket virement **à la création de commande** (en miroir de `payment_carte` 6.1) : ligne `payment_virement` insérée dans la transaction quand `split.virement.amountTtc > 0` ; RIB **figé** sur la ligne (un changement d'env ne réécrit pas les instructions déjà émises) ; référence unique allouée avec retry anti-collision (5 tentatives)
- [x] `GET /api/payments/virement/:id` (JWT, ownership 404) : renvoie les instructions RIB (référence, montant attendu, IBAN/BIC/banque/titulaire, statut) ; 400 si commande carte-only (`NoBankTransfer`), 401 sans token
- [x] `recomputeOrderPaymentStatus` (déjà forward-compatible depuis 6.1) consomme désormais un vrai bucket virement ; le passage `received` attend toujours **tous** les buckets dus
- [x] 8 tests d'intégration ajoutés (`payments.test.ts`) : création virement-only/mixte (réf unique + RIB snapshoté), distinction des réf entre commandes, lecture RIB, 404 cross-user/inconnu, 400 carte-only, 400 uuid malformé, 401 ; suite API complète au vert (189 tests)
- Note : la **réconciliation** (statut → `reconciled`, settle du bucket virement, claim client) = Story 6.3 ; 6.2 = génération + lecture des instructions

**Story 6.3** — Rapprochement bancaire admin (import CSV ou API banque) ✅

- [x] Helpers purs (`packages/shared/src/orders.ts`, 9 tests unitaires) : `extractTransferReference` (repère `SCS-XXXX-XXXX` dans un libellé bancaire libre, normalise en majuscules, ignore I/L/O/U hors alphabet), `parseBankAmount` (FR `1 234,56` / EN `1,234.56` / signe / symbole devise), `parseBankStatementCsv` (délimiteur `;`/`,` auto, en-têtes accent/espace-insensibles, champs entre guillemets, colonnes `label`+`amount` requises → throw sinon), `amountsMatchToCent` (comparaison au centime, anti-drift flottant)
- [x] Schémas zod (`claimVirementSchema`, `virementQueueQuerySchema`, `reconcileVirementSchema`, `importBankStatementSchema`) + `VIREMENT_RECONCILE_STATUSES`
- [x] Claim client : `POST /api/payments/virement/:id/claim` (JWT, ownership 404) — déclaration « j'ai fait le virement » → bucket `awaiting_transfer`→`transfer_claimed`, stocke `client_reported_*` (advisory ; le relevé bancaire reste la source de vérité) ; 409 si déjà réconcilié, 400 carte-only
- [x] Cœur réutilisable `reconcileVirementBucket` : settle le bucket (`amount_received_ttc`, `received_at`, `received_from_iban`, `reconciled_at/by`, notes) → statut `reconciled`, garde de statut **répétée dans le WHERE** (anti double-settle concurrent), puis `recomputeOrderPaymentStatus` → la commande bascule `received` quand tous les buckets dus sont réglés ; renvoie `amountMatched` (le settle a lieu quoi qu'il arrive, l'admin assume la décision)
- [x] Admin (`requireRole("admin")`, monté `/api/admin/payments`) : `GET /virements` (file d'attente filtrable par statut + pagination, jointe au client), `GET /virements/:id` (détail), `POST /virements/:id/reconcile` (settle manuel), `POST /import` (CSV → auto-réconciliation)
- [x] Import CSV **conservateur** : n'auto-settle qu'au triple match (référence connue + bucket en attente + montant au centime) ; tout le reste classé pour revue manuelle sans toucher l'état (`unknown_reference`/`no_reference`/`not_a_credit`/`amount_mismatch`) ; **idempotent** (un relevé ré-importé ne re-settle rien — la réf n'est plus dans l'ensemble « en attente »)
- [x] Audit log sur claim + reconcile (oldValue/newValue, `userId` = client ou admin)
- [x] 21 tests d'intégration ajoutés (`payments.test.ts`) : claim (succès/vide/404 cross-user/409 réconcilié/400 carte-only/401), garde de rôle admin (403 client/401 anonyme), file/détail (200/404), reconcile manuel (settle+commande `received`/mismatch flaggé/409/404/400 montant), import CSV (auto-réconciliation/mismatch/classification mixte/idempotence/400 illisible) — suite API complète au vert (**210 tests**), shared (**51 tests**)
- Note : pas de connecteur API banque temps réel (DSP2/Bridge) en 6.3 — l'import CSV couvre le besoin opérationnel ; l'UI d'admin du rapprochement = Phase 7 (dashboard admin)

**Story 6.4** — Remboursement (full + partiel) ✅

- [x] Schéma : table `refunds` (une ligne par action de remboursement, canal `carte`/`virement`, montant, statut, `stripe_refund_id`, `initiated_by`, audit) + enums `refund_channel`/`refund_status` + valeurs `partially_refunded`/`refunded` ajoutées à `payment_status` (appliqués en base via psql `ALTER TYPE`/`CREATE`)
- [x] `PAID_PAYMENT_STATUSES` inclut désormais `partially_refunded` (achat toujours abouti, biens conservés) ; `refunded` n'en fait pas partie → sort des commandes payées
- [x] Wrapper Stripe : `createRefund` (refund total/partiel sur PaymentIntent, montant en centimes)
- [x] Cœur `createOrderRefund` (par canal) : garde « commande payée » (400 sinon), montant **plafonné** au remboursable restant par canal (pending + succeeded décomptés → 400 dépassement, 409 si canal déjà soldé) ; **carte** via Stripe (peut être `pending` → finalisé par webhook) ; **virement** = remboursement manuel enregistré `succeeded` (le virement retour est hors-ligne, l'admin l'atteste, zéro appel Stripe)
- [x] Cascade `applyRefundEffects` : remboursement **total** (cumul succeeded ≥ total commande) → commande `refunded` **en une seule transition** (compare-and-set) qui **restocke les variantes**, **libère les tirages Gun Art réservés** (`reserved`→`available`, `orderId` null) et **recalcule le VIP** ; **partiel** → `partially_refunded`. Idempotent : un webhook rejoué ne restocke jamais deux fois
- [x] `recomputeVipStatus` rendu **bidirectionnel** (révocable) : accorde ou **révoque** le VIP selon l'existence d'une commande payée qualifiante ; un remboursement total qui était la seule commande qualifiante retire le VIP, un remboursement partiel le conserve ; état déjà correct laissé tel quel (`vipEligibleSince` préservé)
- [x] Webhook Stripe étendu : `refund.updated` / `refund.created` → `settleStripeRefund` (match par `stripe_refund_id`, idempotent, déclenche la cascade quand le refund passe `succeeded`). *2026-10-10 : `charge.refunded` retiré (l'API Stripe n'inclut plus `refunds` dans la charge, branche morte) ; carte (last4/marque) lue via `latest_charge` (l'ancien `intent.charges` n'existe plus depuis 2022, les champs restaient vides). Événements à abonner sur l'endpoint Stripe : `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`, `refund.created`, `refund.updated`.*
- [x] Routes admin (`requireRole("admin")`) : `POST /api/admin/payments/orders/:orderId/refunds` (201), `GET .../refunds` (historique)
- [x] Audit log sur chaque remboursement (`entityType: refund`, `userId` = admin)
- [x] 32 tests d'intégration ajoutés (`payments.test.ts`) : carte partiel/total (montant Stripe en centimes, statut commande), restauration stock (commande réelle), libération tirage, webhook async + idempotence, virement total→révocation VIP / partiel→VIP conservé, plafonds (montant > remboursable, cumul, canal non payé, commande non payée), 404, gardes rôle 403/401, historique — suite API complète au vert (**224 tests**), shared (**51 tests**)
- Note : remboursement déclenché côté admin (UI = Phase 7) ; pas de génération d'avoir comptable Henrri ici (Phase facturation)

**Phase 6 — COMPLÈTE** (6.1 CB Stripe, 6.2 virement RIB, 6.3 rapprochement, 6.4 remboursement)

## PHASE 7 — Admin & Observabilité

**Story 7.1** — Dashboard admin (commandes, validations docs) ✅

- [x] API admin commandes (`apps/api/src/orders/admin.ts`, `requireRole("admin")`, monté `/api/admin/orders`) : `GET /` (liste tous clients, filtres `paymentStatus`/`legalStatus`/`search` email + pagination, jointe au client), `GET /:id` (détail complet + buckets carte/virement + remboursements), `GET /summary` (compteurs dashboard — déclaré avant `/:id` pour ne pas être capté comme un id). 12 tests d'intégration (auth 403/401, liste, filtres, recherche, 400 statut hors-bornes, détail+refunds, 404/400, summary)
- [x] Constantes exactes `ORDER_PAYMENT_STATUSES`/`ORDER_LEGAL_STATUSES` (shared) alignées sur les enums DB (les anciennes `ORDER_LEGAL_STATUS`/`PAYMENT_STATUS` de `constants.ts` étaient périmées — laissées intactes, non autoritatives) + `adminOrderQuerySchema`
- [x] **Front admin** (Nuxt 4 — première brique authentifiée). Fondation auth : `useAuth` (token + user en cookies SSR-safe, login via `/api/auth/login`), `useApi` (`$fetch` avec bearer + bascule login sur 401), middleware `admin` (garde rôle → redirect), page `/admin/login` autonome
- [x] Shell admin (`layouts/admin.vue` : sidebar responsive + topbar + déconnexion) + dashboard `/admin` (cartes d'indicateurs depuis `/summary`, deep-links filtrés)
- [x] `/admin/orders` (tableau filtrable + pagination, filtres miroir dans l'URL) + `/admin/orders/[id]` (articles, totaux, client/adresse, buckets paiement, remboursements)
- [x] `/admin/legal-docs` (file de validation, onglets de statut, drawer détail avec URL de téléchargement présignée, **approuver/rejeter** avec motif normalisé + note — consomme l'API admin 4.2 existante)
- [x] Composant `AdminStatusTag` + utils `status.ts` (libellés FR + sévérité couleur) + `format.ts` étendu (`formatDate`/`formatDateTime`, +2 tests)
- [x] Seed admin **idempotent** (`ADMIN_SEED_EMAIL`/`ADMIN_SEED_PASSWORD`, défauts dev documentés `.env.example`) → backoffice utilisable dès le seed
- [x] Smoke test réel : login admin → 3 endpoints admin 200 / 401 sans token ; front `/admin/login` rendu 200, gardes `/admin` & `/admin/orders` → 302 vers login. Suite complète au vert (**236 API, 51 shared, 8 web**), typecheck (shared/api/web) + Biome OK
- Note : réconciliation virement / remboursements pilotables depuis l'UI = itération suivante (les API existent déjà, 6.3/6.4) ; le détail commande les affiche en lecture seule

**Story 7.2** — Logs structurés + alerting (Pino + Loki ?) ✅

- [x] Logger Pino durci (`apps/api/src/logging/logger.ts`) : `buildLoggerOptions(env)` — JSON structuré en prod (prêt pour un agrégateur type Loki/Phase 8), `pino-pretty` en dev, `silent` en test ; niveau résolu par env + override `LOG_LEVEL` ; **redaction** des chemins sensibles (`authorization`/`cookie`/`stripe-signature`/`set-cookie` + `*.password`/`*.token`/`*.accessToken`…) ; chaque ligne taguée `service`/`env`
- [x] Corrélation : `genReqId` honore un `x-request-id` entrant (tracé proxy/front propagé) sinon UUID, longueur plafonnée (anti-abus) — propagé sur `incoming request` → `request completed`
- [x] Alerting throttlé (`logging/alerting.ts`) : `createAlerter` pur/injectable — au plus **une alerte par signature d'erreur** par fenêtre de cooldown (`ERROR_ALERT_COOLDOWN_MINUTES`, défaut 15), best-effort (jamais d'exception dans la requête), purge anti-croissance de la map
- [x] Error handler centralisé (`logging/error-handler.ts`) : les 4xx repassent tels quels ; les **5xx** sont loggés (reqId/route/stack) + déclenchent l'alerte throttlée ; corps **générique en prod** (zéro fuite de stack/SQL/chemin), détaillé en dev
- [x] Email d'alerte admin (`sendErrorAlertEmail`) ; câblage (`logging/index.ts` `setupErrorAlerting`) : alertes **off hors prod** sauf `ERROR_ALERTS_ENABLED=true` (dev/test ne touchent jamais SMTP), lookup admins **paresseux** (un admin créé après le boot reçoit les alertes sans redémarrage)
- [x] 16 tests (8 logger : niveaux/redaction/base/transport/reqId ; 4 alerting : dispatch/throttle/signatures distinctes/échec avalé ; 4 error handler : 500 shaped+alerte, message dev vs prod générique, 4xx passthrough sans alerte) ; **fix d'isolation** : `sla.test` possède désormais l'ensemble global des admins (le check SLA notifie *tous* les admins → un admin seedé faussait le compte)
- [x] Smoke réel (boot prod) : logs JSON `service`/`env`, `reqId` repris de `x-request-id` et propagé incoming→completed, `responseTime`/`statusCode`. Suite complète au vert (**252 API, 51 shared, 8 web**), typecheck + Biome OK
- Note : expédition vers un agrégateur (Loki/Grafana) = Phase 8 (infra) ; ici tout est prêt côté applicatif (JSON sur stdout)

**Story 7.3** — Métriques business (CA, conversion, SLA légal) ✅

- [x] Service métriques (`apps/api/src/metrics/service.ts`) : `computeMetrics({from,to,commissionRatePct})` — tout en agrégats SQL (sum/count/group-by/filter), zéro ligne tirée en JS, sur les commandes placées dans `[from, to)`
- [x] **CA net** = brut TTC des commandes payées (`received`/`reconciled`/`partially_refunded`) − remboursements `succeeded` sur ces commandes ; **commission** = `COMMISSION_RATE_PCT` % du net (défaut 5%, env, documenté `.env.example`) — **reporting transparent** de la part partenaire
- [x] **Entonnoir + conversion** (total/payées/en attente/remboursées/échouées, `conversionPct`) ; **SLA légal** (docs décidés dans la période : `withinSlaPct` `verifiedAt ≤ deadline`, `avgReviewHours`, + `pendingOverdue` point-in-time) ; **timeseries** CA brut quotidien (ordonné)
- [x] `GET /api/admin/metrics?from=&to=` (`requireRole("admin")`, fenêtre 30j par défaut, `to` inclusif fin-de-journée) + `adminMetricsQuerySchema` (shared, `from ≤ to`)
- [x] Front `/admin/metrics` : cartes KPI (CA net, commission 5%, conversion, SLA 48h), sélecteur 7/30/90j, **mini-graphe CA/jour en CSS inline** (zéro dépendance de charting — respecte la quarantaine deps), entonnoir détaillé ; lien dans la nav admin
- [x] 7 tests d'intégration sur **période historique (mars 2025)** → isolation déterministe malgré la base partagée (les données `now`-datées des autres suites tombent hors fenêtre) : revenu net+commission, entonnoir+conversion, SLA, timeseries exacte, défaut 30j, 400 période inversée, gardes 403/401
- [x] Smoke réel : endpoint sur serveur live → `netTtc 240 / commission 12 (=5%) / conversion 100% / timeseries`; page guardée (302). Suite complète au vert (**259 API, 51 shared, 8 web**), typecheck + Biome OK
- Reco suivi : **base de test séparée** — tests et dev partagent un Postgres ; `sla.test` doit posséder l'ensemble global des admins (le check notifie *tous* les admins), ce qui supprime l'admin démo seedé à chaque run (re-seed idempotent nécessaire). Une DB de test dédiée éliminerait ce couplage (à cadrer Phase 8 infra)

**Story 7.4** — Backoffice : actions paiement (réconciliation + remboursement) ✅

- [x] **Remboursement depuis le détail commande** (`/admin/orders/[id]`) : calcul du **remboursable par canal** (montant payé − remboursements `pending`/`succeeded` déjà enregistrés ; le backend applique le même plafond), bouton « Rembourser » → modal (canal limité aux canaux payés, montant ≤ remboursable, motif) → `POST /api/admin/payments/orders/:id/refunds` → refresh. Types paiement affinés (`PaymentCarte`/`PaymentVirement` au lieu de `Record<string,unknown>`)
- [x] **Page file de réconciliation virements** (`/admin/payments/virements`, miroir de la file docs) : onglets de statut (En attente / Déclarés / Rapprochés / Tous), tableau (référence, client + date déclarée, attendu/reçu, statut), pagination ; drawer détail montrant les **infos déclarées par le client** (IBAN/date/montant/note) + formulaire **Marquer reçu & rapprocher** (montant reçu pré-rempli à l'attendu, IBAN émetteur, note) → `POST .../virements/:id/reconcile` ; lecture seule si déjà rapproché
- [x] **Import CSV** intégré (panneau dépliable) : textarea → `POST /api/admin/payments/import` → rapport inline (rapprochées / à revoir + libellé d'`outcome` par ligne) ; lien « Virements » ajouté à la nav admin
- [x] Front-only (les API 6.3/6.4 existaient) ; smoke réel sur serveur live : **réconciliation → virement `reconciled` + commande `received`** (cascade), **remboursement virement → `partially_refunded`** ; pages guardées (302). Suite complète au vert (**259 API, 51 shared, 8 web**), typecheck (shared/api/web) + Biome OK
- Correctif IDE : `import process from "node:process"` dans `vitest.config.ts` (fichier hors `include` tsconfig → le global `process` n'était pas typé pour l'éditeur)

**PHASE 7 — COMPLÈTE** (7.1 dashboard admin, 7.2 logs+alerting, 7.3 métriques+commission, 7.4 actions paiement UI)

**Story 7.5a** — Backoffice catalogue : le CRUD complet ✅ _(scindée de la 7.5 le 2026-09-10)_

> Constat de Franck : « sinon comment tu veux qu'ils les mettent ? ils vont pas faire des requêtes SQL ». Tout le contenu livré depuis la 11.1 — tags, armes de collection, œuvres, séries, thèmes, artistes — ne se saisissait que **par le seed**. La 7.5 d'origine ne parlait que du **pipeline d'images** ; elle est scindée : **7.5a** = les écrans de saisie (celle-ci), **7.5b** = les médias.
>
> ⚠️ Périmètre **tout le catalogue d'un coup**, choisi par Franck contre ma recommandation de commencer par Gun Art seul. Livré en entier.

- [x] **Schémas partagés** (`packages/shared/src/validation.ts`) : artiste, thème, série, œuvre (avec ses formats), tag, produit (avec ses variantes). Une seule porte d'entrée, tenue par l'API et reflétée par les formulaires
- [x] ⚠️ **Piège zod 4 attrapé au démarrage** : `.omit()` sur un schéma **affiné** passe le typecheck et **explose à l'exécution**. Les objets de base restent donc nus, les `.refine()` vivent sur les schémas dérivés
- [x] **API Gun Art éditorial** (`/api/admin/gun-art/{artists,themes,series}`) : CRUD complet, slug en conflit renvoyé en **409** plutôt qu'une 500 Postgres, référence pendante **nommée** (« Unknown theme: … ») plutôt qu'une erreur de clé étrangère. Chaque liste affiche **ce qui pointe vers l'entité** : les FK sont en `set null`, donc supprimer un thème vide une étiquette au lieu de détruire une série — encore faut-il le voir avant de cliquer
- [x] **API œuvres** (`/api/admin/artworks`) : création de l'**œuvre, de son produit support et de toute l'édition numérotée** en une transaction — sans produit, une œuvre ne pourrait jamais être achetée. **Le garde-fou de prix de la 11.7 trouve enfin son point d'application** : il est vérifié à la création *et* au patch, et **sur la grille d'après le patch**, pas sur les champs que le patch transporte — changer le seul incrément suffit à casser une grille dont les facteurs n'ont pas bougé. Le refus transporte les **deux remèdes chiffrés**
- [x] **Re-tarification honnête** : un tirage vendu ou réservé **garde son prix**, c'est ce qui a été promis à l'acheteur ; seuls les tirages encore en rayon suivent un changement de prix ou de format. Suppression **refusée** dès qu'un tirage est au panier, réservé ou vendu, avec l'alternative dans le message (« dépubliez-la »)
- [x] ⚠️ **Tension de modèle documentée, pas masquée** : `artwork_prints.format_id` fige un format à la création alors que la règle client (11.7) veut les 25 numéros **partagés entre formats**, l'acheteur choisissant sa taille. En attendant l'arbitrage, l'édition est numérotée dans le **format d'entrée** — ce que le seed faisait déjà — et l'admin peut **re-formater un tirage encore disponible**, ce qui le re-tarife
- [x] **API produits** (`/api/admin/products`) : CRUD avec **variantes réconciliées, pas écrasées** (l'id d'une variante voyage dans les paniers et les lignes de commande) ; retirer une variante présente sur une commande est **refusé** avec « mettez son stock à zéro ». `requiresLegalVerification` est **déduit** de la catégorie légale, jamais saisi. Les produits qui portent une œuvre ou une arme de collection sont **exclus** du formulaire générique : ils ont leurs propres écrans, qui savent ce qu'est une édition ou une provenance
- [x] **API tags** (`/api/admin/tags`) — l'écran laissé ouvert par la 11.1. La **facette n'est pas modifiable** : elle pilote le sens du filtrage (OU dans une facette, ET entre facettes), la changer réécrirait silencieusement tous les filtres enregistrés
- [x] ⚠️ **Piège Drizzle attrapé au smoke** : dans un fragment `sql` brut, Drizzle ne **qualifie** les colonnes que si la requête externe a une **jointure**. Sur une requête mono-table, la colonne externe sort nue et Postgres la rattache à la table de la sous-requête — **compteurs à zéro sans une erreur**. Tous les compteurs passent désormais par une jointure + `count(distinct)`. *(Vérifié : le code de la 11.6 déjà mergé est correct, ses requêtes ont des jointures.)*
- [x] **Écrans** : `/admin/produits`, `/admin/armes-anciennes`, `/admin/gun-art/oeuvres` (liste + formulaire chacun), et un composant générique `AdminEntityManager` pour artistes, thèmes, séries et tags — quatre entités « une poignée de lignes, une dizaine de champs » qui auraient sinon été quatre fois le même code. Navigation admin complétée
- [x] **Le garde-fou de prix est aussi rendu en direct** dans le formulaire d'œuvre, via **la même fonction partagée** que le serveur : ce n'est pas un remplacement du contrôle serveur, c'est la différence entre le savoir maintenant et le découvrir après un refus
- [x] ⚠️ **Défaut vu au rendu, pas au code** : `[...DEFAULT_FORMATS]` copie le tableau mais **partage les objets** — éditer les formats d'une nouvelle œuvre réécrivait le gabarit pour toute la session. Copie profonde
- [x] ⚠️ **Défaut de langue** : « + Nouveau artiste », « Aucun série ». Le français élide et genre : les libellés sont **donnés**, plus assemblés
- [x] **Vérifié** : Biome clean, `pnpm -r typecheck` clean, **API 423 / shared 91 / web 187 = 701** au vert (+51) ; **smoke réel au navigateur** (les 6 écrans chargent sans erreur, création d'un artiste à la souris de bout en bout, garde-fou de prix réagissant à la saisie, tirages et variantes affichés). Captures : `/tmp/scs-pw/crud-*.png`
- Reste ouvert : pas encore de **prévisualisation** ni de **journalisation d'audit** sur ces écrans (seuls l'archivage et la restauration d'un produit sont journalisés) _(saisie du visuel par URL : réglée par la 7.5b)_

**Story 7.5b** — Médias catalogue : upload, galerie & variantes responsives ✅

> Reliquat de la 7.5 d'origine, une fois la saisie débloquée par la 7.5a : le visuel se saisissait encore **par URL à la main**. Constat au moment de cadrer : ce ne sont plus deux porteurs mais **quatre** — produit, œuvre, **couverture de série** et **portrait d'artiste** (11.6). Deux tables explicites n'en couvraient déjà que la moitié.

- [x] **Décisions validées avec Franck avant de coder** : table `media` **polymorphe** (et non une table par porteur, ni deux) ; **pré-génération de N largeurs au upload** (et non redimensionnement au edge, qui contredirait la contrainte d'agnosticité du fournisseur que la story pose elle-même) ; `featuredImageUrl` **conservé mais écrit par le serveur** depuis la position 0 — une seule source de vérité, et tout le front existant continue de marcher
- [x] **Schéma** `media` (`owner_type` en enum + `owner_id`, position, **texte alternatif obligatoire**, largeurs réellement disponibles, dimensions, poids, `watermarked`) + migration 0006
- [x] ⚠️ **Le prix du polymorphisme, assumé et payé** : **aucune FK** ne garantit que le porteur existe encore. La création vérifie l'existence du porteur à la main (404 sinon), et **chaque suppression de porteur** — produit, œuvre, arme de collection, artiste, série — appelle explicitement le nettoyage. Sans cela, chaque suppression aurait laissé ses fichiers dans le bucket et ses lignes en base, **pour toujours**. Un test le verrouille
- [x] ⚠️ **La galerie ne perce PAS la protection de la 11.5.** Un visuel d'œuvre servi tel quel ici aurait annulé la seule mesure qui survit à une capture d'écran. Un upload `artwork` est donc **filigrané et plafonné** dans ce pipeline, et l'**original qualité tirage est rangé en privé** — accessible en admin seulement, en `no-store`. Un test vérifie que **de l'encre est réellement déposée** (l'écart-type d'un fond plat serait nul)
- [x] **Pipeline durci** repris de la 9.4b : le **décodage sharp est le vrai contrôle de contenu** (fichiers mislabellisés et polyglots rejetés), `.rotate()` avant le strip des métadonnées (EXIF GPS = fuite), re-encodage WebP, **pas de SVG**, plafond de taille **dans le handler** (les limites par requête de `@fastify/multipart` sont inopérantes, cf. 11.5)
- [x] **Variantes responsives** 400 / 800 / 1400 px pré-générées, **jamais d'agrandissement** : une petite image garde sa taille, et la ligne enregistre **les largeurs qu'elle a réellement** — le front ne peut pas les deviner. `srcset` prêt à l'emploi dans la réponse
- [x] **API** : `GET/POST /api/admin/media`, `PATCH /:id` (alt, position), **`PATCH /reorder`** (la galerie entière **en un appel** : réordonner image par image laisserait la galerie à moitié triée et l'image principale clignotante), `DELETE /:id` (qui **referme le trou** de positions, sans quoi « position 0 » ne veut plus rien dire), `GET /:id/original` (admin). Public : `GET /api/media/:id/:largeur.webp`, immuable
- [x] **Galerie d'administration** `AdminMediaGallery` branchée sur les **cinq** écrans (produit, arme de collection, œuvre, série, artiste) : glisser-déposer, miniatures, réordonnancement, texte alternatif éditable, suppression, badge **« image principale »** sur la première — puisque c'est elle qui alimente les cartes, les partages et le plan du site. La saisie d'URL à la main a disparu des formulaires
- [x] ⚠️ **Défaut attrapé par un test** : après un réordonnancement refusé, le rechargement **effaçait le message d'erreur** — l'admin ne voyait rien. On recharge d'abord, on reporte ensuite
- [x] ⚠️ **Défaut vu au rendu** : le titre « Visuels » s'affichait deux fois (le panneau et le composant). Un seul désormais
- [x] **Vérifié** : Biome clean, `pnpm -r typecheck` clean, **API 439 / shared 91 / web 196 = 726** au vert (+25) ; **smoke réel** (upload produit et œuvre, filigrane visuellement confirmé sur le rendu de galerie, original privé en 404 anonyme et 200 en admin, alt obligatoire, non-image rejetée, traversal en 404) et **parcours navigateur complet** (upload par la galerie, réordonnancement déplaçant l'image principale, badge filigrane sur les œuvres). Captures : `/tmp/scs-pw/media-*.png`
- [x] **Images OG par produit** — ✅ _livré 2026-10-30 (décidé par Franck le 2026-10-29)_ : carte JPEG 1200×630 (`/api/media/:id/og.jpg`) rendue au téléversement depuis le plus grand rendu (filigrane compris pour les œuvres), image posée sur l'encre de la marque `#0e0e10` sans rogner ni agrandir, rangée avec les autres variantes et supprimée avec elles ; le front partage cette carte (`og:image` + dimensions) pour tout visuel issu du pipeline ; rattrapage des envois antérieurs : `pnpm --filter @armurier/api media:backfill-og` (idempotent, **à lancer en dev et à la mise en ligne**) ; pas de carte composée (prix périmé dans les caches des réseaux) ; _(colonnes `images_count` de `products` et `artworks`, jamais alimentées : supprimées, migration 0027, bloc 1, 2026-10-20)_ ; les visuels **publiés avant cette story** restent des URL saisies à la main tant qu'ils ne sont pas re-téléversés _(AVIF et image sitemap : livrés)_

## PHASE 8 — Mise en prod

**Story 8.0** — Base de test dédiée (isolation tests / dev) ✅

- [x] `globalSetup` vitest (`apps/api/src/test/global-setup.ts`) : provisionne une base **jetable `armurier_test`** avant la suite — drop+create, **clone du schéma dev** via `pg_dump -s` (le dev est la source de vérité, pas de baseline de migration), puis seed des données de référence. Recréée à neuf à chaque run → départ propre garanti
- [x] `vitest.config` pointe `DATABASE_URL` sur la base de test (var dédiée `TEST_DATABASE_URL` pour override CI, sans qu'un `DATABASE_URL` traînant ne redirige vers dev) ; overrides `TEST_DB_SKIP_PROVISION`/`TEST_DB_NAME`/`TEST_DB_SOURCE`/`TEST_DB_CONTAINER` documentés `.env.example`
- [x] **Résout** le couplage 7.x : `sla.test`/`metrics.test` opèrent sur l'état global (admins/commandes) → ne touchent plus jamais la base dev. **L'admin démo survit désormais à `pnpm test`** (vérifié : présent dans `armurier_dev` après run complet ; `armurier_test` provisionnée avec 5 cat. légales / 10 cat. produit)
- [x] Suite complète au vert contre la base de test (**259 API, 51 shared, 8 web**), typecheck + Biome OK
- Note : pour CI (Phase 8.3+), `TEST_DATABASE_URL` + `TEST_DB_SKIP_PROVISION=true` ciblent un Postgres de CI sans docker

**Story 8.0b** — CI (lint + typecheck + tests) ✅

- [x] Workflow Forgejo Actions (`.forgejo/workflows/ci.yml`) sur **PR + push main** : service Postgres, pnpm@10 + Node 22, `pnpm install --frozen-lockfile`, **Biome ci**, **typecheck** (`pnpm -r typecheck`), création du schéma via **`drizzle-kit push --force`** (non-interactif ; `schema.ts` = source de vérité, pas de baseline de migration), puis **tests** (`pnpm -r test`)
- [x] La base CI est ciblée directement : `TEST_DATABASE_URL` + `TEST_DB_SKIP_PROVISION=true` → le `globalSetup` seed la base CI sans tenter le clone docker local ; toutes les vars requises par `env.ts` (JWT/S3/SMTP/Stripe/RIB) fournies en **dummies sûrs** (Stripe mocké, storage mémoire, aucun mail)
- [x] Validé **localement en simulant le flux CI** : `drizzle-kit push --force` crée 24 tables (refunds + enums OK), puis suite complète au vert contre cette base avec skip-provision (**259 API, 51 shared, 8 web**) ; `biome ci .` exit 0 (warnings `!important` non bloquants)
- Pré-requis : un **`forgejo-runner` (backend Docker) enregistré** ; les jobs tournent en conteneur → le service Postgres est joint par son nom de service. Label `ubuntu-latest` (= runner Renovate). Actions `actions/checkout`/`pnpm/action-setup`/`actions/setup-node` résolues depuis github.com
- Piège résolu : le service nommé `postgres` **entrait en collision** avec une autre base du réseau du runner (qui sert aussi Renovate contre la base dev) → les connexions tombaient sur la mauvaise base (auth `armurier` rejetée). Service **renommé `testdb`** + auth `trust` (base CI éphémère) → vérifié vert de bout en bout (lint + typecheck + 318 tests)

**Story 8.1** — Dockerfiles api + web ✅

- [x] `apps/api/Dockerfile` multi-stage (build context = racine) : stage build `pnpm install --frozen-lockfile` + **`pnpm deploy --legacy --prod /app`** (bundle autonome : API + `@armurier/shared` en source TS + node_modules prod **dont tsx**) ; runtime `node:22-slim` non-root, healthcheck `/health`, **`CMD tsx src/index.ts`** — l'API tourne la source TS via tsx, ce qui résout le paquet workspace `@armurier/shared` (publié en TS, pas de build JS)
- [x] `apps/web/Dockerfile` multi-stage : build `nuxt build` → `.output` (Nitro bundle tout, dont shared) ; runtime `node:22-slim` non-root, **`.output` auto-contenu** (zéro node_modules), `CMD node .output/server/index.mjs` ; URLs injectées au runtime via `NUXT_PUBLIC_*` → image agnostique de l'environnement
- [x] `tsx` déplacé en **dependency** de l'API (entrée prod) ; `pnpm.onlyBuiltDependencies` (argon2/esbuild) au niveau racine ; `start` API = `tsx src/index.ts` ; `.dockerignore` racine (exclut node_modules/.output/.env/secrets)
- [x] **Vérifié en réel** (docker build + run) : API → `/health` 200 + **login admin OK** (argon2 natif + DB + shared tous fonctionnels en conteneur), image **451 MB** ; web → `/admin/login` & `/` rendus 200, logs propres, image **360 MB**
- Note : bases `node:22-slim` (Debian) choisies pour la fiabilité des modules natifs (argon2/esbuild) vs alpine/musl ; slim possible plus tard si on veut réduire la taille
**Story 8.2** — Caddyfile (HTTPS auto, headers sécurité) ✅

- [x] `Caddyfile` reverse proxy : **HTTPS automatique** (Let's Encrypt via `{$ACME_EMAIL}`), domaine `{$DOMAIN}` paramétrable. Hôte canonique **`www.scs-firearms.com`** ; l'apex redirige (301) vers www
- [x] **Single-origin** : `/api/*` + `/health` → backend `api:8080`, tout le reste → `web:3000` (Nitro) → front et API sur la même origine = **pas de CORS navigateur** ; `encode zstd gzip`
- [x] **Headers de sécurité** sur toutes les réponses : HSTS (1 an, preload), `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, **CSP** (self + Google Fonts + hôtes images ; `'unsafe-inline'` script/style = réalité SSR Nuxt, à durcir en nonces plus tard), `-Server`
- [x] **Domaine réel corrigé** : les références périmées `armurier.fr` (CORS `app.ts`, URLs d'emails reset + file admin dans `email.ts`) remplacées par une variable **`WEB_BASE_URL`** (`env.ts`, défaut `https://www.scs-firearms.com`, documentée `.env.example`)
- [x] **Vérifié** : `caddy validate` → *Valid configuration* (auto HTTP→HTTPS confirmé), `caddy fmt` ; suite API au vert (**259 tests**) après migration CORS/email, typecheck OK
- Note : les noms de service `api`/`web` résolvent sur le réseau du compose prod (Story 8.3, qui fournira `DOMAIN`/`ACME_EMAIL`/`WEB_BASE_URL`/`SITE_URL`/`NUXT_PUBLIC_API_BASE`)
**Story 8.3** — docker-compose.prod.yml + déploiement Hetzner ✅

- [x] `docker-compose.prod.yml` : stack complète **Postgres + API + Web + Caddy** sur un réseau privé `internal` ; **seul Caddy publie** 80/443 (+ 443/udp HTTP/3), tout le reste joignable par nom de service. `api`/`web` buildés depuis leurs Dockerfiles (contexte = racine), `depends_on` avec `condition: service_healthy` sur Postgres. Volumes nommés persistants : `postgres_data` (DB) + `caddy_data` (certs/ACME)
- [x] **Source unique de secrets** : `.env` (copié de `.env.prod.example`) lu **deux fois** — interpolation compose `${VAR}` (postgres/web/caddy) **et** injecté dans le conteneur API via `env_file`. `DATABASE_URL` posé par compose vers le service `postgres` (donc absent de l'exemple) ; web câblé en single-origin via `NUXT_PUBLIC_API_BASE`/`NUXT_PUBLIC_SITE_URL` (surcharge runtime de `runtimeConfig.public`)
- [x] **Schéma prod** : service `migrate` gated par profil (`--profile migrate`) buildant le **stage build** de l'API (qui a `drizzle-kit` en devDep, absent de l'image runtime prod-only) → `drizzle-kit push --force` (schema.ts = source de vérité, pas de baseline). Seed via `exec api tsx src/db/seed-cli.ts`
- [x] Guide `docs/DEPLOY.md` : provisioning VM Hetzner (ufw 22/80/443, user `deploy`, Docker), DNS apex+www, déploiement first-boot (migrate → up --build → seed), updates, ops (logs/psql/restart), gotchas (staging ACME, volumes persistants)
- [x] **Vérifié** : `docker compose config` OK pour le up par défaut **et** le profil migrate ; `.env` bien gitignoré (`.env.prod.example` suivi), seul Caddy expose des ports
- Note : backups Postgres = Story 8.4, monitoring uptime = Story 8.5 ; en attendant, snapshot VM Hetzner avant changement risqué
**Story 8.4** — Backups Postgres automatisés ✅

- [x] Service `backup` (sidecar `postgres:17-alpine` + `aws-cli`, `infra/backup/`) ajouté au compose prod : **`pg_dump -Fc -Z9` planifié par cron** (défaut `0 3 * * *` UTC) → upload **off-site vers S3** (réutilise les credentials `S3_*` Scaleway de l'app, mappés en `AWS_*`). Démarre avec la stack (`restart: unless-stopped`), healthcheck `pgrep crond`
- [x] **Rotation** par rétention : conserve les `BACKUP_RETENTION_COUNT` derniers dumps (défaut 14), purge les plus anciens (noms horodatés `YYYYMMDDTHHMMSSZ` → tri lexical = chronologique ; `sort -r | tail -n +N` portable busybox)
- [x] **Restore** (`restore.sh`) : dernier dump auto-détecté ou fichier nommé, `pg_restore --clean --if-exists --no-owner`. On-demand : `docker compose run --rm backup backup.sh|restore.sh`
- [x] Piège busybox crond résolu : les jobs cron tournent avec un **env vide** → l'entrypoint persiste l'environnement (`export -p > /etc/backup.env`) que les scripts sourcent ; sortie des jobs redirigée vers `/proc/1/fd/*` (crond = PID 1) pour apparaître dans `docker logs`
- [x] **Vérifié en réel e2e** (Postgres + MinIO éphémères) : build image OK (pg_dump 17.10, aws-cli 2.34), 3 backups avec rétention=2 → 2 conservés + le plus ancien purgé, puis **drop table → restore → données récupérées**. Vars documentées (`.env.prod.example`) + procédure complète (`docs/DEPLOY.md` §6, avec note PII/chiffrement bucket)
- Note : dump = PII clients → bucket privé à credentials scopés ; object-lock/versioning + SSE recommandés (defence-in-depth)
**Story 8.5** — Monitoring uptime + alertes — ⏸️ **DIFFÉRÉE** (2026-06-18), approche tranchée (2026-09-19)

- **Décision (2026-09-19)** : **healthchecks.io**. Uptime Kuma auto-hébergé écarté — un moniteur qui tourne sur la machine qu'il surveille tombe avec elle, exactement le jour où on veut être prévenu. Prometheus/Grafana/Loki écarté aussi : c'est un chantier, pas une story. Sentry reste un candidat **complémentaire** (erreurs applicatives), pas une sonde uptime : son offre gratuite se limite à ~1 moniteur uptime et ~5 000 erreurs/mois.
- **Modèle à retenir** : healthchecks.io est un **dead man's switch**, il ne sonde pas le site — c'est le VM qui le ping. C'est ce qui le rend pertinent ici : un ping cron depuis le VM Hetzner disparaît *de facto* si la machine tombe, et l'alerte part depuis l'extérieur. Conditionner le ping à un `curl` local sur `GET /health` (`app.ts:87`) pour distinguer « la machine répond » de « l'app fonctionne », et utiliser `/fail` en cas d'échec plutôt que de rester muet.
- **Surfaces à brancher** (3 checks, tiennent dans l'offre gratuite) : le heartbeat VM+app ci-dessus ; le **cron de backup** `pg_dump → S3` (`infra/backup/`, story 8.4) — un backup qui ne tourne plus est une panne silencieuse coûteuse ; le **cron SLA** `sla-cli.ts` (voir `sla.ts:85`).
- Reste à faire le jour de la reprise : créer les checks (compte au nom du client, cf. [[project_service_providers]]), poser les pings dans les crons, documenter dans `docs/DEPLOY.md`. L'alerting applicatif sur 5xx existe déjà (Story 7.2).

**Story 8.6** — Pentest interne avant mise en ligne ✅

- [x] **Audit complet** des 6 surfaces d'attaque (auth/authz, paiements, upload/PII, injection, infra/secrets) → rapport `docs/SECURITY_PENTEST_8.6.md`. Base saine confirmée (IDOR scoping, `requireRole`, argon2id, webhook Stripe signé, autorité prix côté serveur, Drizzle paramétré, redaction erreurs).
- [x] **Critique — upload durci** : validation par **magic bytes** (`packages/shared/src/file-signature.ts`) — le type sniffé doit être autorisé ET correspondre au `Content-Type` déclaré (bloque les payloads HTML/SVG déguisés en image). + tests unitaires shared & rejet API d'un Content-Type usurpé
- [x] **Critique — ClamAV câblé** : `getBytes` sur l'abstraction storage + client `clamd` INSTREAM sans dépendance (`legal-documents/clamav.ts`) ; `scan.ts` scanne réellement, **gated par `CLAMAV_ENABLED`** (off en dev/test, on en prod via sidecar `clamav` dans le compose, volume DB virale persistant + healthcheck). Échec daemon/storage → `error` → document reste `pending` (jamais « clean » silencieux)
- [x] **Critique — CVE deps patchées** (bypass quarantaine 90j) : fastify 5.8.5, drizzle-orm 0.45.2, form-data 4.0.6, nodemailer 9, nuxt 4.4.8, vitest 4.1.9, vite 7.3.5 → `pnpm audit` **0 high/critical**
- [x] **High — téléchargement gated sur le scan** : URL présignée émise seulement si `scanStatus === "clean"` (routes client + admin) — bytes non scannés/infectés jamais servis
- [x] **Medium** : escape JSON-LD (`serializeJsonLd`, anti-XSS stocké, 4 sites) ; vérif montant webhook Stripe (`amount_received` ≥ dû, sinon non encaissé + audit) ; algo JWT épinglé HS256 ; `Content-Disposition: attachment` sur les présignés ; `no-new-privileges` sur tous les services prod
- [x] **Vérifié** : typecheck clean (shared/api/web), **262 API / 56 shared / 10 web** au vert (nouvelle couverture : magic-bytes, Content-Type usurpé, download gated, JSON-LD, montant Stripe), compose prod valide
- [x] **Nonce CSP (drop `unsafe-inline` sur script-src)** — CSP désormais posée **par Nitro** par requête avec un nonce frais (`apps/web/server/plugins/csp.ts` + util pur testé `server/utils/csp.ts`) ; le hook `render:html` tague tous les `<script>` inline (payload d'hydratation, JSON-LD). Caddy ne pose plus la CSP. **Bonus** : ajout des origines **Stripe** (js/api/hooks/m.stripe.network) que l'ancienne CSP oubliait → le paiement CB aurait été cassé en prod. `style-src` garde `unsafe-inline` (PrimeVue injecte des `<style>` au runtime côté client — à durcir via `csp.nonce` de PrimeVue). Vérifié : build prod + preview, 0 violation CSP en navigateur (accueil/boutique/collection), +8 tests unitaires.
- Différé (documenté) : baseline de migration (vs `push --force`), rotation des secrets, clé S3 dédiée least-privilege pour les backups, `style-src` nonce (PrimeVue `csp.nonce`), 3 moderates `pnpm audit` dev/build-time uniquement, durcissement conteneur avancé (cap_drop/read_only) à valider en staging

**Audit sécurité 2026-09-05 (post-Phase 10)** — 3 audits parallèles (auth/BFF, paiement/checkout, compte/légal/admin/storage). Paiement + compte/légal/admin/storage = **RAS** (autorité prix serveur, aucun IDOR, RBAC complet, présignés gated+scoped+attachment, upload durci sans traversal, webhook signé+idempotent). Corrigé : [x] validation `?redirect=` (open-redirect) `utils/navigation.ts` ; [x] middleware CSRF Origin sur `/bff/**` `server/middleware/csrf-origin.ts` ; [x] `secure` flag sur `scs_token`/`scs_user` ; [x] 404 neutre 2 univers.

**Story 8.8** — Session **httpOnly** (token d'accès hors JS) + **reuse detection** refresh (RTR) ✅

- [x] **httpOnly** : proxy BFF `/bff/api/**` (`server/routes/bff/api/[...].ts`) attache le Bearer serveur-side depuis le cookie httpOnly `scs_token` + rotation-retry sur 401 ; body bufferisé → JSON **et** multipart passent. BFF auth pose les 2 tokens en httpOnly (renvoie seulement le user) ; `useApi` route via `/bff/api` en `useRequestFetch` (cookie forwardé en SSR) ; `useAuth` sans token en JS (`isAuthenticated` dérive de `scs_user` non secret) ; middleware gatent sur `scs_user` (l'API applique le vrai rôle). **Vérifié e2e (Playwright, stack complète)** : `scs_token` httpOnly + absent de `document.cookie` ; GET SSR authentifié, **upload légal multipart via proxy**, admin, et le chemin **401→refresh→retry** OK.
- [x] **RTR** : `refresh_tokens` += `family_id` (indexé) + `revoked_at` ; le token consommé est **gardé révoqué** (pas supprimé) → rejeu détecté ⇒ **révocation de la famille** + audit `user.token_reuse_detected` ; logout révoque la famille. Tests API +2 (rejeu tue la famille dont le token courant + audit ; rotation normale = pas de faux positif). **Suite API 299 verte.** Schéma : les 2 colonnes sont dans `schema.ts` (source de vérité) → appliquées automatiquement par `drizzle-kit push` (prod : service `migrate` = `push --force` / `just migrate` ; dev : `pnpm db:push`). L'ALTER psql local n'était que l'équivalent immédiat de `db:push` — pas de SQL à rejouer à la main. (Une baseline migration Drizzle reste une story différée.)
- Finding HIGH de l'audit : `scs_token` (JWT d'accès) + `scs_user` sont dans des cookies **lisibles en JS** → tout XSS = vol de session (mitigé partiellement par le `secure` flag + la CSP nonce, mais pas résolu).
- Fix propre = **proxy BFF `/bff/api/**`** qui lit le token dans un cookie **httpOnly** et attache le Bearer côté serveur ; l'API reste inchangée (pure Bearer). Implique : **streaming multipart** (upload docs légaux + images blog), **retry+refresh sur 401** côté proxy, **forwarding cookie SSR** (`useRequestFetch`), réécriture de `useApi`/`useAuth`. Touche **tous les appels authentifiés** → **re-test e2e exhaustif** (login, compte, commandes, upload, checkout, admin) obligatoire avant merge.
- **+ Reuse detection (RTR)** — le refresh existant est déjà solide (httpOnly, rotation, sha256, 7 j, révoqué au reset) mais **ne détecte pas la réutilisation** : rejouer un refresh token déjà tourné échoue juste en local (401) sans réaction. À ajouter : au lieu de **supprimer** le token consommé, le marquer `used_at` avec un **`family_id`** ; présenter un token déjà consommé = signal de vol → **révoquer toute la famille** (déconnexion partout) + audit log. Schéma `refresh_tokens` += `family_id`/`used_at`. Se teste avec le refacto httpOnly (même couche session, mêmes tests e2e).

**Story 8.7** — `justfile` d'orchestration ops (go-live) ✅

- Runner `just` (binaire statique, `set dotenv-load`) **en complément** des scripts pnpm — scope **ops/déploiement uniquement** : rend exécutables les blocs copier-coller de `docs/DEPLOY.md §3-§7` pour réduire l'erreur humaine à la mise en ligne.
- [x] `justfile` à la racine : recettes `deploy` (compose build + up -d), `migrate` (profile migrate), `seed`, `update` (pull+migrate+build+prune), `up` / `down` / `ps`, `logs <svc>`, `restart <svc>`, `psql`, `backup`, `backups` (liste S3), `restore [dump]` (destructif → **confirmation** via bloc bash). Validé avec `just 1.58.0` (`--list` + `--dry-run`). Pointé depuis `docs/DEPLOY.md`.
- **Décision tranchée (2026-09-05)** : `just` **plutôt que Make** — pas de pièges tabs/`.PHONY`, paramètres, `--list` auto-documenté, chargement `.env` natif, binaire unique facile à déposer sur le VM Hetzner (Ubuntu minimal). Ne **remplace pas** les scripts pnpm dev/build/test. Voir [[project_delivery_strategy]] pour le bar qualité.

**Story 8.9** — Isolation des suites de tests : supprimer la dépendance à l'ordre des fichiers ✅

> Relevé le 2026-09-10 en cherchant l'échec CI de la 7.5b (qui, lui, avait une tout autre cause : le boot Nuxt dépassait le `hookTimeout`). La suite API **passe ou échoue selon l'ordre des fichiers**. Aujourd'hui l'ordre est déterministe et tombe du bon côté, donc la CI est verte — mais elle l'est **par chance**, pas par construction. Ajouter, renommer ou scinder un fichier de test peut faire basculer l'ordre et rendre rouge une suite que personne n'a touchée.

- **Mesure** : en ne mélangeant que l'**ordre des fichiers** (`--sequence.shuffle.files=true --sequence.shuffle.tests=false`), 2 passes sur 3 sont propres et la 3ᵉ casse **4 tests**. ⚠️ Ne pas mesurer avec `--sequence.shuffle` tout court : celui-ci mélange aussi les tests **à l'intérieur** d'un fichier, ce qui casse par construction toute suite d'intégration écrite comme un récit (créer → modifier → supprimer) et gonfle le chiffre à ~25 échecs sans rien révéler d'utile.
- **Cause identifiée, précise** :
  - `legal-documents/sla.test.ts:43` fait `delete(users).where(eq(users.role, "admin"))` — il supprime **tous** les admins, **y compris celui du seed**. C'est délibéré : son test « aucun admin à notifier » exige qu'il n'en reste aucun.
  - `ancient-weapons/ancient-weapons.test.ts:380` **emprunte** l'admin qui se trouve là (`where(eq(users.role, "admin")).limit(1)`) au lieu d'en créer un, comme le font toutes les autres suites. Si la SLA passe avant, il échoue sur `No admin seeded (run db:seed)`.
- **Correctif proposé** (petit) : faire créer à `ancient-weapons.test.ts` **son propre** admin dans son `beforeAll`, avec un préfixe d'e-mail qui lui est propre, et le supprimer dans son `afterAll` — la convention que suivent déjà les 20 autres suites.
- **À vérifier au passage** : `sla.test.ts` porte deux assertions qui dépendent de l'**état global** (« exactement 2 destinataires », « aucun admin »). Elles tiennent tant que les suites nettoient derrière elles, mais elles casseraient dès qu'une suite fuirait un admin — par exemple si elle échoue avant son `afterAll`. Envisager d'assouplir la première (`toContain` plutôt que `toHaveLength`).
- [x] **Correctif** : `ancient-weapons.test.ts` crée **son propre** admin (`admin-test112@collection.local`) dans son `beforeAll` via un helper `makeAdmin`, signe le JWT avec cet id (plus de requête `where(role = admin)` ni d'`await` dans `adminHeaders`) ; le `cleanup()` existant le supprime déjà (préfixe `%test112@collection.local`, audit_logs purgés avant à cause de la FK)
- [x] **Durci** : dans `sla.test.ts`, « un seul digest à tous les admins » n'assertait plus `recipients.toHaveLength(2)` mais `arrayContaining` sur les e-mails des **deux admins créés par le test** — un admin fuité par une suite morte avant son `afterAll` ne rend plus ce test rouge
- [x] **Reproduction confirmée** : avant correctif, 2 passes sur 4 (2 fichiers, ordre mélangé) échouaient sur 4 tests `No admin seeded (run db:seed)` ; après correctif, 4/4 vertes sur le couple et **3/3 passes vertes sur la suite complète** (45 fichiers, **508 tests**)
- [x] **Documenté** dans le `README.md` (§ « Test isolation: checking the suite does not depend on file order ») : la commande de mesure, les deux règles (une suite crée son admin ; on assert sur ses propres lignes, pas sur un compte global) et l'avertissement de ne pas utiliser `--sequence.shuffle` tout court
- **Done** : les trois passes en ordre de fichiers mélangé sont vertes, et la mesure est documentée dans le README pour qu'on la refasse au lieu de la redécouvrir.

**Chore** — Passage à Postgres 18 avant la mise en prod ✅ _(2026-10-04, PR Renovate restée bloquée)_
- [x] Fait **avant** la mise en ligne, tant qu'aucune donnée de prod n'est à migrer (choix de Franck)
- [x] `postgres:18-alpine` en dev, en prod, en CI et dans l'image de sauvegarde (`pg_dump` doit suivre la version majeure du serveur)
- [x] ⚠️ L'image 18 range ses données dans `/var/lib/postgresql/18/docker` et **refuse un volume monté sur `…/data`** : le volume se monte désormais sur `/var/lib/postgresql`, ce qui permettra un futur `pg_upgrade --link`
- [x] Vérifié sur un Postgres 18.6 jetable : **597 tests API verts**, sauvegarde `pg_dump` 18.6 → restauration (41 tables) ; procédure de migration d'une base de dev 17 répétée sur une copie (données et 17 migrations identiques) et documentée dans le README

## PHASE 9 — Front, SEO & Découvrabilité (transverse)

> Remarques Franck (2026-06-10, après démo front 5.3). Palette laiton + charbon **validée** — à conserver.

**Story 9.1** — Recherche globale (armes + Gun Art) ✅

- [x] **Schéma** : colonne générée `search_vector` + index GIN `idx_artworks_search` sur `artworks` (titre A / artiste B / description C), miroir de `products` (ALTER appliqué sur `armurier_dev`, clonée par la test DB)
- [x] **API agrégée** `GET /api/search?q=&limit=` (`search/global.ts`) : produits **et** œuvres matchés sur leur `search_vector` via `websearch_to_tsquery('french', …)`, classés par `ts_rank` ; publiés uniquement ; envelope `{ query, products, artworks }`. Dédup : les produits qui adossent une œuvre Gun Art ne remontent que comme œuvres (`not exists`). Validation `searchQuerySchema` (shared)
- [x] **Front** : composant `SearchBar` réutilisable dans le header (desktop + mobile, navigue vers `/recherche?q=`) ; page `/recherche` SSR avec recherche live **debouncée** (300 ms, URL `?q=` en `replace`), états vide/erreur, mobile-first, SEO `noindex`
- Périmètre : la page résultats affiche **les œuvres** (lien `/collection/:slug`) ; les résultats « armes » sont déjà renvoyés par l'API mais seront branchés au front en **Phase 10** (la boutique armurerie n'existe pas encore) → pas de liens morts
- [x] **Vérifié** : typecheck clean (shared/api/web), **266 API** (4 nouveaux : envelope, produit non publié masqué, dédup œuvre, priceTtc/dispo, requête sans résultat) / 56 shared / 10 web au vert, Biome clean

**Story 9.2** — Page 404 soignée ✅

- [x] `app/error.vue` Nuxt cohérent avec l'identité galerie (canvas charbon + laiton, `eyebrow` « Erreur 404 », chiffre géant en hairline, message distinct 404 / 500), wrappé dans `NuxtLayout` (header + footer conservés)
- [x] CTA « Voir la collection » (primary) + « Retour à l'accueil » (ghost) via `clearError({ redirect })` (réinitialise la frontière d'erreur avant navigation, contrairement à un lien nu)
- [x] Bon status HTTP (404 réel renvoyé sur slug inconnu) ; SEO `robots: noindex, follow`
- [x] **Vérifié** : SSR sur route inconnue → 404 + page galerie rendue (chiffre 404, titre, CTA, noindex) ; 10 tests web au vert, Biome clean (typecheck `nuxt typecheck` KO sur cette machine — toolchain `vue-tsc`/`vue-router` 5.0.3, indépendant du changement)

**Story 9.3** — Œuvres en orientation portrait ET paysage ✅

- [x] **Data** : colonne `orientation` (`portrait` | `landscape` | `square`, défaut `portrait`) sur `artworks` — propriété de l'image, pas du format papier, donc stockée explicitement et éditable au backoffice (ALTER appliqué sur `armurier_dev`, cloné par la test DB). Type + garde `normalizeOrientation` dans `shared`
- [x] **API** : `orientation` exposée par `GET /api/artworks` (liste), `GET /api/artworks/:slug` (détail) et `GET /api/search`
- [x] **Front** : helper `artworkGeometry(orientation)` → `{ ratio, width, height }` ; carte (`ArtworkCard`) et hero détail à `aspect-ratio` dynamique (object-fit cover, plus de `4/5` figé), `width`/`height` intrinsèques alignés (anti-CLS) ; grilles collection + recherche en `align-items: start` (hang galerie léger quel que soit le ratio)
- [x] **Seeds** : orientations variées (3 paysage / 2 portrait / 1 carré) + image picsum aux dimensions correspondantes
- [x] **Vérifié** : payload API (orientation par œuvre), SSR collection (2× `4/5`, 3× `3/2`, 1× `1/1`) + détail paysage `3/2` / portrait `4/5` ; **266 API** / 58 shared (`normalizeOrientation`) / 13 web (`artworkGeometry`) au vert, Biome clean

**Story 9.4** — Blog (SEO-first) ✅

- [x] **Data** : table `blog_posts` déjà présente (slug, title, excerpt, content, authorId FK users, category, tags, featuredImageUrl, meta\*, published, featured, publishedAt) — réutilisée ; FK `author_id` passée en `ON DELETE SET NULL` (un admin supprimé ne bloque plus / n'orpheline plus ses articles)
- [x] **Shared** : `blogSlugSchema`, `blogArticleCreateSchema` (.strict), `blogArticleUpdateSchema` (.strict.refine), `blogQuerySchema` (published+search+pagination) + types + tests
- [x] **API public** : `GET /api/blog` (publiés, newest-first, paginé, auteur joint) + `GET /api/blog/:slug` (contenu complet, 404 sur brouillon/inconnu)
- [x] **API admin** : `/api/admin/blog` CRUD (`requireRole("admin")`) — liste filtrable, get, create (auteur=session, `publishedAt` auto), update (bascule publication → stamp/clear `publishedAt`), delete ; 409 slug en double
- [x] **Front public** : `/blog` (SSR, SEO, JSON-LD `Blog`/`BlogPosting`, lien RSS) + `/blog/:slug` (SSR, JSON-LD `BlogPosting` + `BreadcrumbList`, corps HTML, 404 réel) ; `BlogCard` ; liens header + footer
- [x] **Front admin** : `/admin/blog` (liste + filtres + pager), `/admin/blog/new` + `/admin/blog/:id` (formulaire partagé `AdminBlogForm`, slugify auto, suppression) ; entrée nav backoffice
- [x] **RSS** : route Nitro `/blog/rss.xml` (RSS 2.0, cache 10 min) ; `<link rel=alternate>` sur l'index. (`sitemap.xml` global → story 9.5)
- [x] **Seed** : 3 articles de démo (Histoire / Atelier / Collection) avec images picsum
- [x] **Vérifié** : `pnpm -r typecheck` clean, **279 API** (13 blog) / 65 shared / 13 web au vert (suite API stable ×3), Biome clean ; smoke SSR `/blog`, `/blog/:slug`, 404, RSS OK
- [x] **9.4b — Éditeur WYSIWYG** (décision validée avec Franck : rich text plutôt que HTML brut) : `RichTextEditor` (TipTap 3.20.4 — gras/italique/souligné/barré, H2/H3, listes, citation, **liens**, **images**) dans `AdminBlogForm`. Upload d'images `POST /api/admin/blog/images` (admin) → conversion **WebP** (sharp 0.34.5, qualité 80, max 1600px) → service public durable `GET /api/blog/images/:filename` (cache long). URL relative + devProxy Nitro en dev (origine unique via Caddy en prod). **Sanitization serveur** au save (`sanitize-html` 2.17.2, liste blanche alignée sur la sortie TipTap). Vérifié : **284 API** (5 nouveaux : upload→WebP→serve e2e via storage mémoire, rejets non-image, 403/401, 404 path-traversal, sanitization au save) / 65 shared / 21 web au vert, Biome clean, devProxy OK

**Story 9.5** — Agent-ready / découvrabilité IA ✅

- [x] **`sitemap.xml`** : route Nitro dynamique (`server/routes/sitemap.xml.get.ts`) — accueil + collection + journal + chaque œuvre + chaque article (lastmod sur les articles), tirée de l'API ; `/recherche` exclue (noindex)
- [x] **`robots.txt`** : passé en route Nitro dynamique (statique supprimé) avec directive `Sitemap:` absolue + `Disallow: /recherche` et `/admin`
- [x] **`llms.txt` + `llms-full.txt`** (convention llmstxt.org) : `/llms.txt` concis (résumé + sections + liens + endpoints API JSON) ; `/llms-full.txt` enrichi (catalogue des œuvres + articles avec descriptions), tiré de l'API
- [x] **Structured data** : ajout sitewide `WebSite` + `SearchAction` (sitelinks search box → `/recherche?q=`) et enrichissement `Organization` (description, slogan) dans `app.vue` ; JSON-LD existant conservé (VisualArtwork/Offer/ItemList/BreadcrumbList/BlogPosting/Blog)
- [x] **Builders purs** `server/utils/seo.ts` (`buildSitemap`/`buildRobots`/`buildLlmsTxt`/`buildLlmsFull`/`escapeXml`, réutilisé par le flux RSS) — testés (`server/**` ajouté à l'include vitest web)
- Périmètre : exposition MCP en lecture **étudiée mais non implémentée** (l'API JSON publique est déjà documentée dans `llms.txt` comme surface agent ; MCP = amélioration future)
- [x] **Vérifié** : smoke `/sitemap.xml` (12 URLs), `/robots.txt`, `/llms.txt`, `/llms-full.txt`, WebSite/SearchAction en home ; `pnpm -r typecheck` clean, **279 API / 65 shared / 21 web** (8 nouveaux `seo.test.ts`) au vert, Biome clean

**Story 9.6** — SEO avancé « aux petits oignons » — ✅ **codée le 2026-09-24** (branche `feat/story-9.6-seo`, PR à ouvrir)

> Objectif : passer d'un SEO déjà solide (9.1–9.5) à un niveau **irréprochable** — audit Lighthouse SEO 100 + Rich Results Test / validateur Schema.org verts comme critères de *done*.

- **⚠️ Combler le retard Phase 10 (prioritaire)** : la Phase 9 SEO a été construite **avant** que la boutique armurerie existe → aujourd'hui **le sitemap ne liste que Gun Art** (collection/œuvres/blog, **aucun `/boutique` ni produit**), et `llms.txt`/`llms-full.txt` décrivent l'armurerie comme « à terme ». À corriger : sitemap += `/boutique` + chaque produit (+ catégories), llms.txt/full réécrits pour les **2 univers**, `Organization`/`WebSite` cohérents.
- **Données structurées produit** : `Product` + `Offer` complets sur les fiches armurerie (prix TTC, disponibilité, marque, SKU, catégorie légale), `BreadcrumbList` sur boutique/produit/collection, `ItemList` sur les listings ; valider chaque type au Rich Results Test.
- **Social cards** : OG + **Twitter `summary_large_image`** complets partout (title/description/image/url), images OG dédiées par produit/œuvre (featured ou générées), `og:type` correct par page.
- **Perf / Core Web Vitals** : images responsives (`srcset` + AVIF/WebP — évaluer `@nuxt/image`, **décision dépendance à trancher**), preload LCP, `font-display` + preconnect (déjà partiel), budget Lighthouse ; viser LCP < 2,5 s / CLS ~0 / INP bas.
- **Sitemap avancé** : `lastmod` partout, `changefreq`/`priority` cohérents, **image sitemap**, split si volumineux ; ping/déclaration.
- **Rich results métier** : `FAQPage` / `HowTo` sur pages réglementation (« comment acheter une arme légalement », catégories B/C/D) ; `Store`/`LocalBusiness` (adresse, horaires) si point de vente physique.
- **Hygiène technique** : canonicals sur vues filtrées/paginées, cohérence trailing-slash + redirections 301, **audit des meta descriptions/titres uniques**, `hreflang` fr, `theme-color`, `manifest`.
- **Mesure** : Search Console (vérification + soumission sitemap) et **analytics** (GA4 / Plausible — **décision en attente**, cf. `docs/CLARIFICATIONS_A_TRANCHER.md` §I/G2).
- **Agent-ready** : maintenir `llms.txt` à jour avec les 2 univers ; envisager l'exposition MCP en lecture (étudiée en 9.5, non implémentée).

**Livré (2026-09-24)** — décisions de Franck du jour : images = **variantes sharp côté API** (pas de `@nuxt/image`), analytics = **Umami auto-hébergé + bandeau de consentement quoi qu'il arrive**, **pages de catégorie indexables**, **pas de point de vente physique**, **pages réglementation rédigées par Claude puis relues**, **politique de confidentialité dans la 9.6**, et correction du rate-limit par **appel interne + IP de confiance**.
_Complément (2026-10-19, décision Franck)_ : statistiques Umami conservées **25 mois**, purgées chaque jour par le conteneur `backup` (`infra/backup/umami-purge.sh`, SQL testé sur le schéma réel d'Umami 3.2.0) ; cookie `__cf_bm` de Cloudflare déclaré dans `/confidentialite` et au registre.

- [x] **Sitemap complet** via `GET /api/seo/sitemap` (une requête, `updatedAt` + image, mêmes règles de visibilité que les pages) : boutique, **catégories**, **chaque produit**, armes de collection, Gun Art, journal ; `lastmod` partout, **image sitemap**, URL percent-encodées. 🐞 L'espace de noms était `sitemap.org` au lieu de `sitemaps.org`
- [x] **Pages de catégorie** `/boutique/categorie/[slug]` (title, description, H1, canonical propres) ; `?category=` → **301** ; slug produit `categorie` réservé (schémas partagés) ; composant `ShopCatalogue` partagé ; 🐞 les sélecteurs de catégorie affichaient « toutes » après hydratation
- [x] **llms.txt / llms-full.txt** réécrits pour les **2 univers** (contraintes légales pour un agent, catalogue armurerie complet par catégorie, prix au format français)
- [x] **Données structurées** : `Product`/`Offer` complets (vendeur, état neuf/occasion, fabricant, catégorie légale, `AggregateOffer` sur déclinaisons), œuvres en `VisualArtwork` + `Product` tant qu'il reste des tirages, `ItemList` sur les listings, **`AppBreadcrumbs`** unique (fil visible + `BreadcrumbList`, passe par la catégorie / la série), **une seule `Organization`** avec `@id` et deux `OnlineStore`. 🐞 `image` était l'objet `{src, fallback}` (placeholder `data:`) sur produits et œuvres, et relative sur le journal
- [x] **Social cards** partout (`usePageSeo`) : OG + Twitter complets, **carte de marque** 1200×630 par défaut, descriptions bornées à 160 car. ; favicon, icônes, manifest (**monogramme provisoire** en attendant un logo)
- [x] **Hygiène** : slash final et majuscules → **301** ; **`X-Robots-Tag: noindex`** sur compte/panier/commande/auth/newsletter/recherche ; `robots.txt` ne bloque plus `/recherche` (son noindex n'était jamais lu) ; `hreflang` jugé inutile (site monolingue)
- [x] **Images responsives** : AVIF + WebP à 400/800/1400 px (le filigrane aussi en AVIF), `<picture>` + `sizes` par mise en page, **backfill** `media:backfill-avif`. Mesuré : une carte desktop charge 47 Ko (`400.avif`) au lieu d'environ 255 Ko
- [x] **Consentement + Umami** (3.2.0, base dédiée, script servi depuis `/_a/`, tableau de bord sur `stats.`) ; **politique de confidentialité** `/confidentialite` ; **guide réglementation** `/reglementation` + `FAQPage` (pas de `HowTo` : abandonné par Google en 2023)
- [x] **Search Console** : balise de vérification par variable d'env, procédure dans `docs/DEPLOY.md`
- [x] 🔐 **Sécurité (trouvé en audit)** : tout le SSR partageait **un seul quota de rate-limit** (IP du serveur Nuxt) — un robot suffisait à faire tomber le catalogue ; `trustProxy: true` rendait le rate-limit **contournable** (XFF choisi par le client) ; les fiches répondaient **404 sur toute erreur API** (désindexation). Corrigé : appel interne + IP visiteur + secret, confiance limitée au pair privé, Caddy écrase XFF, **503** hors vrai 404
- [x] ⚡ **Perf** : le module PrimeVue injectait **~470 Ko de CSS** et sérialisait le thème (~125 Ko) dans **chaque page publique** → HTML 645 Ko → **76 Ko**
- [x] **Mesuré (Lighthouse mobile, build de prod derrière compression)** : **SEO 100 sur les 8 pages types**, CLS 0, accessibilité 95-100, performance 83-89, **LCP 3,2-3,9 s**

**Reste ouvert :**

- ⚠️ **Relecture de Fred et Steph** : `/confidentialite` et `/reglementation` sont en **noindex** et hors sitemap tant que `reviewed` n'est pas basculé dans `apps/web/shared/utils/editorialPages.ts`. La politique attend : **raison sociale, SIRET, adresse, e-mail de contact**, **durées de conservation** (compte, pièces justificatives, journal d'audit, statistiques), prestataire SMTP
- ⚠️ **Données de seed à corriger après validation** : la catégorie D est décrite « libres de **port**/détention » (faux : port et transport interdits sans motif légitime) ; la catégorie C n'accepte que le permis de chasser comme pièce (la **licence de tir** devrait l'être aussi)
- **LCP mobile 3,2-3,9 s** (objectif 2,5 s). Pistes mesurées : **retirer PrimeVue**, installé mais **aucun composant n'est utilisé** (bundle d'entrée 397 → 209 Ko, LCP accueil 3,3 → 3,0 s) — ✅ **retiré le 2026-10-03** (accord de Franck) : module, thème Aura et 3 dépendances supprimés, aucun composant/directive/composable PrimeVue n'était utilisé (vérifié par analyse des gabarits) ; build de prod : bundle d'entrée **211 Ko** (79 Ko gzip), aucune trace de PrimeVue dans le HTML ; `style-src 'unsafe-inline'` conservé (CSS inliné par Nuxt au SSR + attributs `:style`, qu'un nonce ne couvre pas) ; ensuite police de titre en sous-ensemble, CSS critique
- **LCP mobile, re-mesuré le 2026-10-20 (bloc 1)** — Lighthouse 13.4.1 mobile, build de prod derrière Caddy, médiane de 3 : accueil 3,3 s, /boutique 3,5 s, fiche 3,2 s, /collection 3,3 s ; FCP ≈ 2,5 s. L'élément LCP est **du texte** (accroche du hero) : en réel il s'affiche à ~0,2 s, c'est le simulateur (4G lente) qui compte toutes les ressources haute priorité demandées avant lui. Essayé sans gain : CSS intégré au HTML (`inlineStyles`), polices non préchargées (FCP +0,45 s), hydratation différée du formulaire newsletter (FCP −0,24 s mais LCP +0,16 s). Gardé : `sideEffects` déclaré sur `@armurier/shared` (le paquet entier, zod compris, partait dans l'entrée ; −35 Ko de JS). Puis, décision Franck : le formulaire newsletter (pied de page de toutes les pages) valide **sans zod** (l'API revalide) → zod sort du démarrage (31 → 24 modulepreload) : **LCP ~3,0 s** sur les 4 pages (accueil 3,3 → 2,96 s), FCP 2,5 → 2,3 s. **Décision Franck (2026-10-20)** : la cible de 2,5 s se juge sur les **données réelles** (Core Web Vitals / CrUX, 75ᵉ centile) environ 28 jours après la mise en ligne, pas sur le simulateur — étape ajoutée à `docs/DEPLOY.md` § Search Console. Si les vrais visiteurs dépassent 2,5 s : précharger une seule famille de polices, puis réduire encore le JS au démarrage
- **Droits RGPD** : pas de **suppression de compte** ni d'**export des données** en libre-service (la politique renvoie vers l'e-mail) ; pas de purge des comptes supprimés (`deletedAt` jamais utilisé) → **story 12.11**
- ✅ Alerte « Content security policy » de Lighthouse — **réglée (bloc 1, 2026-10-20)** : `script-src` passait par une liste d'hôtes, contournable ; il suit désormais la CSP stricte de Google (`'nonce-…' 'strict-dynamic'`, `'self'` + Stripe + `'unsafe-inline'` en simple repli pour les vieux navigateurs), et le nonce est posé aussi sur les `<link rel="modulepreload">` et les prefetch de scripts. Deuxième cause trouvée : la sonde `new Function` de zod 4 levait une violation sur chaque page → zod en `jitless`. Vérifié en navigateur (10 pages hydratées, navigation client, Umami injecté après accord sans violation) ; Lighthouse bonnes pratiques **0,96 → 1,00**
- Images OG **générées** par produit sans visuel (aujourd'hui : carte de marque) ; exposition **MCP** en lecture (non faite) ; logo définitif
- Mise en ligne : créer la base Umami, `INTERNAL_API_SECRET`, enregistrement DNS `stats`, backfill AVIF (`docs/DEPLOY.md`)

**Story 12.1** — Mentions légales & CGV — 🚧 **CODÉE, TEXTES EN ATTENTE DU CLIENT ET D'UN JURISTE** _(créée le 2026-09-24, sortie de la 9.6 ; codée le 2026-09-29)_

- Pages **mentions légales** (éditeur, hébergeur, directeur de publication) et **CGV** (vente à distance, droit de rétractation et ses exceptions, spécificités des armes réglementées, livraison, garanties), rédigées puis **relues par un juriste** ; même mécanisme de relecture que `/confidentialite`
- Liens dans le pied de page et au tunnel d'achat (acceptation des CGV à la commande)

**Décisions validées avec Franck (2026-09-29) :**

- [x] Acceptation des CGV **versionnée et enregistrée** : `orders.terms_version` + `terms_accepted_at` (migration `0013`)
- [x] **Une seule CGV** pour les deux univers : tronc commun + article 12 (articles réglementés) + article 13 (tirages Gun Art)
- [x] Identité légale en **champs à compléter** (le client ne l'a pas encore fournie) ; hébergeur pré-rempli (Hetzner)

**Livré :**

- [x] **`CURRENT_TERMS_VERSION`** (`packages/shared/src/terms.ts`, date ISO du texte) : la case du tunnel l'envoie, l'API **refuse en 409 `TermsOutdated`** une autre version (texte modifié depuis l'ouverture de la page) et la stocke avec l'heure d'acceptation — preuve du texte sous lequel chaque commande a été passée. ⚠️ **Toute modification du texte de `/cgv` doit incrémenter cette version**
- [x] **Tunnel** : case jamais pré-cochée + lien vers `/cgv` (nouvel onglet), bouton renommé **« Commander avec obligation de paiement »** (art. L221-14 C. conso. : « Valider la commande » n'était pas conforme)
- [x] **`/mentions-legales`** et **`/cgv`** (avec le **formulaire type de rétractation**, annexe à l'art. R221-1), en brouillon `noindex` hors sitemap via `EDITORIAL_PAGES` ; liens dans le pied de page
- [x] **Identité légale écrite une seule fois** (`apps/web/shared/utils/legalIdentity.ts`) et reprise par les trois pages (confidentialité comprise) via `<LegalFact>` ; **un test interdit de basculer `reviewed`** sur l'une d'elles tant qu'un champ manque
- [x] **E-mail de confirmation de commande** (art. L221-13, trouvé manquant pendant la story) — décisions Franck : **texte intégral des CGV dans l'e-mail** (un lien vers une page modifiable n'est pas un support durable) et **colonne + relance**. Le texte des CGV devient des **données partagées** (`packages/shared/src/terms-content.ts`) que la page `/cgv` et l'e-mail rendent tous deux ; l'identité légale passe dans `shared`. Envoi **en tâche de fond** après la commande, **au plus une fois** (`orders.confirmation_sent_at` réclamé avant l'envoi, libéré en cas d'échec, migration `0014`) ; relance toutes les `ORDER_CONFIRMATION_RETRY_MINUTES` (15) ou `orders:confirmations` en cron. Contenu : récapitulatif, prochaines étapes (carte, virement + référence, pièces à déposer), adresse, rétractation, vendeur, **CGV acceptées + formulaire de rétractation**. `orderReference()` factorise la référence recopiée dans 5 fichiers
- [x] Cadre commun **`<LegalPage>`** pour les quatre pages éditoriales (les deux pages 9.6 y sont passées) ; `apiErrorCode()` factorise la lecture du code d'erreur API ; `UNIQUE_PIECE_HOLD_MINUTES` déplacé dans `shared` (les CGV l'affichent)

**Reste ouvert :**

- ⚠️ **À fournir par le client** (`legalIdentity.ts`) : raison sociale, forme, capital, RCS, SIRET, TVA, adresse, téléphone, e-mails (contact + données personnelles), directeur de la publication, **autorisation préfectorale de commerce d'armes**, **médiateur de la consommation** (adhésion obligatoire, art. L612-1)
- ⚠️ **Points des CGV à trancher** (surlignés sur la page) : zone de livraison, grille de frais de port (**le récapitulatif du tunnel n'en affiche aucun**), délai de paiement du virement, délai d'expédition, délai laissé pour fournir les pièces, remise contre signature, articles personnalisés vendus ou non, garantie d'occasion des armes de collection
- ⚠️ **Relecture par un juriste** : texte complet, **encadré réglementaire des garanties légales** (décret 2022-946), qualification du mandat de vente Gun Art
- La plateforme européenne de règlement en ligne des litiges (RLL) a fermé le 20 juillet 2025 : ne pas la réintroduire

**Story 12.2** — Import des catalogues fournisseurs (collecte → tri `.xlsx` → import admin) — 🚧 **MOTEUR LIVRÉ, COLLECTE COMPLÈTE EN ATTENTE DU CLIENT** _(créée le 2026-09-28, demande client)_

> Besoin : récupérer les catalogues de 7 fournisseurs, les agréger dans **un fichier de tri** où le client coche ce qu'il reprend, puis **tout importer en une fois**. C'est un **import ponctuel, pas une synchronisation**. Le moteur d'import, lui, est **pérenne** : il resservira à chaque nouveau fournisseur.
>
> Le client a un **compte pro** chez chaque fournisseur et un **tarif Excel** par fournisseur. Ce qui lui manque, ce sont les **fiches détaillées** (descriptions, caractéristiques, photos) : c'est la vraie valeur de la collecte.

**Décisions validées avec Franck :**

- [x] Rapprochement fiches ↔ tarifs **outillé** (pas de RECHERCHEV à la main) ; fiches depuis les **pages publiques**, prix depuis les **tarifs Excel** du client
- [x] Fichier de tri en **`.xlsx`** ; l'import accepte **`.xlsx` et `.csv`**
- [x] Dépendances : **exceljs 4.4.0** (sous-chemin `@armurier/shared/spreadsheet`, jamais dans le bundle web ; son `uuid` forcé en 11.1.1 pour GHSA-w5hq-g745-h8pq), **cheerio 1.2.0** (outil de collecte seulement), **aucune** pour le CSV (lecteur maison RFC 4180, qui sert aussi désormais au rapprochement bancaire)
- [x] Schéma (migration `0012`) : `products.brand` / `ean` / `source_url`, **unique (`supplier_id`, `supplier_sku`)**, nom de fournisseur unique **sans casse**, tables `catalog_imports` (journal : qui, quel fichier, empreinte, compteurs) et `catalog_import_images` (file des images)
- [x] Collecteurs dans `tools/catalog-collect` (paquet du monorepo, **jamais déployé**, données dans `work/` hors git et hors image Docker)

**Livré :**

- [x] **Moteur partagé** (`packages/shared/src/catalog-import.ts`) : format pivot `collectedProductSchema`, référence fournisseur **normalisée** (casse, espaces, tirets, points ignorés ; zéros de tête **conservés**), **EAN avec clé de contrôle** (un `4.00638E+12` d'Excel est refusé, pas reconstruit), lecture d'un tarif dont on ne connaît que les noms de colonnes (en-tête trouvé sous les lignes de titre), **rapprochement** réf. puis EAN — une référence en double dans le tarif est **ambiguë et jamais tranchée** —, prix de vente proposé = achat ÷ (1 − marge), **même définition de marge que la rentabilité 11.10**
- [x] **Colonnes du fichier de tri définies une seule fois** (`CATALOG_IMPORT_COLUMNS`) : le générateur les écrit, l'import les relit — ils ne peuvent pas diverger (test aller-retour)
- [x] **Import admin** `/api/admin/catalog-imports` : `POST /preview` (à blanc, rapport ligne par ligne : création / mise à jour / erreur + motifs / avertissements), `POST /` (confirmation **refusée si le fichier n'est pas celui prévisualisé** — SHA-256), historique, images en échec, relance
  - Chaque ligne passe les mêmes limites que le formulaire produit ; `longDescription` passée par `sanitizeRichTextHtml` ; `requiresLegalVerification` et nombre de colis **dérivés côté serveur**
  - **Une seule transaction** : tout le lot passe ou rien. Les lignes en erreur sont **laissées de côté** (montrées à l'aperçu) — les corriger puis réimporter est sans risque
  - **Idempotent** : ré-importer met à jour. Sans « écraser », seuls les champs **vides** sont remplis (les retouches humaines sont gardées) ; le **prix fournisseur suit toujours** le fichier ; une catégorie légale différente est **signalée**, jamais changée en silence
  - Fournisseur inconnu → **créé**, et **listé à l'aperçu** (une faute de frappe s'y voit) ; catégories reconnues par slug **ou** par nom ; Gun Art refusé (écran dédié) ; œuvres et armes de collection intouchables
  - Formule non évaluée dans une cellule (`=…`) refusée ; CSV Windows-1252 d'un Excel français lu correctement (’ et € compris — le décodeur de Node les rendait en caractères de contrôle)
- [x] **Images** : mises en file à la confirmation, téléchargées **après** la réponse par le même chemin que l'upload admin (`appendOwnerMedia`, factorisé depuis la route média), dans l'ordre de la cellule (la 1re devient l'image principale), 3 tentatives, échec définitif immédiat sur 4xx / adresse refusée / fichier non image ; `FOR UPDATE SKIP LOCKED` pour que deux vidanges ne traitent jamais la même image ; reprise `pnpm --filter @armurier/api catalog:images`
  - ⚠️ **Anti-SSRF** (`net/safe-fetch.ts`) : les URL viennent d'un fichier, pas de nous. L'adresse **réellement connectée** est vérifiée (hook `lookup`, donc aussi contre le DNS rebinding), à chaque redirection : privé, loopback, lien-local / métadonnées cloud (169.254.169.254), CGNAT, multicast, IPv4 mappée en IPv6, NAT64 refusés ; schémas autres que http(s) et identifiants dans l'URL refusés ; taille et durée plafonnées
- [x] **Écran `/admin/imports`** (lien « Import catalogues ») : dépôt, option « écraser », compteurs, filtres (erreurs / avertissements / créations / mises à jour), pagination côté client pour les gros lots, bouton qui dit exactement ce qu'il va faire, historique rafraîchi tant que des images se téléchargent, liste des images en échec + relance
- [x] **Outil de collecte** `tools/catalog-collect` (README dédié) : `pnpm collect <fournisseur> [--only <motif>] [--limit n]`, `pnpm triage`
  - Client HTTP **courtois** commun à tous : `robots.txt` et `Crawl-delay` respectés, 1,5 s mini entre deux requêtes d'un même hôte, recul sur 429/5xx (`Retry-After`), `User-Agent` identifié, **cache disque** (une page n'est jamais demandée deux fois), cookie de session si le site l'exige
  - Collecte **reprenable** (pages déjà collectées sautées), doublons d'une même référence sous plusieurs catégories écartés, pages en échec journalisées à part
  - Adaptateurs : **Agora-Tec + Cor Caroli** (même plateforme « Doing » : menu → filtre en session → listing AJAX ; réparation des apostrophes stockées en caractères de contrôle), **BGM Winfield** (JSON-LD ; **images originales** 1080 px plutôt que les agrandissements 1440), **Humbert** (familles → lots « Voir plus » → articles frères de chaque modèle ; **classement légal annoncé par Humbert** conservé à part), **Toro Distribution** (sitemap pour le catalogue complet, méga-menu + sous-catégories récursives pour un périmètre ; JSON `data-product` ; déclinaisons résumées en une caractéristique ; `wholesale_price` des packs **jamais lu** — test à l'appui), **ESP France** (sitemap de 2014 + 1re page de chaque catégorie : `robots.txt` interdit la pagination, **couverture partielle assumée** ; « Vente Libre / Arme Réglementée » conservé comme classement fournisseur)
  - Fichier de tri : onglets « À trier » (articles rapprochés en tête, **listes déroulantes** Importer / Catégorie / Catégorie légale, colonne **« Classement fournisseur »** à côté de la catégorie légale — affichée, **jamais recopiée**), « Prix sans fiche », « Lisez-moi », catégories chargées depuis l'API ; règles de proposition par fournisseur dans `work/config.json` (la catégorie légale n'est proposée **que** si un humain l'a écrite dans une règle). **Ajout 2026-10-03** : une règle peut viser le **classement fournisseur** (`"field": "supplierLegalClass"`, ex. `^B` → B pour les codes Humbert C1a/B2e…) — la correspondance reste écrite à la main une fois, l'outil ne déduit toujours rien ; et la première règle qui fixe **chaque** champ l'emporte (une règle de rayon et une règle de classement s'appliquent au même article). Essai réel sur 1 363 fiches Humbert : toutes les B*/C* classées, les 10 « NR » laissées vides
- [x] Tests : **shared** 220, **API** +43 (import : 11 d'intégration, anti-SSRF : 32), **web** +3, **outil de collecte** 79 (fixtures réduites des vraies pages, zéro accès réseau ; exclues de Biome, ce sont des pages fournisseurs telles quelles)
- [x] **Validé en réel** (2026-09-28) : essai limité à 2-3 articles par site sur les **6 fournisseurs collectables** → fichier de tri → aperçu → import contre l'API locale → **11/11 images téléchargées**, prix de vente conformes à la marge, produits hors ligne ; ré-import du même fichier = 3 mises à jour, 0 doublon ; données de test nettoyées ensuite

**Revue de code avant merge (2026-09-28) — 10 défauts corrigés :**

- [x] **File d'images** : le `FOR UPDATE SKIP LOCKED` ne réservait rien au-delà de l'instruction (deux vidanges pouvaient télécharger la même image → doublons dans la galerie) → **bail `locked_until`** (colonne ajoutée à la 0012, jamais déployée) ; une image dont le travailleur meurt à la dernière tentative restait `pending` à vie → **marquée `failed`** (« Interrupted during download ») ; 408/429 étaient traités comme définitifs → **réessayés** ; nouvelle tentative **différée** (30 s puis 2 min) au lieu du lot suivant ; ordre de la galerie non garanti après un échec passager → seule la **première image en attente de chaque produit** est réclamable ; une vidange qui se terminait pouvait ignorer un import arrivé à cet instant → **relance** ; la reprise CLI suit la même boucle
- [x] **Écrasement** : un Stock / une TVA vides devenaient 0 / 20 % et **effaçaient le stock réel** → vide = « non fourni » (défaut à la création seulement) ; le **nombre de colis** est recalculé quand la catégorie légale change
- [x] TVA 100 acceptée alors que la colonne plafonne à 99,99 → toute la transaction tombait → refusée à la ligne
- [x] Une panne de stockage pendant le rendu d'une image passait pour « image inutilisable » (échec définitif) → seules les erreurs de **décodage** le sont
- [x] Repli texte des très longues descriptions : l'échappement faisait dépasser les 20 000 caractères → ajusté jusqu'à tenir
- [x] En plus : `safeGet` a une **échéance globale** (un serveur qui distille un octet à la fois n'est plus jamais « inactif ») ; numéros de ligne CSV **exacts** malgré les lignes vides ; historique des imports en **une requête** (au lieu d'une par import)
- Tests après corrections : **shared 222, API 573, web 299, outil 79**

**Espaces pro des fournisseurs (2026-10-07)** : le client a des accès revendeur et souhaite qu'on s'en serve, **en lecture seule et sans risquer de bloquer ses comptes**.

- [x] Reconnaissance faite avec ses accès :
  - **BGM** : prix d'achat **HT** + coefficient de revente sur chaque fiche ;
  - **Cor Caroli** : « Votre prix » ;
  - aucun des deux n'expose d'EAN, de quantité en stock ni de tarif téléchargeable.
- [x] Connexion dans l'outil :
  - identifiants dans `tools/catalog-collect/.env`, ignoré par git et Docker ;
  - connexion **une seule fois**, **jamais rejouée** en cas de refus ;
  - redirection de connexion suivie à la main, pour garder le cookie de session ;
  - chaque page doit encore être servie connectée, sinon **`SessionLostError` arrête la collecte** sans rien mettre en cache ;
  - cache séparé `cache/<fournisseur>-pro/`.
- [x] `purchasePrice` ajouté au format pivot. Le tri l'utilise **comme un tarif** (même rapprochement) quand aucun tarif n'est configuré. Il n'est lu que sur une page connectée ; chez BGM, seulement s'il est libellé HT ; jamais depuis le JSON-LD public.
- [x] **Validé en réel** sur 2 articles BGM et 2 articles Cor Caroli : connexion acceptée, prix lus. Outil : **92 tests**.
- [x] **Cor Caroli** : la fiche n'indique pas si « Votre prix » est HT, mais leurs CGV le disent (« Nos prix s'entendent nets **hors taxes** départ stock », vérifié le 2026-10-07). La collecte complète peut être lancée.
- **ESP** : une fois les identifiants corrigés, la connexion marche et les fiches affichent « Prix Revendeur … HT ». **Mais son `robots.txt` interdit `/authentication.php`.** Franck a choisi de **rester strict** (2026-10-07) : pas de connexion, fiches publiques comme avant. **Le prix d'achat viendra du tarif Excel d'ESP**, à leur demander.
- **ClearMyVault** (nouveau fournisseur, fabricant d'agencement de coffres) : **pas de collecte possible**. La boutique est derrière une protection anti-robots (LWS / Anubis), qu'on ne contourne pas, et le `Crawl-delay` est de 60 s. Il faut leur demander leur catalogue pro (fichier + photos) et l'importer, ou saisir à la main.
- **Humbert** : on attend son tarif CSV.

**Reste ouvert :**

- ⚠️ **Attendu du client** : un **tarif Excel par fournisseur** (pour caler les colonnes dans `work/config.json`) et le **périmètre** (catalogue complet ou familles : Agora-Tec annonce 4 464 articles dont de la cuisine, BGM 6 079, Toro ~12 300, Humbert plusieurs milliers d'articles avec toutes les déclinaisons)
- **Droits sur photos et textes** des fournisseurs : à faire confirmer par le client pour chacun
- **Durée de collecte** : ~1,5 s par page → compter plusieurs heures pour un catalogue complet (lancer par familles, la reprise est automatique)
- **Armurerie de Paris** : hors collecte (`robots.txt` interdit tout, pas de catalogue en ligne) → saisie manuelle ou via l'import
- **Variantes** : une ligne = un produit (chaque déclinaison a sa propre référence chez ces fournisseurs) ; regroupement en `product_variants` non fait
- **EAN** : aucun des sites visités ne l'expose — il ne viendra que des tarifs qui le portent
- Non traité (mineur) : l'aperçu charge tous les produits des fournisseurs connus, la confirmation écrit ligne par ligne (acceptable pour quelques milliers d'articles) ; une cellule Excel contenant un lien rend l'adresse du lien plutôt que le texte affiché
- Lecture `.xlsx` sans garde contre une **bombe zip** au-delà du plafond de 15 Mo du fichier déposé (route réservée aux admins)
- ~~Pas d'**écran fournisseurs**~~ → réglé par la **story 12.5** (écran Fournisseurs, l'import n'accepte plus que les fournisseurs déclarés)

**Story 12.3** — Frais de port au tunnel d'achat — ✅ **CODÉE** _(créée le 2026-09-29, trouvé en 12.1 ; codée le 2026-10-03)_

> Constat : `orders.shipping_cost` vaut **toujours 0** et le récapitulatif du tunnel n'affiche **aucun frais de port** — chaque envoi serait à la charge de la boutique, et le client doit connaître le **prix total livraison comprise avant de commander** (C. conso. L221-5, L112-1). Bloquant pour la mise en ligne.

**Décisions tranchées avec Franck (2026-10-03) :**

- [x] **Modèle de calcul** : **forfait par classe d'envoi**, sans poids. Arme = forfait **par colis** (× `parcelCount`, donc 2 pour une arme de cat. B), envoi assuré contre signature compris ; munitions et accessoires = **un forfait par commande** (« petits colis ») ; tirage Gun Art = forfait **par tirage** (emballage dédié). Total = somme des classes présentes.
- [x] **Gratuité** : seuil réglable, **sur les petits colis seulement** (munitions + accessoires) ; armes et tirages restent payants. **La remise VIP ne s'applique pas au port.**
- [x] **Transporteur imposé** par la boutique (choisi à l'expédition, écran 11.9) : un seul tarif affiché au client, pas de point relais pour les armes.
- [x] **Zone** : **France métropolitaine, Corse comprise**, grille unique ; le tunnel refuse une adresse de livraison hors zone (pays ≠ FR, codes postaux 97/98). Le « À compléter » des CGV est rempli → `CURRENT_TERMS_VERSION` incrémentée.
- [x] **Grille en écran admin** (table + migration, modifications au journal d'audit), grille par défaut à remplacer par celle du client.
- [x] **TVA du port au prorata** des taux des articles du panier.

**Livré (2026-10-03) :**

- **Calcul partagé** `computeShippingCost` (`packages/shared/src/shipping-costs.ts`) : chaque classe produit des « tranches » de port portant le **taux de TVA et le canal de paiement** de l'article transporté — le port d'une arme payée par virement part dans le virement, et le forfait petits colis est réparti **au prorata du HT net** des articles qu'il transporte (méthode du plus fort reste : aucun centime perdu ni inventé). Montants saisis TTC, HT dérivé de façon que HT + TVA = TTC au centime près (`PaymentSplitItem.vatAmount`).
- **Grille en base** : table `shipping_rates` à ligne unique (migration **0015**, grille par défaut 25 € / colis arme, 8,90 € petits colis offerts dès 150 €, 15 € / tirage). Écran **`/admin/livraison`** + `GET/PUT /api/admin/shipping-rates` (remplacement entier, journal d'audit avant/après). Grille absente ⇒ grille par défaut, **jamais un port à zéro**.
- **Panier / tunnel** : composant `CartTotals` (factorise le récapitulatif recopié dans les deux pages) : ligne « Livraison HT » avec détail par classe (TTC), « Offerte », et « plus que X € » avant la gratuité. Zone contrôlée au tunnel **et** à l'API (`422 UndeliverableAddress`, `isDeliverableAddress`).
- **Commande** : `shipping_cost` (TTC) + nouvelle colonne `shipping_ht` figés ; la TVA du port est dans `vat_amount`, `total_ttc` l'inclut ; affichés au détail client et admin et dans l'**e-mail de confirmation**.
- **CGV** : zone (art. 2), mode de calcul des frais (art. 4), transporteur choisi par la boutique (art. 7) → `CURRENT_TERMS_VERSION` = **2026-10-03**.
- Tests : shared 266, API 593, web 322, outils 79 = **1 260**.

**Restent / à savoir :**

- ⚠️ **Grille par défaut = placeholder** : à remplacer par celle du client depuis `/admin/livraison`.
- Les **métriques de chiffre d'affaires** (`metrics/service.ts`) somment `total_ttc`, donc **port compris** désormais — à distinguer si le client veut un CA « marchandises ».
- Facture : la table `invoices` attend l'intégration Henrri ; le port y sera une ligne à part (HT + TVA déjà figés sur la commande).
- Le formulaire d'adresse ne propose pas de pays (FR par défaut) : un client hors zone est arrêté au code postal (97/98) ou par l'API.

**Story 12.4** — Catalogue en aller-retour Excel (export → modification → ré-import, activation, archivage) — ✅ **CODÉE** _(créée et codée le 2026-10-07, demande client)_

> Besoin : le client veut **extraire son catalogue** dans un fichier et le modifier dans Excel : ajouter et supprimer des lignes, remplir les prix, **activer certains produits et pas d'autres**. Cas typique : le même produit chez deux fournisseurs, une fiche active, l'autre non. Puis il ré-importe le fichier. La 12.2 a déjà fait le plus gros : le fichier de tri et l'import partagent les mêmes colonnes, l'import est idempotent, l'aperçu montre les changements avant validation.

**Décisions tranchées avec Franck (2026-10-07) :**

- [x] **Retirer une ligne = archiver**, jamais effacer. Archiver met hors ligne et masque le produit, réversible par un bouton « Réactiver ». Les commandes passées gardent leur référence.
- [x] **Même produit chez deux fournisseurs = deux fiches**, une active, l'autre non. Pas de fiche à plusieurs offres fournisseurs (pas de changement de schéma).
- [x] **Le stock reste hors du fichier** : un ré-import ne doit jamais fausser le stock.

**Conception (garde-fous retenus à l'exécution) :**

- **Export** `/admin/imports` → « Exporter le catalogue » (`.xlsx`, mêmes colonnes) : produits **avec fournisseur et référence**, non archivés, hors Gun Art et armes de collection. Les produits saisis à la main sans fournisseur n'ont pas de clé d'aller-retour et sont signalés.
- **Colonne « Actif »** (Oui / Non, vide = inchangé) → mise en ligne. À la création, vide = hors ligne, comme avant.
- **Colonne « Doublon possible »** (informative, jamais relue) : autres fiches de même EAN, ou de même marque et nom normalisé, chez un autre fournisseur. **Signalé, jamais tranché.**
- **Archivage des lignes absentes** : uniquement si l'admin coche « Archiver les produits absents du fichier », et **seulement pour les fournisseurs présents dans le fichier**. Un fichier BGM n'archive jamais un produit Cor Caroli, et un fichier de tri issu de la collecte n'archive rien sans la case. L'aperçu **liste** les produits concernés avant validation.
- **Version par ligne** (colonne « Version », date de dernière modification à l'export) : si la fiche a été modifiée dans le back-office depuis l'export et que « écraser » est coché, la ligne est **refusée** (ré-exporter) au lieu d'écraser la correction. Sans « écraser », simple avertissement.
- **Stock** : l'export le laisse vide, et un ré-import ne le modifie plus jamais, même avec « écraser ». Il ne sert qu'à la création.
- **Bug trouvé et corrigé** : la suppression d'un produit vérifiait `order_items`, une table que le tunnel n'écrit pas (les lignes vivent dans `orders.items_json`). **Un produit déjà commandé pouvait donc être supprimé définitivement.** La garde lit désormais `items_json`, et l'écran propose « Archiver ».

**Livré (2026-10-07) :**

- [x] **Migration `0017`** : `products.archived_at` (indexé), `catalog_imports.archived_count`.
- [x] **Format partagé** : colonnes « Actif », « Doublon possible », « Version » dans `CATALOG_IMPORT_COLUMNS`. Une seule fonction écrit l'onglet catalogue, avec ses listes déroulantes : `addCatalogSheet` / `writeCatalogWorkbook` dans `@armurier/shared/spreadsheet`. Le fichier de tri (outil) et l'export (API) l'utilisent tous les deux.
- [x] **API** :
  - `GET /api/admin/catalog-imports/export`, **catalogue complet ou un seul fournisseur** (`?supplierId=`, liste dans `GET …/suppliers`), pour garder un fichier par fournisseur comme pour le tri. Les doublons sont toujours cherchés chez **tous** les fournisseurs ;
  - option `archiveMissing` à l'aperçu et à la validation, avec la liste `toArchive` et les compteurs `publish` / `unpublish` / `archive` ;
  - une ligne visant un produit archivé est **refusée**, il faut le réactiver d'abord ;
  - `POST /api/admin/products/:id/archive` et `/restore`, avec journal d'audit ; on ne peut pas publier un produit archivé (409) ;
  - garde de suppression (produit **et** variante) sur `items_json`, fonction `orderedVariantIds`.
- [x] **Proxy BFF** transparent octet pour octet (`responseType: "arrayBuffer"`). Il transmet `content-type`, `content-disposition` et `cache-control`, mais jamais un cookie (`server/utils/proxy-headers.ts`, testé). Avant, un téléchargement binaire n'aurait pas survécu au proxy.
- [x] **Écrans** :
  - `/admin/imports` : bouton « Exporter le catalogue » avec choix du fournisseur, case « Archiver les produits absents du fichier », liste des produits à archiver dans l'aperçu, colonne « Archivés » dans l'historique ;
  - `/admin/produits` : boutons « Archiver » / « Réactiver », badge, filtre « Afficher les archivés » ; refus de suppression expliqué en français ;
  - fiche produit : bandeau « archivé » avec bouton « Réactiver », publication désactivée.
- [x] **Vérifié en réel** (API + site, via le proxy) :
  - import de 3 produits → export (doublon Alpha / Beta signalé) → modification dans Excel (une ligne supprimée, « Actif » inversé, un prix changé) → ré-import avec écrasement et archivage → **exactement** 1 mis en ligne, 1 retiré, 1 archivé, le prix appliqué ;
  - archiver → publier refusé (409) → réactiver → supprimer (204) ;
  - passe visuelle Playwright sur ordinateur et mobile : **0 débordement**. Au passage, corrigé un débordement de 440 px de la liste Produits sur mobile : l'en-tête `sr-only` n'était pas ancré à son conteneur.
- Tests : **shared 267, API 606, web 330, outil 81 = 1 284**.

**Reste / à savoir :**

- Les produits **saisis à la main sans fournisseur** ne sont pas dans l'export : ils n'ont pas de clé d'aller-retour. L'onglet « Lisez-moi » de l'export les compte.
- Le repérage des doublons est **indicatif** : même EAN (rarement fourni par les sites), ou mêmes mots dans marque + nom. Deux fiches au libellé différent ne seront pas repérées.
- L'aperçu liste au plus 500 produits à archiver. Le nombre affiché, lui, est toujours exact.

**Fichiers de tri à envoyer au client (2026-10-07) :**

- **Un fichier par fournisseur** (choix de Franck) : `pnpm triage --supplier <id>`. Ça reste sous les limites de l'import (20 000 lignes, 15 Mo), et le client peut trier un fournisseur à la fois.
- **Humbert prêt** : `work/tri-humbert-catalogues-2026-10-07.xlsx`, 6 479 lignes, sans prix (le client remplit achat et vente).
  - Règles dans `work/config.json`, ignoré par git, à recréer à l'identique sur l'autre machine.
  - **Catégorie légale par la lettre du classement Humbert** (`^A` → A, `^B` → B, `^C` → C, `^D` → D). Les **2 404 « NR » restent vides**, décision de Franck.
  - Catégories proposées à partir de la famille Humbert ; 546 lignes sans proposition.
  - ⚠️ **8 articles classés A** chez Humbert (A1.8, A1.9bis) : à signaler au client.
  - ⚠️ Rappel : 746 articles portent un **visuel générique de gamme**.
- **Cor Caroli prêt (2026-10-08)** : `work/tri-cor-caroli-catalogues-2026-10-08.xlsx`, 1 554 lignes, **prix d'achat pro HT** sur 1 525. Les 29 sans prix n'en affichent aucun, même connecté (guidons MC5x…).
  - Règles dans `work/config.json` (clé `cor-caroli`) : **marge 30 %** ; catégorie du site déduite de la collection Cor Caroli (1 553 sur 1 554) ; **catégorie légale par la lettre du classement Cor Caroli**, comme pour Humbert (décision de Franck).
  - L'adaptateur lit désormais ce classement (« Catégorie d'arme » : B1, C 1°-b…) dans `supplierLegalClass`. 192 articles en ont un ; **11 armes sur 185 n'en ont pas**, le client complète.
- **BGM prêt (2026-10-08)** : `work/tri-bgm-winfield-catalogues-2026-10-08.xlsx`, 6 089 lignes, **prix d'achat pro HT** sur 6 083 (les 6 autres affichent 0,00 €).
  - Règles dans `work/config.json` (clé `bgm-winfield`) : **marge 30 %** ; catégorie du site déduite de l'arborescence BGM.
  - **Catégorie légale vide partout** : BGM ne publie aucun classement. Le client la remplit, en priorité sur les 347 armes longues et 255 armes de poing.
  - **443 lignes sans catégorie, volontairement** : « Rechargement » (367 : poudres, amorces, projectiles, outils) à trancher avec le client, la poudre et les amorces relevant d'une réglementation propre ; « A implanter » (76), que BGM n'a pas encore classés.
  - 1 974 fiches **sans photo** et 2 185 sans description : **réellement absentes chez BGM** (image « pas de photo » par défaut), l'outil ne rate rien. Aucun EAN.
- **Restent à collecter** (décision de Franck : catalogues complets) :
  - **Toro**, **Agora-Tec** et **ESP**, en public. Pour ESP, les prix viendront de son tarif.

**Story 12.5** — Fournisseurs gérés dans le back-office — ✅ **CODÉE** _(créée et codée le 2026-10-08, demande de Franck)_

> Besoin : l'export par fournisseur propose une liste tirée de la base, mais rien ne permettait d'y **ajouter un fournisseur**. Le client ne pouvait donc pas commencer le fichier d'un nouveau fournisseur. L'import créait bien un fournisseur à partir de tout nom inconnu, mais une faute de frappe (« BGM Winfeld ») suffisait à créer un doublon.

**Décisions tranchées avec Franck (2026-10-08) :**

- [x] **Écran `/admin/fournisseurs`** (groupe Catalogue) : liste, création et modification. Suppression **seulement si aucun produit** ne s'y rattache, archivés compris.
- [x] **Liste fermée** : l'import **ne crée plus de fournisseur**. Une ligne d'un fournisseur inconnu est invalide, avec le message « Créez-le d'abord dans Catalogue → Fournisseurs ». La comparaison ignore les majuscules, comme l'index unique `uq_suppliers_name_ci`.
- [x] **Export** : la liste déroulante propose **tous** les fournisseurs. Un fournisseur sans produit donne un **fichier vierge** à remplir. La colonne Fournisseur du fichier devient une **liste déroulante** tirée de la base (onglet caché `Listes`, colonne B). Les listes couvrent aussi 500 lignes vides sous les données, pour les produits saisis à la main.

**Livré :**

- [x] **API** `GET/POST /api/admin/suppliers`, `PATCH/DELETE /api/admin/suppliers/:id`. Un nom déjà pris renvoie 409 ; c'est la base qui détecte le conflit, sans risque de course. Les messages sont en français, car l'écran les affiche tels quels.
- [x] **Champs** : nom, e-mail, téléphone. ⚠️ `default_margin_pct` existe en base, mais **rien ne le lit** : il n'est pas proposé, pour ne pas promettre un effet qui n'existe pas.
- [x] **DRY** : la détection de violation d'unicité Postgres, recopiée dans l'inscription et le blog, est mise en commun dans `apps/api/src/db/errors.ts`.
- [x] **Outil de tri** : il ne connaît pas la base, donc pas de liste déroulante Fournisseur. Le « Lisez-moi » prévient que le fournisseur doit exister avant l'import.
- [x] `catalog_imports.suppliers_created` est conservée pour l'historique ; les nouveaux imports y écrivent 0. `suppliersToCreate` (aperçu) et `suppliersCreated` (résultat) sont retirés de l'API.
- [x] **Vérifié en réel** : création, doublon refusé (autre casse), export « fichier vierge » (en-tête seul, liste Fournisseur), suppression, 0 débordement sur mobile.
- Tests : **shared 273, API 617, web 334, outil 93 = 1 317**.

- [x] **Seed de déploiement** (demande de Franck) : `seedSuppliers()` déclare les 6 fournisseurs collectés (Agora-Tec, BGM Winfield, Cor Caroli, ESP France, Humbert, Toro Distribution). Il peut être relancé sans risque : un fournisseur déjà présent, quelle que soit sa casse, n'est ni dupliqué ni renommé. Les noms viennent d'**une seule constante**, `CATALOG_SUPPLIERS` (`@armurier/shared`), que lisent aussi les adaptateurs de collecte : le nom écrit dans les fichiers de tri est donc toujours celui qui est semé.

- [x] **Seed séparé (2026-10-08, demande de Franck)** : `just seed` / `pnpm db:seed` ne pose plus que les **données de référence** (catégories légales et produits, tags, fournisseurs, admin). Le **catalogue de démo** (œuvres, produits, armes de collection, articles de blog) passe par `--demo` (`just seed-demo`, `pnpm db:seed:demo`), réservé au dev et aux démos. Avant, un déploiement aurait mis en ligne de faux produits. **En production, le seed refuse le mot de passe admin d'exemple** de `.env.example`. Testé de bout en bout sur une base vide (`seed-cli.test.ts`).

**À savoir :** un fournisseur **hors collecte** (Armurerie de Paris, ClearMyVault…) se crée à la main dans Catalogue → Fournisseurs avant son premier import.

**Story 12.6** — Facturation dans Henrri (logiciel de facturation du client) — ✅ **LIVRÉE** (2026-10-14, reste la mise en production), cadrée le 2026-10-12 _(créée le 2026-10-08, demande du client)_

> Besoin : le client facture avec **Henrri** (logiciel gratuit du groupe Rivalis). Chaque commande payée sur le site doit y devenir une facture, sans ressaisie. Henrri a une API publique pensée pour ce cas (« une boutique en ligne peut générer automatiquement la facture d'une commande »).

**Ce qu'on sait de l'API (2026-10-08, pages publiques) :**

- Ressources : **factures et devis** (création, lecture), **clients** (synchronisation), **catalogue produits**.
- Authentification : `clientId` / `clientSecret` générés dans le compte Henrri (avatar → « API & Intégrations »), échangés contre un **jeton JWT valable 10 minutes**.
- **Coût en crédits** : lectures gratuites ; **8 crédits par facture finalisée**, 2 par devis validé.

| Pack | Prix / mois | Crédits / mois | Factures / mois | Débit |
|---|---|---|---|---|
| 1 | 0 € | 200 | 25 | 60 req/min |
| 2 | 10 € | 1 000 | 125 | 120 req/min |
| 3 | 20 € | 2 000 | 250 | 300 req/min |
| 4 | 30 € | 4 000 | 500 | 600 req/min |

- **Bac à sable gratuit et illimité** : tout le développement et les tests se font dessus.
- ⚠️ La **documentation technique** (adresses, schémas) n'est **pas publique** : elle est dans le compte Henrri. La page d'aide « Avez-vous une API ? » refuse les accès automatiques.
- Facturation électronique : Henrri annonce la **réception** des e-factures en septembre 2026 et l'**émission** en septembre 2027. Les ventes aux particuliers (B2C) ne sont pas des e-factures, elles relèvent de l'e-reporting : à confirmer avec le comptable.

**Décisions tranchées (2026-10-12, réponses du client au [questionnaire](docs/HENRRI_QUESTIONNAIRE.md)) :**

- [x] **Moment de la facture** : **une seule facture, quand la commande est entièrement payée** (y compris une commande mixte CB + virement).
- [x] **Numérotation : Henrri**, jamais le site. Le site garde sa référence de commande et stocke le numéro Henrri de la facture.
- [x] **Contenu** : les **lignes de la commande** (désignation, référence, quantité, prix HT, taux de TVA) + une ligne **frais de port**, montants figés sur la commande. Pas de synchronisation du catalogue.
- [x] **Clients** : chaque acheteur est créé dans Henrri (nom, adresse de facturation, e-mail). Henrri devient **sous-traitant RGPD** → l'ajouter à `/confidentialite` et au registre (dans cette story).
- [x] **Remboursements → avoirs** automatiques (total ou partiel, à partir de la table `refunds`), dès validation dans l'admin.
- [x] **Gun Art** : **facture de SCS Firearms pour le prix total** ; l'artiste facture ensuite sa part à SCS Firearms (hors site). Pas de facture de mandataire ni de commission.
- [x] **Envoi au client** : **par le site** — facture disponible dans « Mes commandes » + lien dans un e-mail SCS Firearms, si l'API Henrri permet de récupérer le PDF ; à défaut, envoi par Henrri.
- [x] **Pack** : **gratuit au démarrage** (25 factures / mois), montée de palier selon le volume ; un manque de crédits met la facture en attente sans bloquer la vente.
- [x] **Commandes antérieures** : Henrri mis en service **avant l'ouverture** de la boutique, rien à rattraper.
- [x] **E-reporting** : **par Henrri**.

**Points levés par la documentation de l'API (2026-10-14, spec versionnée dans [`docs/henrri/`](docs/henrri/README.md)) :**

- [x] **Un avoir coûte 8 crédits**, comme une facture (tout document comptable finalisé). Brouillons, modifications et lectures sont gratuits.
- [x] **PDF récupérable** (`POST /documents/{id}/pdf/url`, URL valable 10 min) → **envoi par le site** confirmé ; PDF demandé à Henrri au clic, jamais stocké.
- [x] **Flux en trois temps** : brouillon vide, puis une requête par ligne, puis finalisation (le numéro naît là). **Aucun champ de référence externe** sur un document : l'idempotence repose sur l'id du brouillon, enregistré chez nous dès sa création.
- [x] **Chronologie imposée** : un document comptable daté avant le dernier finalisé est refusé → la file traite dans l'ordre, à la date du jour.
- [x] **Webhooks signés** (HMAC-SHA256) : non nécessaires au départ.
- [ ] Facture d'acompte pour un acheteur professionnel qui paie avant livraison : non retenue (« une facture à la fin »), à reconfirmer avec le comptable si un client pro le demande.
- [ ] `FIRST_ACCOUNTING_DOCUMENT_MONTH` (premier document du mois à confirmer) : drapeau absent de la spec, à vérifier sur le bac à sable.

**Accès (2026-10-14)** : bac à sable ouvert, clé API « site internet » créée (`clientId`). ⚠️ **`clientSecret` introuvable** : le seul secret obtenu est celui du webhook (HMAC), refusé par `POST /v1/users/authenticate` (401 / `invalid_client`). Question posée à Henrri / Fred. **Le code avance sans** ; seule la passe réelle en dépend.

**Décisions de conception (2026-10-14, validées par Franck) :**

- **Snapshot de commande enrichi** : `items_json` ne portait ni le taux de TVA ni la remise VIP par ligne, et la répartition des frais de port entre taux n'était pas gardée. Ajout de `vatPct` + `discountHt` par ligne et d'une colonne `shipping_portions`. Une commande sans ces champs est **non facturable** (jamais une facture fausse) ; rien à rattraper en production.
- **Schéma** : colonnes `henrri_*` de `orders` et table `invoices` (inutilisées, vides) **supprimées**, remplacées par **`henrri_documents`** (une ligne par facture **ou** avoir : `kind`, `refund_id`, `status` pending / draft / finalized / blocked, `henrri_document_id`, `henrri_number`, `expected_total_ttc`, relances) + `users.henrri_customer_id`. Tous les acheteurs sont `individual` (pas de raison sociale ni de SIRET dans nos adresses).
- **Garde-fou au centime** : Henrri recalcule la TVA ; si son total diffère du nôtre, la facture n'est **pas finalisée** (`blocked`, visible dans l'admin) — avant de coûter 8 crédits ou de figer un document faux.
- **Avoir partiel** sur une commande à plusieurs taux : **réparti au prorata des taux de la facture** (avoir total = facture à l'identique). À faire confirmer par le comptable à l'occasion.
- **Paiement enregistré dans Henrri** (CB / virement), sinon Henrri relancerait un client qui a payé. Paiement mixte : mécanique à vérifier sur le bac à sable.
- **Deux PR** : (1) snapshot enrichi + schéma + client Henrri simulé ; (2) file de traitement, admin, « Mes commandes », e-mail, RGPD, passe réelle sur le bac à sable.

**Avancement :**

- [x] **PR 1** (`feat/story-12.6-henrri-foundation`, 2026-10-14) : spec versionnée, snapshot enrichi (migration 0018), `henrri_documents` + `users.henrri_customer_id` (0019 suppressions, 0020 création), constructeurs de facture et d'avoir (fonctions pures), client HTTP Henrri (jeton, erreurs, clients, documents, lignes, PDF), configuration facultative, `pnpm henrri:check` (lecture seule, aucun crédit).
- [x] **PR 1 mergée** (#128, 2026-10-14).
- [x] **PR 2** (`feat/story-12.6-henrri-invoicing`, 2026-10-14) : file de traitement (`henrri_documents`, migrations 0021–0022 `payment_recorded_at` / `customer_notified_at`) déclenchée par la commande entièrement payée et par le remboursement abouti ; avoir après la facture ; paiement enregistré après finalisation (CB puis virement) ; garde-fou au centime ; reprise d'un brouillon abandonné sans double facture ; formulaire de remboursement qui propose le montant exprimable le plus proche ; admin (documents, cause du blocage en clair, « Relancer la facturation », carte « Factures à traiter » + filtre `?invoices=attention`) ; « Mes commandes » (PDF à la demande via Henrri) ; e-mail « facture / avoir disponible » ; Henrri dans `/confidentialite` ; `pnpm henrri:sync` ; `DEPLOY.md`. **Passe réelle sur le bac à sable réussie** : facture 26-10-5 à 1 337,18 € au centime (3 lignes à 0,33 €, remise VIP, port), paiement mixte 112,18 € CB + 1 225 € virement, avoir 26-10-6 de 50 €, PDF réels, e-mail, 3ᵉ passe sans effet.
- **Audit complet de la partie Henrri (2026-10-14, 4 audits : sécurité/RGPD, file, argent/facturation, conformité API/tests)** — rien de critique côté accès ni secrets ; défauts à corriger dans la #129 : double facture possible si Henrri est lent (pas de délai, réservation non protégée), **limite Henrri de 100 appels / heure** (arrêter la passe au premier 429, économiser les appels), `PUT` client qui remplace toute la fiche, mise en file non atomique, facture émise qui repasse « bloquée », classement des erreurs, recherche d'articles limitée à la 1ʳᵉ page, plafonds des avoirs, cascade de suppression. **Décisions (Franck, 2026-10-14)** :
  - [x] **Avoir partiel = articles choisis** : l'admin coche les articles (et quantités) retournés, l'avoir reprend **leurs** taux de TVA ; le **prorata** reste réservé aux **gestes commerciaux**. Point à confirmer avec le comptable à l'occasion.
  - [x] **Trop-perçu** (virement supérieur au dû) : son remboursement **ne génère pas d'avoir** ; les avoirs sont **plafonnés** à la facture.
  - [x] **E-mail de l'acheteur non transmis à Henrri** (non obligatoire sur une facture, et le site prévient lui-même le client) ; `/confidentialite` mise à jour en conséquence.
- [x] **Correctifs de l'audit livrés dans la #129 (2026-10-14)** : délai de 30 s par appel, jeton de réservation vérifié à chaque écriture, passe arrêtée au premier incident (limite de 100 appels / heure), brouillon juste finalisé tel quel, fiche client relue puis réécrite seulement si l'adresse change (sans e-mail), rattrapage des documents manqués, facture émise jamais rétrogradée (mise « en attente » d'un admin si le règlement coince, paiement daté du jour réel), recherche d'articles paginée, PDF : 503 propre et taille plafonnée, `https` obligatoire, erreurs internes stockées sous un code, suppression d'une commande comptabilisée interdite ; **remboursements en trois natures** (retour d'articles au taux de chaque article, geste commercial au prorata du reste, trop-perçu sans avoir), avoirs plafonnés à la facture, montants proposés plafonnés au canal ; tests de composant des écrans admin et « Mes commandes », recoupement avec les totaux réels de Henrri.
- [ ] **Points à confirmer avec le comptable** (relevés par l'audit, rien à coder tant qu'il n'a pas répondu) :
  - **Gun Art** : SCS facture le prix total — taux de 20 % ou régime de la marge (art. 297 A CGI) ? Les œuvres ont leur propre `vat_pct` (20 par défaut).
  - **Date de livraison** : la facture part au paiement, l'arme part après la vérification légale ; mention de la date de livraison si elle diffère ?
  - **Acheteurs professionnels** : tous les clients sont créés « particuliers » (pas de raison sociale ni de SIREN), à revoir si des pros achètent (réforme 2026).
  - **E-reporting B2C** : Henrri annonce l'émission en septembre 2027 — calendrier réellement couvert ?
  - **Libellé de la remise VIP** (« Remise VIP — article », ligne négative au taux de l'article) et **montants de remboursement ajustés d'un centime** quand Henrri ne peut pas exprimer le montant exact.
- [ ] **Faible, non traité volontairement** : `round2` arrondit en flottant (1,005 → 1,00) ; appliqué une seule fois puis figé sur la commande, il reste cohérent partout — à passer en centimes entiers lors d'un futur chantier « prix ».
- [x] **Registre des traitements** (`docs/REGISTRE_TRAITEMENTS_RGPD.md`, 12.7e) : Henrri y figure comme sous-traitant. Formulation d'origine — « Facturation : établissement et conservation des factures et avoirs ; données : nom, adresse de facturation, e-mail, détail de la commande et règlement ; sous-traitant : Henrri (groupe Rivalis) ; durée : 10 ans (L123-22 C. com.) ».
- [ ] **Production** : clé API Henrri de production + choix du pack (client).
- ✅ **Accès API obtenus** (2026-10-14) : `clientSecret` généré avec le webhook (le secret de 88 caractères affiché d'abord était celui du webhook seul). `pnpm henrri:check` vert. Bac à sable : facture = type 1, avoir = type 2, ligne « Article » = 3, CB = mode 3, virement = mode 4, crédits illimités.

**Passe sur le bac à sable (2026-10-14)** — documents de test finalisés 26-10-1 à 26-10-4 (indélébiles, compte de test seulement), client fictif « Bac à sable » :

- [x] **Articles** : Henrri ne facture que des articles de son catalogue, **ne réutilise jamais un article donné « en ligne »** (refus `ITEM_DUPLICATE`) et exige une **catégorie**. → le client cherche l'article par référence exacte (recherche floue côté Henrri) ou le crée une fois dans la catégorie « Produits » par défaut, puis facture par `itemId`. Lignes sans SKU : articles fixes `PORT`, `REMISE-VIP`, `REMBOURSEMENT`. Une ligne garde **son** libellé, son prix et son taux, quel que soit l'article.
- [x] **Remise VIP en ligne négative** : acceptée.
- [x] **Paiement mixte** : payer l'échéance du montant CB avec `ecartDueDate` crée une échéance du reste, payée ensuite par virement → facture `paid` (visible via `GET /documents/{id}/all-included`, pas via `GET /documents/{id}`). ⚠️ Un paiement enregistré sur un **brouillon** le rend **non supprimable** → n'enregistrer un paiement qu'après la finalisation.
- [x] **Premier document du mois** : aucune confirmation demandée (`confirmFirstOfMonth` n'existe pas). Numérotation `AA-MM-n`.
- [x] **Erreurs** : le code métier arrive dans `errorCode` ; les erreurs de validation listent les champs.
- [x] **Mode TTC inutilisable par l'API** (le prix d'une ligne est lu HT même sur un document TTC). Henrri garde en revanche le **HT à 8 décimales** → avoirs saisis en HT = TTC / (1 + taux) : un avoir partiel de 100 € sur deux taux tombe juste.
- [x] **Arrondi de la TVA — DÉCIDÉ (Franck, 2026-10-14) : le site calcule la TVA par taux**, comme Henrri (somme des HT du taux, TVA arrondie une fois, demi-centime vers le haut — vérifié sur le bac à sable). `computeVatTotals` (partagé) sert au total du panier, à la répartition CB / virement (le virement est calculé sur ses lignes, la CB prend le reste : les deux font toujours le total de la facture — ils pouvaient déjà différer d'un centime) et à la vérification de la facture. Le TTC affiché par ligne reste indicatif.
- [x] **Montants de remboursement — DÉCIDÉ (Franck, 2026-10-14)** : Henrri arrondit HT et TVA séparément, donc à 20 % environ un montant TTC sur six n'a aucun HT correspondant (33,33 €). L'avoir est saisi au HT **en centimes** qui retombe pile sur la part remboursée (`htCentsForTtc`), un centime passant d'un taux à l'autre si besoin ; un montant inexprimable est refusé et **`nearestExpressibleRefunds` donne les montants valides les plus proches, que le formulaire de remboursement proposera (PR 2)**. Vérifié sur le bac à sable (1,02 € et 33,33 € sur deux taux, 50 € et 33,34 € sur un).

**Conception (rappel) :**

- **File d'attente avec relances**, sur le modèle de l'e-mail de confirmation (`confirmation_sent_at`, `ORDER_CONFIRMATION_RETRY_MINUTES`). Une facture Henrri qui échoue (API indisponible, crédits épuisés) **ne bloque jamais une vente**. Elle repart plus tard, et un compteur dans le tableau de bord signale les factures en souffrance.
- **Idempotence** : une relance lit d'abord le brouillon chez Henrri (gratuit) ; déjà finalisé → on récupère le numéro ; sinon il est supprimé et recréé. Aucun doublon possible sur un document finalisé.
- **Secrets** dans `.env` (`HENRRI_CLIENT_ID`, `HENRRI_CLIENT_SECRET`, `HENRRI_WEBHOOK_SECRET`, `HENRRI_BASE_URL` = `https://api-sandbox.henrri.io` ou `https://api.henrri.io`). Jeton gardé en mémoire et renouvelé avant expiration. Jamais journalisé.
- **Admin** : sur la fiche commande, le numéro de facture Henrri, son statut et un bouton « Relancer la facture ».
- **Tests** : client HTTP Henrri simulé dans la CI ; passe réelle sur le bac à sable avant la production.

**Attendu du client :**

- un accès au **bac à sable** Henrri (`clientId` / `clientSecret`) et le lien vers la documentation de l'API ;
- les réponses aux décisions ci-dessus, Gun Art et e-reporting avec son **comptable** ;
- plus tard, les identifiants de **production** et le choix du pack.

**Story 12.7** — Journalisation pour diagnostiquer les remontées de Fred et Stéphane — ✅ **LIVRÉE** (2026-10-19 ; cadrée le 2026-10-15) _(créée le 2026-10-15, demande de Franck)_

> Besoin : quand Fred ou Stéphane remontent un problème (« Mme X n'a pas reçu son e-mail », « le paiement de la commande 0B7D1F3E est resté bloqué », « la facture n'est pas partie »), pouvoir **retrouver vite et sûrement ce qui s'est passé**, pour cette commande ou ce client, sans fouiller des logs bruts sur le serveur.

**Existant (story 7.2)** : logs Pino JSON sur stdout (`service`, `env`, `reqId` propagé depuis `x-request-id`), redaction des secrets, alerte e-mail throttlée sur les 5xx, `auditLogs` pour certaines actions admin. **Manques** : les logs vivent dans la sortie des conteneurs (perdus à la rotation ou à la recréation, illisibles pour Fred et Stéphane) ; pas de recherche par commande, client ou e-mail ; pas de fil des événements métier d'une commande (paiement, Stripe, virement, documents légaux, expédition, e-mails envoyés ou échoués, facturation Henrri) ; erreurs du navigateur invisibles.

**Décisions tranchées avec Franck (2026-10-15) :**

- **Logs techniques → journald du serveur.** Driver de logs Docker `journald` sur les services de `docker-compose.prod.yml` : les logs survivent aux recréations de conteneurs (aujourd'hui perdus à chaque déploiement), recherche par `reqId` avec `journalctl`. Conservation **14 jours** (`MaxRetentionSec` + plafond de taille dans `journald.conf`). 0 €, aucun nouveau service, données sur le serveur en UE. Réservés à Franck ; Loki + Grafana et les services gérés (Better Stack, Axiom) écartés pour l'instant.
- **Historique de commande → on étend `audit_logs`, pas de table `order_events`.** `audit_logs` trace déjà `order.created`, `payment.stripe.init`, virement déclaré / rapproché, expédition, documents validés / rejetés, remboursements, `henrri.retry`, mais rattachés au paiement, à l'envoi ou au document. Ajout des colonnes **`order_id`** et **`req_id`** (indexées) et d'un **résultat** (succès / échec), reprise des lignes existantes quand l'`order_id` se déduit de l'entité, puis branchement des événements manquants (webhooks Stripe, e-mails, facture / avoir Henrri émis, changements de statut). Un seul journal, aucune écriture en double.
- **Onglet « Historique » sur la fiche commande admin**, visible par **tous les admins** (Fred et Stéphane le sont ; pas de nouveau rôle). Fil chronologique lisible (quoi, quand, par qui, résultat), avec le `reqId` affiché pour remonter aux logs techniques. Pas de suivi côté client pour l'instant.
- **E-mails → envois tracés + webhook Brevo.** Chaque envoi est journalisé (type, destinataire, succès ou échec, `messageId` renvoyé par le SMTP Brevo), rattaché à la commande ou à l'utilisateur. Un **webhook Brevo** (authentifié, idempotent) remonte les rejets définitifs, le spam et les blocages, retrouvés par `messageId`, pour répondre « parti, mais refusé par sa boîte mail ».
- **Erreurs du navigateur → oui, panier, tunnel et paiement seulement.** Point d'entrée public **limité en débit**, sans authentification, charge utile bornée et validée, valeurs de formulaire jamais envoyées ; les erreurs atterrissent dans les logs techniques avec le `reqId`.
- **RGPD : conservation par catégorie**, appliquée par une **purge quotidienne** :
  - logs techniques : **14 jours** ;
  - historique d'une commande (e-mails compris) : **conservé avec la commande, 10 ans**, **sans IP ni user-agent** ;
  - connexions, sécurité et e-mails hors commande : **1 an** (fourchette CNIL de 6 mois à 1 an).
  - Minimisation : jamais de contenu de document, de données bancaires ni de mot de passe ou jeton. Les durées vont dans `/confidentialite` (ligne « Journal des opérations sensibles », encore « À compléter ») et au registre.

**Découpage :**

- [x] **12.7a — Logs techniques persistants** : driver `journald` en prod, rétention 14 jours, revue des niveaux de log (Henrri, Stripe, suivi colis). _Livré 2026-10-17 : ancre `x-logging` sur les 8 services, `infra/journald/scs-firearm.conf` (14 j, plafond 2 Go), `just journal <texte>`, procédure dans `docs/DEPLOY.md` § Logs ; une ligne par document Henrri (émis = info ; bloqué, en attente ou reporté = warn), par événement Stripe reçu, paiement et remboursement mis à jour (montant insuffisant = error, signature refusée ou objet inconnu = warn), par colis livré ou suivi en échec, toujours avec l'`orderId`. Reste en prod : installer le fichier journald (§ Logs)._
- [x] **12.7b — Historique de commande** : migration `audit_logs` (`order_id`, `req_id`, résultat) + reprise de l'existant, un helper unique d'écriture d'événement appelé depuis les services, événements manquants, onglet « Historique » admin.
  _Schéma validé (Franck, 2026-10-18)_ : `order_id` = clé étrangère vers `orders`, **ON DELETE SET NULL**, indexée (`req_id` indexé aussi, sans clé étrangère) ; **`result`** = enum `success` | `failure`, défaut `success`, et **`error`** = code court (ex. `henrri.timeout`), **jamais de données personnelles** ; reprise de l'existant : `new_value->>'orderId'`, sinon la commande de l'entité (envoi, remboursement, paiement CB / virement), **NULL sinon** — les documents légaux appartiennent au client, pas à une commande, et restent à NULL (leurs effets sur une commande sont tracés par les changements de statut). Le `req_id` est pris automatiquement dans le contexte de la requête (`AsyncLocalStorage`), absent pour les tâches planifiées. Les événements d'une commande ne gardent ni IP ni user-agent.
  _Livré 2026-10-18 : migration 0025 (colonnes, index, reprise, `created_at` en `clock_timestamp()` pour garder l'ordre des événements d'une même transaction) ; `recordAuditEvent` / `recordAuditEvents` = seule écriture d'audit, partout ; nouveaux événements : changements de statut paiement / expédition / conformité (`order.payment.received`…, une fois chacun, en « système »), facture / avoir Henrri émis (avec numéro), bloqué ou en attente (code d'erreur seul ; un simple report n'est pas tracé), carte refusée (code Stripe, jamais le message), remboursement confirmé ou refusé par le webhook ; `GET /api/admin/orders/:id/history` et onglet « Historique » de la fiche commande (composant `AdminTabs` accessible). Hors périmètre : écart de montant détecté à l'import d'un relevé bancaire (une ré-importation le dupliquerait) ; les e-mails arrivent avec la 12.7c._
- [x] **12.7c — E-mails** : journalisation de chaque envoi + webhook Brevo (rejets, spam, blocages).
  _2026-11-17 — **Brevo remplacé par Mailjet** (décision Franck) et **indépendance du fournisseur rétablie** : le webhook, ses codes et les libellés de l'historique étaient taillés pour Brevo. Désormais `apps/api/src/email-delivery/` (contrat neutre + un adaptateur par fournisseur, choisi par `EMAIL_PROVIDER`), route `POST /api/webhooks/email`, secret `EMAIL_WEBHOOK_SECRET` (Mailjet le présente en Basic auth), codes `delivery.<issue>`, et **identifiant de suivi généré par nous** (UUID journalisé dans `message_id`, transmis par l'en-tête `X-MJ-CustomID`) au lieu du `Message-ID` SMTP. Issues suivies : remis, rejet définitif, bloqué, spam. Newsletter : driver `mailjet` (listes `NEWSLETTER_LIST_ID_*`, clés `MAILJET_*`). Le nom du fournisseur n'apparaît plus qu'à un seul endroit côté front (`utils/emailService.ts`). Aucune migration. Changer de fournisseur = un adaptateur + le `.env`. Mise en place du compte : checklist `docs/DEPLOY.md`._
  _Schéma validé (Franck, 2026-10-18)_ : **dans `audit_logs`** (un seul journal), nouvelle colonne **`message_id`** indexée ; chaque envoi = un événement `email.<type>.sent` ou `.failed` (code court `smtp.<code>`), acteur « système », rattaché à la commande (`order_id`), sinon à l'utilisateur (`entity_type = user`) ou au contact newsletter ; **adresse complète du destinataire** gardée dans l'événement (conservée avec la commande, 1 an hors commande — purge en 12.7e). Le **webhook Brevo** (`POST /api/webhooks/brevo`, jeton `Authorization: Bearer` = `BREVO_WEBHOOK_SECRET`, idempotent par `message_id` + type) retrouve l'envoi par son `message_id` et ajoute `email.<type>.delivered` (succès), `.hard_bounce`, `.blocked`, `.spam`, `.invalid_email`, `.error` (échecs) ; les retours passagers (soft bounce, différé) ne sont pas tracés. Les alertes internes (erreurs 5xx, SLA documents) ne sont pas journalisées : elles ne concernent aucun client. Journaliser ne doit jamais faire échouer ni renvoyer un e-mail déjà parti.
  _Livré 2026-10-18 : `deliver()` dans `email.ts` pour les 7 e-mails clients, migration 0026 (`message_id`), `POST /api/webhooks/brevo` (`email-webhook.ts`), libellés dans l'onglet Historique, mise en place du webhook dans `docs/DEPLOY.md` (checklist). **À vérifier au premier envoi réel** : que Brevo renvoie bien notre `Message-ID` SMTP dans ses rapports (procédure dans DEPLOY)._
- [x] **12.7d — Erreurs navigateur** : point d'entrée limité en débit + capture sur panier, tunnel et paiement.
  _Décisions (Franck, 2026-10-18)_ : **10 rapports par minute et par IP** ; capture des **erreurs JavaScript (non rattrapées, promesses, Vue) et réseau** (API injoignable, Stripe.js qui ne charge pas, erreur Stripe hors carte refusée / champ invalide) ; les réponses 4xx / 5xx de l'API ne sont pas renvoyées (le serveur journalise déjà ses 5xx).
  _Livré 2026-10-18 : `POST /api/client-errors` (public, limiteur à fenêtre en mémoire, 8 Ko, schéma strict, adresses e-mail et suites de chiffres masquées, chaîne de requête retirée) → `warn` « Browser error » dans journald avec le `reqId` ; front : `utils/clientErrors.ts` (une seule fois par erreur et par page, `/panier` et `/commande…` seulement), plugin `client-errors.client.ts`, `useApi` (pannes réseau), `StripeCardPayment`. Recherche : `just journal "Browser error"`._
- [x] **12.7e — Conservation et documentation** : purge quotidienne, durées dans `/confidentialite`, guide « que regarder quand on me remonte… » dans `docs/`.
  _Décisions (Franck, 2026-10-19)_ : les **10 ans** de l'historique d'une commande comptent **à partir de la date de la commande** ; **tout ce qui n'est pas rattaché à une commande** (connexions, sécurité, e-mails hors commande, actions admin sur le catalogue, les tarifs, les imports) est gardé **1 an**. Les logs techniques (14 jours) sont déjà purgés par journald (12.7a). L'anonymisation de la commande elle-même au bout de 10 ans reste hors de la 12.7.
  _Livré 2026-10-19 : `audit/retention.ts` (purge au démarrage puis toutes les 24 h ; un historique de commande part en entier, événements tardifs compris), ligne « Journal des opérations sensibles » de `/confidentialite`, guide `docs/GUIDE_REMONTEES.md` (back-office pour Fred et Stéphane, journaux pour Franck, tableau des durées). Registre des traitements rédigé dans `docs/REGISTRE_TRAITEMENTS_RGPD.md` (11 traitements, sous-traitants, durées) ; les mentions « À compléter » (identité, contrats, durées compte / pièces / audience / partenaires) attendent le client._

**Story 12.8** — Espace pro et administrations : catalogue sans prix, demande de devis, connexion par code e-mail — 📝 **CADRÉE** (2026-10-19 ; Chorus Pro tranché le 2026-10-22) _(créée le 2026-10-19, demande de Fred et Stéphane)_

> Besoin : un accès réservé aux **professionnels** (armuriers, clubs de tir, sociétés de sécurité privée) et, parmi eux, aux **administrations**. Ils ne voient **aucun prix** : ils remplissent un panier qui devient une **demande de devis** ; SCS les recontacte avec un devis où les remises sont gérées finement. Ces comptes se connectent par **mot de passe + code envoyé par e-mail**, pour qu'une personne ne puisse pas confier ses accès à quelqu'un d'extérieur. Double authentification facultative pour les particuliers.

**Existant** : un seul type de client (`users.role = customer`, à côté de `vendor` et `admin`) ; vérification légale pensée pour les particuliers (`legal-documents`, scan ClamAV, SLA) ; connexion par mot de passe seul (verrouillage anti-force brute, jetons de rafraîchissement tournants avec détection de réutilisation) ; **l'API Henrri sait créer des devis** (2 crédits par devis validé, cf. 12.6).

**Réponses de Fred et Stéphane, via Franck (2026-10-19) :**

- **Aucun prix pour tous les pros**, administrations comprises : ils veulent gérer les remises au cas par cas. **Prévoir des prix particuliers par compte pro.**
- **Types de pros** : armuriers, clubs de tir, sociétés de sécurité privée, administrations. **Justificatif de départ : le SIRET.**
- **Contrôle légal pro / administrations** : Fred et Stéphane ne seront pas consultés d'emblée ; on propose un fonctionnement et on corrige à l'usage (voir plus bas).
- **Paiement après un devis accepté** : **carte, virement et paiement à 30 jours**.
- **Un compte = une personne** (pas plusieurs acheteurs par organisation dans un premier temps). Le code par e-mail sert à empêcher qu'un agent confie ses accès à quelqu'un d'extérieur.
- **Facturation des administrations (Chorus Pro)** : Franck pose la question au comptable (Henrri dépose-t-il sur Chorus Pro, ou dépôt manuel ?).
  - _Réponse (2026-10-22)_ : les administrations seront bien facturées via **Chorus Pro**. **Dépôt manuel par SCS au début** (PDF Henrri déposé sur le portail Chorus Pro), pas d'intégration. En 12.8d : saisir sur le devis / la commande d'une administration le **code service** et le **numéro d'engagement** (bon de commande), et les reporter sur la facture Henrri.

**Propositions (validées par Franck le 2026-10-19) :**

- **Organisation à part** : une table `organisations` (raison sociale, SIRET, type `armurier` | `club` | `securite_privee` | `administration`, statut `pending` | `approved` | `rejected` | `suspended`, validée par / le, remise par défaut, paiement à 30 jours autorisé), reliée au compte, **une seule personne par organisation pour l'instant**. Ajouter plus tard plusieurs acheteurs ne demandera alors pas de reprise de données.
- **Inscription pro** : page dédiée, SIRET contrôlé (clé de Luhn), puis interrogé sur l'**API Recherche d'entreprises** de l'État (`recherche-entreprises.api.gouv.fr`, gratuite, sans clé) : établissement actif, raison sociale pré-remplie, et une **nature juridique de droit public (codes 7xxx) propose « administration »**. **Validation manuelle par SCS** dans le back-office ; tant que le compte n'est pas validé, il voit « demande en cours » et ne peut rien demander.
- **Prix masqués côté API** (pas seulement à l'affichage) pour un compte pro connecté ; les prix publics restent visibles hors connexion, comme pour n'importe quel visiteur. Le panier pro se termine par « Demander un devis » au lieu du paiement.
- **Prix particuliers** : voir « Tranché » ci-dessous.
- **Devis** : table `quote_requests` (lignes figées à la demande, statut `requested` → `in_review` → `sent` → `accepted` | `declined` | `expired` → `converted`, date de validité). SCS ajuste dans le back-office, le devis est créé et validé dans **Henrri**, son PDF est envoyé par **notre** e-mail (Mailjet, comme pour les factures : Henrri n'envoie rien). Le client **accepte depuis son espace**, ce qui crée la commande aux prix du devis ; il paie ensuite par carte, virement, ou à 30 jours si l'organisation y est autorisée (par défaut pour les administrations, sur décision de SCS pour les autres). Historique dans l'onglet « Historique » (12.7b).
- **Contrôle légal, proposé par nous** : **aucune règle automatique**. Un devis contenant des articles de **catégorie A, B ou C** ne peut être converti en commande qu'après dépôt **et validation par SCS** du justificatif correspondant, rangé sur l'organisation (réutilise `legal-documents` : scan, stockage, validation / refus). Catégorie D et articles sans catégorie : SIRET seul. Liste indicative affichée à SCS au moment de valider, **à corriger à l'usage** :
  - armurier : agrément d'armurier et, pour A et B, autorisation de commerce (AFCI) ;
  - club de tir : affiliation fédérale et autorisation préfectorale de détention au nom du club ;
  - sécurité privée : autorisation d'exercice CNAPS et autorisation de détention de l'entreprise ;
  - administration : bon de commande signé ; pour une police municipale, l'arrêté préfectoral de la commune.
- **Connexion par code e-mail** : après le mot de passe, un **code à 6 chiffres** est envoyé par e-mail (valable 10 minutes, 5 essais, envoi limité en débit, code stocké sous forme d'empreinte, jamais en clair). **Un code plutôt qu'un lien magique** : les messageries d'administration (Outlook et ses filtres anti-hameçonnage) ouvrent les liens elles-mêmes et consommeraient le lien avant l'agent, et le code fonctionne quand on lit ses mails sur un autre appareil. Obligatoire pour les comptes pro, **à chaque connexion**.
- **Double authentification des particuliers** : **facultative**, par application (TOTP, type Google Authenticator), avec des codes de secours.

**Tranché par Franck (2026-10-19) :**

- **Double authentification obligatoire pour les comptes admin SCS**, par application (TOTP) : c'est le plus robuste pour des comptes qui ont accès à tout (livrée avec la 12.8e). _Révisé le 2026-10-20 : **pas de code e-mail pour les admins** d'ici là, seulement le plafond de session de 7 jours._
- **Session d'un compte pro : 7 jours au plus**, puis nouveau code. _(Correction 2026-10-20 : les particuliers ont une session de **7 jours glissants** — `JWT_REFRESH_EXPIRES_IN=7d` —, pas 30 ; inchangée. Le plafond, lui, est absolu : compté depuis la connexion, renouvellements compris.)_
- **Table `organisations` séparée** des utilisateurs.
- **Prix particuliers** : **une remise propre à chaque pro** (taux sur le prix public HT, réglé dans le back-office), **appliquée à tout prix qu'on lui affiche** (devis, et boutique si on lui ouvre l'affichage), puis **ajustable ligne par ligne** dans le devis. D'où une option par organisation **« afficher les prix »**, **désactivée par défaut** : activée, le pro voit en boutique ses prix nets de sa remise, mais commande toujours par devis.


**Découpage proposé :**

- [x] **12.8a — Connexion par code e-mail** ✅ _(codée le 2026-10-20)_
  - **Plafond de session** : colonne `refresh_tokens.session_expires_at` (migration 0028), fixée à la connexion, recopiée à chaque renouvellement, aucun renouvellement ne la dépasse. **Admins : 7 jours** ; particuliers : NULL, inchangés. Les pros de la 12.8b s'y ajouteront (`sessionExpiryFor`, `auth/tokens.ts`).
  - **Code e-mail** : table `login_challenges` (migration 0029). Mot de passe juste → pas de session, un défi + un code à 6 chiffres par e-mail (10 min, 5 essais, 3 envois au plus, une minute entre deux) ; `POST /auth/login/verify` ouvre la session, `POST /auth/login/resend` remplace le code. Code gardé en **HMAC** (clé dérivée du secret JWT par HKDF : aucune variable de plus), jeton de défi haché, consommation atomique. Purge quotidienne un jour après expiration. Journal : `user.login` (`method: password+email_code`), `user.login_code_failed` / `_exhausted` / `_resent`, envoi `email.login_code.sent`.
  - **Front** : étape « code » sur `/connexion` (saisie `one-time-code`, espaces tolérés, essais restants, renvoi, retour au mot de passe quand le code ne peut plus servir). Le jeton de défi reste dans un **cookie httpOnly** limité à `/bff/auth/login` : le JavaScript ne le voit jamais. Vérifié en navigateur de bout en bout (Mailpit), 375 px compris.
  - **Aucun compte ne l'exige encore** : `auth/login-code-policy.ts` répond non pour tous ; la **12.8b** la basculera pour les membres d'une organisation.
  - Trouvé en route : les routes d'authentification du BFF emballent le corps d'erreur de l'API sous `data` → `apiErrorCode` / `apiErrorField` lisent les deux formes.
- [x] **12.8b — Comptes pro** ✅ _(codée le 2026-10-21)_ : `organisations`, inscription avec SIRET + API Recherche d'entreprises, validation / refus / suspension dans le back-office, e-mails de suivi.
  _Décisions (Franck, 2026-10-21)_ :
  - **Lien compte → organisation** : `users.organisation_id` (clé étrangère, nullable), **unique pour l'instant** (une personne par organisation ; retirer l'index suffira pour plusieurs acheteurs). **Pas de nouveau rôle** : un pro reste `customer` ; « pro » = rattaché à une organisation. Le code e-mail (12.8a) et le plafond de session de 7 jours s'appliquent dès le rattachement, quel que soit le statut.
  - **Inscription** : page dédiée qui crée compte + organisation, **et** demande depuis l'espace d'un particulier déjà inscrit (son compte bascule, ses commandes restent).
  - **API Recherche d'entreprises** : le SIRET doit passer la clé de Luhn ; si l'API est en panne ou ne trouve pas l'établissement, la demande est **acceptée mais marquée « non vérifiée »** pour SCS, qui valide toujours à la main. Ce que l'API a renvoyé (nature juridique, NAF, adresse, état actif) est gardé avec l'organisation.
  - **En attente / suspendu / refusé** : connexion possible (avec code), historique visible, mais **aucune demande de devis** ; un bandeau dit pourquoi. Refus et suspension : motif envoyé par e-mail.
  _Livré 2026-10-21_ : migration **0030** (`organisations` : SIRET unique sauf refusé, réponse du registre gardée, dernière décision, remise, 30 jours, « afficher les prix » ; `users.organisation_id` unique). SIRET contrôlé par la clé de Luhn (exception La Poste) dans `shared` ; `organisations/registry.ts` interroge l'API Recherche d'entreprises (5 s au plus, jamais bloquant). API : `GET /api/organisations/lookup` (préremplissage, nature 7xxx → administration), `POST /signup` (compte + organisation, sans session), `POST /request` (un particulier bascule ; ses sessions ouvertes sont plafonnées à 7 jours ; une demande refusée peut être remplacée), `GET /mine` ; back-office `/api/admin/organisations` (liste, fiche, valider avec conditions — 30 jours précoché pour les administrations —, refuser / suspendre avec motif, rétablir, `PATCH` des conditions), chaque décision journalisée et envoyée par e-mail au membre ; alerte « [À valider] » aux admins. Le code e-mail et le plafond de 7 jours s'appliquent à tout membre d'une organisation. Front : `/pro/inscription` (lien depuis `/inscription`), encart « compte professionnel » dans `/compte`, écran **Comptes pro** du back-office (composant `AdminDrawer` réutilisable). Vérifié en navigateur de bout en bout (vrai registre, code Mailpit, validation, 375 px).
  _Reste ouvert_ : les événements d'une organisation suivent la règle « hors commande = 1 an » de la 12.7e (à revoir si SCS veut garder plus longtemps l'historique des décisions) ; les pages « Documents » et « Virements » ont encore leur propre copie du panneau latéral (à passer sur `AdminDrawer` au fil de l'eau).
- [x] **12.8c — Catalogue sans prix et demande de devis** ✅ _(codée le 2026-10-21)_ : prix retirés des réponses API pour les pros (ou remplacés par leurs prix nets si l'option « afficher les prix » est activée), panier → demande de devis, suivi des demandes dans l'espace pro.
  _Décisions (Franck, 2026-10-21) — révisent le « prix masqués côté API » du cadrage_ :
  - **Catalogue pro à part, accessible seulement à une organisation validée** (en attente ou suspendue : bandeau « accès après validation »). Il contient les **articles réservés aux pros** (ex. gilets pare-balles) **et le catalogue armurerie public**, sans prix (ou les prix nets du pro si « afficher les prix » est activé), commandés par devis. Ses routes exigent un pro validé et ne sont jamais mises en cache. Le catalogue public reste tel quel, prix publics compris : la question du masquage ne se pose plus là.
  - **Marquage** : colonne `products.audience` (`public` | `pro`), réglable dans la fiche produit et dans l'aller-retour Excel. Un article `pro` ne doit apparaître **nulle part** côté public : liste et fiche boutique, recherche, produits associés, sitemap, `llms.txt`, données structurées (tests dédiés pour chaque route).
  - **Lignes** : une seule table `quote_request_items` qui fige la demande (produit, variante, références, nom, quantité, catégorie légale, prix public HT de référence, TVA) ; les colonnes du devis (prix proposé, remise de ligne) existent dès maintenant, vides jusqu'à la 12.8d.
  - **Deux circuits pour un pro connecté** : tout article **armurerie** (catalogue pro, ou boutique publique où le bouton devient « Ajouter à ma demande de devis ») va dans sa **demande de devis** ; les **pièces de collection et les tirages Gun Art** restent en **achat classique** (panier, prix public, paiement direct, réservation habituelle), comme pour un particulier. D'où un panier de devis séparé (`quote_basket_items`), le panier existant étant inchangé ; pour un pro, le panier payant refuse les articles armurerie.
  - _Schéma validé (Franck, 2026-10-21, après contrôle)_ : **`quote_basket_items`** (pro × variante, quantité, sans prix ; vidé à l'envoi) ; **`quote_requests`** (numéro, organisation, demandeur, message, statut — enum complet `requested` → `in_review` → `sent` → `accepted` | `declined` | `expired` → `converted`, + `cancelled` —, validité vide jusqu'en 12.8d) ; **`quote_request_items`** (lignes figées : liens produit / variante en SET NULL + copie nom, références, catégorie légale, quantité, prix public HT de référence et TVA réservés au back-office ; prix proposé et remise de ligne vides jusqu'en 12.8d). Corrections du contrôle : **pas de lien Henrri sur la demande** — le devis Henrri ira dans `henrri_documents` (type « devis » + lien vers la demande, en 12.8d) pour garder une seule file Henrri ; numéro par **séquence Postgres**, préfixe de l'année, sans remise à 1 ; panier de devis limité aux articles armurerie publiés (ni collection ni Gun Art) et aux organisations validées, **vérifié par l'API** ; 9 999 unités par ligne, 200 lignes par demande ; envoi atomique (demande + lignes + panier vidé dans une transaction).
  - **Conservation** : une demande jamais convertie est purgée **3 ans après sa dernière activité** (durée CNIL des prospects entre professionnels) ; une demande convertie suit sa commande (10 ans). À ajouter à `/confidentialite` et au registre RGPD.
  - Réglés par Claude : numéro lisible `DR-AAAA-NNNN` (distinct du numéro Henrri), message libre du client, annulation par le client tant que la demande n'est pas en cours de traitement, enum des statuts complet dès la migration.
  _Livré 2026-10-21_ : migrations **0031** (`products.audience`) et **0032** (`quote_basket_items`, `quote_requests`, `quote_request_items`, séquence des numéros). Côté public, une seule condition `publiclyVisible()` garde toutes les lectures de produits (liste, fiche, recherche, facettes, collection, sitemap, produits associés, panier classique), vérifiée par un test anti-fuite. Marquage « Réservé pro » : fiche produit, colonne de la liste, colonne Excel (oui / non / vide = inchangé). API `/api/pro/*` (membre d'une organisation **validée**, relu en base à chaque appel, réponses jamais mises en cache) : catalogue (liste et fiche publiques réutilisées, visibilité pro ; **aucun prix public** ; prix nets si « afficher les prix » ; **filtres de prix ignorés** — ils trahiraient le prix par dichotomie), panier de devis, envoi atomique `DR-AAAA-NNNN`, suivi, annulation tant que la demande est `requested`. Back-office `/api/admin/quote-requests` + écran **Devis** (lignes, prix publics de référence, conditions de l'organisation, « Prendre en charge » → `in_review`). E-mails : accusé au pro, alerte aux admins. Purge à 3 ans ; `/confidentialite` et registre (traitement 12) à jour. Front : `/pro/catalogue`, fiche pro, `/pro/demande`, `/pro/demandes`, bouton « Ajouter à ma demande de devis » dans la boutique (sauf pièces de collection ; le stock ne bloque pas un devis), liens dans l'encart pro de `/compte`. Vérifié en navigateur de bout en bout (375 px + back-office). En passant : `.sr-only` défini une fois dans `main.css` (12 copies locales retirées ; il manquait sur les nouvelles pages).
  _Reste ouvert (pour la 12.8d)_ : sur la fiche boutique, un pro voit encore la mention « vérification de vos documents après la commande » et la liste des pièces d'un particulier (CNI, SIA…) — à remplacer par le justificatif de l'organisation quand la 12.8d posera le contrôle A / B / C ; les styles de tableau / onglets / panneau des écrans admin restent copiés page par page.
- [x] **12.8d — Devis et commande** : traitement back-office (lignes, remises, validité), devis Henrri + PDF, acceptation par le client → commande, paiement carte / virement / 30 jours, blocage tant que le justificatif A / B / C n'est pas validé. Administrations : code service + numéro d'engagement saisis et reportés sur la facture (dépôt Chorus Pro manuel par SCS). — ✅ **LIVRÉE** (12.8d-1 #179, 12.8d-2 #181, restes #182 ; cadrée le 2026-10-25)
  _Décisions (Franck, 2026-10-25)_ :
  - **Justificatifs A / B / C** : des pièces **rangées sur l'organisation** (et non sur la personne), avec des **types pro** (agrément d'armurier, AFCI, affiliation fédérale, autorisation préfectorale, CNAPS, bon de commande signé, arrêté préfectoral…), passées par le **même circuit** que les pièces des particuliers (scan ClamAV, stockage, validation / refus, expiration). Sur le devis, SCS coche **« justificatifs suffisants »** au vu de la liste indicative du cadrage ; tant que la case n'est pas cochée, un devis qui contient du A, B ou C **ne peut pas être accepté**. Catégorie D et articles sans catégorie : SIRET seul.
  - **Stock** : **vérifié et décrémenté à l'acceptation**, rien n'est réservé à l'envoi du devis. Stock insuffisant à l'acceptation → refus clair, SCS révise le devis.
  - **Port** : **pré-calculé** avec la grille actuelle (12.3), puis **modifiable** par SCS sur le devis.
  - **Paiement à 30 jours** : choisi **par organisation** avec `organisations.net30_allowed` (existant, inutilisé jusqu'ici). Organisation « sur facture » → 30 jours ; sinon paiement immédiat par carte ou virement, comme une commande classique.
  - **Organisation « sur facture »** : **expédition dès les justificatifs validés**, sans attendre le paiement ; **facture émise à l'expédition**, échéance à 30 jours ; **jamais d'annulation automatique** (le balayage des impayés de la 12.9a ne la touche pas) ; **rappel à J+25**, puis **« en retard »** dans le back-office.
  _Réglés par Claude (non contredits)_ :
  - **Deux PR** : **12.8d-1** = traitement du devis dans le back-office (prix proposé, remise de ligne, port, validité, « justificatifs suffisants »), devis Henrri (`quotation`, `validate`), PDF envoyé par **notre** e-mail (Mailjet), expiration à la date de validité ; **12.8d-2** = acceptation → commande, paiement (carte / virement / 30 jours), justificatifs de l'organisation, code service + numéro d'engagement.
  - **La commande naît d'un chemin dédié** : ni le panier, ni la remise VIP (les prix sont ceux du devis, figés). Le client Henrri est l'**entreprise** (raison sociale, SIRET), pas la personne.
  - **La facture reste produite par notre `buildInvoiceDraft`** (pas de `transform-to-invoice` Henrri) : une seule façon de facturer, des montants figés par le site et contrôlés comme aujourd'hui.
  - **Code service et numéro d'engagement** : saisis par le client **à l'acceptation** (texte libre, facultatifs, pour toute organisation), recopiés dans le **sous-titre** de la facture Henrri ; SCS dépose ensuite le PDF sur Chorus Pro à la main.
  - **Fiche boutique d'un pro** : la mention « vérification de vos documents après la commande » et la liste des pièces d'un particulier sont remplacées par le justificatif de l'organisation (reste ouvert de la 12.8c).
  _Faits relevés dans le code_ : `net30_allowed` n'est lu nulle part ; une facture n'est émise qu'à **paiement complet** (à ouvrir pour le « sur facture ») ; `legal_documents.user_id` est obligatoire, sans lien organisation ; `henrri_documents.order_id` est obligatoire et `kind` ne connaît que `invoice` / `credit_note` ; le client Henrri n'a pas encore de méthode de devis (l'API offre `quotation`, `validate`, `transform-to-invoice`).
  _Schéma 12.8d-1 validé (Franck, 2026-10-25)_ : `henrri_documents` — `kind` gagne `quotation`, `order_id` devient facultatif, nouveau `quote_request_id` (exactement un des deux renseigné, contrainte de contrôle) ; `quote_requests` — port proposé, total figé, « justificatifs suffisants » (par / le), date d'envoi. **Ajouts validés en cours de route** : adresse de facturation **structurée sur l'organisation** (préremplie depuis le registre, réglée par SCS ; Henrri l'exige) et lien vers le client Henrri de l'organisation (`henrri_customer_id` + empreinte, comme pour `users`).
  - [x] **12.8d-1 — Devis dans le back-office et chez Henrri** ✅ _(codée le 2026-10-25)_ : migration **0038**. À la prise en charge, chaque ligne part du prix public moins la remise de l'organisation, le port de la grille, une validité de 30 jours ; SCS ajuste ligne par ligne (remise ou prix), le port TTC (réparti par taux de TVA comme une commande), la date de validité et coche « justificatifs suffisants » (devis avec du A, B ou C). « Envoyer » fige le total, met le devis dans la file Henrri (client **professionnel** avec SIRET, le demandeur en contact) puis, une fois émis, passe la demande à « devis envoyé » et prévient le demandeur par e-mail (relancé jusqu'à ce qu'il parte) ; devis verrouillé pendant l'émission, refus Henrri expliqué et renvoi possible. Côté pro : rien des prix tant que le devis n'est pas émis, puis numéro, validité, prix par ligne, totaux et **PDF** (`/api/pro/quote-requests/:id/quote.pdf`). Expiration horaire après le dernier jour de validité (heure de Paris). Adresse de facturation éditable dans **Comptes pro**. Vérifié en navigateur (1 280 et 375 px) avec Henrri désactivé.
    - _Constat Henrri_ : `POST /documents/{id}/validate` est la **validation du devis par le client** (e-mail, nom, IP, date) : il appartient à l'acceptation (12.8d-2), pas à l'envoi. Le devis est finalisé à l'envoi pour obtenir son numéro.
    - _Vérifié sur le bac à sable Henrri (2026-10-25)_ : devis émis (type « Devis », numéro donné à la finalisation), client professionnel avec SIRET et contact, montants au centime, PDF téléchargé par le pro, e-mail reçu. Henrri fige une copie du client par document (`parentCustomerId`). Henrri n'a pas de champ de validité : elle figure dans le titre, imprimé en tête du PDF.
    - _Reste ouvert (12.8d-2)_ : le PDF affiche les conditions de paiement par défaut de Henrri (« paiement comptant ») ; pour une organisation « sur facture », les régler à 30 jours (`/documents/{id}/paymenttermsdisplay`).
  - [x] **12.8d-2 — Acceptation, commande, paiement, justificatifs** ✅ _(codée le 2026-10-25)_ — schéma validé par Franck le 2026-10-25, migration **0039**
    - _Décision (Franck, 2026-10-25)_ : organisation qui paie tout de suite → **7 jours pour payer quel que soit le moyen**, rappel à J+4 ; à l'annulation, stock libéré et **devis de nouveau acceptable** s'il est encore valable (une heure est trop courte pour un acheteur pro ou public).
    - _Constats dans le code_ : le statut légal d'une commande est recalculé depuis les pièces **de la personne** ; la facture n'est émise qu'à paiement complet ; l'expédition exige le paiement (`canShipOrder`) ; `net30_allowed` n'est lu nulle part.
    - _Schéma proposé (migration 0039, à valider)_ :
      - `legal_documents` : `organisation_id` facultatif à côté de `user_id` (exactement un des deux) ; types pro ajoutés à `doc_type` — `agrement_armurier`, `autorisation_commerce` (AFCI), `affiliation_federale`, `autorisation_prefectorale` (club, sécurité privée, police municipale), `autorisation_cnaps`, `bon_de_commande` ; une pièce approuvée par type **et par organisation**. Même circuit : scan, écran Documents, expiration.
      - `quote_requests` : `accepted_at`, `accepted_by`, `accepted_ip` (Henrri `validate` exige e-mail, nom, IP et date du signataire).
      - `henrri_documents` : `validated_at` — la validation Henrri passe par la file : une panne Henrri ne bloque jamais une acceptation.
      - `orders` : `quote_request_id` (unique), `payment_terms` (`immediate` | `net30`), `payment_due_at`, `chorus_service_code`, `chorus_commitment_number` ; le rappel J+25 réutilise `payment_reminder_sent_at` (une commande « sur facture » n'a jamais le rappel de virement J+4).
    - _Fonctionnement proposé_ :
      - **Acceptation** depuis l'espace pro : devis `sent` et encore valable, justificatifs jugés suffisants si A / B / C, adresse de livraison choisie dans le carnet (France métropolitaine), code service et n° d'engagement facultatifs ; **stock vérifié et décrémenté** dans la même transaction (insuffisant → refus clair, SCS révise) ; commande créée aux prix figés du devis, sans remise VIP, adresse de facturation = celle de l'organisation ; demande → `accepted` puis `converted`.
      - **Statut légal** : SCS a jugé les pièces sur le devis → la commande naît « pièces vérifiées » (ou « rien à fournir ») ; seul le paiement la fait avancer.
      - **Sur facture** (`net30_allowed`) : expédition sans attendre le paiement ; facture émise à la première expédition, conditions Henrri à 30 jours ; règlement enregistré chez Henrri à réception du virement ; jamais d'annulation automatique ; rappel J+25, puis « en retard » dans le back-office.
      - **Paiement immédiat** : même répartition qu'en boutique (articles réglementés par virement, le reste par carte), 7 jours, rappel J+4, puis annulation (stock libéré, devis rouvert).
      - **Henrri** : client = l'organisation ; facture produite par `buildInvoiceDraft` ; code service et n° d'engagement dans le titre de la facture (dépôt Chorus Pro manuel par SCS).
      - **Fiche boutique d'un pro** : la mention « documents après la commande » et la liste des pièces d'un particulier cèdent la place au justificatif de l'organisation.
    - _Livré 2026-10-25_ : justificatifs de l'organisation (`/api/pro/documents`, page `/pro/documents`, même file *Documents* côté SCS, nommés par l'organisation ; envoi partagé avec celui d'une personne) ; acceptation `POST /api/pro/quote-requests/:id/accept` en une transaction (blocs communs à la caisse dans `orders/placement.ts`) ; validation Henrri du devis par la file ; facture au nom de l'organisation avec code service et n° d'engagement dans le titre ; « sur facture » : expédition sans paiement, facture à la 1re expédition, échéance + 30 j, texte « Paiement à 30 jours, au plus tard le …, par virement (référence …) » à la place de « paiement comptant », règlement enregistré à réception, rappel 5 jours avant l'échéance, « en retard » dans la fiche et parmi les paiements en souffrance ; paiement immédiat : 7 jours, rappel J+4 si virement, annulation → stock rendu et devis rouvert. Front : bloc d'acceptation (adresse, CGV, Chorus Pro), sélecteur d'adresse partagé avec la caisse (`ShippingAddressPicker`), justificatifs dans l'éditeur de devis, panneau « Commande pro » dans la fiche commande, mention légale de la fiche produit adaptée aux pros. **Vérifié de bout en bout sur le bac à sable Henrri** (acceptation, validation du devis, expédition, facture 30 jours avec références Chorus Pro).
    - _Trouvé en route_ : Henrri répond **200 sans corps** à la validation d'un devis ; le client prenait une réponse vide pour « introuvable » et gelait le devis — corrigé (`command` : seul le statut compte), test à l'appui.
    - _Restes soldés (2026-10-25, migration **0040**, choix de Franck : colonne de suivi)_ : un devis « gelé » après un incident Henrri s'affiche dans l'écran Devis avec son motif et un bouton « Relancer chez Henrri » (`POST /api/admin/quote-requests/:id/henrri/retry`, journalisé) ; l'échéance du jalon Henrri d'une facture « sur facture » est posée sur la date due (`henrri_documents.due_date_recorded_at`, une fois), et la facture impayée ne repasse plus dans la file avant le règlement ; une commande à paiement immédiat **par carte seule** reçoit un rappel à J+4 (nouvel e-mail). Vérifié sur le bac à sable : Henrri refuse le format de date de l'exemple de sa doc (`yyyy-MM-dd HH:mm:ss`), il veut une date ISO avec fuseau.
  - **12.8d-2** : `legal_documents` — `organisation_id` facultatif à côté de `user_id` (exactement un des deux), types pro ajoutés à l'enum ; `orders` — lien vers la demande de devis, mode « sur facture », échéance, rappel envoyé le, code service, numéro d'engagement.
- [x] **12.8e — Double authentification par application** : TOTP facultatif pour les particuliers, codes de secours, **obligatoire pour les admins**. ✅ _(codée le 2026-10-25 ; schéma validé par Franck le 2026-10-25, migration **0041**)_
  _Décisions (Franck, 2026-10-25)_ :
  - **Secret TOTP chiffré avec une clé dédiée** (`TOTP_ENCRYPTION_KEY`, AES-256-GCM) : le serveur doit pouvoir relire le secret pour vérifier un code, il est donc chiffré et non haché ; une rotation du secret JWT ne casse pas les authentificateurs. Clé refusée en production si absente ou valeur d'exemple (comme les autres secrets, 12.9b).
  - **Compte pro : l'application remplace le code e-mail** une fois activée (un seul second facteur, lié au téléphone de l'agent) ; l'e-mail reste le défaut tant qu'elle ne l'est pas.
  - **QR code d'enrôlement avec `uqr` 0.1.3** (unjs, MIT, sans dépendance, SVG, avril 2026), généré par l'API.
  _Fonctionnement proposé_ :
  - **Enrôlement** : l'API crée un secret (20 octets, base32), renvoie le QR code (SVG) et la clé à recopier ; l'utilisateur confirme avec un premier code ; on lui remet alors **10 codes de secours** (affichés une seule fois). Algorithme RFC 6238 en `node:crypto` (SHA-1, 6 chiffres, 30 s, tolérance ±1 pas), testé sur les vecteurs officiels ; **un code déjà servi est refusé** (anti-rejeu).
  - **Connexion** : mot de passe juste → si l'application est activée, défi « code d'application » (même mécanique que le code e-mail : jeton de défi en cookie httpOnly, 5 essais, verrou partagé) ; un **code de secours** est accepté à la place, une seule fois chacun.
  - **Admins** : obligatoire. Un admin sans application est conduit à l'enrôler à sa prochaine connexion, avant toute session (pas de contournement). Plafond de session de 7 jours inchangé.
  - **Particuliers** : facultatif, activé / désactivé depuis `/compte` (désactivation : mot de passe + code). Codes de secours régénérables (les anciens tombent).
  - **Perte du téléphone** : code de secours ; sinon un admin peut **réinitialiser** l'application d'un client depuis le back-office (journalisé) ; pour un admin, un autre admin.
  - Journal : `user.totp_enabled`, `_disabled`, `_reset`, `user.login` (`method: password+totp` / `+recovery_code`), `user.totp_failed`, `user.recovery_codes_regenerated`.
  _Schéma proposé (migration 0041, à valider)_ :
  - `users` : `totp_secret_encrypted` (texte, IV + tag + chiffré), `totp_enabled_at`, `totp_last_step` (dernier pas accepté, anti-rejeu), `totp_pending_secret_encrypted` (secret en cours d'enrôlement, effacé à la confirmation).
  - `recovery_codes` : `id`, `user_id` (cascade), `code_hash` (HMAC), `used_at`, `created_at`.
  - `login_challenges` : `method` (`email_code` | `totp` | `totp_enrollment`, défaut `email_code`), `code_hash` devient facultatif (un défi TOTP n'a pas de code envoyé).
  _Livré 2026-10-25_ : `auth/totp.ts` (RFC 6238 en `node:crypto`, vecteurs officiels, anti-rejeu, AES-256-GCM) et `auth/two-factor.ts` (enrôlement, confirmation, vérification par l'application ou un code de secours — chacun une fois, à l'épreuve des requêtes simultanées —, régénération, réinitialisation). Connexion : après le mot de passe, code de l'application (remplace le code e-mail d'un pro), enrôlement imposé à un admin qui n'en a pas (QR code, premier code, codes de secours), code e-mail pour les autres membres d'organisation ; mêmes essais et verrou partagé. Compte : `/api/auth/totp` (état, mise en place, codes de secours, désactivation — jamais pour un admin). Réinitialisation : `POST /api/admin/users/:id/totp/reset` (bouton dans *Comptes pro*), et `pnpm auth:totp-reset <email>` sur le serveur. Front : étape commune aux deux pages de connexion (`LoginCodeStep`), carte « Double authentification » dans `/compte`. `TOTP_ENCRYPTION_KEY` requise (CI, exemples, DEPLOY). Vérifié en navigateur (375 px) : enrôlement admin, codes de secours, connexion suivante par code de secours.
  _Livré 2026-10-26_ : écran **Clients** du back-office (`/admin/clients`) — recherche d'un compte par nom ou e-mail (`GET /api/admin/users?q=`, 3 caractères minimum, 20 résultats au plus, comptes supprimés exclus, aucun secret renvoyé), état de la double authentification et bouton « Réinitialiser » (confirmation, journalisé). Couvre les particuliers, et aussi un autre admin.
  _Reste ouvert_ : pas de liste « appareils de confiance » (chaque connexion demande le code, comme décidé).

**Story 12.9** — Audit de sécurité du 2026-10-21 (delta depuis le pentest 8.6) — 📝 **CADRÉE** (décisions de Franck le 2026-10-22) _(audit fait le 2026-10-21 après la 12.8c)_

> Rapport : `docs/SECURITY_AUDIT_2026-10-21.md`. Rien n'est en production : les **3 high** sont à corriger avant le premier déploiement, puis les mediums ; les lows avant la mise en ligne sauf report motivé.

**Tranché par Franck (2026-10-22) :**

- **Commandes impayées** : carte annulée après **1 h** ; virement : rappel à **J+4**, annulation à **7 j**. L'annulation libère stock, tirages Gun Art et pièces uniques.
- **Prix changé entre panier et paiement** : **refus 409** + panier rafraîchi, le client confirme à nouveau. Idem pour un article dépublié ou passé « réservé pro ».
- **Catégorie A** : **interdite aux particuliers**, uniquement par devis pro (12.8d) après validation du justificatif de l'organisation.
- **VIP** : accordé quand la commande qualifiante est **payée et ses documents validés** ; **retiré** si la ligne d'arme qualifiante est remboursée (remboursement partiel compris), sauf autre commande qualifiante.
- **Taux de remise VIP réglable par SCS** dans le back-office (aujourd'hui en dur : 50 % de la marge). Les commandes gardent le taux figé (`vipDiscountAppliedPct`). Stockage proposé : table **`shop_settings`** à une ligne (colonne typée, page « Réglages », trace `audit_logs`) — à confirmer avant de coder.

**Découpage :**

- [x] **12.9a — Commandes impayées** (high 1) ✅ _(codée le 2026-10-22)_
  - _Précisions de Franck (2026-10-22)_ : une commande **en partie réglée, ou dont le virement est déclaré, n'est jamais annulée automatiquement** (SCS décide) ; tirage Gun Art dans un panier réservé **30 min avec un compteur** pour le client.
  - **Balayage toutes les 5 min** (`orders/expiry.ts`) : carte seule annulée après 1 h, commande avec virement après 7 j (carte comprise), rappel e-mail à J+4 (une fois : `orders.payment_reminder_sent_at`, migration 0033). PaymentIntent Stripe annulé d'abord ; paiement en cours ou annulation refusée par Stripe → commande gardée. Annulation en compare-and-set qui revérifie les paiements, stock et tirages rendus par le même code que le remboursement total, reversements annulés, historique + e-mail.
  - Argent arrivé sur une commande annulée : elle n'est pas relancée, l'historique le signale (« à rembourser ») ; paiement carte refusé (409).
  - Back-office : filtre et carte « Paiements en retard » (`?payments=overdue`) ; une commande annulée ne compte plus dans « Docs à vérifier ». Client : échéance sur la commande et dans l'e-mail de confirmation ; commande annulée sans paiement ni dépôt de pièces.
  - **Panier** : tirage réservé `CART_HOLD_MINUTES` (30) depuis son ajout — masqué du panier dès l'échéance, remis en vente par un balayage chaque minute ; compteur sur les pièces uniques et les tirages (panier + validation de commande).
  - CGV : délais (60 min carte, 7 j virement, rappel J+4, cas partiels) et réservation des tirages — version **2026-10-22**.
- [x] **12.9b — Secrets d'exemple refusés en prod** (high 2) ✅ _(codée le 2026-10-22)_ : au démarrage en production (`env-guard.ts`, appelé par `env.ts`), l'API refuse toute variable secrète (nom en SECRET / PASSWORD / PASS / KEY / TOKEN, et `DATABASE_URL`) contenant `change-me`, `ChangeMe`, `replace-me` ou `your-…`, l'IBAN d'exemple, et un même secret pour l'accès et le rafraîchissement JWT. Le `.env` de prod arrivant en entier dans le conteneur API, Postgres, Umami et le mot de passe admin du seed sont couverts. Le message nomme les variables, jamais leur valeur. Le seed refuse tout mot de passe admin d'exemple. DEPLOY (checklist) et `.env.prod.example` à jour.
- [x] **12.9c — Dépendances** (high 3) ✅ _(codée le 2026-10-22)_ : `pnpm audit --prod` passe de 65 failles (5 critiques, 36 hautes) à 14 (0 critique, 2 hautes sans correctif publié). Directes : fastify 5.12.5, nodemailer 10.0.6 (seule rupture : Node ≥ 20), sharp 0.35.5, **nuxt 4.6.2** (choix de Franck : corrige aussi les route rules contournables), vue 3.5.44, @nuxt/devtools 3.4.3, Tiptap 3.30.5. Transitives par surcharges ciblées sur les seules versions vulnérables (fast-jwt, @fastify/busboy, prosemirror-view, brace-expansion, nanoid, source-map-js). **Audit en CI** (`pnpm audit --prod --audit-level high`) ; exceptions **par identifiant GHSA** dans `pnpm-workspace.yaml` (node-forge, braces : build / serveur de dev Nuxt uniquement, aucun correctif publié — à retirer dès qu'il sort). Renovate : `osvVulnerabilityAlerts` (Gitea ne fournit pas d'alertes). Vérifié : build, e-mail réel vers Mailpit, éditeur Tiptap, pages publiques.
- [x] **12.9d — Panier revérifié au paiement** ✅ _(codée le 2026-10-22)_ : à la commande, `reconcileCart` compare chaque ligne au catalogue actuel. Prix changé (article ou tirage) → prix mis à jour ; article dépublié, passé « réservé pro », de catégorie A, ou tirage d'une œuvre dépubliée → retiré du panier (réservation de pièce unique ou tirage libérés). S'il y a eu un changement : **409 `CartChanged`** avec la liste et le panier rafraîchi, rien n'est créé ; la page de commande affiche les changements (prix TTC au taux de la ligne) et le client confirme à nouveau. **Ajout au panier** : catégorie A refusée (409 `CategoryANotForSale`), tirage d'une œuvre non publiée refusé (404). Vérifié en navigateur (375 px) : prix modifié en base → refus expliqué, total mis à jour, commande au nouveau prix.
- [x] **12.9e — VIP** ✅ _(codée le 2026-10-22 ; table `shop_settings` validée par Franck)_ : VIP accordé par une commande **payée et dont les documents sont validés** (cycle `completed`), recalculé au moment où SCS valide les pièces ; **retiré** quand l'arme neuve qui y donnait droit est rendue (remboursement « retour d'articles », partiel compris, `keepsQualifyingFirearm`), sauf autre commande qualifiante ; un geste commercial ne retire rien. **Taux réglable** : table `shop_settings` à une ligne (migration 0034, 50 % par défaut), page back-office « Réglages » avec exemple chiffré, route `PUT /api/admin/shop-settings`, chaque changement dans `audit_logs` ; les commandes gardent le taux figé. Pas de prod : aucun statut VIP existant à recalculer.
- [x] **12.9f — Mediums restants** ✅ _(codée le 2026-10-24)_, en trois PR :
  - [x] **Données** : recherche globale (parenthèses, œuvres non publiées) ; `expiresAt` des pièces appliqué (dépôt d'une pièce déjà expirée refusé, approbation refusée, pièce approuvée expirée = expirée dans la checklist de commande, job quotidien `approved`/`pending` → `expired` + recalcul des commandes ; une commande déjà validée le reste) ; pièce validée non supprimable (409) — ⚠️ **élargi le 2026-11-01 (audit, M1, décision Franck)** : une pièce approuvée **reste non supprimable une fois expirée** (elle prouve la vente, conservée 10 ans) ; seule une pièce jamais approuvée se retire ; l'API renvoie `removable` pour que le site n'offre « Retirer » qu'à bon escient ; taille du corps BFF bornée (proxy = plus gros upload + 1 Mo, auth = 16 Ko).
  - [x] **Auth** : code de connexion atomique (essais et renvois en une requête conditionnelle) + plafond par compte (les mauvais codes comptent dans le verrouillage partagé avec les mauvais mots de passe, 5 en 15 min → 15 min ; seul le bon code efface la trace) ; limites de débit par /64 en IPv6 ; course à la rotation du jeton de rafraîchissement (décision Franck 2026-10-23 : délai de grâce de 10 s, les rafraîchissements concurrents reçoivent le même successeur, scellé AES-GCM avec l'ancien jeton, migration 0035 ; rejeu au-delà = vol).
  - [x] **Infra** (décisions Franck 2026-10-24) : **trois rôles Postgres** (`infra/postgres/roles.sql`, `just db-roles`, rejouable) — `scs_owner` pour les migrations, `scs_app` pour l'API (lignes seulement, ni DDL ni `TRUNCATE`), `scs_backup` en lecture seule ; aucun autre rôle ne se connecte à la base ; l'API refuse de démarrer en prod avec un rôle plus fort (`db/role-guard.ts`) ; `just check-db-roles` vérifie le script avec les vraies migrations. **Sauvegardes** : dump chiffré **age** (clé publique sur le serveur, clé privée hors serveur ; `just restore <clé>` en `scs_owner`) ; **copie quotidienne chiffrée des objets S3** (rclone crypt, supprimés gardés 30 j dans `deleted/<date>`, `just restore-objects`) ; purge Umami avec le rôle `umami`. **Même bucket que l'app** (choix de Franck : pas de second bucket à faire ouvrir au client) — risque de suppression noté dans DEPLOY. `just check-backup` rejoue tout le cycle. En plus : en-têtes anti-iframe sur `stats.` (X-Frame-Options DENY + `frame-ancestors 'none'` réécrit dans le CSP d'Umami), test d'inventaire `/api/admin/*` (401 sans jeton, 403 pour tout rôle non admin), commentaire de `csp.ts` corrigé. Registre RGPD et DEPLOY à jour.
- [x] **12.9g — Lows** ✅ _(codée le 2026-10-24 ; décisions Franck du même jour)_, en deux PR :
  - [x] **Comptes, liens, back-office** ✅ _(codée le 2026-10-24)_ : une réinitialisation de mot de passe invalide les autres liens et les codes de connexion en attente, et le lien est réservé de façon atomique ; les jetons des liens de réinitialisation et de confirmation newsletter passent dans le **fragment** de l'URL (jamais envoyé au serveur), effacé de la barre d'adresse une fois lu, et chaque événement Umami est nettoyé de tout jeton (`data-before-send`) — le lien de désabonnement garde son jeton en paramètre pour le désabonnement en un clic ; **demandes de devis plafonnées à 20 par organisation et par heure** (429, panier conservé) ; le nonce CSP n'est plus apposé dans le contenu de l'app (`v-html`) ; **SIRET réservé seulement par une organisation validée** (approuvée ou suspendue, migration 0036) — des demandes en attente peuvent partager un SIRET, la fiche admin les liste, une seconde approbation est refusée (409) ; **identifiant HTTP Caddy** devant tout `stats.` (hash bcrypt dans `.env`).
  - [x] **Paiements** ✅ : un échec ou une annulation Stripe arrivés **après le succès** ne défont plus un paiement carte réglé (mise à jour conditionnelle) ; **initialisations de PaymentIntent concurrentes** → un seul intent (clé d'idempotence Stripe qui change une fois l'intent épuisé + enregistrement en compare-and-set ; 409 `PaymentInitConflict` rare, relancé une fois par le formulaire carte, qui ne prend plus tout 409 pour « payé ») ; **remboursements un par un** (ligne de commande verrouillée le temps de planifier, appeler Stripe et enregistrer) et **nommés par une clé d'idempotence** (en-tête `Idempotency-Key` obligatoire, colonne `refunds.idempotency_key`, migration 0037, transmise à Stripe ; une répétition répond 200 avec le remboursement déjà fait ; le formulaire admin garde la clé seulement si la requête est restée sans réponse ; le proxy BFF transmet l'en-tête).
  - Sans code : sessions admin d'avant la migration 0028 (aucune base de prod n'existe, sans objet) ; images Docker gardées sur leurs tags, sans épinglage par digest (choix de Franck) ; catégorie A réglée par la 12.9d.

**Story 12.10** — Pré-ouverture : page d'attente, vitrine sans ventes, indexation pilotable — ✅ **CODÉE** (12.10a API le 2026-10-28, 12.10b site le 2026-10-29) _(créée le 2026-10-27, demande de Franck)_

> Constat : le site sera mis en ligne avant que le catalogue soit prêt (vide au début, les fournisseurs ne vont pas assez vite) et avant que les textes légaux soient validés. Il faut pouvoir montrer le site à l'admin sans l'ouvrir au public, puis ouvrir une vitrine sans ventes, puis tout ouvrir, sans redéployer.

- [x] **Deux réglages indépendants dans `shop_settings`** (migration 0042 ; bascule dans `/admin/reglages`) ✅ _(12.10a, codée le 2026-10-28)_ — une base neuve démarre en `coming_soon`, non indexée ; le catalogue de démo (`seed --demo`) ouvre sa boutique (toujours non indexée) ; état lisible par tous sur `GET /api/shop-status` (étape + indexation, rien d'autre) :
  - **étape d'ouverture**, à trois positions : `coming_soon` (page d'attente) → `showcase` (vitrine, ventes fermées) → `open`. Une étape plutôt que deux interrupteurs : la combinaison incohérente « ventes ouvertes, site caché » n'existe pas
  - **indexation** (oui / non), indépendante de l'étape (le catalogue sera d'abord vide : on n'indexe qu'une fois le vrai contenu en ligne)
- [x] **Page d'attente (catch-all)** : toute page publique renvoie une page unique « Ouverture prochaine » avec l'inscription newsletter et les liens mentions légales / confidentialité. Laisse passer : `/admin`, l'API, la connexion admin, `/mentions-legales`, `/confidentialite`, `/newsletter/*`, fichiers statiques, `robots.txt`, santé. Code HTTP à trancher au codage : 503 + `Retry-After` (signal « temporaire » pour les robots) ou 200, selon ce que Cloudflare fait d'un 503 d'origine ✅ _(12.10b : **503 + `Retry-After: 86400`** — le site n'est pas indexé à ce stade, et la page d'attente n'est jamais prise pour le contenu de l'URL ; page autonome sans en-tête ni pied, newsletter sans case pré-cochée. ⚠️ À la mise en ligne, vérifier par `curl -I` que Cloudflare transmet bien le 503 d'origine sans le remplacer par sa propre page)_
- [x] **Un administrateur connecté navigue normalement** sur tout le site (contrôle côté serveur dans le middleware Nuxt, d'après la session), avec un bandeau « Pré-ouverture — visible car vous êtes administrateur » ✅ _(12.10b : le rôle vient de `GET /api/auth/me` avec la session httpOnly, jamais du cookie `scs_user` ; un admin qui se connecte dans le back-office est revérifié une fois par `/bff/launch-status`)_
- [x] **Ventes fermées** (`coming_soon` et `showcase`) : l'API refuse (`ShopNotOpen`, 403, après l'authentification) création de compte, demande de compte pro, ajout au panier, commande, paiement et demande de devis ✅ _(12.10a : inscription, inscription pro, demande pro, ajout/modification panier, commande, PaymentIntent, panier de devis, demande et acceptation de devis)_ ; le site remplace les boutons d'achat par « Disponible à l'ouverture » + newsletter, et affiche un bandeau ✅ _(12.10b : fiche produit, inscription, inscription pro ; bandeau « Les ventes ouvrent prochainement » en vitrine ; message `ShopNotOpen` sur le bouton devis, l'envoi et l'acceptation d'un devis. Panier et commande non masqués : sans compte ni ajout possible, ils restent vides)_
- [x] **Indexation coupée** : `X-Robots-Tag: noindex` sur tout le site et sitemap vide ; `robots.txt` ne bloque **rien** (sinon Google ne lit jamais le `noindex`) ✅ _(12.10b : en-tête sur toutes les réponses, sitemap vide mis en cache 5 min ; `robots.txt` garde seulement `/admin` et `/bff/`, jamais indexables)_
- Prérequis de mise en ligne, hors code : identité du vendeur dans les mentions légales (obligatoire dès la mise en ligne, LCEN) ; pas de clé Stripe live avant l'ouverture des ventes. Accès testeurs en prod : pas pour l'instant

**Story 12.11** — Droits RGPD en libre-service : export, suppression du compte, purge des comptes inactifs — ✅ **CODÉE** (le 2026-11-01, migration 0043) _(créée le 2026-11-01, demande de Franck)_

> Constat : la politique de confidentialité renvoie vers un e-mail pour l'accès et l'effacement ; `users.deleted_at` existe mais ne sert jamais ; aucun compte n'est jamais purgé. Un compte ne peut pas être effacé physiquement : commandes, devis et journal d'audit y pointent et se gardent 10 ans. Il est donc **anonymisé**.

**Décisions validées avec Franck (2026-11-01) :**

- [x] **Export** (accès + portabilité) : un fichier **JSON** depuis « Mon compte » — profil, adresses, commandes et lignes, devis, liste des pièces justificatives (type, statut, dates ; les fichiers restent téléchargeables un par un), abonnement newsletter, consentements. Mot de passe (+ code de l'application si activée) redemandé, débit limité
- [x] **Suppression immédiate** (pas de délai de grâce), mot de passe (+ code) redemandé. **Refusée** tant qu'une commande est en cours (non payée, non expédiée, ou livrée depuis moins de 14 jours) ou qu'un devis est ouvert ; **non proposée** aux administrateurs ni au compte d'une organisation (passe par SCS). Effet : sessions fermées, compte anonymisé (`deleted_at`, e-mail remplacé par une adresse inexistante, nom, téléphone, adresse, mot de passe et application vidés), adresses, paniers, jetons et codes supprimés, abonnement newsletter effacé (trace de consentement conservée comme pour un désabonnement), e-mail de confirmation
- [x] **Pièces justificatives** : celles qui ont servi à une commande (commande dont les pièces ont été vérifiées, `legal_verified_at`) sont **gardées dans le même délai légal que la commande, 10 ans** à compter de cette vérification, puis purgées ; les autres sont effacées tout de suite (base + fichier)
- [x] **Commandes, factures (Henrri) et journal d'audit** : conservés selon leurs durées actuelles (10 ans / 1 an) ; les commandes gardent leurs propres copies d'adresses
- [x] **Comptes inactifs : 3 ans** sans connexion ni commande → e-mail d'avertissement, puis anonymisation 30 jours plus tard par la même fonction (migration : date de l'avertissement)
- [x] `/confidentialite` et le registre des traitements mis à jour (durée du compte : 3 ans d'inactivité ; pièces : 10 ans si utilisées pour une commande)

**Livré :**

- [x] API : `POST /api/auth/me/export` (fichier JSON daté, `no-store`) et `POST /api/auth/me/delete` ; re-saisie du mot de passe (+ code de l'application) ; mauvais mot de passe = **403** (un 401 renverrait le site à la page de connexion) ; journal `user.data_exported` / `user.deleted` (sans e-mail ni IP)
- [x] **Une session ouverte avant la suppression est refusée aussitôt** (`authenticate` vérifie `deleted_at`), sans attendre l'expiration du jeton (1 h)
- [x] Suppression : réservations de pièces uniques et tirages Gun Art remises en vente ; adresse newsletter effacée aussi chez Brevo ; fichiers des pièces effacées supprimés du stockage ; e-mail de confirmation à l'ancienne adresse
- [x] Tâche quotidienne `inactive account` : avertissement (posé avant l'envoi, relâché si l'envoi échoue), anonymisation 30 jours après sauf connexion entre-temps ou commande en cours, purge des pièces conservées après 10 ans ; jamais les admins ni les comptes d'organisation
- [x] Site : bloc « Vos données » dans `/compte` (téléchargement, suppression avec case de confirmation et explication de ce que la loi conserve), page `/compte-supprime` (noindex, contrôlée par Playwright)
- [x] **Corrigé après l'audit sécurité du 2026-11-01** (avant merge) : l'effacement vide aussi le contenu des lignes du journal propres au compte (hors commande ; dates et actions gardées 1 an), et l'e-mail de suppression est journalisé sans destinataire (M2) ; la purge d'inactivité compte aussi une session encore utilisée et une commande passée depuis l'avertissement (B2) ; le contrôle « commande en cours » se fait dans la transaction d'effacement, sous verrou du compte (B3)
- [x] **Lot sécurité de l'audit 2026-11-01** : les mauvais mots de passe ou codes d'une re-saisie (export, suppression, application d'authentification) comptent dans le **même blocage que la connexion** (5 essais, 15 min, `423 AccountLocked`) (B1) ; **activer l'application d'authentification demande le mot de passe** (B4) ; la désactivation passe par la même re-saisie : un mauvais mot de passe répond 403 et s'affiche au lieu de renvoyer à la page de connexion
- ⚠️ Mise en ligne : `db:migrate` (0043)

**Story 12.12** — Audits sécurité et UX/UI avant mise en ligne (2026-11-01) — 🚧 **EN COURS** _(demande de Franck : « s'assurer que le projet tient la route »)_

> Deux audits menés le 2026-11-01 sur `main` + la PR RGPD. **Sécurité : GO avec corrections**, aucune faille critique ni haute. **UX/UI : pas prêt en l'état**, base saine (thème cohérent, aucun débordement à 375/768/1280 px, focus visible).

**Sécurité :**

- [x] M1 pièce approuvée puis expirée supprimable → gardée (PR #210)
- [x] M2, B2, B3 effacement RGPD (dans la #207, avant merge) ; B1 re-saisie comptée dans le blocage, B4 mot de passe pour activer l'application, désactivation en 403 (PR #211)
- [ ] B5 **avant ouverture** : vérifier que chaque admin a enrôlé son application d'authentification (sans elle, le mot de passe seul ouvre la session)
- [x] **Revue 2026-11-04** (deux points faibles) : le **rôle est relu en base à chaque requête** (comme la suppression) — un admin rétrogradé perd le back-office tout de suite, pas à l'expiration de son jeton (≤ 1 h) ; un compte disparu répond 401 ; la **réinitialisation de la double authentification d'un autre compte demande le mot de passe et le code de l'admin** (même re-saisie que l'export et la suppression, comptée dans le blocage), formulaire dans Clients et Organisations au lieu d'un simple « OK »
- [x] **Création des admins par invitation** (décision Franck 2026-11-04, pour B5) : `just admin-invite <email> <prénom> <nom>` crée le compte **sans mot de passe utilisable** et envoie un **lien à usage unique valable 72 h** (le mécanisme du mot de passe oublié, jeton dans le fragment), affiché aussi pour le transmettre autrement ; la personne choisit son mot de passe puis enrôle son application à la 1re connexion (déjà obligatoire) ; relancer = nouveau lien, l'ancien meurt ; jamais de changement de rôle d'un compte existant ; journalisé (`user.admin_invited`) ; **le seed ne crée plus d'admin en production** (`ADMIN_SEED_*` seulement en dev et sur un serveur de démo)
- [x] Écran « Administrateurs » au back-office (demande Franck 2026-11-04 : inviter des aides, **admins complets**) : liste (actif / invitation en cours / accès non finalisé), inviter, renvoyer l'invitation, retirer l'accès (le compte redevient client, sessions et liens supprimés, effet immédiat grâce à la relecture du rôle), chaque fois avec le mot de passe et le code de l'admin, journalisé à son nom (`user.admin_invited`, `user.admin_revoked`) ; le lien n'est montré à l'admin que si l'e-mail n'a pas pu partir ; on ne retire pas son propre accès. Limite connue : un ancien admin retiré (devenu client) ne peut pas être réinvité tel quel (une invitation ne change jamais un rôle)
- [ ] B6 avis moyens/bas de `pnpm audit --prod` (surtout outils de build) : suivis par Renovate
- [x] B7 empreinte newsletter : la politique et le registre la disent **pseudonymisée** (SHA-256 de l'adresse : une adresse connue se retrouve), et nomment tout ce que garde la preuve (dates, adresse IP, navigateur) ; **conservée 5 ans après la désinscription puis effacée** par la purge quotidienne (décision Franck 2026-11-04 ; auparavant gardée sans limite)

**UX/UI — bloquants (PR #209) :**

- [x] Tirage Gun Art impossible à acheter (et `addPrint` sans quantité, refusé par l'API)
- [x] Aide « carte de test 4242 » affichée en prod → seulement avec une clé `pk_test_`
- [x] Arme réglementée : la page après commande met en avant le RIB → étapes numérotées, pièces d'abord

**UX/UI — importants :**

- [x] I1 IBAN et référence de virement coupés à 375 px, pas de bouton copier — IBAN groupé par 4, valeur sous son libellé si trop longue, bouton copier (IBAN, BIC, référence) avec « Copié » annoncé
- [x] I2 libellés des pièces (« cni », « SIA » sans explication, passeport ?, « En attente » quand c'est au client d'agir) — côté client, noms complets (« Pièce d'identité (carte d'identité ou passeport) » : **passeport accepté**, décision Franck 2026-11-02 ; « Numéro de détenteur SIA »…) avec une ligne d'aide (ce qu'est le SIA, recto verso…) dans le formulaire d'envoi et la commande ; « Documents à fournir » et « À régler » au lieu de « En attente » ; tailles de fichier en français (« 10 Mo », pas « 10.0 Mo ») ; le back-office garde ses libellés courts
- [x] I3 ajout au panier sans compte : article perdu, l'inscription perd la page d'origine — l'article choisi (variante ou exemplaire numéroté) voyage dans l'adresse de retour et s'ajoute au retour sur la fiche, une seule fois (effacé de l'adresse avant l'ajout) ; connexion et inscription se passent l'adresse de retour et annoncent « l'article sera ajouté à votre panier » ; pièce partie entre-temps : message, rien n'est ajouté
- [x] I4 **prix TTC seulement pour les particuliers** (décision Franck 2026-11-01 ; le HT reste pour les pros) — panier, tunnel, détail de commande et e-mail de confirmation en TTC (« dont TVA ») ; commande issue d’un devis pro et vieilles commandes sans taux de TVA par ligne : détail HT conservé
- [x] I5 récapitulatif sans les articles ; formulaire d'adresse sans libellés — le récapitulatif de commande liste chaque article (variante ou tirage, quantité, prix TTC) au-dessus des totaux ; le formulaire d'adresse a des libellés visibles (« facultatif » sur complément et téléphone) et marque les champs obligatoires
- [x] I6 boutique à 375 px : ~900 px de filtres avant le premier produit, pas de tri — sur téléphone, filtres repliés derrière un bouton « Filtres (n) », recherche et tri restent visibles (108 px avant le compteur d'articles) ; tri Pertinence / Prix croissant / Prix décroissant / Nouveautés (`sort` dans l'API, prix comparés TTC au taux de chaque article ; le tri ne change pas l'URL canonique)
- [x] I7 fiche produit à 375 px : bouton d'achat loin ; encadré titré « Mentions légales » ; catégorie C sans la licence de tir — ✅ bouton d'achat juste après le prix et les variantes, puis l'encadré renommé « Réglementation », puis le texte ; ✅ **catégorie C = pièce d'identité + (permis de chasser validé OU licence de tir sportif), plus de numéro SIA** (réponse de Fred et Steph, décisions Franck 2026-11-04) : nouveau type de pièce `licence_tir` ; une entrée des pièces requises peut être un **groupe d'alternatives** (`["cni", ["permis_chasse", "licence_tir"]]`, une pièce approuvée suffit) — une ligne « Permis de chasser validé ou licence de tir sportif » côté client, qui choisit laquelle il envoie ; **date de fin de validité obligatoire** au dépôt des deux licences (renouvelées chaque saison : l'expiration quotidienne existante prend le relais) ; fiche produit, commande, tiroir I9 et FAQ réglementaire à jour
- ⚠️ Mise en ligne : `db:migrate` (0046 valeur d'enum `licence_tir`, 0047 pièces de la catégorie C)
- [x] I8 aucun contact → **fiche « Identité de la boutique » au back-office** (décision Franck 2026-11-01) : remplace la constante du code, lue par les mentions légales, les CGV, la confidentialité, l'e-mail de commande et la nouvelle page `/contact` (migration 0044) ; une page légale reste non indexée tant qu'un fait manque
- [x] I8b **formulaire de contact** (décision Franck 2026-11-01) : nom, e-mail, téléphone facultatif, sujet (Commande, Arme ou produit, Gun Art, Compte professionnel, Autre), référence de commande facultative, message ; enregistré en base + écran admin « Messages » (à traiter / traité) + e-mail de notification avec « Répondre à » ; anti-spam champ piège + limite par IP et e-mail + temps minimal, pas de captcha tiers ; conservation 1 an après traitement (purge quotidienne), registre et politique mis à jour
- [x] Retour au site depuis l'administration (bouton dans la barre du haut ; demande de Franck 2026-11-01)
- [x] Filtre de prix de la boutique en **TTC** (décision Franck 2026-11-02, suite de I4) : bornes comparées au prix TTC arrondi au centime, au taux de chaque article, champs libellés « TTC » ; le catalogue pro ignore toujours les bornes de prix
- [x] **E-mails en français** (trouvé le 2026-11-02 en traitant I2) : réinitialisation du mot de passe, pièce validée, pièce refusée (lien vers les commandes, ou vers `/pro/documents` pour une organisation) et rappel interne des pièces en retard de vérification étaient en anglais ; les noms de pièces viennent d'une seule source partagée (`LEGAL_DOC_LABELS` / `LEGAL_DOC_HELP`), lue par le site et les e-mails
- [x] I9 back-office : tiroir de vérification d'une pièce sans la commande ni l'arme, ni aperçu ; codes bruts (« clean ») ; recherche de commande par référence — le tiroir liste les commandes en cours du client qui attendent ce type de pièce (référence cliquable, date, statut, armes concernées et leur catégorie ; pièce d'un compte pro : « elle sert à accepter ses devis ») ; **aperçu des photos dans le tiroir, PDF dans un nouvel onglet** (décision Franck 2026-11-04 : pas d'élargissement de la CSP pour une pièce d'identité) ; aucun lien tant que l'antivirus n'est pas passé (« Fichier consultable après l'analyse antivirus ») ; antivirus en clair (« Sain », « Analyse en cours », « Infecté ») ; la recherche des commandes accepte la référence (`0B7D1F3E`, `#0B7D1F3E`, minuscules) en plus de l'e-mail
- [x] Retours de Franck sur l'admin (PR #209) : dates sur une ligne et e-mails coupés dans les listes, actions en icônes avec infobulle, champs du simulateur alignés

**Story 12.13** — Univers Chasse et Coutellerie — ✅ **LIVRÉE** sauf 12.13d (#259, #261, 2026-11-15) — 📝 cadrée (décisions de Franck le 2026-11-15) _(demande de Fred, transmise par Franck le 2026-11-15)_

> Besoin : deux nouvelles zones du site, une **zone chasse** et une **zone couteaux**. Réponses de Fred (via Franck, 2026-11-15) : comme le reste, plusieurs produits de plusieurs fournisseurs ; **d'autres fournisseurs et d'autres imports** que l'armurerie actuelle ; **couteaux réservés aux plus de 18 ans** ; deux entrées de menu de premier niveau avec une page d'accueil éditoriale chacune ; **à prévoir dès maintenant** (avant l'ouverture).
>
> Constats dans le code (2026-11-15) :
> - Les catégories de la boutique sont une liste fermée en base (`product_category`, 8 valeurs) : en ajouter une demande une migration.
> - Les tags transverses existent déjà (story 11.1) avec leurs pages indexables (`/boutique/tag/{slug}`), rangés par facette (`etat`, `epoque`, `caracteristique`).
> - L'import gère déjà plusieurs fournisseurs : un adaptateur par fournisseur dans `tools/catalog-collect`, un classeur de tri commun, fournisseurs gérés au back-office (12.5). Un nouveau fournisseur = un nouvel adaptateur, pas un nouveau système.
> - ⚠️ **Aucun contrôle d'âge n'est appliqué à la commande aujourd'hui** : `products.age_min_required` et `legal_categories.min_age` sont seulement affichés. Pour les catégories B et C, l'âge est couvert indirectement par la vérification de la pièce d'identité ; pour un article sans pièce exigée (un couteau, un accessoire marqué 18 ans), rien n'empêche un mineur de commander.

**Proposition de structure (à valider par Franck)**
- **Chasse = un univers, pas une catégorie** : une carabine de chasse reste une « arme longue », des cartouches de chasse des « munitions », une lunette une « aide à la visée ». Page `/chasse` (introduction éditoriale + sélection), entrée de menu de premier niveau ; la sélection = les produits portant le tag `chasse`, toutes catégories confondues. Nouvelle facette de tag `usage` (migration), qui pourra servir plus tard au tir sportif. Si Fred vend des articles qui ne rentrent dans aucune catégorie actuelle (vêtements, appeaux, chiens, sacs à gibier…), une ou deux catégories en plus (ex. « Équipement du chasseur ») — selon sa liste.
- **Coutellerie = une nouvelle catégorie** (valeur `coutellerie`, migration), avec les sortes en tags (pliant, lame fixe, couteau de chasse…). Page `/coutellerie` (introduction éditoriale + la catégorie) et entrée de menu de premier niveau.
- **Menu** : Armurerie · Chasse · Coutellerie · Armes de collection · Gun Art ; pied de page, sitemap, `llms.txt` et données structurées à jour.

**Décisions à prendre**
- [x] **D1 — Facette `usage`** pour le tag `chasse` (proposé) ou réemploi de la facette `caracteristique` (pas de migration, mais mélange « ce que c'est » et « à quoi ça sert ») ✅ _(Franck 2026-11-15 : facette `usage`)_
- [x] **D2 — Contrôle d'âge 18 ans** (couteaux, et du même coup tout article marqué 18 ans sans pièce exigée) :
  - (a) case « Je certifie avoir 18 ans révolus » au moment de commander, enregistrée avec la commande (date, version du texte) — léger, déclaratif ;
  - (b) **date de naissance demandée une fois** (compte) + vérification ≥ 18 ans à la commande d'un article concerné, conservée avec la commande — plus solide, une donnée personnelle de plus (registre RGPD) — **proposé** ;
  - (c) pièce d'identité vérifiée comme pour B/C — le plus sûr, mais lourd pour un couteau.
  À faire valider par le juriste (vente à distance d'armes blanches aux majeurs). ✅ _(Franck 2026-11-15 : **(b)**, date de naissance + vérification à la commande ; validation juridique à obtenir)_ ➜ **Remplacé le 2026-11-15 au soir (réponse de Fred) : (a), simple déclaration sur l'honneur cochée à la commande, enregistrée avec elle (`orders.adult_declared_at`), pas de date de naissance (migration 0051).** Prix des armes A/B dans les résultats Google : **oui** (Fred) — balisage inchangé.
- [ ] **D3 — Catégorie légale des couteaux** : D ou « vente libre » selon les articles ; articles exclus du catalogue (types interdits à la vente) — liste à confirmer par Fred / juriste
- [x] **D4 — Catégories en plus pour la chasse** : selon la liste des produits de Fred ✅ _(Franck 2026-11-15 : **pas de nouvelle catégorie, des tags** pour les sortes de produits de chasse ; un article hors des catégories actuelles — vêtement, appeau… — va dans « Autres accessoires » avec ses tags)_

**Découpage proposé (une PR par lot)**
- [x] 12.13a — Schéma et catalogue : catégorie `coutellerie`, facette `usage` + tag `chasse`, référentiels ; colonnes du classeur d'import (catégorie, tags) qui les acceptent
- [x] 12.13b — Pages `/chasse` et `/coutellerie`, menu, pied de page, sitemap, `llms.txt`, SEO
- [x] 12.13c — Contrôle d'âge 18 ans à la commande (selon D2), mention dans les CGV et la FAQ réglementaire
- [ ] 12.13d — Adaptateurs des nouveaux fournisseurs, au fur et à mesure des fichiers reçus

**Questions pour Fred**
- [ ] Liste des familles de produits chasse (hors armes et munitions déjà au catalogue) et des sortes de couteaux, avec les marques principales
- [ ] Un fichier de tarifs par nouveau fournisseur (pour écrire les adaptateurs)
- [ ] Textes d'introduction des deux pages (ou premier jet rédigé de notre côté, à relire)
- [ ] Articles de coutellerie à exclure, et catégorie légale de chaque sorte (D3)

**Story 12.14** — Inscription sans énumération — ✅ **CODÉE** (2026-11-18) _(relevée par la revue de #268, design validé par Franck le 2026-11-16)_

> Avant : `POST /auth/register` répondait **409** quand l'adresse avait déjà un compte, et le BFF enchaînait une connexion automatique : deux façons de savoir si une adresse est cliente (avant l'ouverture : si elle est administrateur). Pas urgent tant que `/register` est derrière `requireShopOpen`, à corriger avant l'ouverture.

- [x] Réponse **toujours identique** : `202 { message }`, adresse libre ou prise ; **plus de connexion automatique** après l'inscription (la page dit « Vérifiez votre boîte mail » et renvoie vers la connexion, en gardant le retour vers le panier)
- [x] Adresse libre → compte créé + mail « bienvenue, connectez-vous » ; le code de la première connexion confirme l'adresse (M1, inchangé)
- [x] Adresse prise → **rien n'est créé**, mail « quelqu'un a voulu créer un compte avec votre adresse » (liens connexion et mot de passe oublié) + ligne de journal `user.signup_on_taken_address`
- [x] Inscription pro : même traitement pour l'e-mail ; un **SIRET déjà détenu** reste signalé (409), le registre étant public ; le reçu de la demande et l'alerte à SCS partent après la réponse
- [x] Parité de temps : hash argon2 dans les deux cas, mails et journal **après** la réponse (comme #268) ; une course entre deux inscriptions simultanées retombe sur le cas « adresse prise »
- [ ] **Reste ouvert, DIFFÉRÉ (Franck, 2026-11-18) : la connexion trahit encore l'existence** (relevé par la revue) : un attaquant inscrit `victime@x` avec un mot de passe à lui, puis se connecte avec. Si l'adresse était libre, le compte existe désormais avec ce mot de passe et la connexion répond « code envoyé » (200) ; si elle était prise, elle répond 401. Corriger demande de toucher `/login` (par ex. répondre « code envoyé » même à un mauvais mot de passe sur un compte existant). **Inexploitable avant l'ouverture** (`/register` fermé par `requireShopOpen`) ; à faire **avant l'ouverture**, une fois Fred et Stéphane installés sur leurs comptes, pour ne pas casser leur connexion pendant la saisie.
- [ ] Reste ouvert, faible : écart de temps résiduel. Une adresse libre attend l'insertion du compte (et, en pro, toute la transaction) avant la réponse ; une adresse prise, un seul SELECT. Quelques millisecondes, noyées dans la gigue d'argon2 sur une requête, mais mesurables en moyenne ; **plus marqué en pro** (une transaction d'environ 8 allers-retours contre 2 lectures, audit de #275). Piste : créer le compte après la réponse.
- [x] **Audit de #275** : un caractère NUL (refusé par Postgres) faisait échouer l'insertion d'une adresse libre seulement → 500 contre 202, un oracle exact. Désormais **toute** erreur inattendue du chemin « adresse libre » est journalisée et la réponse reste 202 (seul le SIRET détenu répond autrement) ; inscription particulier en transaction (compte + journal) ; course testée sur les deux routes ; contenu des deux mails testé
- [ ] Faible, hors story : un NUL ou un caractère de contrôle dans un champ texte (nom, raison sociale…) donne encore un 500 ailleurs (profil, adresses…). Piste : un `plainText()` partagé dans `packages/shared` qui les refuse en 400.
- [ ] Faible, DRY : la normalisation de l'e-mail (`.trim().toLowerCase()`) est recopiée dans register, pro signup, login et forgot-password ; la faire dans `emailSchema` (packages/shared).
- [x] Test de la route BFF `register.post.ts` (premier test de route serveur : les auto-imports de Nitro sont fournis en globals)
- [ ] Reste ouvert : rien ne limite le nombre de mails « adresse prise » envoyés à une même adresse (seule la limite de 5 inscriptions par minute et par IP s'applique). À reprendre si un abus apparaît.

**Story 12.15** — Menu de la boutique en arborescence (Chasse, Tir sportif, Munitions, Armes de défense, Coutellerie) — 📝 **CADRÉE** (décisions de Franck le 2026-11-21) _(demande de Fred par mail, transmise par Franck le 2026-11-21)_

> Besoin (mail de Fred, premier retour après sa connexion au back-office) : depuis la boutique, les onglets suivants.
>
> - **Chasse** : Armes longues (Fusils, Carabines, Munitions) · Optique (Lunette, Point rouge) · Couteau de chasse (Dagues) · Accessoires (Nettoyage ; Sécurité & transport : protections auditives, verrou de pontet, sacoche, valise… ; Appeau)
> - **Tir sportif** : Armes longues (Catégorie C, Catégorie B) · Armes de poing (Revolver, Pistolet) · Optique (Lunettes : Premier plan focal FFP, Second plan focal SFP, Thermique et calculateur intégré ; Viseurs point rouge)
> - **Munitions** : Chasse (canon rayé, canon lisse) · Tir sportif (canon rayé, canon lisse)
> - **Armes de défense**
> - **Coutellerie** : partenariat avec un coutelier, Flord Coutellerie (www.flordcoutellerie.com)
>
> Réponses de Franck (2026-11-21) : **SCS vend pour Flord** (leur catalogue intégré au nôtre ; ils auraient une API) ; **Armes de collection et Gun Art restent au menu** ; les munitions de chasse apparaissent **à la fois** sous « Chasse › Armes longues » et sous « Munitions › Chasse ».
>
> Constats dans le code (2026-11-21) :
> - Un produit porte **une catégorie** (liste plate, `product_categories`, rangée par l'enum `product_category`), **des tags** par facette (`etat`, `epoque`, `caracteristique`, `usage` avec `chasse`) et **une catégorie légale** (A, B, C, D).
> - Le méga-menu (`AppHeader.vue`) liste les catégories à plat, plus des liens écrits en dur (collection, occasion…) ; `/chasse` et `/coutellerie` existent (12.13b).
> - L'arborescence demandée croise **deux axes** : l'usage (Chasse, Tir sportif) et la nature du produit (armes longues, optique, munitions). Un même produit y figure à plusieurs endroits (une carabine C : chasse et tir sportif ; les munitions de chasse : deux fois). En faire de vraies catégories obligerait à ranger chaque produit dans plusieurs cases à la main.

**Proposition de structure (à valider par Franck)**
- **Le produit est décrit une seule fois** : sa catégorie, **un niveau de sous-catégorie en plus** (Fusils / Carabines, Pistolet / Revolver, Lunette / Point rouge, Dagues…), ses tags (usage `chasse` / `tir-sportif` ; caractéristiques canon rayé / lisse, FFP / SFP / thermique…) et sa catégorie légale.
- **Le menu est une arborescence à part, éditable au back-office** : chaque entrée est un libellé + un **filtre enregistré** (catégorie, sous-catégorie, tags, catégorie légale), ou un lien (page éditoriale, Gun Art). « Tir sportif › Armes longues › Catégorie B » = armes longues + `tir-sportif` + B ; « Munitions › Chasse › Canon rayé » = munitions + `chasse` + canon rayé. Un produit bien rangé apparaît partout où il doit, sans double saisie, et Fred réorganise le menu sans nous.
- Chaque entrée a son URL indexable (page de liste filtrée, titre, description, fil d'Ariane), dans le sitemap et `llms.txt`.

**Décisions à prendre**
- [x] **D1 — Menu = filtres enregistrés** (proposé) ou vraie arborescence de catégories avec un produit dans plusieurs catégories ✅ _(Franck 2026-11-21 : filtres enregistrés)_
- [x] **D2 — Sous-catégories** : un niveau sous la catégorie (`parent_id`, migration) (proposé) ou des tags pour les sortes (pas de migration, mais « fusil » et « carabine » deviennent des filtres et non une nature) ✅ _(Franck 2026-11-21 : un niveau de sous-catégorie)_
- [x] **D3 — Profondeur du menu** : jusqu'à 4 niveaux chez Fred (Tir sportif › Optique › Lunettes › FFP) ; méga-menu sur 3 niveaux affichés et le 4e en filtres de la page ? Version mobile ✅ _(Franck 2026-11-21 : 3 niveaux dans le menu, le 4e en filtres de la page)_
- [x] **D4 — URL des entrées** : `/chasse/armes-longues/carabines` (chemin du menu) ou les pages de filtre existantes ; redirections depuis les anciennes ✅ _(Franck 2026-11-21 : le chemin du menu, redirections 301 depuis les anciennes pages)_
- [x] **D5 — Flord Coutellerie** : intégration de leur catalogue par leur API (stock, prix, images, fréquence de synchronisation), qui passe la commande chez eux, qui expédie (SCS ou Flord en direct), facturation et reversement. Probablement une story à part (lien avec 12.13d et l'idée « stock fournisseur par API ») ✅ _(Franck 2026-11-21 : **Flord est un fournisseur comme les autres** — SCS achète, vend et expédie ; leur catalogue entre par le classeur d'import, un adaptateur `tools/catalog-collect` comme en 12.13d, en attendant la documentation de leur API. Une vente en expédition directe par le fournisseur pourrait venir plus tard : **pas construite maintenant**, mais rien dans 12.15 ne doit supposer que SCS expédie tout — à cadrer en story à part le jour venu)_

**Découpage proposé (une PR par lot, après les décisions)**
- [x] 12.15a — Sous-catégories (schéma, back-office, import/export Excel) et nouveaux tags (`tir-sportif`, canon rayé / lisse, FFP / SFP / thermique…) ✅ _(#288, 2026-11-21 : 12 sous-catégories, colonne « Sous-catégorie » du classeur)_
- [x] 12.15b — Arborescence du menu : schéma, API, écran du back-office (ajouter, renommer, déplacer, filtre de chaque entrée), arborescence de Fred comme contenu initial ✅ _(2026-11-21 — décisions de Franck : filtre en colonnes + clés étrangères (catégorie, sous-catégorie, catégorie légale, tags par table de liaison), **filtre complet sur chaque entrée** sans héritage du parent, le back-office pré-remplit une sous-entrée avec le filtre du parent. Trois types d'entrée : filtre, titre de rubrique (« Chasse › Accessoires », qui couvre deux catégories), lien vers une page du site. Arborescence de Fred posée par `just seed` sur un serveur sans menu, jamais écrasée ensuite. « Couteaux de chasse › Dagues » filtre les dagues sans le tag chasse, en attendant la réponse de Fred. **Un tag utilisé par le menu ne se supprime pas** (409 qui nomme les entrées concernées, clé étrangère RESTRICT) : supprimé, il élargirait ces entrées en silence. Un menu vidé entièrement est reposé au `just seed` suivant : accepté)_
- [x] 12.15c — Méga-menu et menu mobile du site, pages des entrées (SEO, fil d'Ariane, sitemap, `llms.txt`) _(décisions de Franck le 2026-11-21 : **textes éditables** par entrée — description pour les moteurs de recherche (160 caractères) et introduction, saisies au back-office, composées depuis le chemin quand elles sont vides, celles de Chasse et Coutellerie reprises des anciennes pages ; **canonical + liens** : une page catégorie ou tag dont une entrée du menu montre exactement la même sélection reste en ligne mais déclare l'entrée comme canonical, et les liens du site, le sitemap et `llms.txt` mènent à l'entrée — réversible si Fred modifie le menu, contrairement à une 301 ; **en-tête sur deux rangées** : logo, Armes de collection et Gun Art mis en avant, Journal, À propos et icônes en haut, onglets de la boutique et leurs méga-menus en dessous ; l'onglet « Armurerie » à catégories plates disparaît. /chasse et /coutellerie gardent leur adresse, devenues des entrées du menu. Une rubrique sans page (« Chasse › Accessoires ») figure au fil d'Ariane sans lien ; une page sans produit reste hors des index et hors du sitemap. **Revue UI/UX, retenue par Franck le 2026-11-21** : le décalage entre les signatures (rangée du haut) et les onglets (rangée du bas) se lisait comme arbitraire ; la rangée du haut devient la maison (logo, Journal, À propos, icônes), celle du bas tout ce qui s'achète — « Nos univers › » (lien vers /boutique), les univers, « Plus » pour ceux qui ne tiennent pas en largeur, puis Armes de collection et Gun Art, à part, chacune avec son panneau ; sur mobile, les deux signatures en cartes en tête, puis « Nos univers ». Les panneaux restent dans le HTML serveur pour le maillage interne)_
- [x] 12.15c-bis — Gun Art passe de `/collection` à `/gun-art`, avec redirection 301 de `/collection` et `/collection/*` (décision de Franck le 2026-11-21, revue UI/UX : « Collection » désignait deux offres)
- [ ] 12.15d — Ranger le catalogue existant (sous-catégories et tags) — par Fred et Stéphane au back-office ou par le classeur Excel
- [x] 12.15e — Retours de Fred sur les filtres (2026-11-23)
  - [x] Famille de tags « Calibre », proposée en liste déroulante (un calibre à la fois) ; Fred crée les calibres dans Tags (facette Calibre) et les pose sur les munitions
  - [x] Filtres proposés réglables par entrée du menu (back-office, « Filtres proposés sur la page ») : catégorie légale, état, époque, caractéristiques, usage, calibre ; les entrées en dessous héritent des filtres décochés. À régler par Fred : Chasse sans catégorie légale ni époque ni caractéristiques/usage ; chaque Munitions avec le calibre seul
  - [x] Les calibres courants créés par le seed (lisse, rayé chasse, tir sportif) ; un calibre sans produit n'apparaît pas dans la liste
  - Hors code : « Munitions » après Optique dans Tir sportif — Fred l'ajoute dans Menu ; l'autorisation de commerce des armes reste obligatoire dans Identité (décision Franck)

**Questions pour Fred**
- [x] Ordre des onglets de premier niveau, avec Armes de collection et Gun Art ✅ _(Fred n'a pas de préférence, il veut un tunnel de vente efficace : les rayons Chasse · Tir sportif · Munitions · Armes de défense · Coutellerie, du plus vendu au plus rare, modifiables au back-office et à revoir avec les chiffres d'Umami. **Armes de collection et Gun Art à part et mis en avant** (Franck 2026-11-21 : c'est ce qui distingue SCS des autres armureries) : groupe séparé du menu, au traitement visuel distinct, hors de l'arborescence éditable — pas relégués en fin de liste)_
- [ ] « Couteau de chasse › Dagues » (Chasse) et Coutellerie : mêmes produits, ou les dagues seulement sous Chasse ?
- [ ] Contact chez Flord et documentation de leur API — prévu, pas encore reçu ; **en attendant, un fichier catalogue de Flord** pour écrire l'adaptateur d'import

**Story 12.16** — Retours de Fred après la saisie des premiers produits — 📝 **CADRÉE** (décisions de Franck le 2026-11-28) _(mail de Fred du 2026-11-28, transmis par Franck)_

> Contexte : Fred et Stéphane ont commencé la saisie (environ 1 800 articles importés par CSV). Franck constate en plus que les photos mises en ligne sont étirées.

- [x] 12.16a — **Photos étirées** : une image stockée s'affiche dans un `<picture>`, son `<img>` n'est donc pas la racine de `ResponsiveImage` et le CSS scopé des appelants ne l'atteignait pas ; l'attribut `height` l'étirait. Les appelants passent par `:deep()`, un test garde-fou lit les sources (Franck) — #305
- [x] 12.16b — **Archivage en masse au back-office** : cases à cocher dans la liste des produits, « Archiver la sélection » et « Tout archiver pour ce fournisseur », avec confirmation. **Archiver, jamais effacer** (comme l'import, 12.4) ; **les produits archivés masqués par défaut** dans la liste, un filtre pour les revoir _(Franck 2026-11-28 : ils passent surtout par le CSV)_. Livré : colonne et filtre « Fournisseur » (« Sans fournisseur » pour les fiches saisies à la main) ; « tout un fournisseur » = filtrer, cocher l'en-tête, archiver. Seules les lignes affichées et en vente se cochent ; les pièces Gun Art et de collection ne sont jamais archivées par ce chemin ; un événement d'audit par produit (journal écrit par lots de 1 000)
- [x] 12.16c — **Barre de défilement horizontale en haut** du tableau des produits, en plus de celle du bas (1 800 lignes)
- [x] 12.16d — **Import qui cumule** : pas de doublon en prod (1 880 produits BGM, 1 880 références, 0 archivé, `psql-ro` du 2026-11-28) : la case d'archivage n'avait jamais été cochée, « Écraser » ne fait que remplacer les champs. Libellés reformulés (« Remplacer les infos des produits déjà importés par celles du fichier », « Remplacer le catalogue du fournisseur : archiver les produits absents du fichier ») ; encadré « Colonnes du fichier et comment les remplir » (Catégorie, Sous-catégorie, Tags avec les calibres… Fred ignorait que le fichier les portait) ; export en **CSV** en plus du .xlsx (point-virgule, virgule décimale, BOM UTF-8, relu tel quel par l'import) _(demande de Fred : tout faire par le CSV ; Franck 2026-11-28)_
- [ ] 12.16e — **Page Chasse** : les pastilles de catégories (« Armes de poing », « Armes de défense »…) n'ont rien à y faire. Sur une page du menu, ne proposer que les catégories qui ont des produits dans la sélection de la page. Masquer aussi une famille de tags réduite au tag imposé par la page (« Usage : Chasse » sur Chasse). Le reste (catégorie légale, époque, caractéristiques) se règle par Fred au back-office (12.15e)
- [ ] 12.16f — **« Entrer dans la boutique »** : /boutique ouvre sur les univers du menu en **cartes seules**, sans le catalogue complet en dessous _(Franck 2026-11-28)_
- [x] 12.16g — **« Armes de collection » devient « Armes historiques »**, libellé **et adresse** (`/armes-historiques`, redirection 301 de `/armes-de-collection` et de ses sous-pages) _(Franck 2026-11-28 : le site est encore en coming soon, le changement d'adresse ne coûte presque rien)_ — **Fait (2026-12-06)** : partout où le visiteur le lit (en-tête, « Historiques » en libellé court, pied de page, page, admin, newsletter, Journal, FAQ, llms.txt, sitemap) ; **CGV comprises**, version passée au 2026-12-06 (les commandes passées gardent la leur) ; migration 0062 pour la description du tag « arme ancienne » (seulement si Fred ne l'a pas modifiée). Les clés internes (`/admin/armes-anciennes`, `/api/ancient-weapons`, segment newsletter `collection`) ne changent pas. **Après déploiement** : resoumettre le sitemap à la Search Console
- [ ] 12.16h — **Accueil sans articles** : la sélection de produits et la sélection Gun Art quittent l'accueil, qui reste « choisis ton univers » _(Franck 2026-11-28)_
- [ ] 12.16i — **« Poser une question » sur chaque fiche** : formulaire de contact avec la référence du produit jointe d'office, envoyé **par e-mail seulement** pour l'instant, comme une demande de contact _(Franck 2026-11-28)_
- [x] 12.16j — **« Parlons-en ensemble »** (icône téléphone) : lien vers la page de prise de rendez-vous **Cal.com** de la boutique, l'adresse saisie au back-office (pas de dépendance, un simple lien ; rien n'apparaît tant qu'elle est vide) _(Franck 2026-11-28 : ils ne pourront pas toujours répondre au téléphone)_. **Sur la page Contact et sur chaque fiche produit** : sur la fiche, bouton flottant en bas à droite « Vous avez un projet ? Parlons-en », qui n'apparaît qu'une fois le bloc d'achat dépassé (il ne masque jamais « Ajouter au panier ») ; référence du produit en note de la réservation si Cal.com l'accepte dans le lien _(Franck 2026-11-29)_ — **Fait** : champ « Page de prise de rendez-vous (Cal.com) » dans Identité de la boutique (https seulement, migration 0061) ; bloc « Parlons-en ensemble » sur /contact ; bouton flottant sur les fiches (rond avec icône sur mobile), absent tant que le bandeau cookies est ouvert, avec « Fiche : nom (SKU) » prérempli dans la note (`?notes=`) ; Cal.com nommé dans Confidentialité tant que le lien existe. **À régler par Fred dans Cal.com** : lieu « Numéro de téléphone du participant » pour être rappelé, compte en région UE
- [x] 12.16k — **Commission de Franck et part de Florian calculées sur la marge**, plus sur le chiffre d'affaires _(inquiétude de Fred ; décisions de Franck le 2026-11-28)_. Avant : « Commission (5 %) » = 5 % du CA net **TTC**, et Florian touchait sa part du prix de vente HT. Désormais :
  - **marge d'une ligne** = vente HT (remise VIP déduite) − prix d'achat − charges, **figés à la commande** dans une table réservée à l'admin (`order_line_costs`), **jamais dans `items_json`** que le client lit sur sa page de commande ;
  - **Florian** (bénéficiaire « conseil ») : son taux s'applique à cette marge, jamais en dessous de 0 ; **Sylvain** (« artiste ») reste sur le prix de vente (le site vend pour son compte) ;
  - **Franck** : `COMMISSION_RATE_PCT` (5 %, réglé dans l'env, pas au back-office) de la marge **après** la part de Florian et de Sylvain, au prorata des remboursements ; les pertes compensent les gains sur la période, la commission n'est jamais négative ; frais de port exclus ;
  - **prix d'achat inconnu à la vente** : la ligne compte 0 de marge (pour Franck comme pour Florian), et `/admin/metrics` liste ces ventes avec un lien vers la commande, ainsi que les commandes payées passées avant ce changement (rien de figé pour elles) ;
  - le panneau de rentabilité de la fiche produit calcule la part du conseil sur la marge, lui aussi
- [x] 12.16q — **Provision SAV** _(demande de Fred, décision de Franck le 2026-11-29)_ : environ 6 retours par an à 70 € HT, répartis sur les ventes, soit ~2 % du CA. Ligne à part « − Provision SAV », `AFTER_SALES_PROVISION_PCT` % (défaut 2, dans l'env comme les charges) de **chaque** ligne vendue, sans seuil de prix ; **figée à la vente** (`order_line_costs.after_sales_ht`, 0 pour les ventes d'avant) et déduite de la marge **avant** la part de Florian et la commission de Franck ; affichée dans le panneau de rentabilité des fiches produit et œuvre
- [ ] 12.16k-bis — **Compléter après coup** le prix d'achat d'une vente signalée (aujourd'hui figé à vide : le saisir sur la fiche ne vaut que pour les ventes suivantes), et recalculer la part de Florian non encore versée
- [x] 12.16l — **Plus de CSV pour le catalogue, Excel seulement** : l'export ne propose plus que le .xlsx, l'écran d'import ne parle plus que d'Excel _(Franck 2026-11-29 : Fred ne comprend pas le CSV ; ouvert d'un double clic, Excel en retire les zéros en tête des références et abîme les EAN)_. Le moteur d'import lit toujours un .csv, pour le tarif d'un fournisseur qui n'existerait qu'ainsi (Humbert). Rien à reprendre dans la base : Fred n'a saisi qu'environ 200 produits par ce chemin (Franck 2026-11-29)
- [x] 12.16m — **Recherche dans la liste des produits** du back-office : nom, référence, marque ; se combine avec le filtre fournisseur _(Franck 2026-11-29)_
- [x] 12.16n — **Slug automatique** : calculé à partir du nom, plus de champ à remplir (Fred et Stéphane ne sauraient pas quoi y mettre) ; suffixe `-2`, `-3`… si l'adresse est prise ; inchangé après la création (c'est l'adresse publique de la fiche) _(Franck 2026-11-29)_
- [x] 12.16o — **Galerie sur la fiche produit** : toutes les photos (aujourd'hui seule la première s'affiche) ; miniatures sous l'image sur ordinateur, glissement avec compteur « 2 / 5 » sur mobile ; agrandissement avec précédent/suivant, flèches du clavier, Échap ; une seule photo = ni miniatures ni flèches _(Franck 2026-11-29)_
- [x] 12.16p — **Fiche produit sur un écran** : le produit se voit sans défiler, le reste (description, réglementation, histoire, produits liés, pied de page) en dessous _(Franck 2026-11-29 ; mise en page proposée par une revue UI/UX)_ :
  - ordinateur : photo à gauche (~55 %, hauteur bornée à l'écran, cadre 4/3 sans recadrage), à droite surtitre, titre, catégorie légale et disponibilité, prix, variantes, bouton panier (ou devis pro, ou vente fermée), une ligne « Catégorie C · 18 ans · pièces requises ↓ » vers la réglementation ;
  - mobile : photo (≤ 45 % de l'écran), titre, prix, variantes, bouton panier ; pas de barre d'achat collante ;
  - en dessous, des sections simples (pas d'onglets, tout reste dans le HTML pour le référencement) : description (la longue repliée derrière « Lire la suite »), réglementation, histoire, alerte de retour en stock, tags, produits liés ;
  - le titre et le bloc d'achat avant la photo dans l'ordre de lecture (clavier, lecteurs d'écran) ; le même point de bascule (980 px) pour l'en-tête, la grille et les images
- [x] 12.16r — **Import Excel : dire ce qui cloche en haut de l'aperçu** _(Fred n'arrivait pas à importer, 2026-11-29)_ : il avait filtré sa feuille sur 15 lignes, mais un filtre Excel ne fait que **masquer** les lignes, et l'import lisait aussi les 74 autres lignes « oui » (sans catégorie légale) → 89 erreurs. Désormais : (1) les lignes « oui » masquées dans Excel sont **signalées** (avertissement en haut, et sur chaque ligne) : l'import les **lit quand même** et importe celles qui sont sans erreur — pour les écarter, « non » dans « Importer » ; (2) les erreurs sont **résumées par type** (« Catégorie légale obligatoire — 74 lignes (dont la ligne 2) »)
- [x] 12.16s — **Stock affiché « Rupture » alors que Fred a saisi une quantité** _(Fred ; variante par défaut validée par Franck le 2026-11-29)_ : le stock vit dans les **variantes** (le panier en achète une, la vente la décrémente). Tout produit a au moins une variante : sans choix à proposer, une variante « Standard » (`SKU-STD`) que la fiche montre comme le simple champ « Stock » ; avec des variantes nommées, le stock se règle sur chacune. Le stock du produit est **la somme de ses variantes, tenue par la base** (déclencheur sur `product_variants`), donc juste après une vente ou une annulation, pour les cartes et le filtre « disponible ». L'import crée la variante « Standard » ; la migration 0060 en donne une aux produits qui n'en avaient pas (dont les 1 880 importés, qui n'étaient pas achetables) et recopie sur la variante unique le stock saisi sur le produit (hors armes de collection)
- [x] 12.16t — **Pied de page aligné** : les trois blocs du bas sur une même ligne, centrés (les paragraphes gardaient leur marge par défaut) _(Franck 2026-11-29)_
- [x] 12.16u — **Pastilles lisibles sur photo claire** : la pastille de catégorie posée sur la photo des cartes a un fond presque opaque (le fond translucide disparaissait sur un fond blanc) _(Franck 2026-11-29)_
- [x] 12.16v — **Administrateur en lecture seule** _(Franck 2026-12-13 : comptes de Stéphane, Sylvain et Florent pour naviguer sans toucher au site)_ : nouveau rôle `admin_readonly` (migration 0063). Il passe la page d'attente et voit **tout** le back-office (commandes et clients compris, à restreindre plus tard si besoin), avec un bandeau « Lecture seule » ; l'API refuse toute modification à un seul endroit (`requireBackOffice` : seules les lectures passent). Double authentification obligatoire et session plafonnée, comme un admin. Invitation au back-office (choix du rôle) ou en ligne de commande (`just admin-invite-readonly email prénom nom`). L'écran Administrateurs affiche le rôle, passe un compte en administrateur complet et inversement, et retire l'accès ; **jamais son propre rôle ni son propre accès**. Les comptes existants restent administrateurs. Les e-mails d'alerte (contact, devis, organisations) restent pour les administrateurs complets
- [x] 12.16w — **Retours de Fred du 2026-12-13** : (1) le bouton « Importer N produits » passe **au-dessus** des lignes de l'aperçu (il était en bas, après des milliers de lignes) ; (2) lien **« Espace professionnel »** dans le pied de page et les menus du compte (l'espace pro n'était accessible de nulle part) ; (3) **Tir sportif** : « Accessoires » devient « Accessoires du tireur » avec Nettoyage et Sécurité & transport, et **Carabines** sous Armes longues (migration 0065, qui n'ajoute que ce qui manque au menu de Fred) ; (4) écran **Notes** : des notes courtes partagées entre administrateurs (sujet, texte, auteur, date ; ajouter, supprimer), en lecture pour un administrateur en lecture seule (migration 0064)
- Hors code : une entrée « Occasion » sous Chasse et sous Tir sportif = une entrée du menu filtrée sur `occasion` + l'usage, à créer par Fred

**Reportés**
- [ ] **Dépôt-vente** dans Chasse et Tir sportif : à creuser avec Fred (mandat, commission, reversement au déposant, traçabilité de l'arme) _(Franck 2026-11-28 : plus tard)_
- [ ] **Onglet « Galerie »** par univers : Franck n'y est pas favorable, il en parle avec Fred

## PHASE 10 — Front client (boutique armurerie, auth & tunnel d'achat)

> Angle mort identifié 2026-06-10 : le **back** des deux univers (armurerie réglementée **et** Gun Art) est fait (Phases 1-4), mais le **front client** ne couvre que Gun Art (5.3). Ces stories = les écrans Nuxt manquants, au-dessus d'API déjà construites. Réutiliser l'identité « galerie » validée + baseline mobile-first/SSR/SEO de la 5.3 (cf. [[project_front_direction]] en mémoire).

**Story 10.1** — UI Auth (inscription, connexion, reset) ✅

- Pages Nuxt inscription / connexion / mot de passe oublié / reset (API Phase 1)
- Gestion de session côté client (stockage token + refresh), middleware de route protégée, état connecté dans le header
- Mobile-first, validations alignées sur `shared`, états erreur/lockout/anti-énumération respectés

**Story 10.2** — Catalogue armurerie (listing + filtres + recherche) ✅

- Page boutique : grille produits, filtres catégorie / catégorie légale / prix, recherche full-text (API 2.1, `{ data, pagination }`)
- Mobile-first, SSR + SEO, états vide/erreur ; recoupe la recherche globale 9.1 (à coordonner)

**Story 10.3** — Fiche produit armurerie ✅

- Page détail (API 2.2) : variants, prix TTC, **mentions légales** (catégorie, âge mini, docs requis), restrictions ; ajout au panier
- SEO `Product` JSON-LD ; gère un produit sans variant seedé (cf. note 2.2)

**Story 10.4** — Panier & tunnel d'achat (commun aux 2 univers) ✅

- Page panier (produits + tirages), récap totaux, **remise VIP affichée**, retrait de lignes (libération tirage)
- Choix/saisie adresses depuis le carnet (API 3.x), récap du **split paiement** virement/CB, création commande (API 3.2)
- Débouche sur le paiement (Phase 6) → ensemble = « achetable de bout en bout »

**Story 10.5** — Espace compte (commandes + documents légaux) ✅

- Profil (API 1.3), liste + détail commandes avec statut légal/paiement (API 3.3)
- **Upload & suivi des documents légaux** (API 4.1) + checklist légale par commande (API 4.3) : statut par doc, motif de rejet, réupload
- Cœur de l'expérience réglementée côté client

**Story 10.6** — Accueil unifié & navigation 2 univers ✅

- Page d'accueil présentant **armurerie + Gun Art** (aujourd'hui hero centré Gun Art), navigation header vers les deux univers
- Cohérence de marque entre la boutique réglementée et la galerie d'art
- **Refonte de la navbar (priorité — desktop + mobile)** : le header actuel empile les éléments à plat (liens + recherche + auth + panier + CTA), peu aéré. Objectifs :
  - **Deux univers lisibles** : Armurerie (`/boutique`) vs Gun Art (`/collection`) — point d'entrée clair (split ou méga-menu par univers).
  - **Desktop** : réorganiser/aérer, **icônes** (panier avec compteur, compte/admin selon connecté + `isAdmin`, accueil), envisager un mega-menu.
  - **Mobile** : **burger plein écran** (overlay pleine page) + **animation** d'ouverture/fermeture.
  - Le lien « Panier » + badge (ajouté en 10.4a) est temporaire en attendant cette refonte.

**Story 10.7** — Typographie & finitions visuelles ✅ _(audit du 2026-09-13, livrée le 2026-09-23)_

> Demande de Franck (2026-09-13) : améliorer le visuel du site, **notamment les typos**. Audit mesuré sur le **rendu réel** (Playwright, 7 pages publiques en desktop 1440 px + mobile 390 px, styles calculés) et sur l'inventaire du CSS — pas sur une impression.

**Constats de l'audit :**

- **Aucune échelle typographique** : `main.css` ne définit que 2 tokens (les familles). On compte **59 tailles de police distinctes**, dont des quasi-doublons (`0.62 / 0.66 / 0.68 / 0.72 / 0.74 / 0.76rem`, `1.05 / 1.08 / 1.15 / 1.2 / 1.25rem`) et une vingtaine de `clamp()` de titres tous différents ; **15** `letter-spacing` et **11** `line-height` différents. Chaque page réinvente sa typo.
- **Trop de texte sous 12 px** : **58 éléments sur `/boutique`**, 30 sur l'accueil, 28 sur `/collection` — badge « Catégorie B » à 10,9 px, sur-titres à 11,5 px, libellés « Variante » / « Édition » à 11,2 px.
- **Majuscules espacées partout** : 81 déclarations `uppercase` (40 fichiers). `.eyebrow` = 11,5 px + 3,7 px d'interlettrage ; boutons et navigation = 12,8 px + 1,8 px. Élégant à dose, fatigant en continu.
- ⚠️ **Serif fin en tout petit — le pire cas** : les titres de section « Les séries » / « Toutes les œuvres » (`/collection`) sont en **Cormorant Garamond 11,5 px, majuscules, gris** — quasi invisibles sur la capture ; « Filtrer par tag » en Cormorant 15 px majuscules. Cormorant (petite hauteur d'x, déliés très fins) n'est lisible qu'en grand.
- ⚠️ **Chiffres elzéviriens sur les montants et références** : Cormorant a des chiffres « bas de casse » de hauteurs variables. Ils servent au **prix de la fiche produit** (`.detail__price`, 32 px), aux **totaux** de l'espace compte (`.card__total`), à la **référence de virement du RIB** (`.rib__ref dd` — un code que le client recopie dans sa banque) et au n° de commande admin (`#b1fed38c` illisible sur la capture 11.9). Aucun `font-variant-numeric` côté public (`tabular-nums` n'existe qu'en admin).
- **Deux traitements du prix sur la même fiche œuvre** : Cormorant 25,6 px pour l'un, Inter 16 px pour l'autre.
- **Polices servies par Google Fonts** (CSS externe) : requête tierce bloquante au premier affichage **et** transfert de l'IP du visiteur à Google — sujet RGPD connu. À **auto-héberger** (sous-ensemble latin, `font-display: swap`, préchargement des 2 fichiers critiques).
- Ce qui va bien : les 6 graisses chargées sont exactement celles utilisées (pas de gras synthétique) ; `body` en 16 px / 1,6 ; hiérarchie des grands titres (h1 88 → 51 px) cohérente.
- Vu en passant (hors typo) : **visuels d'œuvres cassés** sur les captures dev (texte alternatif affiché à la place de l'image, `/collection` et fiche œuvre). Le dev est en `STORAGE_DRIVER=s3` (pas `memory`) : stockage local injoignable ou vrai bug — **à diagnostiquer**.

**Décisions tranchées avec Franck (2026-09-23) :**

- **Couple de polices** : **Fraunces remplace Cormorant Garamond**, Inter reste le corps. Même registre « galerie », mais une hauteur d'x qui tient jusqu'à 14 px — Cormorant servait les titres de section de `/collection` à 11,5 px, le pire cas de l'audit.
- **Échelle** : 9 paliers fluides en tokens (`--fs-xs` … `--fs-display`), plancher **12 px absolu** et **14 px pour tout texte courant**. `--fs-xs` (12 px) est réservé aux micro-libellés en capitales.
- **Majuscules espacées** : gardées pour les **sur-titres seulement**, interlettrage ramené de 0,32em à 0,12em. Boutons, navigation, fil d'Ariane et titres de section les perdent.
- **Chiffres** : tout en Inter, **alignés et tabulaires**. La règle est posée **une fois sur `body`** plutôt que recopiée sur chaque prix — c'est ce qui empêche la dette de revenir, et un composant neuf en hérite. Le texte suivi (articles, contenu riche) repasse en chasse proportionnelle.
- **Auto-hébergement** : `@nuxt/fonts` épinglé en **0.14.0** (publié le 2026-02-14, donc hors quarantaine 90 jours).
- **Périmètre** : site public **et** back-office, avec une exigence ajoutée par Franck — que la charte reste **simple à faire évoluer**.

**Livré :**

- [x] **`app/assets/css/tokens.css` : la charte en un seul fichier** (couleurs, échelle, graisses, rythme, mise en page). C'est la réponse à l'exigence « facile à faire évoluer » : changer l'identité = changer ce fichier. **455 tailles, 90 interlettrages, 50 interlignages et 62 graisses** répartis dans 66 fichiers ont été ramenés sur les tokens ; il ne reste aucune valeur typographique en dur ailleurs (2 `letter-spacing: normal` délibérés exceptés)
- [x] **Polices auto-hébergées** : une seule woff2 **variable** par famille (83 Ko au total) servie depuis notre domaine, `font-display: swap`, **préchargement des 2 fichiers critiques** (`defaults.preload`), et polices de repli métriquement compatibles générées par le module
- [x] ⚠️ **RGPD** : Google Fonts transmettait l'IP de chaque visiteur à un tiers et bloquait le premier affichage avec une feuille de style externe. Les deux origines sont **retirées du CSP** (`style-src`, `font-src`), et **un test les verrouille** — les réautoriser rouvrirait silencieusement l'exposition
- [x] **Chiffres corrigés là où ça comptait** : référence de virement du RIB (un code que le client recopie dans sa banque), totaux de l'espace compte, prix de fiche produit, numéros de tirage, valeurs des tableaux de bord admin. Le prix de la fiche œuvre n'a plus deux traitements
- [x] **Captures avant / après** desktop 1440 px + mobile 390 px sur 10 pages (accueil, boutique, fiche produit, collection, fiche œuvre, armes de collection, panier, compte, commandes, admin virements) — 40 images
- [x] **Mesuré sur le rendu réel, même lentille que l'audit** : **157 → 0** éléments sous 12 px ; **18/16/16/13 → 8/7/7/7** tailles distinctes par page ; **181 → 121** éléments en capitales (le reste : sur-titres, badges et libellés de tableau, conformes à la décision)
- [x] **Lighthouse sans régression** : accessibilité **100 → 100**, SEO 100 → 100, bonnes pratiques inchangées, performance +1 sur 3 pages. **CLS 0,042 → 0,000 sur `/collection`**
- [x] ⚠️ **Régression trouvée à la mesure, pas au code** : sans préchargement, le titre de l'accueil se re-répartissait au remplacement de la police (`size-adjust: 100 %` sur le repli générique) — **0,036 de CLS, reproductible**. Corrigé par `defaults.preload`, ramené à 0,000
- [x] ⚠️ **Deux défauts vus à la capture, pas au code** : « Armes de collection » passait sur deux lignes dans la barre latérale admin (navigation dense redescendue à 14 px) ; « Contrôle légal requis » faisait une troisième série de capitales dans la même carte produit (repassé en casse normale — c'est une phrase, pas un libellé)
- [x] **Vérifié** : `pnpm -r typecheck` clean, Biome clean, **API 508 / shared 153 / web 233 = 894** au vert (+1 : verrou CSP)
- [x] **Visuels d'œuvres cassés : diagnostiqué et corrigé** (demande de Franck, même session). Ce n'était pas un bug d'affichage mais **trois choses distinctes** :
  - **Cause réelle** : 5 œuvres sur 6 n'ont tout simplement aucune image (le placeholder est le comportement voulu). La 6ᵉ porte une URL en base dont l'objet est injoignable — le `.env` de dev pointe sur Scaleway avec des **identifiants factices** (`your-scw-access-key`), donc toute lecture répond **Forbidden**. Vérifié par sonde directe sur le driver
  - ⚠️ **Défaut API — une panne de stockage se déguisait en 404.** Les 5 routes qui servent des octets stockés faisaient `catch {}` → 404 « Image not found », sans journaliser. C'est faux deux fois : ça annonce aux caches et aux moteurs qu'une image a **définitivement** disparu alors que le stockage est seulement injoignable (une clé expirée aurait fait désindexer tous les visuels du site), et ça jette la cause — d'où un diagnostic qui a demandé une sonde. Ajout d'une erreur agnostique du fournisseur **`ObjectNotFoundError`** (les drivers ne la lèvent que pour une vraie absence ; un 403 ou une panne réseau se propagent tels quels) et d'un helper partagé : **404 pour une vraie absence, 502 + journal avec la clé et la cause** sinon
  - ⚠️ **Défaut front — une URL cassée ne retombait sur rien.** `artworkImage()` ne basculait sur le placeholder que si l'URL était **absente** ; présente mais en échec, le navigateur vidait le **texte alternatif en travers de la grille**, à côté de cartes sans image qui s'affichaient proprement. Le helper transporte désormais son placeholder, et une **directive unique `v-img-fallback`** couvre les 9 points d'appel — `<img>` nu comme `<ProtectedImage>`, puisqu'une directive retombe sur la racine d'un composant mono-racine. Elle rattrape aussi un échec survenu **avant l'hydratation** (le cas qui se produisait réellement en SSR)
  - ⚠️ **Trouvé au passage — 4 `og:image` servaient le placeholder `data:` aux robots** (accueil, boutique, fiche œuvre, collection) : une carte de partage qui **paraissait configurée** et ne rendait rien, Open Graph exigeant par ailleurs une URL absolue. Nouveau helper `ogImageUrl()` : l'URL réelle en absolu, ou **rien** — omettre la balise est l'état honnête
  - **Vérifié** : les 6 cartes de `/collection` rendent le placeholder (plus aucun texte alternatif en travers), l'API répond **502** au lieu de 404 sur le stockage injoignable et journalise `key` + cause exacte. Tests **API 511 / shared 153 / web 238 = 902** au vert (+8)
  - **Décision restante pour Franck** : le dev n'a **aucune image** tant que `apps/api/.env` garde les identifiants Scaleway factices. Soit de vrais identifiants de dev, soit `STORAGE_DRIVER=memory` (mais les envois d'une session disparaissent au redémarrage, ce qui recrée exactement l'incohérence ci-dessus — désormais sans dégât visible)
- [x] **Passe visuelle avec Franck (2026-09-23) — trois défauts de navigation trouvés à l'écran, aucun détectable par les tests unitaires** :
  - ⚠️ **Le menu compte était entièrement mort** (connexion, inscription, mon compte, mes commandes, administration, déconnexion). Le voile de fermeture au clic extérieur est `position: fixed; inset: 0` en `z-index: 55`, alors que `.hdr` est `sticky` en `z-index: 50` et **crée donc un contexte d'empilement** : le `z-index: 60` du menu ne le classe qu'à l'intérieur du header, qui reste globalement à 50. Le voile recouvrait le menu qu'il devait seulement border, et chaque clic le refermait. Voile ramené à **40**, sous le header. ⚠️ **Ne jamais remonter un voile de fermeture au-dessus du `z-index` du header.**
  - ⚠️ **Le méga-menu se refermait au clic** : `@pointerenter` ouvrait le panneau et `@click` le **basculait**, donc survoler puis cliquer — le geste naturel — le faisait disparaître. Décision Franck : le libellé d'univers devient un **lien** vers `/boutique` ou `/collection` ; survol **ou focus clavier** ouvre, sortie ou Échap ferme. `aria-haspopup` retiré avec le bouton
  - **Footer refait** : la grille déclarait **3 colonnes pour 4 blocs** et le formulaire portait `grid-column: 1 / -1`, d'où « La maison » éjectée seule sur une 3ᵉ ligne et un formulaire en bannière. 4 colonnes à partir de 1080 px, 3 + bande plafonnée entre 720 et 1080, 1 colonne en mobile. Le titre du formulaire s'aligne sur les autres en-têtes de colonne. Corrigés au passage : « Mon compte » pointait sur `/connexion` même connecté (désormais `/compte`, dont le middleware redirige), « À propos » était un `<a>` brut forçant un rechargement complet, et « Armes de collection » manquait
- [x] **Gun Art s'ouvre sur l'artiste** (demande de Franck) : la page artiste existait et n'était reliée de nulle part. `/collection` présente désormais **qui** avant de montrer **quoi** — carte principale (portrait, nom, accroche, biographie) puis les autres artistes en rangée, avant les séries et la grille. Entrées ajoutées au méga-menu Gun Art, à l'accordéon mobile et au footer, vers `/collection/artiste` (qui redirige déjà vers l'artiste unique, et liste dès qu'il y en a plusieurs). **La maison garde plusieurs artistes** (décision Franck), donc le bloc est bâti pour 1 comme pour N. ⚠️ **Piège CSS** : l'attribut `height` d'une `<img>` se traduit en **propriété CSS `height`** et bat `aspect-ratio` — le portrait s'affichait en 600 px de haut et laissait la carte à moitié vide (653 px pour 243 px de texte) ; `height: auto` rétablit le cadrage 4/5
  - **Reste à faire** : **Sylvain sera saisi via le back-office** (décision Franck) — aucune biographie inventée dans le seed, qui garde ses 3 artistes de démo

---

## PHASE 11 — Armes de collection, tags & Gun Art éditorial

> **Source : réunion client du 2026-09-06** (notes Franck). Ces stories traduisent les besoins exprimés, confrontés au code existant. Plusieurs s'appuient sur du schéma **déjà écrit mais jamais exposé** (`ancient_weapons`), d'autres imposent de nouvelles tables.
>
> **Direction artistique transverse** : registre « classe / luxe » (référence donnée en réunion : l'armurerie de John Wick). À intégrer à la refonte navbar (10.6) et aux nouvelles pages ci-dessous, dans la continuité de l'identité galerie validée (cf. [[project_front_direction]]).
>
> **Points tranchés en réunion, à ne pas re-questionner** :
> - Une arme historique est une **pièce unique** (1 exemplaire), comme une arme d'occasion mais avec le prestige — pas de matrice de variantes, un prix unique.
> - **Catégorie C : aucun document alternatif** — le seed actuel (`["cni", "permis_chasse", "sia"]`) est correct.
> - Prix Gun Art **décroissant** quand le numéro de tirage monte (le n°1 est le plus cher) = comportement voulu, la formule actuelle est conforme.
> - **Râtelier numérique** (quota 6 puis 15 armes) : **hors périmètre** — obligation légale du détenteur, pas du site.
> - **Blog** : déjà livré (9.4 / 9.4b). L'extension aux 2 univers est tracée en 9.6, rien à créer.

**Story 11.1** — Tags transverses & catalogue global ✅

> Besoin : **un catalogue global unique** (hors Gun Art) où tout apparaît, filtré ensuite selon l'endroit du site où l'on se trouve. Constat de départ : `productCategoryEnum` était **mono-valué** et mélangeait nature et état (`arme_ancienne`, `occasion`, `arme_longue`…), alors qu'une arme historique est **nécessairement d'occasion**.

- [x] **Baseline de migration Drizzle** (prérequis, faite dans la même PR — retire la dette « quelle base est à jour ? ») : `drizzle/0000` généré depuis `schema.ts` (capture les colonnes générées `tsvector` + index GIN, les CHECK, l'unicité `payment_reference`, le `family_id` de la RTR — qui n'existaient jusque-là que sous forme d'ALTER psql joués à la main) ; `armurier_dev` **reconstruite uniquement depuis les migrations** (24 tables) ; tests et CI passent par `drizzle-kit migrate` (le global-setup ne clone plus la base dev via `pg_dump -s`) ; compose prod `push --force` → `migrate`. ⚠️ **`apps/api/drizzle/` était gitignoré** depuis le scaffold — sans ce correctif les migrations n'atteignaient ni la CI ni la prod. Docs : README (flux de schéma), DEPLOY, ADR 0001, `.env.example`
- [x] **Modèle** (décision Franck) : table `tags` (slug unique, name, facet, description, displayOrder) + pivot **`product_tags`** à PK composite et FK cascadées. Enum `tag_facet` (`etat`/`epoque`/`caracteristique`) : les **facettes** sont structurelles (elles pilotent la requête), les **tags** éditoriaux (renommables en backoffice sans migration)
- [x] **Sémantique de filtrage** (décision Franck) : **OU dans une facette, ET entre facettes** — cocher un second état élargit, ajouter une époque restreint. Une sous-requête `EXISTS` par facette, servie par la PK composite et `idx_product_tags_tag`
- [x] **Reprise des 2 intruses** : `arme_ancienne` et `occasion` **sortis de l'enum** et devenus des tags. Aucun produit ne les utilisait (0/0), donc bascule sans migration de données ; la migration `0001` porte une **étape de données ajoutée à la main** (`DELETE` des 2 lignes avant la recréation de l'enum, sans quoi le cast échoue sur toute base existante — la FK `products.category_id` sert de garde-fou). Les URLs `?category=` et `productFiltersSchema` sont intactes
- [x] **API** : `?tags=` sur `GET /api/products` (liste séparée par virgules **ou** paramètres répétés), cumulable avec catégorie/légale/prix/recherche ; les tags de chaque produit sont renvoyés dans le payload (agrégat JSON corrélé, pas de N+1) ; nouveau **`GET /api/tags`** = facettes + tags + **compteurs** calculés avec exactement la même lentille que le listing (publié, hors Gun Art). Slugs inconnus **ignorés** (un tag renommé dans une URL indexée ne doit ni 400 ni vider le catalogue) ; plafond de 20 tags par requête
- [x] **Front** : composable `useTags` (SSR-cachée) + composant `ProductTagFilters` (pastilles à cocher groupées par facette, compteurs, « tout effacer », cases réellement présentes dans l'arbre d'accessibilité) ; branché sur `/boutique` avec l'URL comme source de vérité (`?tags=` partageable, retour arrière fonctionnel)
- [x] ⚠️ **Effet de bord rattrapé — règle VIP.** `isNewFirearmQualifying` s'appuyait sur la **catégorie** `occasion`/`arme-ancienne` : la bascule en tags aurait silencieusement rendu une arme d'occasion **éligible au VIP**. La règle lit désormais les tags, et les commandes conservent leurs tags dans l'instantané `items_json`. L'ancienne clé catégorie est **conservée** pour les commandes antérieures à 11.1, dont l'instantané ne porte aucun tag
- [x] **Vérifié** : `pnpm -r typecheck` clean, Biome clean, **API 316 / shared 68 / web 117 = 501** au vert ; smoke réel sur serveur live (`/api/tags` avec compteurs, `?tags=occasion` → 2 articles, slug inconnu ignoré, slug malformé 400) et **SSR `/boutique`** (panneau rendu, pastille active, décompte correct)
- Reste ouvert, hors périmètre de cette story : ~~pages de tag indexables + canonicals sur les vues filtrées~~ ✅ _(livrées le 2026-10-29 : `/boutique/tag/:slug`, calquées sur les catégories — titre, description du tag, 404 si inconnu, `noindex` si aucun produit ; dans le plan du site si au moins un produit publié, datées par le dernier changement ; `/boutique?tags=x` seul se canonicalise vers la page du tag ; liens vers les tags sur la fiche produit)_, badges de tag sur les cartes produit (la 11.3 touche déjà les cartes), _(écran d'administration des tags et pose/dépose sur un produit : livrés par la 7.5a)_

**Story 11.2** — Univers « Armes de collection & historiques » ✅

> La table **`ancient_weapons` existait déjà et n'était utilisée nulle part** (aucune API, aucune page, aucun seed). Cette story l'expose enfin, en réutilisant intégralement le tunnel d'achat des phases 3, 4 et 6.

- [x] **Réservation au panier des pièces uniques** (décision Franck) : colonnes `reserved_by`/`reserved_until` sur `product_variants` (migration `0002`, FK `on delete set null` pour qu'un compte supprimé ne garde pas une pièce en otage). Compare-and-set, comme la réservation des tirages Gun Art (5.2). **Aucune tâche planifiée** : une réservation expirée n'est jamais balayée, elle est ignorée à la lecture (`reserved_until < now()`) — pas de cron à maintenir et aucune fenêtre où une pièce libérée paraîtrait encore prise
- [x] **Cycle complet** : blocage à l'ajout au panier (409 pour un second client), libération au retrait de ligne et au vidage du panier, ré-ajout par le détenteur sans qu'il se bloque lui-même. La validation de commande **honore aussi la réservation** (clause ajoutée au garde-fou de stock atomique) — sans quoi le blocage n'aurait rien valu au seul moment qui compte
- [x] **Pièce unique = 1 variante implicite** : le panier est clé sur `variantId`, donc un produit sans variante est inachetable. Le CRUD admin crée automatiquement une variante « Pièce unique » (stock 1) → parcours d'achat **identique aux armes neuves**, zéro modification du tunnel
- [x] **API publique** : `GET /api/ancient-weapons` (listing avec époque/fabricant/état/authenticité, filtres tag + catégorie légale + disponibilité, pagination). Les **pièces vendues restent listées** et marquées `available: false` — elles gardent leur valeur éditoriale et SEO (prépare la 11.3). Fiche produit enrichie d'un bloc `ancientWeapon` (null sur un produit ordinaire) et d'un `heldByOther` par variante
- [x] **CRUD admin** (`/api/admin/ancient-weapons`) : création transactionnelle produit + fiche historique + variante + tags (tout ou rien), édition partielle, suppression **refusée** si la pièce est vendue ou retenue par un client (on dépublie au lieu d'effacer une piste d'achat)
- [x] **Texte riche assaini** (décision Franck : garder la mise en forme plutôt que du texte brut) : le module de sanitisation du blog remonte en `apps/api/src/sanitize.ts` et sert désormais les deux usages (DRY). `longDescription` est assainie **à l'écriture** et rendue en `v-html` — invariant documenté dans le module : un champ rendu en `v-html` DOIT être passé par là
- [x] **Front** : page `/armes-de-collection` (identité éditoriale, filtre par époque, bascule « afficher les pièces vendues », badge « Vendue » en niveaux de gris, `ItemList` JSON-LD) ; **fiche unique** `/boutique/:slug` enrichie du dossier historique (époque, fabricant, provenance, état, restauration, expertise, faits marquants) — une seule URL canonique par arme, conforme au catalogue global. Bouton d'achat désactivé et message explicite quand la pièce est momentanément retenue. Entrées de nav ajoutées au méga-menu Armurerie et à l'accordéon mobile
- [x] **Seed** : 3 armes (Lefaucheux 1854, Luger P08 1917, Gras 1874) + 1 **accessoire historique** (étui de P08 daté 1941), avec récits, provenance et tags
- [x] **Vérifié** : `pnpm -r typecheck` clean, Biome clean, **API 337 / shared 68 / web 117 = 522** au vert ; smoke réel (listing, dossier historique, tags, variante unique, **assainissement d'une charge XSS réelle** — `<script>`, `onerror` et `javascript:` supprimés) et SSR des deux pages
- ⚠️ **Bug trouvé par le smoke, pas par les tests** : la pose des tags utilisait `= any()`, que le driver sérialise en tuple et non en tableau → toute création admin avec tags renvoyait 500. Corrigé (`inArray`) **et couvert par un test** de création admin, qui manquait
- Reste ouvert : les slugs de tags `arme-ancienne`/`arme-historique` sont formulés pour des armes et lisent mal sur un accessoire — à renommer si le vocabulaire gêne le client

**Story 11.3** — Marquage « vendu » persistant ✅

- [x] **Distinction « vendu » / « rupture »** (le vrai sujet) : une pièce unique partie ne revient jamais, un produit ordinaire à zéro sera réapprovisionné. Afficher « Rupture » sur une arme historique vendue promettrait un retour impossible **et** dirait la mauvaise chose aux moteurs. `utils/availability.ts` calcule l'état à partir du stock et de `isUnique`, et porte les libellés **et** la valeur schema.org : `SoldOut` pour une pièce unique, `OutOfStock` sinon
- [x] **API** : `isUnique` exposé dans le listing `/api/products` (jointure sur `ancient_weapons`) — sans lui le front ne peut pas faire la différence. La fiche portait déjà `ancientWeapon.isUnique`
- [x] **Reste en ligne** : une pièce vendue **n'est ni dépubliée ni masquée** — elle sort dans le listing, sa fiche répond 200 (pas de 404), elle garde sa valeur éditoriale et SEO et montre l'activité de la maison. Couvert par des tests, pas seulement par l'intention
- [x] **Retirée de l'achat** : bouton désactivé portant le motif exact (« Vendu — indisponible » vs « Rupture de stock »), et `availability` du JSON-LD `Offer` piloté par le même état
- [x] **Composant partagé `AvailabilityBadge`** (la story demandait de généraliser, pas de dupliquer) : utilisé par la carte produit, la fiche, le listing collection **et les deux écrans Gun Art**, qui lui passent leur propre libellé d'édition (« 16 / 25 disponibles »). La couleur, la forme et la sémantique vivent en un seul endroit
- [x] ⚠️ **Lisibilité (remarque d'un associé du client)** : le badge est **opaque et fortement contrasté**, pas une surimpression discrète — #f5f2ea sur #0e0e10, environ **17:1**, très au-dessus des 4,5:1 exigés. Aucune astuce d'opacité, aucun texte atténué ; il tient sur une photo claire, en niveaux de gris et pour un daltonien, car **le mot porte le sens, jamais la couleur seule**
- [x] ⚠️ **Défaut vu à la capture d'écran, pas au code** : la fiche affichait **deux libellés contradictoires** — la puce héritée « Rupture de stock » juste à côté du nouveau badge « Vendu ». Unifié : une seule mention de disponibilité, plus une phrase d'explication
- [x] **Vérifié** : `pnpm -r typecheck` clean, Biome clean, **API 340 / shared 68 / web 127 = 535** au vert (10 nouveaux : état, libellés, schema.org, carte produit, listing catalogue, fiche d'une pièce vendue) ; **captures Playwright** du badge sur carte et sur fiche pour juger la lisibilité plutôt que la supposer
- Reporté à la 11.4 : le **CTA « se tenir informé des arrivées »**. Il n'existe aujourd'hui aucun endroit où envoyer l'adresse — l'expédier maintenant reviendrait à livrer un bouton mort. Il arrivera avec l'inscription Brevo

**Story 11.4** — Newsletter & alertes d'arrivée ✅

> Constat de départ : la 11.3 avait laissé le CTA « se tenir informé des arrivées » de côté faute d'endroit où envoyer l'adresse. Cette story crée cet endroit — et le crée **agnostique du fournisseur**.

- [x] **Segmentation par univers** (décision Franck) : `armurerie` / `collection` / `gun_art`. ⚠️ Rappel inscrit dans le code (`packages/shared/src/newsletter.ts`) : la segmentation porte sur **l'abonnement, pas sur le contenu** — une lettre « collection » a parfaitement le droit de parler de Gun Art. Le segment décide **qui reçoit**, jamais ce qu'on a le droit d'écrire
- [x] **Modèle** (décision Franck) : **un contact unique porteur de N abonnements**, pas un contact par liste. `newsletter_contacts` (email nullable + `email_hash` unique) × `newsletter_subscriptions` (PK composite contact/segment, statut, **consentement horodaté par segment** avec page d'origine, IP et user-agent) × `newsletter_tokens` (jetons de lien **hachés**, comme ceux de réinitialisation de mot de passe). Migration `0003`
- [x] **Double opt-in tenu par nous, pas par le fournisseur** (décision Franck) : jeton en base, mail de confirmation via le nodemailer existant, TTL 72 h, lien à usage unique. Tant qu'il n'est pas suivi, l'abonnement reste `pending` : **rien n'est envoyé et l'adresse n'atteint jamais Brevo**. La preuve de consentement vit donc chez nous et survivrait à un changement de prestataire
- [x] **`NewsletterService`** sur le modèle de `StorageService` : `apps/api/src/newsletter/` (interface + driver `brevo` + driver `memory`). **Aucune spécificité Brevo hors de ce dossier**, tout passe par l'env (clé + un id de liste par segment). Driver mémoire par défaut hors production → tests, CI et poste local n'ont besoin d'aucun compte
- [x] **Brevo en `fetch` direct sur l'API v3** (décision Franck) : quatre appels HTTP ne justifient pas une dépendance à mettre en quarantaine et à suivre indéfiniment. Le driver échoue **au démarrage** si une clé ou un id de liste manque, jamais au premier visiteur qui s'inscrit
- [x] **Notre base est la source de vérité** : une panne Brevo ne fait pas échouer une confirmation, elle laisse simplement `provider_synced_at` à null (marqueur pour un rejeu)
- [x] **Inscription protégée contre les robots et le « mail bombing »** ✅ _(2026-11-17, demande Franck)_ : le formulaire reprend les pièges du contact — champ caché que seuls les robots remplissent et délai minimal de remplissage (`packages/shared/src/bot-guard.ts`, partagé par les deux formulaires) ; un robot reçoit la réponse habituelle, rien n'est enregistré ni envoyé. Une adresse en attente ne reçoit **pas de nouveau lien avant 15 min** si le précédent n'a pas servi (`newsletter/abuse.ts`) : sans ça, n'importe qui pouvait faire écrire en boucle à un inconnu et user la réputation d'envoi. Réponse identique dans tous les cas (aucune information sur l'adresse). Pas de migration, pas de dépendance ; Cloudflare Turnstile reste possible si ça ne suffit pas.
- [x] **RGPD** : consentement explicite (`z.literal(true)`, une case décochée ne peut pas être coercée en oui), horodaté et traçable (`audit_logs` : demande, confirmation, retrait) ; désabonnement **par segment ET global** ; au retrait total l'**adresse est effacée** et la ligne survit anonymisée (hash + horodatages) — on peut prouver qu'un consentement a existé sans conserver de donnée personnelle (décision Franck). Les jetons sont supprimés avec elle, donc les liens des envois déjà partis cessent de résoudre. En-têtes `List-Unsubscribe` (RFC 8058) sur le mail de confirmation
- [x] **Front** : composant `NewsletterSignup` réutilisable (cases à cocher par univers, **pré-cochage du seul univers d'où vient le visiteur, jamais l'ensemble**, mention de consentement explicite), branché sur le **footer**, sur le **listing collection** et sur la **fiche d'un article indisponible** — le CTA « se tenir informé des arrivées » reporté par la 11.3. Pages `/newsletter/confirmation` et `/newsletter/desabonnement` (gestion par segment ou retrait total), toutes deux en `noindex`
- [x] **Vérifié** : `pnpm -r typecheck` clean, Biome clean, **API 352 / shared 75 / web 140 = 567** au vert (+32) ; **smoke réel sur serveur live** du cycle complet (capture → confirmation → rejeu du lien refusé → désabonnement d'un seul segment → désabonnement total avec purge de l'adresse → lien mort ensuite), passage par le **BFF** vérifié (POST anonyme accepté, requête cross-origin rejetée en 403), SSR des trois pages et **captures Playwright** du formulaire (footer et fiche produit)
- ⚠️ **Défaut vu à la capture, pas au code** : deux instances du formulaire coexistent sur une fiche produit (CTA + footer) — l'`id` du titre était dupliqué (`aria-labelledby` cassé) et le champ email s'étirait sur toute la largeur du footer. Corrigé (`useId()`, largeur plafonnée)
- [x] **Écran d'administration des abonnés** ✅ _(2026-10-27 ; périmètre choisi par Franck)_ : `/admin/newsletter` (groupe Contenu), **lecture seule** — compteurs par univers × statut, nombre d'adresses enregistrées, alerte quand des abonnements confirmés ne sont pas encore chez Brevo (`provider_synced_at` vide) ; liste paginée des contacts qui ont encore une adresse (les traces anonymisées sont comptées, jamais listées), la plus récente d'abord, avec chaque abonnement, sa date et sa **preuve de consentement** (page d'origine, IP) ; recherche par adresse (`%` et `_` pris littéralement), filtres univers et statut portés par **un même abonnement** (`GET /api/admin/newsletter`, `…/summary`). **Les envois restent dans Brevo** (décision Franck) : pas d'éditeur de lettres chez nous. Écartés pour l'instant : effacement par l'admin, rejeu de la synchro Brevo, export CSV.
- _(page de confidentialité : livrée ; purge quotidienne des inscriptions non confirmées au-delà de 72 h : bloc 1, 2026-10-20)_

**Story 11.5** — Protection des visuels Gun Art ✅

> ⚠️ **Cadrage honnête, à répéter au client** : tout ce qui s'affiche est dans le cache du navigateur et une capture d'écran contourne n'importe quelle astuce JS/CSS. **Une seule mesure y survit** : le filigrane incrusté dans les pixels. Le reste est dissuasif, rien de plus — et c'est écrit dans le code, pas seulement ici.

- [x] **Filigrane incrusté côté serveur** (`apps/api/src/artworks/watermark.ts`) : texte SVG composé par `sharp`, **position, opacité, échelle et libellé paramétrables** (`ARTWORK_WATERMARK_*`). Trois positions : `bottom-right` (signature discrète), `center`, et `tiled` — grille en diagonale sur toute l'œuvre, **insensible au recadrage**. Le rendu s'adapte : la taille de police se déduit de la largeur voulue, donc un libellé plus long rétrécit le texte au lieu de déborder ; le mark est tracé deux fois (copie sombre décalée sous la copie claire) pour rester lisible **sur fond clair comme sur fond noir**
- [x] **Décision reportée à Sylvain, sans bloquer la livraison** (choix Franck) : l'esthétique est de la **configuration**, pas du code. Deux rendus d'exemple ont été produits pour trancher sur pièces plutôt que sur mots (`/tmp/scs-pw/wm-*.png`). Défaut livré : `bottom-right`, opacité 0,35
- [x] **Résolution d'affichage plafonnée** : `POST /api/admin/artworks/:slug/image` range l'**original intact en privé** (`gun-art/originals/<uuid>`) et ne publie qu'un dérivé plafonné à 1400 px et filigrané (`gun-art/public/<uuid>.webp`). **Aucune route publique ne sert l'original.** Les deux objets partagent un identifiant : rien de plus à stocker, et **le modèle média du catalogue reste à trancher en 7.5** (décision Franck : pas de table `artwork_images` prématurée)
- [x] **Accès à l'original réservé au traitement de commande** : `GET /api/admin/artworks/:slug/image/original`, admin uniquement, `no-store`, en pièce jointe, tracé dans `audit_logs` (comme le remplacement d'un visuel). Le format est **reniflé dans les octets** plutôt que mémorisé dans une colonne qui ne pourrait que diverger
- [x] **Remplacement propre** : poser un nouveau visuel supprime la paire précédente (public + original) — pas d'orphelins dans le bucket. L'original est écrit **avant** le dérivé : en cas d'échec on garde le fichier irremplaçable, pas le jetable
- [x] **Dissuasion côté client** : composant `ProtectedImage` (blocage `contextmenu` et `dragstart`, `draggable=false`, `-webkit-touch-callout` pour l'appui long iOS, `user-select`), branché sur les cartes Gun Art, la fiche œuvre et la visionneuse — **en opt-in**, la visionneuse servant aussi la boutique. ⚠️ **Volontairement écarté : la surcouche transparente qui avale les clics** — elle casserait le lien de la carte et le bouton de zoom sans rien apporter de plus que le blocage du menu contextuel. Le composant garde `alt`, `width` et `height` : la dissuasion ne se paie pas en accessibilité ni en layout shift
- [x] **Ne s'applique pas** aux visuels produit de l'armurerie (aucun enjeu de reproduction), conformément au périmètre
- [x] ⚠️ **Piège d'exécution attrapé et neutralisé** : le filigrane est du **texte SVG**, donc il exige une police — or `node:22-slim` n'en embarque aucune. Sans correctif, la production aurait publié des visuels au filigrane **vide, en silence**. L'image API installe désormais `fonts-dejavu-core`, un test vérifie que de l'encre est réellement déposée, et l'avertissement est écrit dans README et DEPLOY
- [x] ⚠️ **Effet de bord du plafond d'upload** : un original « qualité tirage » dépasse la limite multipart globale (10 Mo, dimensionnée pour les documents légaux). Le plafond applicatif passe à 30 Mo **et chaque route porte désormais sa propre limite explicite** (documents légaux 10 Mo, images de blog 10 Mo) — la limite par requête de `@fastify/multipart` s'est révélée inopérante (elle faisait échouer tous les uploads en 500), donc le contrôle est fait dans le handler. Les tests existants sur la taille des documents légaux verrouillent la non-régression
- [x] **Vérifié** : `pnpm -r typecheck` clean, Biome clean, **API 370 / shared 75 / web 144 = 589** au vert (+22) ; **smoke réel** (upload admin → dérivé public 1400 px filigrané, original 401 sans jeton et 200 en admin, `featuredImageUrl` mis à jour, fiche Gun Art servie avec `draggable=false` et menu contextuel bloqué) et **rendus visuels comparés** pour les trois positions
- ⚠️ **Défaut vu au rendu, pas au code** : la largeur du texte était sous-estimée (la lettre finale sortait du cadre en position coin) — l'estimation ignorait l'interlettrage. Corrigé et re-rendu
- Reste ouvert : le filigrane ne protège pas les visuels **déjà publiés** avant cette story — il faudra les re-téléverser

**Story 11.6** — Gun Art éditorial : séries, thèmes & page artiste ✅

> Constat de départ : la collection ne se lisait que **pièce par pièce**, et l'identité de l'artiste (`artistName` / `artistBio` / `artistImageUrl`) vivait **dupliquée sur chaque œuvre** — une page artiste n'avait donc aucune source de vérité à lire. Trois notions deviennent des tables : `artists`, `artwork_themes`, `artwork_series`.

- [x] **Décisions de structure validées avec Franck avant de coder** : thème = table dédiée (et non colonne texte ni facette de `tags`) pour un libellé unique et une page indexable ; artiste = table + FK avec **suppression** des colonnes dupliquées (pas de seconde source de vérité) ; lien du livre **en base** et non en `.env`, pour qu'il se change depuis le backoffice ; URLs sous `/collection`
- [x] **Schéma** : `artists` (bio, parcours, portrait, livre, SEO), `artwork_themes` (slug, libellé, ordre), `artwork_series` (titre, **texte de présentation**, film/univers de référence, thème, artiste, ordre). `artworks` gagne `artist_id`, `series_id` et **`series_order`** — une série se lit dans l'ordre voulu par son auteur. FK en `set null` : une œuvre survit à la suppression de sa série, elle perd son rattachement éditorial, pas sa vente
- [x] **Migrations Drizzle 0004 + 0005**, découpées volontairement : `drizzle-kit generate` réclamait une confirmation interactive (il soupçonnait un renommage colonne→colonne). 0004 **ajoute et backfille** (chaque nom d'artiste distinct devient une ligne d'`artists`, bio et portrait repris, œuvres repointées), 0005 **supprime** les colonnes héritées
- [x] ⚠️ **Piège attrapé : la colonne générée.** `search_vector` indexait `artist_name` ; une colonne générée ne peut lire que **sa propre ligne**, donc sortir l'artiste de la table le sortait de l'index. La recherche globale le rattrape désormais **par la jointure** (`or to_tsvector(artists.name) @@ tsquery`, rang au `greatest`) — un test verrouille ce point, parce que la panne aurait été un **résultat vide silencieux**
- [x] ⚠️ **Second piège : l'index GIN emporté.** Supprimer puis recréer la colonne générée détruit `idx_artworks_search`, et le snapshot Drizzle croit toujours l'index présent — il n'aurait **jamais** été recréé. La migration 0005 le recrée à la main ; sans cela la recherche serait passée en scan séquentiel, sans la moindre erreur pour prévenir
- [x] ⚠️ **Troisième piège : l'idempotence du seed.** Le backfill crée des artistes **sans bio ni livre** ; un `DO NOTHING` les aurait laissés vides pour toujours. Le seed **comble les trous** (`coalesce`) sans jamais écraser un texte saisi, et rattache les œuvres antérieures à leur série sans défaire un rangement fait en admin
- [x] **API** : `GET /api/artworks/series`, `/series/:slug` (présentation + œuvres dans l'ordre), `/themes`, `/themes/:slug`, et `GET /api/artists`, `/api/artists/:slug` (bio, parcours, livre, séries, œuvres). Une **série non publiée** n'expose rien mais **ne masque pas** ses œuvres : elles restent visibles, simplement sans étiquette. Le lien du livre est **groupé** (titre + URL ou rien) : une URL sans titre se lit comme un lien nu, donc suspect
- [x] ⚠️ **Slugs d'œuvre réservés** : `series` et `themes` rejoignent `images` (11.5) — un segment statique l'emporte sur `/api/artworks/:slug`. Documenté dans le README. L'artiste est monté sur **son propre préfixe** `/api/artists` justement pour ne pas en réserver un de plus
- [x] **Front** : galeries par série (`/collection/serie/:slug`), navigation par thème (`/collection/theme/:slug`), **page artiste** (`/collection/artiste/:slug`) avec bio, parcours, portrait en noir et blanc et **lien Amazon** en `target="_blank" rel="sponsored noopener"`. `/collection/artiste` redirige vers l'artiste unique tant qu'il n'y en a qu'un, en `noindex`. La page collection s'ouvre désormais sur **les séries**, puis toutes les œuvres — une série vide ou un thème sans série ne sont **jamais** annoncés
- [x] **SEO** : JSON-LD `Person` (artiste), `CreativeWorkSeries` (série), `isPartOf` sur l'œuvre, `CollectionPage` sur le thème ; séries, thèmes et artistes ajoutés au `sitemap.xml`, au `llms.txt` et au `llms-full.txt`
- [x] **Vérifié** : Biome clean, `pnpm -r typecheck` clean, **API 393 / shared 91 / web 166 = 650** au vert (+32) ; **smoke réel** (les 6 routes API, les 4 pages front en 200 et les 404 sur slug inconnu, JSON-LD `Person` / `CreativeWorkSeries` / `isPartOf` présents, lien Amazon correctement attribué, sitemap et llms-full enrichis, recherche « Camille » retrouvant ses œuvres). Captures : `/tmp/scs-pw/edito-*.png`
- ⚠️ **Défaut vu au rendu, pas au code** : la colonne de 320 px du portrait restait réservée même sans portrait, comprimant la bio sur la moitié gauche. Corrigé par une classe conditionnelle et re-rendu
- ~~Reste ouvert~~ Réglé : écrans séries, thèmes et artistes (7.5a), upload des couvertures de série et des portraits (7.5b), SEO des pages de thème (`usePageSeo`)

**Story 11.7** — Cohérence des prix Gun Art entre formats ✅

> Constat de départ : `calculateArtworkPrice` applique `base × facteurFormat + increment × (editionLimit − numéro)`. Avec les valeurs plausibles du client (base 50 €, increment 2 €, 25 tirages, facteurs 1 / 1,5 / 2), le **petit format n°1 (98 €) dépassait le moyen format n°25 (75 €)** — exactement ce que le client refuse. La formule n'est **pas** corrigée : la décroissance avec le numéro est voulue. C'est la **grille de formats** qui est désormais validée.

- [x] **Règle partagée** (`packages/shared/src/artwork.ts`) : `buildArtworkPriceBands`, `validateArtworkPriceGrid`, `buildArtworkPriceGrid`. Le garde-fou refuse une grille où le prix **maximum** d'un format dépasse le prix **minimum** du format supérieur, soit `base × (facteur[n+1] − facteur[n]) ≥ increment × (editionLimit − 1)`. Seules les **paires consécutives** sont testées : les bornes étant ordonnées par facteur, une chaîne de voisins disjoints ne peut pas se croiser plus loin
- [x] **Diagnostic actionnable, pas seulement un refus** : chaque chevauchement renvoie les deux bornes fautives *et* les deux façons de le lever — `maxIncrementHt` (incrément maximal admissible) et `minUpperPriceFactor` (facteur minimal du format supérieur). Un test vérifie qu'appliquer l'une **ou** l'autre suffit
- [x] **Route admin** `POST /api/admin/artworks/price-grid` (`apps/api/src/artworks/pricing.ts`) : **sans état**, elle simule une grille sans lire ni écrire la moindre œuvre. Admin quand même — prix de base et incrément sont des paramètres commerciaux. Entrées bornées par zod (`editionLimit` 1–250, 1–10 formats, ids uniques) : les deux dimensions **dimensionnent la réponse**, pas seulement l'entrée
- [x] **Simulateur visuel** `/admin/gun-art/simulateur-prix` : paramètres de l'œuvre, formats ajoutables/supprimables, **grille complète 25 tirages × formats** avec les cellules fautives surlignées et les bornes par format. Il **ouvre sur la grille cassée du client**, pas sur un exemple bien rangé. Le verdict vient de l'API, donc ce que voit Sylvain est exactement ce que répondra le garde-fou serveur quand la 7.5 enregistrera une œuvre
- [x] ⚠️ **Bornes théoriques, jamais l'état des ventes** : les numéros étant partagés entre formats, « la dernière d'un format » dépend de l'ordre des achats et n'est pas prévisible. La règle porte donc sur ce que chaque format *peut* coûter — c'est écrit dans le code, dans l'API et dans l'écran
- [x] **25 exemplaires tous formats confondus** — verrouillé par un test explicite : l'index unique `uniq_print_per_artwork` sur `(artwork_id, print_number)` fait qu'un numéro déjà pris dans un format ne peut pas être réutilisé dans un autre
- [x] **Vérifié** : Biome clean, `pnpm -r typecheck` clean, **API 376 / shared 91 / web 151 = 618** au vert (+29) ; **smoke réel** en admin (grille client → verdict incohérent + les deux remèdes chiffrés, 24 cellules surlignées sur 75 ; facteurs portés à 1 / 2 / 3 → verdict cohérent, 0 cellule). Captures : `/tmp/scs-pw/price-{broken,fixed,grid}.png`
- ⚠️ **Défaut vu au rendu, pas au code** : la page était écrite en palette claire alors que le back-office est sombre — titres de panneaux invisibles. Repris sur les tokens du thème (`--ink-soft`, `--paper-faint`, `--brass`, `--danger`) et re-rendu
- ~~Reste ouvert~~ Réglé (7.5a) : le garde-fou tourne dans le formulaire d'œuvre et l'API le rejoue à l'enregistrement

**Story 11.8** — Cross-sell « Fréquemment achetés ensemble » ✅ _(livrée le 2026-09-18, branche `feat/story-11.8-cross-sell`)_

> Bloc de suggestions d'accessoires sur la **fiche détail** d'une arme, **éteint par défaut** : le client a dit « activé à la demande, pas forcément au début ».

**✅ Décisions validées avec Franck le 2026-09-18, avant d'écrire une ligne :**

- **Associations saisies à la main** (et non calculées sur les co-achats) : au lancement il n'y a aucun historique de commandes, et surtout les restrictions d'accessoires ne sont qu'une **note en texte libre** qu'aucune règle ne sait lire — seul un humain peut garantir qu'on ne suggère pas un accessoire interdit
- **Drapeau en variable d'environnement** (`CROSS_SELL_ENABLED`, faux par défaut) plutôt qu'un réglage en base : pas de migration, cohérent avec le reste de la configuration, activer = redémarrer l'API
- **Association dirigée, arme → accessoire** : la fiche d'un accessoire ne renvoie jamais vers une arme

- [x] **Règles pures et partagées** (`packages/shared/src/cross-sell.ts`) : catégories source/cible, plafond de 6 suggestions, motif de refus nommé, filtre d'affichage. ⚠️ **La seule règle qui touche au droit est étroite et à sens unique** : un accessoire ne peut pas exiger **plus de formalités** que l'arme sur laquelle il apparaît (une munition B sur une arme D enverrait le client vers un achat qu'il ne peut pas conclure ; l'inverse ne pose aucun problème). Tout le reste — la compatibilité réelle — reste une décision humaine
- [x] ⚠️ **Ce que le code ne prétend PAS faire** : vérifier `accessoryRestrictionNotes`. C'est du texte libre. L'écran d'administration l'**affiche en évidence** au moment de choisir, avec la phrase « aucune règle ne peut les vérifier à votre place » — c'est la seule protection honnête
- [x] **Schéma** : migration `0011`, table de liaison `product_cross_sells` (PK composite, `position` pour l'ordre voulu, CHECK `product_id <> accessory_id`, cascade des deux côtés)
- [x] **API** : `GET/PUT /api/admin/products/:id/cross-sells` (remplacement de la liste entière, dans l'ordre reçu, **journal d'audit** `cross_sell.updated` avec l'ancienne liste) et `GET .../cross-sell-options` (déjà filtré : un accessoire refusé n'est pas proposé puis rejeté). Refus en 409 pour une source qui n'est pas une arme, une arme suggérée, un accessoire trop exigeant
- [x] ⚠️ **Les règles sont réappliquées à l'affichage**, pas seulement à la saisie : une arme **reclassée après coup** cesse de proposer ce qui est devenu trop exigeant pour elle, sans qu'on ait à repasser sur les associations. Un accessoire **dépublié ou épuisé** disparaît du bloc — une suggestion qu'on ne peut pas acheter est une déception
- [x] **Écrans** : panneau `AdminCrossSellPanel` sur la fiche produit (ajout, réordonnancement, suppression, état du drapeau annoncé) et bloc public `ProductCrossSell` (cartes liées vers la fiche de l'accessoire, **jamais un ajout direct au panier** : un accessoire peut avoir des déclinaisons)
- [x] ⚠️ **Bug préexistant attrapé en écrivant les tests, hors périmètre mais destructeur** : zod applique les valeurs par défaut **même sur un champ rendu facultatif par `.partial()`**. Un PATCH ne portant qu'un champ se voyait compléter par tous les défauts du schéma de création — `published: false` **dépubliait** l'article, `variants: []` effaçait ses déclinaisons, `tagSlugs: []` ses tags, `stockQty: 0` son stock. Corrigé à la racine par `toPatchSchema()` dans `packages/shared`, appliqué aux **8 schémas de mise à jour** (produit, œuvre, arme ancienne, artiste, thème, série, tag, bénéficiaire). Effet de bord voulu : le garde-fou « au moins un champ » se met enfin à refuser un corps vide
- [x] **Vérifié** : Biome clean, `pnpm -r typecheck` clean, **API 508 / shared 153 / web 232 = 893** au vert (+36) ; **smoke réel** sur la base de dev — options proposées au Glock (cat. B) incluant les munitions 9×19, les mêmes options **sans** ces munitions pour le spray (cat. D), trois suggestions posées dans l'ordre, refus 409 des deux cas interdits, fiche publique les affichant **rendues côté serveur** (donc indexables), puis **liste vide après redémarrage sans le drapeau** — les associations restent en base, rien n'est exposé
- [x] **Vérification visuelle automatisée** — ✅ _livré 2026-10-30 (décidé par Franck les 2026-10-29/30)_ : job CI `layout` (image Playwright 1.62.1, après `verify`) sur 24 pages publiques + connexion/inscription à 375/768/1280 px ; règles bloquantes : débordement horizontal, texte visible < 12 px, `header`/`main`/`footer` + un seul `h1`, erreur console/exception, image cassée ; **pas** de comparaison de captures ; seed e2e dédié (slugs fixes, nom long insécable, vrais visuels via le pipeline) servi dans le même processus que l'API ; `pnpm test:layout` en local ; **back-office à couvrir dans un second temps** (connexion admin + TOTP à scripter) — le rendu des deux écrans est à regarder à l'œil ; pas de calcul sur les **co-achats réels** (à rouvrir quand il y aura un historique de commandes) ; le bloc ne s'affiche que sur une **arme**, jamais sur un accessoire ni sur un tirage Gun Art ; la **base de dev** porte désormais trois associations posées pendant le smoke

**Story 11.9** — Expédition multi-colis ✅ _(livrée le 2026-09-13, branche `feat/story-11.9-shipments`)_

> Une arme de **catégorie B se livre en 2 colis** (arme et éléments séparés). C'est le manque fonctionnel le plus concret qui reste : il bloque une vente réelle.

**État des lieux vérifié le 2026-09-10** (à ne pas re-fouiller demain) :

- `orders` ne porte que `shipping_method` (`'std' | 'express' | 'retrait'`), `shipping_cost` et l'adresse — **ni transporteur, ni numéro de suivi, ni date d'expédition**.
- **Aucun statut d'expédition n'existe nulle part.** `ORDER_LEGAL_STATUSES` concerne les documents légaux, `paymentStatus` l'argent : rien ne dit si une commande est partie.
- Les deux écrans à étendre existent déjà : **admin** `/admin/orders/[id]` et **client** `/compte/commandes/[id]`.
- ⚠️ **Les lignes de commande vivent dans `orders.items_json`**, pas dans `order_items` (table présente mais inutilisée au tunnel — constat de la 11.10). Rattacher un colis à « ces lignes-là » se fera donc par `variant_id` / `print_id`, comme les reversements.

**✅ Décisions validées avec Franck le 2026-09-13 :**

- **Contenu d'un colis** : **table de liaison** `shipment_items` (colis ↔ lignes par `variant_id` / `print_id` + quantité, contrainte « exactement l'un des deux »), note libre facultative en plus. Une ligne ×2 peut se répartir sur deux colis.
- **Statut** : **par colis** (`preparing` → `shipped` → `delivered`) **et agrégé** sur la commande (`orders.shipping_status` : non expédiée / partiellement / expédiée / livrée). Stocké pour filtrer la liste admin, mais **écrit par une seule fonction de recalcul** appelée à chaque changement de colis — même discipline que `settlePayoutsForOrder`.
- **Transporteurs** : **liste fermée dans `packages/shared`** avec gabarit d'URL de suivi ; `varchar` en base (ajouter un transporteur ≠ migration), code inconnu refusé par l'API. « Autre » autorise un lien collé.
- **Notification client** : **un e-mail par colis** au passage à `shipped` (« colis 1/2 » + suivi), rendu idempotent par `notified_at`.
- **Découpage** : **suggéré, modifiable**, jamais créé tout seul. Règle portée par **`products.parcel_count`** (défaut 1, **pré-rempli à 2 pour la catégorie B** à la création, backfill des B existants par la migration).
- **Garde-fou** : un colis peut être **préparé** à tout moment, mais **pas expédié** tant que la commande n'est pas **payée** et, si elle contient une arme réglementée, tant que le **dossier légal n'est pas validé**.

- [x] **Règles pures et partagées** (`packages/shared/src/shipping.ts`) : transporteurs + URL de suivi, statut agrégé, contrôle de répartition, suggestion de découpage, garde-fou `canShipOrder`. ⚠️ **Une ligne scindée ne compte expédiée que quand TOUTES ses parties sont parties** : `shipment_items.part/parts` (« partie 1/2 ») figés à la création du colis
- [x] **Schéma** : migrations `0008` (tables `shipments` / `shipment_items`, `orders.shipping_status`, `products.parcel_count`, contraintes CHECK) et `0009` (rattrapage des armes B existantes)
- [x] ⚠️ **Piège attrapé au smoke réel** : la règle « catégorie B → 2 colis » avait passé la **boîte de munitions 9×19** (classée B) en 2 colis. Corrigé : `defaultParcelCount` ne vise que les **armes** B (`arme-poing`, `arme-longue`, `arme-defense`) ; migration, API, formulaire et seeds partagent la même fonction
- [x] **API** `/api/admin/shipments` (POST / PATCH / DELETE) : verrou de ligne sur la commande à l'emballage, préparation toujours possible, **départ refusé (409)** tant que la commande n'est pas payée ou que le dossier légal n'est pas validé, n° de suivi exigé pour un transporteur de la liste, suppression limitée aux colis en préparation, **journal d'audit** sur chaque action. Le détail admin porte `shipGate`, `shipments`, `suggestedParcels` ; la liste admin filtre par `shippingStatus` ; le client voit ses colis **sans les notes internes**
- [x] **E-mail « colis N/M en route »** : réservé par `notified_at` avant l'envoi (un aller-retour de statut ne renvoie rien), réservation **libérée si le fournisseur échoue** — l'expédition n'est jamais bloquée par une panne d'e-mail
- [x] **Écrans** : panneau `AdminShipmentsPanel` (emballage depuis la suggestion, suivi, statuts), colonne + filtre « Expédition » dans la liste, champ « Colis par unité » sur la fiche produit, bloc « Suivi de livraison » côté client (lien `noopener noreferrer nofollow`)
- [x] **Vérifié** : Biome clean, `pnpm -r typecheck` clean, **API 466 / shared 134 / web 218** au vert ; **smoke réel** : commande Glock 17 (cat. B) + lunette passée par l'API publique → 2 colis proposés (arme 1/2 seule, 2/2 avec la lunette) → départ bloqué tant que non payée → colis 1 parti (« Expédiée en partie », client voit « En route » + lien Colissimo) → colis 2 parti → `shipped`, **exactement 2 e-mails** (captés par un SMTP local : l'`.env` de dev pointe sur le vrai relais OVH)
- Reste ouvert : **retrait en armurerie** (`shipping_method = 'retrait'`) non distingué — une telle commande reste « non expédiée » ; pas de suivi transporteur automatique (statut « livré » saisi à la main) ; le paiement et le dossier légal du smoke ont été forcés en base (leurs parcours ont leurs propres stories) → repris en **11.9b**

**Story 11.9b** — Expédition : les points restés ouverts ✅

> Suite directe de la 11.9 (mergée, #79). Les quatre points ouverts étaient d'abord **quatre décisions**, tranchées avec Franck le 2026-09-16 avant d'écrire une ligne.

- [x] **Retrait en armurerie : pas proposé** — _(reconfirmé par Franck le 2026-10-29 : « pas maintenant », le garde-fou reste)_ — ⚠️ **décision produit de Franck**, prise après vérification : **aucun code n'écrit `shipping_method`**, le choix n'existe nulle part dans le tunnel. Plutôt que de construire un parcours dont personne n'a besoin, on pose un **garde-fou** : `canShipOrder` refuse une commande en retrait (`shipGate.reason = "pickup"`), l'API refuse d'emballer un colis (409), et le panneau admin le **dit** au lieu d'afficher « aucun article à expédier ». ⚠️ **Le retrait passe avant le paiement et le dossier légal** dans les raisons affichées : payer ou valider des papiers ne rendrait pas la commande expédiable, nommer l'argent enverrait l'admin chercher un problème qui n'existe pas. Les deux orthographes que le schéma a portées (`retrait`, `retirait`) sont couvertes
- [x] **Suivi transporteur automatique** — ⚠️ **décision de Franck : La Poste/Colissimo *et* Mondial Relay**. Deux contrats très différents, constatés avant de coder :
  - **La Poste « Suivi v2 »** (`api.laposte.fr`, en-tête `X-Okapi-Key`) : REST, codes de statut normalisés, et **une seule clé couvre Colissimo ET Chronopost** — le service harmonise les deux
  - ⚠️ **Mondial Relay n'a pas d'API REST de suivi publique** : c'est du **SOAP** (`WSI2_TracingColisDetaille`), signé par un **MD5** de la clé privée, qui renvoie des **libellés français en texte libre** — aucun code de statut. « Livré » s'y **lit** au lieu de se **consulter**, donc la règle est isolée dans une fonction pure et testée, et **penche toujours vers « voyage encore »** sur ce qu'elle ne reconnaît pas. Le transporteur n'était pas dans la liste : ajouté
  - [x] ⚠️ **Piège attrapé par un test** : `\b` en JavaScript est **ASCII** — il ne voit aucune frontière de mot après le « é » de « livré », donc `/livr[ée]\b/` ne matche **jamais**. Remplacé par un lookahead négatif. Et « livraison » ne doit jamais se lire « livré » : « en cours de livraison » reste en transit
  - [x] **Le mouvement est à sens unique** (`shipped` → `delivered`) : un transporteur qui nous dit « en transit » ne **défait pas** un « livré » coché par un humain. Relecture sous verrou de ligne avant d'écrire
  - [x] ⚠️ **Une question sans réponse n'est pas une réponse** : un transporteur injoignable laisse le colis **exactement** en l'état — rien n'est daté, rien n'est marqué, la passe suivante redemande
  - [x] **Journal d'audit en `system`**, jamais en admin : personne n'a cliqué, la trace doit dire **quoi** a fermé le colis (`source: "carrier_api"`)
  - [x] **Les deux fournisseurs sont optionnels** : sans identifiants, rien n'est interrogé et « livré » reste un clic admin, exactement comme avant. Un déploiement partiel (La Poste branché, Mondial Relay non) est un état **normal**, pas une panne
  - [x] **Scheduler in-process** toutes les `TRACKING_POLL_INTERVAL_MINUTES` (180 par défaut) **+ CLI** `tracking:sync` pour un cron externe — même patron que le SLA légal (7.x). Bouton **« Rafraîchir le suivi »** côté admin pour ne pas attendre la passe suivante ; quand aucun transporteur n'est interrogeable, le bouton **explique pourquoi** au lieu de ne rien faire
  - [x] Colonnes `tracking_checked_at` / `tracking_label` (migration `0010`) : les mots du transporteur, montrés à l'admin **et au client** — c'est la même chose que montre le lien de suivi. Les notes internes restent internes
- [x] **Avertissements d'hydratation sur tout l'admin** — `routeRules { ssr: false }` sur `/admin` **et** `/admin/**` (⚠️ `/admin/**` ne couvre pas `/admin` lui-même). Le back-office est privé et authentifié : ni SSR ni SEO à y gagner, et la cause disparaît à la racine plutôt que page par page. **Vérifié au smoke** : `/admin` et `/admin/produits` renvoient **0 caractère** de contenu rendu côté serveur, `/boutique` en renvoie 35 783 — le SEO public est intact
- [x] **E-mails en dev : Mailpit** dans `docker-compose.dev.yml` (SMTP 1025, interface 8025), et `.env.example` **pointe dessus par défaut**. ⚠️ Atteindre le vrai relais OVH devient une **modification explicite** du `.env`, plus le comportement par défaut. **Vérifié au smoke** : un mot de passe oublié et un « votre colis est en route » ont atterri **dans Mailpit**
- [x] **Vérifié** : Biome clean, `pnpm -r typecheck` clean, **API 495 / shared 139 / web 223 = 857** au vert (+39) ; **smoke réel** — refus d'emballer une commande en retrait (409), `shipGate` à `pickup` et aucune suggestion, refus honnête du suivi à la demande sans clé transporteur (409), colis Mondial Relay expédié avec son lien de suivi, e-mail capté par Mailpit, et SSR admin confirmé à zéro
- Reste ouvert : **les clés transporteur ne sont pas fournies** — le code est en place et testé contre des fournisseurs substitués, mais **rien n'a été interrogé pour de vrai**. Il faut une clé Okapi (developer.laposte.fr, produit « Suivi ») et un couple enseigne/clé privée Mondial Relay pour un premier appel réel ; ⚠️ la lecture des libellés Mondial Relay **doit être reconfrontée** à de vraies réponses. Pas d'**e-mail « votre colis est arrivé »** (la 11.9 ne prévient que du départ) ; pas de statut pour un **incident** de livraison (nos colis ne connaissent que préparé/expédié/livré) — le libellé du transporteur le porte, mais rien ne le signale

**Story 11.10** — Rentabilité par article : marge, charges & reversements ✅

> Existant au départ : `products.costPrice` et `products.marginPct` étaient **déjà en base** mais **aucune interface ne les exposait**, et il n'y avait ni notion de charges ni de rémunération de tiers. Seule la commission de Franck existait (`COMMISSION_RATE_PCT`, globale, 7.3).

- [x] **Qui est payé, tiré au clair avec le client** — après **deux lectures erronées de ma part, corrigées** : ce n'est ni du dépôt-vente pour les armes, ni un achat-revente par Florian. **Fred et Steph** exploitent le site ; **Florian les conseille** et touche une **commission sur la vente** ; **Sylvain** confie ses tirages, le site vend **pour son compte** et il touche une part. Les deux ont donc **la même forme** — un bénéficiaire, une part sur une vente — d'où une entité dédiée et non deux champs sur mesure
- [x] **Décisions validées avec Franck avant de coder** : table `beneficiaries` dédiée (la fiche `artists` de la 11.6 reste **éditoriale** et pointe vers l'identité **financière**) ; taux **par défaut sur le bénéficiaire, renégociable article par article** ; assiette **HT et nette de remboursement** ; **une ligne de reversement par vente, avec statut**
- [x] **Calcul partagé et testé à part** (`packages/shared/src/profitability.ts`) : `marge = prix − achat − charges − reversement`. Les charges acceptent un **pourcentage OU un montant** (le montant l'emporte), avec un **défaut global** en configuration (`DEFAULT_CHARGES_PCT`). ⚠️ **`0` est une réponse, pas une absence** : un article explicitement à 0 % ne retombe **pas** sur le défaut
- [x] ⚠️ **La marge intègre le reversement, délibérément.** L'ignorer aurait affiché un chiffre qui se lit comme du bénéfice et n'en est pas — c'est exactement ce que la note d'origine de cette story annonçait
- [x] **Le taux est figé à la vente**, comme `orders.items_json` fige déjà le prix : renégocier demain ne réécrit **jamais** ce qui était dû hier. Un test le prouve dans les deux sens — l'ancienne vente garde son taux, la vente suivante prend le nouveau
- [x] ⚠️ **Les lignes de commande ne vivent pas dans `order_items`** (table présente mais inutilisée au tunnel) : elles sont dans `orders.items_json`. Un reversement désigne donc la sienne par `variant_id` ou `print_id`, et en conserve le libellé
- [x] **Cycle de vie** : `pending` à la commande (rien n'est dû tant que l'argent n'est pas là) → `due` à l'encaissement → `paid` quand l'admin le marque → `cancelled` si la vente est annulée ou intégralement remboursée. Un remboursement **partiel** réduit la part au prorata (les remboursements sont enregistrés **par commande**, pas par ligne). ⚠️ **Un reversement déjà versé n'est plus jamais retouché** : de l'argent sorti est un fait, pas une projection
- [x] ⚠️ **Bug attrapé par un test** : une commande **remboursée** retombait en `pending`, c'est-à-dire dans la file des ventes qui attendent un encaissement qui ne viendra jamais. Une vente remboursée a été payée puis défaite — elle est `cancelled`
- [x] **API** `/api/admin/finance/{beneficiaries,payouts,beneficiary-options}` : totaux à venir / dû / versé par bénéficiaire, filtres par bénéficiaire et statut. Seule la **décision humaine** est modifiable sur un reversement — taux, base et montant sont figés. Supprimer un bénéficiaire qui figure sur une vente est **refusé** (« désactivez-le ») : une trace de reversement est de la comptabilité
- [x] **Écrans** : `/admin/beneficiaires` et `/admin/reversements`, plus un **panneau de rentabilité** sur les formulaires produit et œuvre — prix, achat, charges, reversement nommé, marge en € et en %. ⚠️ **Sans prix d'achat, la marge est annoncée comme un plafond**, pas un résultat. Pour une œuvre, elle est calculée sur le **tirage le plus cher** et l'écran le dit
- [x] ⚠️ **Pas d'IBAN en base — décision confirmée par Franck le 2026-09-10**, et pour une raison plus forte que la mienne : **Henrri sera branché ensuite** et détiendra déjà les coordonnées de versement. Les stocker ici dupliquerait une donnée bancaire sensible dans un second système, sans que personne ne l'exige. Une note libre porte les modalités. *(Le schéma anticipe déjà Henrri : `henrri_invoice_id`, `henrri_sync_status` sur les factures.)*
- [x] **Jamais exposé publiquement** : prix d'achat, charges, marge et part d'un tiers sont strictement admin
- [x] **Vérifié** : Biome clean, `pnpm -r typecheck` clean, **API 451 / shared 108 / web 209 = 768** au vert (+42) ; **smoke réel** (bénéficiaires créés, produit rattaché, marge recalculée à la renégociation) et **parcours navigateur** sur les deux écrans et le panneau
- [x] **Export comptable des reversements + journal** ✅ _(2026-10-26 ; format choisi par Franck, à ajuster si le comptable le demande)_ : Henrri n'émet que nos factures de vente, les reversements restent donc chez nous. Sur `/admin/reversements`, section **Export comptable** : période (mois précédent par défaut) lue sur la **date de versement** en heure de Paris, bénéficiaire facultatif ; **CSV Excel français** (`;`, virgule décimale, UTF-8 avec BOM, cellules « formule » neutralisées) avec une ligne par reversement versé — versé le, bénéficiaire, commande, date de commande, n° de facture Henrri, article, base HT, taux, montant HT, note (`GET /api/admin/finance/payouts/export`) — et **récapitulatif** par bénéficiaire : versé sur la période, reste dû et à venir à ce jour (`…/payouts/summary`). Chaque passage à « versé » ou retour à « dû » est **journalisé** (`payout.paid` / `payout.unpaid`, montant, bénéficiaire, note) dans la même transaction et apparaît dans l'historique admin de la commande.
- Reste ouvert : la rentabilité d'une œuvre est donnée pour un seul tirage, pas pour l'édition entière

---

## Backlog non priorisé / Idées

- Programme fidélité au-delà du VIP ?
- Click & collect en armurerie partenaire ?
- API publique vendeurs tiers ?
- App mobile (long terme)

---

## Décisions architecturales

Voir `docs/ADR/` (Architecture Decision Records — à créer).

## Conventions

- Branches : `feat/<story-id>-short-desc`, `fix/...`, `chore/...`
- Commits : conventional commits (`feat(auth): ...`)
- PRs : référencer la story (`Closes story 1.2`)
- Pas de merge sans : CI verte + tests ajoutés + BACKLOG mis à jour
