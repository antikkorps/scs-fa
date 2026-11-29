<script setup lang="ts">
// Accessible, dependency-free full-size image overlay. Controlled with v-model:
//   <ImageLightbox v-model="open" :image="artworkImage(…)" :alt="title" />
// Closes on Escape, on backdrop click, and on the close button; locks body
// scroll and moves focus to the close button while open, then gives it back.
// With a `position` (story 12.16o, a product's gallery) it also browses:
// previous/next buttons and arrow keys, the parent owning the index.
import { IMAGE_SIZES, type ImageSource } from "~/utils/format"

const open = defineModel<boolean>({ default: false })
const props = defineProps<{
  /** From `artworkImage()`: every width and format, plus the placeholder if it fails. */
  image: ImageSource
  alt: string
  /**
   * Gun Art only (story 11.5): block the right-click and drag gestures. Opt-in
   * because this same overlay serves the boutique, where the visuals carry no
   * reproduction stake and a blocked context menu would just annoy.
   */
  protect?: boolean
  /** Which photo of how many: shows the counter and the previous/next controls. */
  position?: { index: number; count: number }
}>()
const emit = defineEmits<{ previous: []; next: [] }>()

const browsable = computed(() => (props.position?.count ?? 1) > 1)
// Whatever opened the overlay gets the focus back when it closes.
let opener: HTMLElement | null = null

const closeBtn = ref<HTMLButtonElement | null>(null)

function close() {
  open.value = false
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Escape") close()
  if (!browsable.value) return
  if (event.key === "ArrowLeft") emit("previous")
  if (event.key === "ArrowRight") emit("next")
}

watch(open, async (isOpen) => {
  if (!import.meta.client) return
  if (isOpen) {
    // <body> when the browser did not focus the clicked control (Safari).
    const focused = document.activeElement
    opener = focused instanceof HTMLElement && focused !== document.body ? focused : null
    document.body.style.overflow = "hidden"
    window.addEventListener("keydown", onKeydown)
    await nextTick()
    closeBtn.value?.focus()
  } else {
    document.body.style.overflow = ""
    window.removeEventListener("keydown", onKeydown)
    opener?.focus()
    opener = null
  }
})

onBeforeUnmount(() => {
  if (!import.meta.client) return
  document.body.style.overflow = ""
  window.removeEventListener("keydown", onKeydown)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="lb">
      <div v-if="open" class="lb" role="dialog" aria-modal="true" :aria-label="alt" @click.self="close">
        <button ref="closeBtn" type="button" class="lb__close" aria-label="Fermer" @click="close">
          <span aria-hidden="true">✕</span>
        </button>
        <ResponsiveImage
          class="lb__img"
          :image="image"
          :sizes="IMAGE_SIZES.full"
          :alt="alt"
          :protect="protect"
          loading="eager"
        />
        <template v-if="browsable && position">
          <button type="button" class="lb__nav lb__prev" aria-label="Photo précédente" @click="emit('previous')">
            <span aria-hidden="true">‹</span>
          </button>
          <button type="button" class="lb__nav lb__next" aria-label="Photo suivante" @click="emit('next')">
            <span aria-hidden="true">›</span>
          </button>
          <p class="lb__count" aria-live="polite">{{ position.index + 1 }} / {{ position.count }}</p>
        </template>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.lb {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: grid;
  place-items: center;
  padding: clamp(1rem, 4vw, 3rem);
  background: rgba(8, 8, 10, 0.92);
  backdrop-filter: blur(6px);
}
.lb :deep(.lb__img) {
  max-width: 92vw;
  max-height: 92vh;
  width: auto;
  height: auto;
  object-fit: contain;
  border-radius: var(--radius);
  box-shadow: var(--shadow);
}
.lb__close {
  position: absolute;
  top: clamp(0.75rem, 3vw, 1.5rem);
  right: clamp(0.75rem, 3vw, 1.5rem);
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  font-size: var(--fs-md);
  color: var(--paper);
  background: rgba(0, 0, 0, 0.4);
  border: 1px solid var(--ink-line);
  border-radius: 999px;
  cursor: pointer;
  transition:
    color 0.3s var(--ease),
    border-color 0.3s var(--ease);
}
.lb__close:hover {
  color: var(--brass);
  border-color: var(--brass);
}

.lb__nav {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 48px;
  height: 48px;
  display: grid;
  place-items: center;
  font-size: var(--fs-2xl);
  line-height: 1;
  color: var(--paper);
  background: rgba(0, 0, 0, 0.4);
  border: 1px solid var(--ink-line);
  border-radius: 999px;
  cursor: pointer;
}
.lb__nav:hover,
.lb__nav:focus-visible {
  color: var(--brass);
  border-color: var(--brass);
}
.lb__prev {
  left: clamp(0.5rem, 2vw, 1.5rem);
}
.lb__next {
  right: clamp(0.5rem, 2vw, 1.5rem);
}
.lb__count {
  position: absolute;
  bottom: clamp(0.75rem, 3vw, 1.5rem);
  left: 50%;
  transform: translateX(-50%);
  margin: 0;
  color: var(--paper-dim);
  font-size: var(--fs-sm);
}

.lb-enter-active,
.lb-leave-active {
  transition: opacity 0.25s var(--ease);
}
.lb-enter-from,
.lb-leave-to {
  opacity: 0;
}
</style>
