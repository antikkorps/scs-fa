<script setup lang="ts">
import { EDITORIAL_PAGES, isEditorialPagePublishable } from "#shared/utils/editorialPages"
import { EMAIL_SERVICE_NAME } from "~/utils/emailService"

/**
 * Privacy policy (story 9.6). Written from what the code actually does
 * (personal-data inventory of 2026-09-24); what only the client knows — legal
 * identity, contact, retention periods not yet decided — is marked
 * <mark class="todo"> and must be supplied before go-live.
 *
 * ⚠️ Validation is tracked in shared/utils/editorialPages.ts: until the flag is
 * flipped there, the page shows a draft notice, is noindex and is not in the sitemap.
 */
const REVIEWED = EDITORIAL_PAGES.confidentialite.reviewed
// The seller's facts, entered by the admins (shop_identity): the page stays out
// of the index until it is validated AND every fact is supplied.
const identity = await loadShopIdentity()
const PUBLISHABLE = isEditorialPagePublishable("confidentialite", identity.value)
const UPDATED_ON = "14 novembre 2026"

usePageSeo({
  title: "Politique de confidentialité",
  description:
    "Quelles données SCS Firearms collecte, pourquoi, combien de temps elles sont conservées, avec qui elles sont partagées et comment exercer vos droits.",
  path: "/confidentialite",
  noindex: !PUBLISHABLE,
})
</script>

