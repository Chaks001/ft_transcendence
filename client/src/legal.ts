// Pages légales : elles ont leur propre adresse, pour qu'on puisse les ouvrir et les partager sans passer par le jeu.

export type LegalPath = '/privacy' | '/terms';

/** Titre de chaque page, et son nom anglais (celui que tout le monde connaît). */
export const LEGAL_PAGES: Record<LegalPath, { title: string; english: string }> = {
  '/privacy': { title: 'Politique de confidentialité', english: 'Privacy Policy' },
  '/terms': { title: 'Conditions d’utilisation', english: 'Terms of Service' },
};

/** Page légale à cette adresse, ou null (le jeu). « /privacy/ » marche aussi. */
export function legalPathOf(pathname: string): LegalPath | null {
  const path = pathname.replace(/\/+$/, '');
  return path === '/privacy' || path === '/terms' ? path : null;
}
