// Limite des essais de connexion ratés, gardée en mémoire : contre la force brute (deviner un mot de passe)
// et contre l'engorgement du serveur (chaque essai coûte un hachage scrypt d'environ 200 ms).

/** Fenêtre de temps et nombre d'échecs permis dans cette fenêtre. */
export const LOGIN_WINDOW_MS = 60_000;
export const MAX_FAILURES_PER_EMAIL = 5;
export const MAX_FAILURES_PER_IP = 20;
/** Au-delà, les entrées trop vieilles sont retirées (un attaquant qui essaie beaucoup d'emails). */
const SWEEP_SIZE = 10_000;

export class LoginLimit {
  private readonly byEmail = new Map<string, number[]>();
  private readonly byIp = new Map<string, number[]>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Vrai si cet email ou cette adresse a déjà trop d'échecs récents : on refuse sans même vérifier. */
  blocked(email: string, ip: string): boolean {
    return this.recent(this.byEmail, email).length >= MAX_FAILURES_PER_EMAIL || this.recent(this.byIp, ip).length >= MAX_FAILURES_PER_IP;
  }

  failed(email: string, ip: string) {
    this.push(this.byEmail, email);
    this.push(this.byIp, ip);
  }

  /** Connexion réussie : les échecs de cet email sont oubliés (ceux de l'adresse restent). */
  succeeded(email: string) {
    this.byEmail.delete(email);
  }

  private recent(map: Map<string, number[]>, key: string): number[] {
    const since = this.now() - LOGIN_WINDOW_MS;
    const times = (map.get(key) ?? []).filter((t) => t > since);
    if (times.length) map.set(key, times);
    else map.delete(key);
    return times;
  }

  private push(map: Map<string, number[]>, key: string) {
    if (map.size >= SWEEP_SIZE) for (const k of [...map.keys()]) this.recent(map, k);
    map.set(key, [...this.recent(map, key), this.now()]);
  }
}
