<script setup lang="ts">
import { defaultParcelCount, LEGAL_CATEGORIES } from "@armurier/shared"
import type { AdminProductDetail, AdminProductVariant } from "~/types/admin-catalogue"
import type { AdminProfitability } from "~/types/admin-finance"
import type { ProductCategoryRef } from "~/types/product"
import { formatDateTime, formatPercent } from "~/utils/format"
import { namedVariants, variantsStock } from "~/utils/productVariants"

definePageMeta({ layout: "admin", middleware: "admin" })

const route = useRoute()
const api = useApi()
const isNew = computed(() => route.params.id === "nouveau")
const id = computed(() => route.params.id as string)

useHead({ title: () => `${isNew.value ? "Nouveau produit" : "Modifier un produit"} — Administration SCS` })

const form = reactive({
  sku: "",
  slug: "",
  name: "",
  description: "",
  longDescription: "",
  categorySlug: "",
  subcategorySlug: "",
  legalCategory: "none" as (typeof LEGAL_CATEGORIES)[number],
  priceHt: 0,
  vatPct: 20,
  stockQty: 0,
  trackStock: true,
  featuredImageUrl: "",
  published: false,
  // Story 12.8c: shown to approved pros only.
  proOnly: false,
  featured: false,
  tagSlugs: [] as string[],
  variants: [] as AdminProductVariant[],
  costPriceHt: null as number | null,
  chargesPct: null as number | null,
  chargesAmountHt: null as number | null,
  beneficiaryId: "",
  beneficiarySharePct: null as number | null,
  parcelCount: 1,
  metaTitle: "",
  metaDescription: "",
})

// Re-bound locally: the import is also used in a `typeof` position, and Vue
// then drops it from the template scope.
const legalCategoryOptions = LEGAL_CATEGORIES
const profitability = ref<AdminProfitability | null>(null)
const beneficiaryName = ref<string | null>(null)
// Story 12.4: an archived product cannot be published until it is restored.
const archivedAt = ref<string | null>(null)
const restoreError = ref("")

async function restore() {
  restoreError.value = ""
  try {
    await api(`/admin/products/${id.value}/restore`, { method: "POST" })
    await load()
  } catch {
    restoreError.value = "Réactivation impossible."
  }
}
const loadError = ref(false)
const saveError = ref<string | null>(null)
const saving = ref(false)

const { data: categoriesData } = await useAsyncData("admin-product-categories", () =>
  api<{ data: ProductCategoryRef[] }>("/product-categories"),
)
const { data: tagsData } = await useAsyncData("admin-tags-opts", () =>
  api<{ data: Array<{ slug: string; name: string; facet: string }> }>("/admin/tags"),
)
const { data: beneficiariesData } = await useAsyncData("admin-beneficiary-opts", () =>
  api<{ data: Array<{ id: string; name: string; kind: string; defaultSharePct: number }> }>(
    "/admin/finance/beneficiary-options",
  ),
)
const beneficiaryOptions = computed(() => beneficiariesData.value?.data ?? [])
const categories = computed(() => (categoriesData.value?.data ?? []).filter((c) => c.slug !== "gun-art"))
const allTags = computed(() => tagsData.value?.data ?? [])
// Story 12.15a — only the chosen category's: the server refuses any other.
const subcategories = computed(() => categories.value.find((c) => c.slug === form.categorySlug)?.subcategories ?? [])
// On a change of category only: the load sets the category from "" and must
// keep the product's subcategory, even if the list has not come.
watch(
  () => form.categorySlug,
  (_next, previous) => {
    if (previous && !subcategories.value.some((s) => s.slug === form.subcategorySlug)) form.subcategorySlug = ""
  },
)

