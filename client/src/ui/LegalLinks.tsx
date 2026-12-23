import { LEGAL_PAGES, type LegalPath } from '../legal';

/** Lien vers une page légale. `newTab` : dans un salon ou un formulaire, pour ne rien quitter ni perdre. */
export function LegalLink({ to, newTab = false }: { to: LegalPath; newTab?: boolean }) {
  const { title, english } = LEGAL_PAGES[to];
  return (
    <a
      href={to}
      title={english}
      target={newTab ? '_blank' : undefined}
      className="text-gold-300 underline hover:text-parchment focus:outline-none focus-visible:ring-4 focus-visible:ring-gold-300"
    >
      {title}
    </a>
  );
}

/** Pied de page du site. `mt-auto` le pousse en bas quand la page est courte. */
export default function LegalLinks({ newTab }: { newTab?: boolean }) {
  return (
    <footer className="mt-auto flex flex-wrap justify-center gap-x-6 gap-y-2 pt-4 text-sm">
      <LegalLink to="/privacy" newTab={newTab} />
      <LegalLink to="/terms" newTab={newTab} />
    </footer>
  );
}
