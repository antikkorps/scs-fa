import {
  ADMIN_INVITATION_TTL_HOURS,
  AdminAlreadyActiveError,
  AdminRoleMismatchError,
  inviteAdmin,
  NotAnAdminError,
} from "./admin-invite.js"

// Decision 2026-11-04 — `pnpm auth:admin-invite <email> <prénom> <nom>` (on the
// server: `just admin-invite …`): creates an admin without a password and sends
// them a single-use link to choose one. The link is printed too, to pass on
// another way (Signal, by phone) if the e-mail does not arrive. Running it again
// for the same admin sends a new link; the previous one stops working.
// `--lecture-seule` first (request Franck 2026-12-13): an admin who reads the
// back-office and changes nothing (`just admin-invite-readonly …`).
const READ_ONLY_FLAG = "--lecture-seule"
const args = process.argv.slice(2)
const readOnly = args[0] === READ_ONLY_FLAG
const [email, firstname, ...lastnameWords] = readOnly ? args.slice(1) : args
const lastname = lastnameWords.join(" ")
if (!email || !firstname || !lastname) {
  console.error(`Usage: pnpm auth:admin-invite [${READ_ONLY_FLAG}] <email> <prénom> <nom>`)
  process.exit(1)
}
const kind = readOnly ? "Administrateur en lecture seule" : "Administrateur"

try {
  const invitation = await inviteAdmin({ email, firstname, lastname, role: readOnly ? "admin_readonly" : "admin" })
  console.info(
    invitation.created
      ? `✅ ${kind} créé : ${invitation.email}`
      : `✅ Nouvelle invitation pour ${invitation.email} : le lien précédent ne fonctionne plus`,
  )
  console.info(
    invitation.emailSent
      ? "   L'invitation est partie par e-mail."
      : "⚠️  L'e-mail n'a pas pu partir : transmettez le lien ci-dessous par un autre moyen.",
  )
  console.info(`   Lien (usage unique, valable ${ADMIN_INVITATION_TTL_HOURS} h) :\n   ${invitation.link}`)
  process.exit(0)
} catch (error) {
  if (error instanceof NotAnAdminError) {
    console.error(
      `❌ ${email.trim().toLowerCase()} n'est pas un compte administrateur : une invitation ne change jamais un rôle.`,
    )
  } else if (error instanceof AdminRoleMismatchError) {
    console.error(
      `❌ ${email.trim().toLowerCase()} est administrateur avec un autre rôle : changez-le depuis l'écran Administrateurs du back-office.`,
    )
  } else if (error instanceof AdminAlreadyActiveError) {
    console.error(
      `❌ ${email.trim().toLowerCase()} est déjà actif. S'il a perdu son téléphone : réinitialisez d'abord son application (back-office ou \`pnpm auth:totp-reset\`), puis réinvitez-le.`,
    )
  } else {
    console.error("❌ Invitation impossible :", error instanceof Error ? error.message : error)
  }
  process.exit(1)
}
