<script setup lang="ts">
import { parseRequiredDocEntries, requiredDocEntryKey, requiredDocEntryLabel } from "@armurier/shared"
import type { LegalCategoryRef } from "~/types/product"

// What buying the product takes (UX audit 2026-11-01, I7): the regulated-commerce
// differentiator. Not « Mentions légales », which names the site's legal notice.
// Story 12.16p: under the product, reached from the line under the purchase.
const props = defineProps<{
  legal: LegalCategoryRef
  minAge: number | null
  /** An approved pro buys by quote: their organisation's documents were checked. */
  pro: boolean
  accessoryNotes: string | null
}>()

// What the category asks, a group of alternatives on one line (I7: « … ou … »).
const requiredDocs = computed(() => parseRequiredDocEntries(props.legal.requiredDocTypes))
</script>

<template>
  <section id="reglementation" class="legal" aria-labelledby="legal-h">
    <h2 id="legal-h" class="legal__h">Réglementation</h2>
    <dl class="legal__list">
      <div>
        <dt>Catégorie</dt>
        <dd>{{ legal.name }}<span v-if="legal.description"> — {{ legal.description }}</span></dd>
      </div>
      <div v-if="minAge">
        <dt>Âge minimum</dt>
        <dd>{{ minAge }} ans</dd>
      </div>
      <div v-if="requiredDocs.length > 0 && !pro">
        <dt>Documents requis</dt>
        <dd>
          <ul class="legal__docs">
            <li v-for="entry in requiredDocs" :key="requiredDocEntryKey(entry)">{{ requiredDocEntryLabel(entry) }}</li>
          </ul>
        </dd>
      </div>
    </dl>
    <ProductLegalNote v-if="legal.requiresVerification" :pro="pro" />
    <p v-if="accessoryNotes" class="legal__note">{{ accessoryNotes }}</p>
  </section>
</template>

<style scoped>
.legal {
  padding: 1.5rem;
  border: 1px solid var(--ink-line);
  border-radius: var(--radius);
  background: var(--ink-soft);
  /* Reached by an in-page link: clear the sticky header. */
  scroll-margin-top: calc(var(--header-h) + 1rem);
}
.legal__h {
  font-size: var(--fs-md);
  margin: 0 0 1rem;
}
.legal__list {
  display: grid;
  gap: 0.9rem;
  margin: 0;
}
.legal__list dt {
  font-size: var(--fs-xs);
  letter-spacing: var(--ls-eyebrow);
  text-transform: uppercase;
  color: var(--brass);
  margin-bottom: 0.2rem;
}
.legal__list dd {
  margin: 0;
  color: var(--paper);
}
.legal__docs {
  margin: 0;
  padding-left: 1.1rem;
  color: var(--paper-dim);
}
.legal__note {
  margin: 1rem 0 0;
  font-size: var(--fs-sm);
  color: var(--paper-dim);
}
</style>