<template>
  <LegalPage
    crumb="Confidentialité"
    eyebrow="Informations légales"
    title="Politique de confidentialité"
    :updated-on="UPDATED_ON"
    draft-subject="Cette politique"
    :reviewed="REVIEWED"
  >
    <p>
      Cette page explique quelles données personnelles SCS Firearms traite lorsque vous visitez le site, créez un
      compte, passez commande ou vous abonnez à nos envois, pourquoi, pendant combien de temps, et comment exercer vos
      droits. Elle s'applique aux deux univers du site : l'armurerie et la galerie Gun Art.
    </p>

    <h2>Responsable du traitement</h2>
    <p>
      <LegalFact :value="identity.companyName" label="Raison sociale" />,
      <LegalFact :value="identity.legalForm" label="forme juridique" /> au capital de
      <LegalFact :value="identity.shareCapital" label="capital" />, immatriculée sous le numéro SIRET
      <LegalFact :value="identity.siret" label="SIRET" />, dont le siège est situé
      <LegalFact :value="identity.address" label="adresse postale" />. Pour toute question relative à vos données :
      <LegalFact :value="identity.privacyEmail" label="adresse e-mail dédiée" />.
    </p>

    <h2>Données traitées et finalités</h2>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">Pourquoi</th>
            <th scope="col">Quelles données</th>
            <th scope="col">Base légale</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Gérer votre compte client</td>
            <td>
              Nom, prénom, e-mail, téléphone, mot de passe (stocké haché, jamais en clair), adresses
            </td>
            <td>Exécution du contrat</td>
          </tr>
          <tr>
            <td>Traiter vos commandes, les expédier et les facturer</td>
            <td>
              Articles commandés, adresses de livraison et de facturation, montant, mode de paiement, numéro de suivi
              du colis ; pour un article réservé aux majeurs (couteaux…), la date à laquelle vous avez certifié avoir
              18 ans révolus
            </td>
            <td>Exécution du contrat ; obligations comptables</td>
          </tr>
          <tr>
            <td>Encaisser vos paiements</td>
            <td>
              Carte bancaire : saisie chez notre prestataire de paiement, nous ne conservons que la marque et les
              quatre derniers chiffres. Virement : l'IBAN émetteur et la référence, pour rapprocher le paiement
            </td>
            <td>Exécution du contrat</td>
          </tr>
          <tr>
            <td>Vérifier que vous pouvez légalement acquérir une arme soumise à autorisation ou à déclaration</td>
            <td>
              Pièces justificatives que vous déposez (pièce d'identité, permis de chasser, licence de tir,
              autorisation préfectorale, numéro SIA, certificat d'expertise), leur numéro et leurs dates de validité,
              le résultat de notre vérification
            </td>
            <td>Obligation légale (Code de la sécurité intérieure)</td>
          </tr>
          <tr>
            <td>Vous adresser nos nouveautés, si vous le demandez</td>
            <td>
              E-mail, thèmes choisis, preuve de votre consentement (date, adresse IP et navigateur au moment de
              l'inscription et de la confirmation)
            </td>
            <td>Consentement, retirable à tout moment</td>
          </tr>
          <tr>
            <td>Répondre à vos messages envoyés depuis la page Contact</td>
            <td>Nom, e-mail, téléphone (facultatif), sujet, référence de commande (facultative), message</td>
            <td>Intérêt légitime : répondre à votre demande</td>
          </tr>
          <tr>
            <td>Sécuriser le site et garder la trace des opérations sensibles</td>
            <td>
              Adresse IP, navigateur, actions effectuées (connexion, modification d'une commande, validation d'un
              document…)
            </td>
            <td>Intérêt légitime : sécurité du site et preuve des opérations</td>
          </tr>
          <tr>
            <td>Mesurer l'audience du site, si vous l'acceptez</td>
            <td>
              Pages vues, site de provenance, type d'appareil et de navigateur, pays et ville déduits de l'adresse IP
            </td>
            <td>Consentement, demandé par le bandeau et modifiable à tout moment</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p>
      Les pièces justificatives sont analysées par un antivirus dès leur dépôt, stockées chiffrées, et ne sont
      accessibles qu'aux personnes chargées de la vérification, par des liens valables quelques minutes.
    </p>

    <h2>Mesure d'audience</h2>
    <p>
      Avec votre accord seulement, nous mesurons la fréquentation du site avec
      <a href="https://umami.is" rel="noopener" target="_blank">Umami</a>, un outil libre que nous hébergeons nous-mêmes.
      Il ne dépose aucun cookie, ne vous suit pas d'un site à l'autre, et ses statistiques ne sont ni revendues ni
      croisées avec d'autres données. Tant que vous n'avez pas répondu au bandeau, ou si vous refusez, rien n'est
      mesuré. Vous pouvez changer d'avis à tout moment depuis le lien « Gestion des cookies » en bas de chaque page.
    </p>

    <h2>Cookies et stockage local</h2>
    <p>Le site n'utilise aucun cookie publicitaire. Il dépose uniquement :</p>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">Nom</th>
            <th scope="col">Rôle</th>
            <th scope="col">Durée</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><code>scs_token</code>, <code>scs_refresh</code></td>
            <td>Vous garder connecté ; inaccessibles aux scripts de la page</td>
            <td>7 jours</td>
          </tr>
          <tr>
            <td><code>scs_user</code></td>
            <td>Afficher votre prénom et votre espace une fois connecté</td>
            <td>7 jours</td>
          </tr>
          <tr>
            <td><code>scs_consent</code></td>
            <td>Retenir votre choix sur la mesure d'audience</td>
            <td>6 mois</td>
          </tr>
          <tr>
            <td><code>__cf_bm</code></td>
            <td>
              Distinguer les visiteurs des robots malveillants ; posé par Cloudflare, qui protège le site, seulement quand
              sa protection anti-robots est active
            </td>
            <td>30 minutes</td>
          </tr>
          <tr>
            <td>Cookies de notre prestataire de paiement</td>
            <td>Sécuriser le paiement par carte et prévenir la fraude, sur la page de paiement uniquement</td>
            <td>Fixée par le prestataire</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p>
      Ces cookies sont indispensables au fonctionnement du site et ne nécessitent pas votre consentement. Si vous
      refusez la mesure d'audience, le navigateur garde aussi l'indication <code>umami.disabled</code>, qui empêche
      toute mesure.
    </p>

    <h2>Destinataires et sous-traitants</h2>
    <p>
      Vos données sont traitées par l'équipe de SCS Firearms. Nous ne les vendons pas. Nous faisons appel aux
      prestataires suivants, qui n'agissent que sur nos instructions :
    </p>
    <ul>
      <li><strong>IONOS</strong> — hébergement du site et de la base de données (Allemagne) ;</li>
      <li>
        <strong>Cloudflare</strong> — acheminement et protection du site contre les attaques ; voit passer votre
        adresse IP ;
      </li>
      <li><strong>Scaleway</strong> — stockage des fichiers et des sauvegardes (France) ;</li>
      <li><strong>Stripe</strong> — paiement par carte bancaire ;</li>
      <li>
        <strong>Henrri</strong> (groupe Rivalis) — établissement et conservation de nos factures et avoirs : vos nom
        et adresse de facturation, le détail de la commande et son règlement ;
      </li>
      <li>
        <strong>{{ EMAIL_SERVICE_NAME }}</strong> — envoi des e-mails de service (confirmation de commande, réinitialisation du mot de
        passe, suivi de commande, facture disponible) et de la lettre d'information si vous y êtes abonné ; nous
        indique si un e-mail a bien été remis ou refusé par votre messagerie ;
      </li>
      <li><strong>La Poste (Colissimo) et Mondial Relay</strong> — livraison de vos colis : nom et adresse de livraison.</li>
      <!-- Story 12.16j: named only while the site links to the booking page. -->
      <li v-if="identity.bookingUrl">
        <strong>Cal.com</strong> — prise de rendez-vous en ligne, si vous l'utilisez pour être rappelé : nom, e-mail,
        numéro de téléphone et objet du rendez-vous.
      </li>
    </ul>
    <p>
      Certains de ces prestataires peuvent traiter des données hors de l'Union européenne. Ces transferts sont alors
      encadrés par les garanties prévues par le RGPD (décision d'adéquation ou clauses contractuelles types de la
      Commission européenne). <mark class="todo">[À vérifier pour chaque prestataire lors de la signature des
        contrats]</mark>
    </p>
    <p>
      Les autorités administratives et judiciaires peuvent obtenir communication des informations relatives aux
      ventes d'armes dans les cas prévus par la loi.
    </p>

    <h2>Durées de conservation</h2>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">Données</th>
            <th scope="col">Durée</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Compte client</td>
            <td>
              Tant que vous l'utilisez. Sans connexion ni commande pendant 3 ans, nous vous prévenons par e-mail, puis
              le compte est supprimé 30 jours plus tard si vous ne vous êtes pas reconnecté. Un compte dont l'adresse
              n'a jamais été confirmée (code envoyé à l'inscription) est supprimé au bout de 7 jours
            </td>
          </tr>
          <tr>
            <td>Pièces justificatives réglementaires</td>
            <td>
              Celles qui ont servi à une commande : 10 ans à compter de leur vérification pour cette commande, comme la
              commande elle-même. Les autres : jusqu'à la suppression de votre compte
            </td>
          </tr>
          <tr>
            <td>Commandes et factures</td>
            <td>10 ans, au titre des obligations comptables (article L123-22 du Code de commerce)</td>
          </tr>
          <tr>
            <td>Messages envoyés depuis la page Contact</td>
            <td>1 an après le traitement de votre demande (1 an après sa réception si elle n'a pas été traitée), puis suppression automatique ; supprimés aussi avec votre compte</td>
          </tr>
          <tr>
            <td>Demandes de devis (comptes professionnels)</td>
            <td>3 ans après leur dernière activité si elles n'aboutissent pas à une commande ; avec la commande sinon</td>
          </tr>
          <tr>
            <td>Journal des opérations sensibles</td>
            <td>
              Historique d'une commande (paiements, expéditions, factures, e-mails envoyés) : 10 ans à compter de la
              date de la commande, sans adresse IP ni navigateur. Connexions, opérations de sécurité et e-mails sans
              lien avec une commande : 1 an. Journaux techniques du serveur : 14 jours
            </td>
          </tr>
          <tr>
            <td>Abonnement à la lettre d'information</td>
            <td>
              Jusqu'à votre désinscription. Votre adresse est alors effacée. Pour pouvoir prouver que votre
              consentement a existé, nous gardons une preuve pseudonymisée pendant 5 ans après votre désinscription,
              puis nous l'effaçons : une empreinte de l'adresse (elle ne la contient plus, mais permet de la reconnaître
              si elle nous est de nouveau soumise), les dates de votre consentement et de votre désinscription, ainsi
              que l'adresse IP et le navigateur utilisés pour vous inscrire
            </td>
          </tr>
          <tr>
            <td>Inscription à la lettre non confirmée</td>
            <td>Le lien de confirmation expire au bout de 72 heures ; sans confirmation, rien ne vous est envoyé et votre adresse est effacée</td>
          </tr>
          <tr>
            <td>Statistiques de fréquentation</td>
            <td>25 mois, puis suppression automatique</td>
          </tr>
          <tr>
            <td>Sauvegardes</td>
            <td>Les 14 dernières sauvegardes quotidiennes, les plus anciennes étant supprimées au fur et à mesure</td>
          </tr>
        </tbody>
      </table>
    </div>

    <h2>Vos droits</h2>
    <p>
      Vous disposez d'un droit d'accès, de rectification, d'effacement, de limitation et d'opposition au traitement de
      vos données, d'un droit à leur portabilité, et du droit de définir des directives relatives à leur sort après
      votre décès. Vous pouvez retirer à tout moment un consentement donné, sans que cela remette en cause les
      traitements déjà effectués.
    </p>
    <ul>
      <li>Vos informations de profil et vos adresses se modifient directement depuis <NuxtLink to="/compte">votre compte</NuxtLink> ;</li>
      <li>la lettre d'information se quitte en un clic, depuis le lien présent dans chaque envoi ;</li>
      <li>
        « Télécharger mes données », dans <NuxtLink to="/compte">votre compte</NuxtLink>, vous remet une copie de
        tout ce qu'il contient, dans un fichier JSON réutilisable ;
      </li>
      <li>
        « Supprimer mon compte », au même endroit, l'efface immédiatement, une fois vos commandes en cours terminées ;
      </li>
      <li>
        pour tout le reste, écrivez-nous à
        <LegalFact :value="identity.privacyEmail" label="adresse e-mail dédiée" />. Nous répondons dans un délai d'un mois.
      </li>
    </ul>
    <p>
      Certaines données ne peuvent pas être effacées tant qu'une obligation légale impose de les conserver (factures,
      justificatifs d'une vente d'arme). Si vous estimez que vos droits ne sont pas respectés, vous pouvez adresser une
      réclamation à la <a href="https://www.cnil.fr/fr/plaintes" rel="noopener" target="_blank">CNIL</a>.
    </p>

    <h2>Sécurité</h2>
    <p>
      Le site est servi exclusivement en HTTPS. Les mots de passe sont stockés sous forme hachée, les sessions sont
      portées par des cookies inaccessibles aux scripts, les fichiers déposés sont chiffrés au repos, et l'accès aux
      données est réservé aux personnes qui en ont besoin.
    </p>
  </LegalPage>
</template>
