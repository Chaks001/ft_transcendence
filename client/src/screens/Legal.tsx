import { useEffect, type ReactNode } from 'react';
import { LEGAL_PAGES, type LegalPath } from '../legal';
import LegalLinks, { LegalLink } from '../ui/LegalLinks';

/** À changer à chaque modification du texte. */
const UPDATED = '30 décembre 2026';

const CONTACTS = ['vpoelman@student.42belgium.be', 'paboute@student.42belgium.be', 'jdellopo@student.42belgium.be'];

/** Politique de confidentialité ou conditions d'utilisation : du texte seul, sans connexion au serveur du jeu. */
export default function Legal({ path }: { path: LegalPath }) {
  const { title, english } = LEGAL_PAGES[path];
  useEffect(() => {
    document.title = `${title} · Le Donjon du Savoir`;
  }, [title]);

  return (
    <main className="dungeon-bg flex min-h-screen flex-col items-center gap-6 px-4 py-6 text-parchment sm:px-8">
      <article className="panel flex w-full max-w-3xl flex-col gap-6 p-6 leading-relaxed">
        <header className="flex flex-col gap-3">
          <a href="/" className="self-start text-gold-300 underline hover:text-parchment focus:outline-none focus-visible:ring-4 focus-visible:ring-gold-300">
            Retour au jeu
          </a>
          <h1 className="title-gothic text-4xl sm:text-5xl">{title}</h1>
          <p className="text-parchment/70">
            <span lang="en">{english}</span> · Mise à jour : {UPDATED}
          </p>
        </header>
        {path === '/privacy' ? <Privacy /> : <Terms />}
      </article>
      <LegalLinks />
    </main>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xl font-semibold text-gold-400">{title}</h2>
      {children}
    </section>
  );
}

function List({ children }: { children: ReactNode }) {
  return <ul className="flex list-disc flex-col gap-1 pl-6">{children}</ul>;
}

function Contacts() {
  return (
    <List>
      {CONTACTS.map((email) => (
        <li key={email}>
          <a href={`mailto:${email}`} className="break-all text-gold-300 underline hover:text-parchment">
            {email}
          </a>
        </li>
      ))}
    </List>
  );
}

function Privacy() {
  return (
    <>
      <p>
        Cette page explique quelles données le site garde sur vous, pourquoi, combien de temps, et comment les faire supprimer. Nous ne
        vendons aucune donnée, et le site n’a ni publicité ni outil de suivi.
      </p>

      <Section title="1. Qui sommes-nous ?">
        <p>
          Le Donjon du Savoir est un projet d’étudiants de l’école 19 (réseau 42), en Belgique. Nous sommes trois à nous occuper du site et
          de vos données. Pour toute question :
        </p>
        <Contacts />
      </Section>

      <Section title="2. Les données que nous gardons">
        <List>
          <li>
            <strong>Sans compte :</strong> votre pseudo et les résultats de la partie, seulement si vous jouez avec une personne qui a un
            compte. Ils apparaissent dans son historique.
          </li>
          <li>
            <strong>Votre compte :</strong> email, pseudo, avatar et date de création. Votre mot de passe n’est jamais gardé en clair : nous
            n’en gardons qu’une empreinte, qui ne permet pas de le relire.
          </li>
          <li>
            <strong>Connexion avec 42 :</strong> l’intranet 42 nous envoie votre profil. Nous en gardons l’identifiant, l’email et le login,
            qui devient votre pseudo. Nous ne voyons jamais votre mot de passe 42.
          </li>
          <li>
            <strong>Vos parties :</strong> date, durée, mode, difficulté, joueurs, héros, résultat, bonnes réponses, points d’expérience et
            succès.
          </li>
          <li>
            <strong>Vos échanges :</strong> amis, demandes d’ami, joueurs bloqués, messages privés et invitations, avec l’heure d’envoi et de
            lecture.
          </li>
          <li>
            <strong>Journal technique :</strong> adresse IP, navigateur, page demandée et heure de la visite.
          </li>
        </List>
      </Section>

      <Section title="3. Pourquoi nous les gardons">
        <List>
          <li>Faire fonctionner le service que vous demandez : votre compte, vos parties, votre historique, le classement, les amis et le chat.</li>
          <li>Protéger le site et comprendre les pannes : c’est le rôle du journal technique, et c’est notre intérêt légitime.</li>
        </List>
      </Section>

      <Section title="4. Qui peut les voir">
        <List>
          <li>
            <strong>Tout le monde, même sans compte :</strong> votre pseudo, votre avatar, la date de création de votre compte, vos
            statistiques, vos succès et vos dernières parties, si vous avez un compte.
          </li>
          <li>
            <strong>Vos amis seulement :</strong> si vous êtes en ligne en ce moment.
          </li>
          <li>
            <strong>Vous et votre ami :</strong> vos messages privés. Ils ne sont pas chiffrés dans notre base de données : notre équipe
            pourrait techniquement les lire. N’y écrivez rien de confidentiel.
          </li>
          <li>
            <strong>Notre équipe seulement :</strong> votre email et le journal technique. Les autres joueurs ne voient jamais votre email.
          </li>
        </List>
        <p>
          Nous n’envoyons vos données à aucune entreprise. Si vous choisissez la connexion avec 42, votre navigateur passe par le site de
          l’intranet 42, qui a ses propres règles.
        </p>
      </Section>

      <Section title="5. Cookies et mémoire du navigateur">
        <List>
          <li>
            <strong>Cookie « session » :</strong> il garde votre connexion ouverte, 30 jours au plus.
          </li>
          <li>
            <strong>Cookie « ft42_state » :</strong> il sécurise la connexion avec 42, et disparaît juste après.
          </li>
          <li>
            <strong>Mémoire du navigateur :</strong> votre dernier pseudo, vos réglages du son et de la musique, et un code qui permet de
            reprendre une partie après une coupure.
          </li>
        </List>
        <p>Tout cela sert uniquement à faire marcher le site. C’est pourquoi nous n’affichons pas de demande d’accord pour les cookies.</p>
      </Section>

      <Section title="6. Combien de temps">
        <List>
          <li>Votre compte, vos amis et vos messages : tant que votre compte existe.</li>
          <li>
            Vos parties : après la suppression de votre compte, elles restent dans l’historique des autres joueurs avec le pseudo utilisé,
            mais sans lien avec vous. Vous pouvez aussi nous demander d’effacer ce pseudo.
          </li>
          <li>Le journal technique : jusqu’à la prochaine réinstallation du site.</li>
        </List>
      </Section>

      <Section title="7. Vos droits">
        <p>
          Vous pouvez changer votre pseudo et votre avatar dans votre profil. Vous pouvez aussi nous demander une copie de vos données, leur
          correction ou leur suppression, ou vous opposer à leur utilisation.
        </p>
        <p>
          <strong>Pour supprimer votre compte,</strong> écrivez-nous depuis l’adresse email de ce compte. Nous répondons en un mois au plus.
        </p>
        <Contacts />
        <p>
          Si notre réponse ne vous convient pas, vous pouvez vous adresser à l’Autorité de protection des données, en Belgique.
        </p>
      </Section>

      <Section title="8. Changements">
        <p>Si nous gardons de nouvelles données, nous mettons cette page à jour et nous changeons la date en haut.</p>
      </Section>
    </>
  );
}

