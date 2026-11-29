<script setup lang="ts">
// Story 12.16o — a product's photos: the main one, thumbnails beneath on a
// wide screen, a swipe and a "2 / 5" counter on a phone, and the enlarged
// view to browse them all.

import { IMAGE_SIZES } from "~/utils/format"
import type { GalleryPhoto } from "~/utils/gallery"

const props = defineProps<{ photos: GalleryPhoto[] }>()

const index = ref(0)
const lightboxOpen = ref(false)
const mainButton = ref<HTMLButtonElement | null>(null)
const current = computed(() => props.photos[index.value] ?? props.photos[0])
const many = computed(() => props.photos.length > 1)

/** Round the ends: past the last photo comes the first. */
function step(by: number) {
  const count = props.photos.length
  index.value = (index.value + by + count) % count
}

// A swipe is a mostly horizontal move of at least this many pixels.
const SWIPE_PX = 40
let touchStart: { x: number; y: number } | null = null
// The click a browser may still fire after a swipe must not open the enlarged view.
let swiped = false

function openLightbox() {
  if (swiped) {
    swiped = false
    return
  }
  lightboxOpen.value = true
}

// Safari does not focus a clicked button, so the overlay cannot always find
// its opener: the photo takes the focus back itself.
watch(lightboxOpen, async (isOpen) => {
  if (isOpen) return
  await nextTick()
  mainButton.value?.focus()
})

function onTouchStart(event: TouchEvent) {
  const touch = event.changedTouches[0]
  touchStart = touch ? { x: touch.clientX, y: touch.clientY } : null
}

function onTouchEnd(event: TouchEvent) {
  const touch = event.changedTouches[0]
  if (!touchStart || !touch || !many.value) return
  const dx = touch.clientX - touchStart.x
  const dy = touch.clientY - touchStart.y
  touchStart = null
  if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy)) return
  swiped = true
  step(dx < 0 ? 1 : -1)
}
</script>

<template>
  <div class="gallery">
    <div class="gallery__stage">
    <button
      ref="mainButton"
      type="button"
      class="gallery__main"
      :aria-label="`Agrandir la photo : ${current?.alt}`"
      @click="openLightbox"
      @touchstart.passive="onTouchStart"
      @touchend="onTouchEnd"
    >
      <ResponsiveImage
        v-if="current"
        :image="current.image"
        :sizes="IMAGE_SIZES.product"
        :alt="current.alt"
        :width="current.width"
        :height="current.height"
        :loading="index === 0 ? 'eager' : 'lazy'"
        :fetchpriority="index === 0 ? 'high' : 'auto'"
      />
      <span class="gallery__zoomhint" aria-hidden="true">⤢</span>
    </button>
    <!-- Outside the button: a live region inside a named control is not reliably read out. -->
    <span v-if="many" class="gallery__count" aria-live="polite">{{ index + 1 }} / {{ photos.length }}</span>
    </div>

    <ul v-if="many" class="gallery__thumbs">
      <li v-for="(photo, position) in photos" :key="photo.image.src">
        <button
          type="button"
          class="gallery__thumb"
          :aria-label="`Photo ${position + 1} sur ${photos.length}`"
          :aria-current="position === index ? 'true' : undefined"
          @click="index = position"
        >
          <ResponsiveImage :image="photo.image" :sizes="IMAGE_SIZES.strip" alt="" loading="lazy" />
        </button>
      </li>
    </ul>

    <ImageLightbox
      v-if="current"
      v-model="lightboxOpen"
      :image="current.image"
      :alt="current.alt"
      :position="{ index, count: photos.length }"
      @previous="step(-1)"
      @next="step(1)"
    />
  </div>
</template>

<style scoped>
.gallery {
  display: grid;
  gap: 0.75rem;
}
.gallery__stage {
  position: relative;
}
.gallery__main {
  position: relative;
  /* Horizontal drags are our swipe; vertical ones still scroll the page. */
  touch-action: pan-y;
  display: block;
  /* Story 12.16p: a 4/3 frame bounded by the screen, so the product and its
     purchase fit without scrolling; the photo is shown whole, never cropped. */
  aspect-ratio: 4 / 3;
  /* Narrowed rather than height-capped, so the frame stays 4/3 on any screen. */
  width: min(100%, calc(45svh * 4 / 3));
  margin-inline: auto;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--ink-line);
  border-radius: var(--radius);
  background: var(--ink-soft);
  box-shadow: var(--shadow);
  cursor: zoom-in;
}
.gallery__main :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.gallery__zoomhint {
  position: absolute;
  bottom: 0.85rem;
  right: 0.85rem;
  width: 40px;
  height: 40px;
  display: grid;
  place-items: center;
  font-size: var(--fs-md);
  color: var(--paper);
  background: rgba(0, 0, 0, 0.45);
  border: 1px solid var(--ink-line);
  border-radius: 999px;
  backdrop-filter: blur(4px);
  opacity: 0;
  transition: opacity 0.3s var(--ease);
}
.gallery__main:hover .gallery__zoomhint,
.gallery__main:focus-visible .gallery__zoomhint {
  opacity: 1;
}
.gallery__count {
  position: absolute;
  bottom: 0.85rem;
  left: 0.85rem;
  padding: 0.2rem 0.6rem;
  font-size: var(--fs-xs);
  color: var(--paper);
  background: rgba(0, 0, 0, 0.55);
  border-radius: 999px;
}
.gallery__thumbs {
  display: none;
  gap: 0.5rem;
  margin: 0;
  padding: 0 0 0.25rem;
  list-style: none;
  overflow-x: auto;
}
.gallery__thumb {
  display: block;
  width: 64px;
  height: 64px;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--ink-line);
  border-radius: var(--radius);
  background: var(--ink-soft);
  cursor: pointer;
  opacity: 0.7;
  transition:
    opacity 0.2s var(--ease),
    border-color 0.2s var(--ease);
}
.gallery__thumb :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.gallery__thumb:hover,
.gallery__thumb:focus-visible,
.gallery__thumb[aria-current="true"] {
  opacity: 1;
  border-color: var(--brass);
}
/* Short phones: a smaller photo keeps the cart button on the first screen. */
@media (max-width: 979px) and (max-height: 700px) {
  .gallery__main {
    width: min(100%, calc(36svh * 4 / 3));
  }
}
/* Wide screens browse by thumbnails; phones swipe and read the counter. */
@media (min-width: 980px) {
  .gallery__main {
    /* What the header, the breadcrumbs and the thumbnail strip leave of the screen. */
    width: min(100%, calc((100svh - var(--header-h) - 11rem) * 4 / 3));
    margin-inline: 0;
  }
  .gallery__thumbs {
    display: flex;
  }
  .gallery__count {
    display: none;
  }
}
</style>
