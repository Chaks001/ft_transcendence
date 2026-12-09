// Petite mémoire du navigateur. Il peut la refuser (navigation privée, réglages) : le jeu s'en passe alors.

type Area = 'localStorage' | 'sessionStorage';

export function readStored(key: string, area: Area = 'localStorage'): string | null {
  try {
    return window[area].getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string, area: Area = 'localStorage') {
  try {
    window[area].setItem(key, value);
  } catch {
    // Rien à faire : la valeur durera le temps de la page.
  }
}