function Terms() {
  return (
    <>
      <p>Ces règles s’appliquent à toute personne qui utilise le site, avec ou sans compte. En jouant ou en créant un compte, vous les acceptez.</p>

      <Section title="1. Le service">
        <p>
          Le Donjon du Savoir est un quiz multijoueur gratuit, créé par des étudiants de l’école 19 (réseau 42) dans le cadre de leur
          formation. Il n’y a rien à acheter et rien à gagner, à part des points d’expérience.
        </p>
      </Section>

      <Section title="2. Votre compte">
        <List>
          <li>Le compte est facultatif : vous pouvez jouer avec un simple pseudo.</li>
          <li>Donnez une adresse email qui est bien à vous, et gardez votre mot de passe secret.</li>
          <li>Ne vous faites pas passer pour quelqu’un d’autre.</li>
          <li>Si vous avez moins de 13 ans, demandez l’accord d’un parent avant de créer un compte.</li>
        </List>
      </Section>

      <Section title="3. Le respect des autres">
        <p>Dans les pseudos, les avatars et le chat, il est interdit :</p>
        <List>
          <li>d’insulter, de menacer ou de harceler ;</li>
          <li>de publier un contenu raciste, sexiste, homophobe, violent, sexuel ou illégal ;</li>
          <li>de partager les informations personnelles d’une autre personne ;</li>
          <li>d’envoyer de la publicité ou des messages en masse.</li>
        </List>
        <p>Si une personne vous dérange, vous pouvez la bloquer depuis son profil, et nous prévenir.</p>
      </Section>

      <Section title="4. Le jeu">
        <List>
          <li>Ne trichez pas : pas de robot qui répond à votre place, pas de faille exploitée pour gagner.</li>
          <li>N’essayez pas de bloquer le site ni d’accéder aux données des autres. Si vous trouvez une faille, écrivez-nous.</li>
        </List>
      </Section>

      <Section title="5. Vos images et vos messages">
        <p>
          Ils restent à vous. Vous nous autorisez seulement à les garder et à les afficher sur le site. N’envoyez que des images que vous avez
          le droit d’utiliser.
        </p>
      </Section>

      <Section title="6. Si les règles ne sont pas respectées">
        <p>
          Nous pouvons supprimer un contenu ou un compte. Si vous pensez que c’est une erreur, écrivez-nous : nous regarderons à nouveau.
        </p>
      </Section>

      <Section title="7. Ce que nous ne pouvons pas promettre">
        <List>
          <li>Le site est un projet d’école : il peut avoir des bugs, être coupé ou s’arrêter, et des scores peuvent être perdus.</li>
          <li>Nous vérifions les questions, mais une réponse peut être fausse ou ne plus être à jour. Signalez-la-nous !</li>
        </List>
      </Section>

      <Section title="8. Vos données">
        <p>
          Tout est expliqué dans la page <LegalLink to="/privacy" />.
        </p>
      </Section>

      <Section title="9. Changements et contact">
        <p>
          Ces règles peuvent changer : la date en haut indique la dernière version. Le droit belge s’applique. Pour toute question :
        </p>
        <Contacts />
      </Section>
    </>
  );
}
