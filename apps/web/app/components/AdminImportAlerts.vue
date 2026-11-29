<script setup lang="ts">
import type { ErrorKind } from "~/utils/catalogImport"
import { plural } from "~/utils/format"

// Fred, 2026-11-29: what to fix before importing, said once at the top of the
// preview rather than row by row further down.
defineProps<{
  /** Rows marked « oui » that Excel hides (a filter): read all the same. */
  hidden: number
  kinds: ErrorKind[]
}>()
</script>

<template>
  <!-- It appears after the upload: announced, so a screen reader hears it did. -->
  <div v-if="hidden > 0 || kinds.length > 0" class="alerts" role="status">
    <p v-if="hidden > 0" class="alerts__hidden">
      <span aria-hidden="true">⚠️ </span>
      <strong>{{ plural(hidden, "ligne marquée « oui » est masquée", "lignes marquées « oui » sont masquées") }}
      dans Excel</strong> (par un filtre, par exemple) : l'import {{ hidden > 1 ? "les lit" : "la lit" }} quand même,
      et importe celles qui sont sans erreur. Pour écarter une ligne, mettez « non » dans la colonne « Importer », puis
      rechargez le fichier.
    </p>
    <div v-if="kinds.length > 0" class="alerts__errors">
      <p class="alerts__title">Erreurs à corriger dans le fichier :</p>
      <ul class="alerts__kinds">
        <li v-for="item in kinds" :key="item.kind">
          <strong>{{ item.kind }}</strong>
          {{ plural(item.count, "ligne", "lignes") }} ({{ item.count > 1 ? "dont la " : "" }}ligne {{ item.firstLine }})
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.alerts {
  display: grid;
  gap: 0.75rem;
  margin: 0 0 1.25rem;
}
.alerts__hidden,
.alerts__errors {
  margin: 0;
  padding: 0.85rem 1rem;
  border: 1px solid var(--ink-line);
  border-left: 3px solid var(--brass);
  border-radius: var(--radius);
  background: var(--ink-soft);
}
.alerts__errors {
  border-left-color: var(--danger);
}
.alerts__title {
  margin: 0 0 0.4rem;
  font-weight: var(--fw-semibold);
}
.alerts__kinds {
  margin: 0;
  padding-left: 1.1rem;
}
.alerts__kinds strong {
  margin-right: 0.4rem;
}
</style>
