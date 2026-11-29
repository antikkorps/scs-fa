<script setup lang="ts">
import { bookingLink } from "~/utils/booking"

// Story 12.16j: « Vous avez un projet ? Parlons-en », bottom right of a product
// page. It shows only once the buy box is scrolled past, so it never covers
// « Ajouter au panier », and only while the shop has a booking page.
const props = defineProps<{
  url: string | null
  /** Prefilled in the booking: the product the visitor was looking at. */
  note: string
  /** The buy box: the invite waits until it has left the screen upwards. */
  watched: HTMLElement | null
}>()

const passed = ref(false)
const { bannerVisible } = useConsent()
let observer: IntersectionObserver | null = null

function observe(element: HTMLElement | null) {
  observer?.disconnect()
  if (!element || typeof IntersectionObserver === "undefined") return
  observer = new IntersectionObserver((entries) => {
    // The latest entry: a fast scroll can batch several in one call.
    const entry = entries.at(-1)
    passed.value = Boolean(entry && !entry.isIntersecting && entry.boundingClientRect.top < 0)
  })
  observer.observe(element)
}

// Client only: IntersectionObserver does not exist on the server.
onMounted(() => watchEffect(() => observe(props.watched)))

const href = computed(() => (props.url ? bookingLink(props.url, props.note) : null))
// The consent banner sits in the same corner: one thing at a time.
const shown = computed(() => Boolean(href.value) && passed.value && !bannerVisible.value)

// While it shows, the page keeps a focused element clear of it when scrolling
// one into view (WCAG 2.4.11): the fixed button would otherwise cover it.
watch(shown, (visible) => {
  document.documentElement.style.scrollPaddingBottom = visible ? "5rem" : ""
})
onBeforeUnmount(() => {
  observer?.disconnect()
  document.documentElement.style.scrollPaddingBottom = ""
})
</script>

<template>
  <Transition name="booking">
    <a
      v-if="shown && href"
      :href="href"
      class="booking"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Vous avez un projet ? Parlons-en : prendre rendez-vous pour être rappelé (nouvel onglet)"
    >
      <svg class="booking__icon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"
        />
      </svg>
      <span class="booking__text">Vous avez un projet ? <strong>Parlons-en</strong></span>
    </a>
  </Transition>
</template>

<style scoped>
.booking {
  position: fixed;
  right: max(1rem, env(safe-area-inset-right));
  bottom: max(1rem, env(safe-area-inset-bottom));
  /* Above the page, below the header's menus (60) and the photo viewer (1000). */
  z-index: 45;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
  width: 56px;
  height: 56px;
  color: var(--ink);
  background: var(--brass);
  border-radius: 999px;
  box-shadow: var(--shadow);
  text-decoration: none;
}
.booking:hover,
.booking:focus-visible {
  background: var(--paper);
}
.booking__icon {
  width: 24px;
  height: 24px;
  fill: currentColor;
  flex-shrink: 0;
}
/* Phones: the icon alone; its label says where it leads. */
.booking__text {
  display: none;
}
@media (min-width: 980px) {
  .booking {
    width: auto;
    height: auto;
    padding: 0.85rem 1.25rem;
  }
  .booking__text {
    display: inline;
    font-size: var(--fs-sm);
  }
}
.booking-enter-active,
.booking-leave-active {
  transition:
    opacity 0.25s var(--ease),
    transform 0.25s var(--ease);
}
.booking-enter-from,
.booking-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
@media (prefers-reduced-motion: reduce) {
  .booking-enter-active,
  .booking-leave-active {
    transition: none;
  }
}
</style>