async function load() {
  if (isNew.value) return
  try {
    const d = (await api<{ data: AdminProductDetail }>(`/admin/products/${id.value}`)).data
    Object.assign(form, {
      sku: d.sku,
      slug: d.slug,
      name: d.name,
      description: d.description ?? "",
      longDescription: d.longDescription ?? "",
      categorySlug: d.categorySlug,
      subcategorySlug: d.subcategorySlug ?? "",
      legalCategory: (d.legalCategory ?? "none") as (typeof LEGAL_CATEGORIES)[number],
      priceHt: d.priceHt,
      vatPct: d.vatPct,
      stockQty: d.stockQty ?? 0,
      trackStock: d.trackStock ?? true,
      featuredImageUrl: d.featuredImageUrl ?? "",
      published: d.published,
      proOnly: d.audience === "pro",
      featured: d.featured,
      tagSlugs: d.tagSlugs,
      variants: namedVariants(d.variants),
      costPriceHt: d.costPriceHt ?? null,
      chargesPct: d.chargesPct ?? null,
      chargesAmountHt: d.chargesAmountHt ?? null,
      beneficiaryId: d.beneficiaryId ?? "",
      beneficiarySharePct: d.beneficiarySharePct ?? null,
      parcelCount: d.parcelCount ?? 1,
      metaTitle: d.metaTitle ?? "",
      metaDescription: d.metaDescription ?? "",
    })
    archivedAt.value = d.archivedAt ?? null
    profitability.value = d.profitability ?? null
    beneficiaryName.value = d.beneficiaryName ?? null
  } catch {
    loadError.value = true
  }
}
await load()

// Mirrors the server: the flag is derived from the legal category, never typed in.
const requiresVerification = computed(() => form.legalCategory !== "none")

// Story 11.9 — a category B firearm travels in two parcels. On a new product the
// count follows the classification until the admin sets it by hand.
const parcelCountTouched = ref(false)
watch(
  () => [form.legalCategory, form.categorySlug] as const,
  ([legal, category]) => {
    if (isNew.value && !parcelCountTouched.value) form.parcelCount = defaultParcelCount(legal, category)
  },
)

// Story 12.16s: with named variants, the stock is set on each, and the product's is their sum.
const stockSum = computed(() => variantsStock(form.variants))

function addVariant() {
  if (form.variants.length >= 50) return
  form.variants.push({
    skuVariant: `${form.sku || "SKU"}-${form.variants.length + 1}`,
    finition: "",
    munition: null,
    couleur: null,
    priceDeltaHt: 0,
    stockQty: 0,
  })
}
function removeVariant(index: number) {
  form.variants.splice(index, 1)
}

function toggleTag(slug: string) {
  const i = form.tagSlugs.indexOf(slug)
  if (i === -1) form.tagSlugs.push(slug)
  else form.tagSlugs.splice(i, 1)
}

function payload() {
  const body: Record<string, unknown> = {
    name: form.name,
    categorySlug: form.categorySlug,
    subcategorySlug: form.subcategorySlug || null,
    legalCategory: form.legalCategory,
    priceHt: Number(form.priceHt),
    vatPct: Number(form.vatPct),
    stockQty: Number(form.stockQty),
    trackStock: form.trackStock,
    published: form.published,
    audience: form.proOnly ? "pro" : "public",
    featured: form.featured,
    tagSlugs: form.tagSlugs,
    parcelCount: Number(form.parcelCount) || 1,
    // `null` clears an override and puts the article back on the default.
    costPriceHt: form.costPriceHt === null || form.costPriceHt === ("" as unknown) ? null : Number(form.costPriceHt),
    chargesPct: form.chargesPct === null || form.chargesPct === ("" as unknown) ? null : Number(form.chargesPct),
    chargesAmountHt:
      form.chargesAmountHt === null || form.chargesAmountHt === ("" as unknown) ? null : Number(form.chargesAmountHt),
    beneficiaryId: form.beneficiaryId || null,
    beneficiarySharePct:
      form.beneficiarySharePct === null || form.beneficiarySharePct === ("" as unknown)
        ? null
        : Number(form.beneficiarySharePct),
    variants: form.variants.map((v) => ({
      ...(v.id ? { id: v.id } : {}),
      skuVariant: v.skuVariant,
      ...(v.finition ? { finition: v.finition } : {}),
      ...(v.munition ? { munition: v.munition } : {}),
      ...(v.couleur ? { couleur: v.couleur } : {}),
      priceDeltaHt: Number(v.priceDeltaHt) || 0,
      stockQty: Number(v.stockQty) || 0,
    })),
  }
  // `featuredImageUrl` is written by the server from the gallery's position 0.
  for (const key of ["description", "longDescription", "metaTitle", "metaDescription"] as const) {
    if (form[key].trim()) body[key] = form[key]
  }
  if (isNew.value) {
    body.sku = form.sku
  }
  return body
}

