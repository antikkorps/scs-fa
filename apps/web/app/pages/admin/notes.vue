<script setup lang="ts">
import { ADMIN_NOTE_BODY_MAX, ADMIN_NOTE_SUBJECT_MAX, type AdminNote } from "@armurier/shared"
import { apiErrorMessage } from "~/utils/catalogImport"
import { formatDateTime } from "~/utils/format"

// Request Fred via Franck, 2026-12-13 — short notes the team leaves itself on a
// subject (a supplier to call back, a product to check), shared by every admin.
// Kept minimal: write, read, delete once done.
definePageMeta({ layout: "admin", middleware: "admin" })
useHead({ title: "Notes — Administration SCS" })

const api = useApi()
const { isReadOnlyAdmin } = useAuth()
const {
  data,
  pending,
  error: loadError,
  refresh,
} = await useAsyncData("admin-notes", () => api<{ data: AdminNote[] }>("/admin/notes"), { server: false })
const notes = computed(() => data.value?.data ?? [])

const draft = reactive({ subject: "", body: "", busy: false, error: "" })

async function submitNote() {
  draft.busy = true
  draft.error = ""
  try {
    await api("/admin/notes", { method: "POST", body: { subject: draft.subject.trim(), body: draft.body.trim() } })
    Object.assign(draft, { subject: "", body: "" })
    await refresh()
  } catch (err) {
    draft.error = apiErrorMessage(err, "La note n'a pas été enregistrée.")
  } finally {
    draft.busy = false
  }
}

// One delete asked at a time, confirmed on the note itself.
const confirming = ref<string | null>(null)
const deleteError = ref("")

async function deleteNote(id: string) {
  deleteError.value = ""
  try {
    await api(`/admin/notes/${id}`, { method: "DELETE" })
    confirming.value = null
    await refresh()
  } catch (err) {
    deleteError.value = apiErrorMessage(err, "La note n'a pas été supprimée.")
  }
}
</script>

<template>
  <div>
    <header class="head">
      <p class="eyebrow">Contenu</p>
      <h1>Notes</h1>
      <p class="intro">
        Des notes courtes pour l'équipe : un fournisseur à rappeler, un produit à vérifier. Tous les administrateurs les
        voient ; supprimez une note quand c'est fait.
      </p>
    </header>

    <form v-if="!isReadOnlyAdmin" class="panel compose" @submit.prevent="submitNote">
      <label class="field">
        <span>Sujet</span>
        <input
          v-model="draft.subject"
          class="ctl"
          type="text"
          name="note-subject"
          :maxlength="ADMIN_NOTE_SUBJECT_MAX"
          required
        />
      </label>
      <label class="field">
        <span>Note</span>
        <textarea
          v-model="draft.body"
          class="ctl"
          name="note-body"
          rows="3"
          :maxlength="ADMIN_NOTE_BODY_MAX"
          required
        />
      </label>
      <p v-if="draft.error" class="error" role="alert">{{ draft.error }}</p>
      <button type="submit" class="btn btn-primary" :disabled="draft.busy">Ajouter la note</button>
    </form>

    <p v-if="deleteError" class="error" role="alert">{{ deleteError }}</p>
    <p v-if="pending" class="state">Chargement…</p>
    <p v-else-if="loadError" class="state state--error">Impossible de charger les notes.</p>
    <p v-else-if="notes.length === 0" class="state">Aucune note pour l'instant.</p>
    <div v-else class="notes">
      <article v-for="note in notes" :key="note.id" class="note">
        <h2 class="note__subject">{{ note.subject }}</h2>
        <p class="note__body">{{ note.body }}</p>
        <p class="note__meta">{{ note.author ?? "Compte supprimé" }} · {{ formatDateTime(note.createdAt) }}</p>
        <div v-if="!isReadOnlyAdmin" class="note__actions">
          <template v-if="confirming === note.id">
            <button type="button" class="btn btn-ghost confirm-delete" @click="deleteNote(note.id)">
              Confirmer la suppression
            </button>
            <button type="button" class="btn btn-ghost" @click="confirming = null">Annuler</button>
          </template>
          <button v-else type="button" class="btn btn-ghost delete" @click="confirming = note.id">Supprimer</button>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.head {
  margin-bottom: 1.2rem;
}
.head h1 {
  font-size: var(--fs-2xl);
  margin-top: 0.3rem;
}
.intro {
  color: var(--paper-dim);
  font-size: var(--fs-sm);
  max-width: 46rem;
  margin-top: 0.6rem;
}
.panel {
  border: 1px solid var(--ink-line);
  border-radius: var(--radius);
  background: var(--ink-soft);
  padding: 1.2rem;
  margin: 0 0 1.6rem;
  max-width: 40rem;
}
.field {
  display: block;
  margin-bottom: 0.9rem;
}
.field span {
  display: block;
  font-size: var(--fs-xs);
  letter-spacing: var(--ls-eyebrow);
  text-transform: uppercase;
  color: var(--paper-faint);
  margin-bottom: 0.4rem;
}
.ctl {
  width: 100%;
  padding: 0.6rem 0.7rem;
  background: var(--ink);
  border: 1px solid var(--ink-line);
  border-radius: var(--radius);
  color: var(--paper);
  font-family: inherit;
  font-size: var(--fs-base);
  resize: vertical;
}
.ctl:focus {
  outline: none;
  border-color: var(--brass);
}
.error {
  color: var(--danger);
  font-size: var(--fs-sm);
  margin: 0 0 0.8rem;
}
.state {
  color: var(--paper-dim);
  padding: 2rem 0;
}
.state--error {
  color: var(--danger);
}
.notes {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr));
  gap: 1rem;
}
.note {
  border: 1px solid var(--ink-line);
  border-radius: var(--radius);
  padding: 1rem 1.1rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.note__subject {
  font-size: var(--fs-md);
  margin: 0;
}
.note__body {
  margin: 0;
  white-space: pre-line;
  overflow-wrap: anywhere;
  font-size: var(--fs-sm);
}
.note__meta {
  margin: auto 0 0;
  color: var(--paper-faint);
  font-size: var(--fs-xs);
}
.note__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
</style>
