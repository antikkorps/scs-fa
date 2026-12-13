<script setup lang="ts">
const { user, isReadOnlyAdmin, logout } = useAuth()

// Grouped by job, so the rail stays scannable as the back-office grows. The
// dashboard stands alone at the top; every other screen belongs to one group.
const home = { to: "/admin", label: "Tableau de bord", icon: "▤", exact: true }

const groups = [
  {
    label: "Ventes",
    items: [
      { to: "/admin/orders", label: "Commandes", icon: "▦" },
      { to: "/admin/payments/virements", label: "Virements", icon: "▤" },
      { to: "/admin/legal-docs", label: "Documents", icon: "▣" },
      { to: "/admin/clients", label: "Clients", icon: "◉" },
      { to: "/admin/organisations", label: "Comptes pro", icon: "◫" },
      { to: "/admin/devis", label: "Devis", icon: "✉" },
      { to: "/admin/messages", label: "Messages", icon: "✎" },
      { to: "/admin/livraison", label: "Frais de port", icon: "⇶" },
      { to: "/admin/reglages", label: "Réglages", icon: "⚙" },
      { to: "/admin/identite", label: "Identité de la boutique", icon: "◈" },
      { to: "/admin/administrateurs", label: "Administrateurs", icon: "⚿" },
    ],
  },
  {
    label: "Catalogue",
    items: [
      { to: "/admin/produits", label: "Produits", icon: "▧" },
      { to: "/admin/imports", label: "Import catalogues", icon: "⇪" },
      { to: "/admin/fournisseurs", label: "Fournisseurs", icon: "◧" },
      { to: "/admin/armes-anciennes", label: "Armes historiques", icon: "⚑" },
      { to: "/admin/tags", label: "Tags", icon: "⌗" },
      { to: "/admin/menu", label: "Menu de la boutique", icon: "☰" },
    ],
  },
  {
    label: "Gun Art",
    items: [
      { to: "/admin/gun-art/oeuvres", label: "Œuvres", icon: "◈" },
      { to: "/admin/gun-art/series", label: "Séries", icon: "❋" },
      { to: "/admin/gun-art/themes", label: "Thèmes", icon: "◇" },
      { to: "/admin/gun-art/artistes", label: "Artistes", icon: "✦" },
      { to: "/admin/gun-art/simulateur-prix", label: "Simulateur de prix", icon: "≋" },
    ],
  },
  {
    label: "Finance",
    items: [
      { to: "/admin/reversements", label: "Reversements", icon: "⇄" },
      { to: "/admin/beneficiaires", label: "Bénéficiaires", icon: "☗" },
      { to: "/admin/metrics", label: "Métriques", icon: "▥" },
    ],
  },
  {
    label: "Contenu",
    items: [
      { to: "/admin/blog", label: "Journal", icon: "✎" },
      { to: "/admin/newsletter", label: "Newsletter", icon: "◎" },
      { to: "/admin/notes", label: "Notes", icon: "✐" },
    ],
  },
]

const isActive = (item: { to: string; exact?: boolean }) =>
  item.exact ? route.path === item.to : route.path.startsWith(item.to)

const mobileOpen = ref(false)
const route = useRoute()
watch(
  () => route.fullPath,
  () => {
    mobileOpen.value = false
  },
)

async function signOut() {
  logout()
  await navigateTo("/admin/login")
}
</script>

<template>
  <div class="admin" :class="{ 'admin--open': mobileOpen }">
    <aside class="sidebar">
      <div class="brand">
        <AppLogo />
        <span class="brand__sub">Administration</span>
      </div>
      <nav class="nav" aria-label="Administration">
        <NuxtLink :to="home.to" class="nav__link" :class="{ 'nav__link--active': isActive(home) }">
          <span class="nav__icon" aria-hidden="true">{{ home.icon }}</span>
          {{ home.label }}
        </NuxtLink>
        <section v-for="group in groups" :key="group.label" class="nav__group" :aria-labelledby="`nav-${group.label}`">
          <h2 :id="`nav-${group.label}`" class="nav__heading">{{ group.label }}</h2>
          <NuxtLink
            v-for="item in group.items"
            :key="item.to"
            :to="item.to"
            class="nav__link"
            :class="{ 'nav__link--active': isActive(item) }"
          >
            <span class="nav__icon" aria-hidden="true">{{ item.icon }}</span>
            {{ item.label }}
          </NuxtLink>
        </section>
      </nav>
    </aside>

    <div class="main">
      <header class="topbar">
        <button class="burger" type="button" aria-label="Menu" @click="mobileOpen = !mobileOpen">☰</button>
        <div class="spacer" />
        <div class="account">
          <span class="account__name">{{ user?.firstName }} {{ user?.lastName }}</span>
          <NuxtLink to="/" class="account__site">Retour au site</NuxtLink>
          <button class="account__out" type="button" @click="signOut">Déconnexion</button>
        </div>
      </header>

      <!-- Request Franck 2026-12-13: the API refuses every change from this account; say so up front. -->
      <p v-if="isReadOnlyAdmin" class="readonly" role="status">
        <strong>Lecture seule</strong> — vous pouvez tout consulter ; aucune modification ne sera enregistrée.
      </p>

      <div class="content">
        <slot />
      </div>
    </div>
  </div>
