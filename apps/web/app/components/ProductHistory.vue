<script setup lang="ts">
import type { AncientWeaponDetail } from "~/types/product"
import { conditionLabel } from "~/utils/product"

// The historical dossier only collection weapons carry (story 11.2).
const props = defineProps<{ ancient: AncientWeaponDetail }>()

const periodRange = computed(() => {
  const from = props.ancient.periodStartYear
  const to = props.ancient.periodEndYear
  if (!from) return null
  return to && to !== from ? `${from}–${to}` : String(from)
})
const historicalEvents = computed(() => [
  ...(props.ancient.historicalInfo?.battles ?? []),
  ...(props.ancient.historicalInfo?.events ?? []),
])
</script>

<template>
  <section class="hist" aria-labelledby="hist-h">
    <h2 id="hist-h" class="hist__h">L'histoire de cette pièce</h2>
    <dl class="hist__list">
      <div v-if="ancient.period">
        <dt>Époque</dt>
        <dd>{{ ancient.period }}<span v-if="periodRange"> ({{ periodRange }})</span></dd>
      </div>
      <div v-if="ancient.makerName">
        <dt>Fabricant</dt>
        <dd>{{ ancient.makerName }}<span v-if="ancient.makerLocation"> — {{ ancient.makerLocation }}</span></dd>
      </div>
      <div v-if="ancient.provenance">
        <dt>Provenance</dt>
        <dd>{{ ancient.provenance }}</dd>
      </div>
      <div>
        <dt>État</dt>
        <dd>
          {{ conditionLabel(ancient.condition) }}
          <span v-if="ancient.conditionDescription"> — {{ ancient.conditionDescription }}</span>
        </dd>
      </div>
      <div v-if="ancient.restorationInfo">
        <dt>Restauration</dt>
        <dd>{{ ancient.restorationInfo }}</dd>
      </div>
      <div v-if="ancient.isAuthentic && ancient.expertName">
        <dt>Expertise</dt>
        <dd>Authentifiée par {{ ancient.expertName }}</dd>
      </div>
      <div v-if="historicalEvents.length > 0">
        <dt>Faits marquants</dt>
        <dd>
          <ul class="hist__events">
            <li v-for="event in historicalEvents" :key="event">{{ event }}</li>
          </ul>
        </dd>
      </div>
      <div v-if="ancient.historicalInfo?.notes">
        <dt>Note</dt>
        <dd>{{ ancient.historicalInfo.notes }}</dd>
      </div>
    </dl>
    <p v-if="ancient.isUnique" class="hist__unique">Pièce unique — un seul exemplaire disponible.</p>
  </section>
</template>

<style scoped>
.hist {
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 1.5rem;
}
.hist__h {
  font-size: var(--fs-md);
  letter-spacing: var(--ls-display);
  margin: 0 0 1rem;
}
.hist__list {
  display: grid;
  gap: 0.75rem;
  margin: 0;
}
.hist__list > div {
  display: grid;
  gap: 0.15rem;
}
.hist__list dt {
  font-size: var(--fs-xs);
  letter-spacing: var(--ls-wide);
  opacity: 0.6;
  text-transform: uppercase;
}
.hist__list dd {
  margin: 0;
}
.hist__unique {
  color: var(--brass);
  font-size: var(--fs-sm);
  margin: 1rem 0 0;
}
.hist__events {
  list-style: none;
  margin: 0;
  padding: 0;
}
</style>
