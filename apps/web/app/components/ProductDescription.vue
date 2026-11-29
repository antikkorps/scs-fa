<script setup lang="ts">
// Story 12.16p: the product's text, under the product. A long one is folded
// behind « Lire la suite », by CSS only: the whole text stays in the page,
// for search engines and for the browser's find-in-page.
const props = defineProps<{ description: string | null; longDescription: string | null }>()

// Past this many characters, the text would push the rest of the page far down.
const FOLD_CHARS = 600

const textId = useId()
const unfolded = ref(false)
const foldable = computed(() => plainLength(props.longDescription) > FOLD_CHARS)
const folded = computed(() => foldable.value && !unfolded.value)

// A link past the fold would take the keyboard focus out of sight (WCAG 2.4.11).
function unfoldForFocus() {
  if (foldable.value) unfolded.value = true
}

function plainLength(html: string | null): number {
  return (html ?? "").replace(/<[^>]*>/g, "").length
}
</script>

<template>
  <section v-if="description || longDescription" class="desc" aria-labelledby="desc-h">
    <h2 id="desc-h" class="desc__h">Description</h2>
    <p v-if="description" class="desc__lead">{{ description }}</p>
    <!-- Rich text. Safe to inject because every write path sanitises it
         server-side (apps/api/src/sanitize.ts) — do not render any field
         here that hasn't gone through that. -->
    <!-- eslint-disable-next-line vue/no-v-html -->
    <div v-if="longDescription" :id="textId" class="desc__long" :class="{ 'is-folded': folded }" @focusin="unfoldForFocus" v-html="longDescription" />
    <button
      v-if="foldable"
      type="button"
      class="desc__more"
      :aria-expanded="unfolded"
      :aria-controls="textId"
      @click="unfolded = !unfolded"
    >
      {{ unfolded ? "Réduire" : "Lire la suite" }}
    </button>
  </section>
</template>

<style scoped>
.desc__h {
  font-size: var(--fs-lg);
  margin: 0 0 1rem;
}
.desc__lead {
  font-size: var(--fs-md);
  color: var(--paper);
  margin: 0 0 0.75rem;
}
.desc__long {
  color: var(--paper-dim);
  max-width: 70ch;
}
.desc__long :deep(p) {
  margin: 0 0 0.9rem;
}
.desc__long :deep(p:last-child) {
  margin-bottom: 0;
}
.desc__long.is-folded {
  max-height: 12rem;
  overflow: hidden;
  mask-image: linear-gradient(to bottom, #000 55%, transparent);
}
.desc__more {
  margin-top: 0.75rem;
  padding: 0;
  font: inherit;
  font-size: var(--fs-sm);
  color: var(--brass);
  background: none;
  border: none;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
</style>