</template>

<style scoped>
.admin {
  min-height: 100vh;
  display: grid;
  grid-template-columns: 1fr;
}
.sidebar {
  position: fixed;
  inset: 0 auto 0 0;
  width: 240px;
  transform: translateX(-100%);
  transition: transform 0.3s var(--ease);
  background: var(--ink-soft);
  border-right: 1px solid var(--ink-line);
  padding: 1.5rem 1rem;
  z-index: 40;
  /* The rail always spans the full height and scrolls on its own when the
     entries outgrow a short screen — on mobile the last ones were unreachable. */
  overflow-y: auto;
  overscroll-behavior: contain;
}
.admin--open .sidebar {
  transform: translateX(0);
}
.brand {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.6rem;
  --logo-height: 1.9rem;
  padding: 0 0.6rem 1.4rem;
  border-bottom: 1px solid var(--ink-line);
  margin-bottom: 1.2rem;
}
.brand__sub {
  font-size: var(--fs-xs);
  letter-spacing: var(--ls-eyebrow);
  text-transform: uppercase;
  color: var(--paper-faint);
}
.nav {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}
.nav__group {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  margin-top: 1rem;
}
.nav__heading {
  margin: 0 0 0.25rem;
  font-family: var(--font-body);
  padding: 0 0.8rem;
  font-size: var(--fs-xs);
  font-weight: var(--fw-semibold);
  letter-spacing: var(--ls-eyebrow);
  text-transform: uppercase;
  color: var(--paper-faint);
}
.nav__link {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.5rem 0.8rem;
  border-radius: var(--radius);
  color: var(--paper-dim);
  /* A dense tool sidebar, not running text: --fs-sm keeps every entry on one
     line at the fixed rail width ("Armes historiques" wrapped at --fs-base)
     while staying on the 14px floor. */
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  transition:
    background 0.2s var(--ease),
    color 0.2s var(--ease);
}
.nav__link:hover {
  background: rgba(255, 255, 255, 0.03);
  color: var(--paper);
}
.nav__link--active {
  background: rgba(200, 163, 91, 0.12);
  color: var(--brass);
}
.nav__icon {
  font-size: var(--fs-base);
  width: 1.1rem;
  text-align: center;
}
.main {
  min-width: 0;
}
.topbar {
  position: sticky;
  top: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.85rem var(--gutter);
  background: rgba(14, 14, 16, 0.85);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--ink-line);
}
.burger {
  background: transparent;
  border: 1px solid var(--ink-line);
  color: var(--paper);
  border-radius: var(--radius);
  width: 2.3rem;
  height: 2.3rem;
  font-size: var(--fs-md);
  cursor: pointer;
}
.spacer {
  flex: 1;
}
.account {
  display: flex;
  align-items: center;
  gap: 0.9rem;
}
.account__name {
  font-size: var(--fs-sm);
  color: var(--paper-dim);
}
.account__site,
.account__out {
  background: transparent;
  border: 1px solid var(--ink-line);
  color: var(--paper-dim);
  padding: 0.45rem 0.9rem;
  border-radius: var(--radius);
  font-size: var(--fs-sm);
  cursor: pointer;
  transition:
    color 0.2s,
    border-color 0.2s;
}
.account__site {
  text-decoration: none;
}
/* A phone keeps the two buttons; the name gives way. */
@media (max-width: 560px) {
  .account__name {
    display: none;
  }
}
.account__site:hover,
.account__out:hover {
  color: var(--brass);
  border-color: var(--brass);
}
.readonly {
  margin: 0;
  padding: 0.6rem var(--gutter);
  border-bottom: 1px solid var(--brass-deep);
  background: var(--ink-soft);
  color: var(--brass);
  font-size: 0.92rem;
}
.content {
  padding: clamp(1.4rem, 4vw, 2.4rem) var(--gutter) 4rem;
  max-width: 1180px;
}

/* Mobile scrim */
.admin--open::after {
  content: "";
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  z-index: 35;
}

@media (min-width: 900px) {
  .admin {
    grid-template-columns: 240px 1fr;
  }
  .sidebar {
    position: sticky;
    top: 0;
    height: 100vh;
    height: 100dvh;
    transform: none;
  }
  .burger {
    display: none;
  }
  .admin--open::after {
    display: none;
  }
}
</style>
