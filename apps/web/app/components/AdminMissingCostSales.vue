<script setup lang="ts">
import type { MissingCostSale } from "~/types/admin"

// The paid sales whose purchase price was not entered when they were placed:
// the commission counts them as no margin, so Fred sees which ones.
defineProps<{ sales: MissingCostSale[] }>()
</script>

<template>
  <section v-if="sales.length > 0" class="missing">
    <h2 class="missing__title">Ventes sans prix d'achat ({{ sales.length }})</h2>
    <p class="missing__intro">
      Leur prix d'achat n'était pas saisi au moment de la vente : elles sont comptées sans marge, pour la commission
      comme pour la part du conseil. Renseignez-le sur la fiche de l'article pour les ventes suivantes.
    </p>
    <ul class="missing__list">
      <li v-for="sale in sales" :key="`${sale.orderId}-${sale.label}`">
        <NuxtLink :to="`/admin/orders/${sale.orderId}`">{{ sale.reference }}</NuxtLink>
        — {{ sale.label }}
      </li>
    </ul>
  </section>
</template>

<style scoped>
.missing {
  background: var(--ink-soft);
  border: 1px solid var(--ink-line);
  border-radius: var(--radius);
  padding: 1.3rem 1.4rem;
  margin-bottom: 1.4rem;
}
.missing__title {
  font-size: var(--fs-md);
}
.missing__intro {
  color: var(--paper-dim);
  margin: 0.5rem 0 0.8rem;
}
.missing__list {
  display: grid;
  gap: 0.3rem;
  padding-left: 1.1rem;
}
</style>