function messageFrom(err: unknown): string {
  const body = (err as { data?: { message?: string; issues?: Array<{ path: string; message: string }> } }).data
  if (body?.issues?.length) return body.issues.map((i) => `${i.path} : ${i.message}`).join(" · ")
  return body?.message ?? "L'enregistrement a échoué."
}

async function save() {
  saving.value = true
  saveError.value = null
  try {
    if (isNew.value) {
      const res = await api<{ data: AdminProductDetail }>("/admin/products", { method: "POST", body: payload() })
      await navigateTo(`/admin/produits/${res.data.id}`)
    } else {
      const res = await api<{ data: AdminProductDetail }>(`/admin/products/${id.value}`, {
        method: "PATCH",
        body: payload(),
      })
      form.variants = namedVariants(res.data.variants)
      form.stockQty = res.data.stockQty ?? 0
      form.tagSlugs = res.data.tagSlugs
      profitability.value = res.data.profitability ?? null
      beneficiaryName.value = res.data.beneficiaryName ?? null
    }
  } catch (err) {
    saveError.value = messageFrom(err)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div>
    <header class="head">
      <div>
        <p class="eyebrow"><NuxtLink to="/admin/produits" class="back">Produits</NuxtLink></p>
        <h1>{{ isNew ? "Nouveau produit" : form.name || "Produit" }}</h1>
      </div>
      <button class="btn btn-primary" type="button" :disabled="saving" @click="save">
        {{ saving ? "Enregistrement…" : "Enregistrer" }}
      </button>
    </header>

    <p v-if="loadError" class="alert" role="alert">Impossible de charger ce produit.</p>
    <p v-if="saveError" class="alert" role="alert">{{ saveError }}</p>

    <section class="panel">
      <h2 class="panel__title">Identité</h2>
      <div class="fields">
        <label class="field">
          <span class="field__label">SKU *</span>
          <input v-model="form.sku" class="ctl" :disabled="!isNew" >
        </label>
        <!-- Story 12.16n: made from the name by the API, then fixed: it is indexed. -->
        <div v-if="!isNew" class="field">
          <span class="field__label">Adresse de la page</span>
          <!-- Unpublished, the public page answers 404: no link to it. -->
          <NuxtLink v-if="form.published" :to="`/boutique/${form.slug}`" target="_blank" class="address">
            /boutique/{{ form.slug }}
          </NuxtLink>
          <span v-else class="address">/boutique/{{ form.slug }}</span>
          <span class="field__help">Faite à partir du nom à la création, elle ne change plus : elle est indexée.</span>
        </div>
        <label class="field field--wide">
          <span class="field__label">Nom *</span>
          <input v-model="form.name" class="ctl" >
        </label>
        <label class="field field--wide">
          <span class="field__label">Description courte</span>
          <textarea v-model="form.description" class="ctl ctl--area" rows="2" />
        </label>
        <label class="field field--wide">
          <span class="field__label">Description longue</span>
          <textarea v-model="form.longDescription" class="ctl ctl--area" rows="5" />
        </label>
      </div>
    </section>

    <section class="panel">
      <h2 class="panel__title">Classement & réglementation</h2>
      <div class="fields">
        <label class="field">
          <span class="field__label">Catégorie *</span>
          <select v-model="form.categorySlug" class="ctl">
            <option value="">— choisir —</option>
            <option v-for="c in categories" :key="c.slug" :value="c.slug">{{ c.name }}</option>
          </select>
        </label>
        <label v-if="subcategories.length" class="field">
          <span class="field__label">Sous-catégorie</span>
          <select v-model="form.subcategorySlug" name="subcategorySlug" class="ctl">
            <option value="">— aucune —</option>
            <option v-for="s in subcategories" :key="s.slug" :value="s.slug">{{ s.name }}</option>
          </select>
          <span class="field__help">Range le produit dans le menu de la boutique (Carabines, Pistolets…).</span>
        </label>
        <label class="field">
          <span class="field__label">Catégorie légale *</span>
          <select v-model="form.legalCategory" class="ctl">
            <option v-for="c in legalCategoryOptions" :key="c" :value="c">{{ c === "none" ? "Aucune (libre)" : c }}</option>
          </select>
          <span class="field__help">
            {{ requiresVerification
              ? "Vérification des documents exigée à la commande — déduite de la catégorie, pas modifiable à la main."
              : "Aucune vérification de documents exigée." }}
          </span>
        </label>
      </div>

      <h3 class="sub">Tags</h3>
      <p v-if="allTags.length === 0" class="note">
        Aucun tag n'existe encore. <NuxtLink to="/admin/tags">Créez-en un</NuxtLink>.
      </p>
      <div v-else class="tags">
        <button
          v-for="t in allTags"
          :key="t.slug"
          type="button"
          class="tag"
          :class="{ 'tag--on': form.tagSlugs.includes(t.slug) }"
          :aria-pressed="form.tagSlugs.includes(t.slug)"
          @click="toggleTag(t.slug)"
        >
          {{ t.name }}
        </button>
      </div>
    </section>

    <section class="panel">
      <h2 class="panel__title">Prix & stock</h2>
      <div class="fields">
        <label class="field">
          <span class="field__label">Prix HT (€) *</span>
          <input v-model.number="form.priceHt" type="number" min="0" step="0.01" class="ctl" >
        </label>
        <label class="field">
          <span class="field__label">TVA (%)</span>
          <input v-model.number="form.vatPct" type="number" min="0" max="100" step="0.1" class="ctl" >
        </label>
        <label v-if="form.variants.length === 0" class="field">
          <span class="field__label">Stock</span>
          <input v-model.number="form.stockQty" name="stockQty" type="number" min="0" class="ctl" >
        </label>
        <div v-else class="field">
          <span class="field__label">Stock</span>
          <p class="stock-sum">{{ stockSum }} <span class="note">— la somme des variantes, à régler ci-dessous</span></p>
        </div>
        <label class="field field--check">
          <input v-model="form.trackStock" type="checkbox" class="check" >
          <span>Suivre le stock</span>
        </label>
        <label class="field">
          <span class="field__label">Colis par unité</span>
          <input
            v-model.number="form.parcelCount"
            type="number"
            min="1"
            max="5"
            class="ctl"
            @input="parcelCountTouched = true"
          >
          <span class="field__help">
            Une arme de catégorie B se livre en 2 colis (arme et éléments séparés). Sert à proposer le découpage à
            l'expédition et, pour une arme, à calculer les frais de port (un forfait par colis).
          </span>
        </label>
      </div>

      <h3 class="sub">Variantes</h3>
      <p class="note">
        Sans variante, le produit se vend tel quel, avec le stock ci-dessus. Ajoutez des variantes (finition, munition,
        couleur) pour proposer un choix : le stock se règle alors sur chacune. Une variante déjà présente sur une
        commande ne peut pas être retirée — mettez son stock à zéro.
      </p>
      <div v-for="(v, i) in form.variants" :key="v.id ?? i" class="variant">
        <label class="field">
          <span class="field__label">SKU variante</span>
          <input v-model="v.skuVariant" class="ctl" >
        </label>
        <label class="field">
          <span class="field__label">Finition</span>
          <input v-model="v.finition as string" class="ctl" >
        </label>
        <label class="field">
          <span class="field__label">Munition</span>
          <input v-model="v.munition as string" class="ctl" >
        </label>
        <label class="field">
          <span class="field__label">Couleur</span>
          <input v-model="v.couleur as string" class="ctl" >
        </label>
        <label class="field">
          <span class="field__label">Delta prix HT</span>
          <input v-model.number="v.priceDeltaHt" type="number" step="0.01" class="ctl" >
        </label>
        <label class="field">
          <span class="field__label">Stock</span>
          <input v-model.number="v.stockQty" type="number" min="0" class="ctl" >
        </label>
        <button class="remove" type="button" :aria-label="`Supprimer la variante ${v.skuVariant}`" @click="removeVariant(i)">
          ✕
        </button>
      </div>
      <button class="add" type="button" @click="addVariant">+ Ajouter une variante</button>
    </section>

    <section class="panel">
      <h2 class="panel__title">Rentabilité</h2>
      <p class="note">
        Données strictement administratives : aucune route publique n'expose le prix d'achat, les charges, la marge
        ni la part d'un tiers.
      </p>
      <div class="fields">
        <label class="field">
          <span class="field__label">Prix d'achat HT (€)</span>
          <input v-model="form.costPriceHt" type="number" min="0" step="0.01" class="ctl" >
        </label>
        <label class="field">
          <span class="field__label">Charges (%)</span>
          <input v-model="form.chargesPct" type="number" min="0" max="100" step="0.1" class="ctl" >
          <span class="field__help">Vide = défaut de la configuration. 0 = pas de charge.</span>
        </label>
        <label class="field">
          <span class="field__label">Charges (montant HT €)</span>
          <input v-model="form.chargesAmountHt" type="number" min="0" step="0.01" class="ctl" >
          <span class="field__help">Prioritaire sur le pourcentage.</span>
        </label>
        <label class="field">
          <span class="field__label">Bénéficiaire</span>
          <select v-model="form.beneficiaryId" class="ctl">
            <option value="">— aucun —</option>
            <option v-for="b in beneficiaryOptions" :key="b.id" :value="b.id">
              {{ b.name }} ({{ formatPercent(b.defaultSharePct) }})
            </option>
          </select>
        </label>
        <label class="field">
          <span class="field__label">Part renégociée (%)</span>
          <input v-model="form.beneficiarySharePct" type="number" min="0" max="100" step="0.1" class="ctl" >
          <span class="field__help">Vide = part par défaut du bénéficiaire.</span>
        </label>
      </div>

      <div class="profwrap">
        <AdminProfitabilityPanel :profitability="profitability" :beneficiary-name="beneficiaryName" />
        <p v-if="!profitability" class="note">Enregistrez pour voir le calcul.</p>
      </div>
    </section>

    <section class="panel">
      <AdminMediaGallery owner-type="product" :owner-id="isNew ? null : id" />
    </section>

    <!-- Story 11.8 : accessoires suggérés sur la fiche d'une arme. Le panneau
         se charge et s'enregistre seul — les suggestions ne passent pas par le
         formulaire, elles ne sont pas un champ du produit. -->
    <section class="panel">
      <h2 class="panel__title">Fréquemment achetés ensemble</h2>
      <AdminCrossSellPanel :product-id="isNew ? null : id" />
    </section>

    <section class="panel">
      <h2 class="panel__title">Publication</h2>
      <p v-if="archivedAt" class="archived" role="status">
        Produit <strong>archivé</strong> le {{ formatDateTime(archivedAt) }} : retiré de la vente, conservé pour les
        commandes passées. Réactivez-le pour pouvoir le publier.
        <button class="btn-restore" type="button" @click="restore">Réactiver</button>
        <span v-if="restoreError" class="archived__err" role="alert">{{ restoreError }}</span>
      </p>
      <div class="fields">
        <label class="field field--check">
          <input v-model="form.published" type="checkbox" class="check" :disabled="Boolean(archivedAt)" >
          <span>Publié sur le site</span>
        </label>
        <label class="field field--check">
          <input v-model="form.proOnly" name="proOnly" type="checkbox" class="check" >
          <span>Réservé aux comptes pro (invisible du public)</span>
        </label>
        <label class="field field--check">
          <input v-model="form.featured" type="checkbox" class="check" >
          <span>Mis en avant</span>
        </label>
        <label class="field">
          <span class="field__label">Titre SEO</span>
          <input v-model="form.metaTitle" class="ctl" >
        </label>
        <label class="field field--wide">
          <span class="field__label">Description SEO</span>
          <textarea v-model="form.metaDescription" class="ctl ctl--area" rows="2" />
        </label>
      </div>
    </section>
  </div>
</template>

<style scoped>
.head {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 1rem;
  flex-wrap: wrap;
  margin-bottom: 1.4rem;
}
.eyebrow {
  margin: 0;
  font-size: var(--fs-xs);
  letter-spacing: var(--ls-eyebrow);
  text-transform: uppercase;
  color: var(--paper-faint);
}
.back {
  color: var(--paper-faint);
  text-decoration: none;
}
.back:hover {
  color: var(--brass);
}
h1 {
  margin: 0.3rem 0 0;
  font-size: var(--fs-2xl);
}
.panel {
  background: var(--ink-soft);
  border: 1px solid var(--ink-line);
  border-radius: var(--radius);
  padding: 1.3rem 1.4rem;
  margin-bottom: 1.4rem;
}
.panel__title,
.sub {
  margin: 0 0 1.1rem;
  font-size: var(--fs-md);
  letter-spacing: var(--ls-display);
  color: var(--paper);
}
.sub {
  margin-top: 1.8rem;
}
.fields {
  display: grid;
  gap: 1.1rem;
  grid-template-columns: 1fr;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
.field--check {
  flex-direction: row;
  align-items: center;
  gap: 0.6rem;
  color: var(--paper-dim);
  font-size: var(--fs-base);
}
.field__label {
  font-size: var(--fs-xs);
  letter-spacing: var(--ls-eyebrow);
  text-transform: uppercase;
  color: var(--paper-faint);
  font-weight: var(--fw-semibold);
}
.stock-sum {
  margin: 0.4rem 0 0;
  font-variant-numeric: var(--nums);
}
.address {
  color: var(--paper-dim);
  font-size: var(--fs-sm);
  overflow-wrap: anywhere;
}
.field__help {
  font-size: var(--fs-sm);
  color: var(--paper-faint);
  line-height: var(--lh-normal);
}
.ctl {
  padding: 0.6rem 0.8rem;
  background: var(--ink);
  border: 1px solid var(--ink-line);
  border-radius: var(--radius);
  color: var(--paper);
  font-family: inherit;
  font-size: var(--fs-base);
  width: 100%;
}
.ctl:focus {
  outline: none;
  border-color: var(--brass);
}
.ctl:disabled {
  opacity: 0.55;
}
.ctl--area {
  line-height: var(--lh-relaxed);
  resize: vertical;
}
.check {
  width: 1.1rem;
  height: 1.1rem;
  accent-color: var(--brass);
}
.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.tag {
  padding: 0.4rem 0.85rem;
  background: transparent;
  border: 1px solid var(--ink-line);
  border-radius: 999px;
  color: var(--paper-dim);
  font: inherit;
  font-size: var(--fs-sm);
  cursor: pointer;
}
.tag--on {
  border-color: var(--brass);
  color: var(--brass);
}
.variant {
  display: grid;
  gap: 0.8rem;
  grid-template-columns: 1fr;
  padding-bottom: 1rem;
  margin-bottom: 1rem;
  border-bottom: 1px solid var(--ink-line);
  align-items: end;
}
.remove,
.add {
  padding: 0.55rem 0.9rem;
  background: transparent;
  border: 1px solid var(--ink-line);
  border-radius: var(--radius);
  color: var(--paper-dim);
  font: inherit;
  font-size: var(--fs-sm);
  cursor: pointer;
}
.profwrap {
  margin-top: 1.4rem;
  max-width: 460px;
}
.note {
  margin: 0 0 1rem;
  font-size: var(--fs-sm);
  color: var(--paper-faint);
  line-height: var(--lh-relaxed);
}
.note a {
  color: var(--brass);
}
.alert {
  background: rgba(217, 138, 106, 0.12);
  border: 1px solid rgba(217, 138, 106, 0.35);
  color: var(--danger);
  padding: 0.7rem 1rem;
  border-radius: var(--radius);
  margin: 0 0 1.2rem;
  font-size: var(--fs-sm);
}

@media (min-width: 720px) {
  .fields {
    grid-template-columns: 1fr 1fr;
  }
  .field--wide {
    grid-column: 1 / -1;
  }
  .variant {
    grid-template-columns: repeat(6, minmax(80px, 1fr)) auto;
  }
}
.archived {
  margin: 0 0 1rem;
  padding: 0.6rem 0.8rem;
  border-left: 3px solid var(--ink-line);
  color: var(--paper-dim);
  font-size: var(--fs-sm);
}
.btn-restore {
  margin-left: 0.6rem;
  padding: 0.3rem 0.8rem;
  border: 1px solid var(--ink-line);
  border-radius: var(--radius);
  background: none;
  color: var(--paper-dim);
  font-size: var(--fs-sm);
  cursor: pointer;
}
.btn-restore:hover {
  border-color: var(--brass);
  color: var(--brass);
}
.archived__err {
  margin-left: 0.6rem;
  color: var(--danger);
}
</style>
