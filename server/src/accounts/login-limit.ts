// Limite des essais de connexion ratés, gardée en mémoire : contre la force brute (deviner un mot de passe)
// et contre l'engorgement du serveur (chaque essai coûte un hachage scrypt d'environ 200 ms).

import { FailureLimit } from '../failure-limit';

/** Fenêtre de temps et nombre d'échecs permis dans cette fenêtre. */
export const LOGIN_WINDOW_MS = 60_000;
export const MAX_FAILURES_PER_EMAIL = 5;
export const MAX_FAILURES_PER_IP = 20;

export class LoginLimit {
  private readonly byEmail: FailureLimit;
  private readonly byIp: FailureLimit;

  constructor(now: () => number = Date.now) {
    this.byEmail = new FailureLimit(MAX_FAILURES_PER_EMAIL, LOGIN_WINDOW_MS, now);
    this.byIp = new FailureLimit(MAX_FAILURES_PER_IP, LOGIN_WINDOW_MS, now);
  }

  /** Vrai si cet email ou cette adresse a déjà trop d'échecs récents : on refuse sans même vérifier. */
  blocked(email: string, ip: string): boolean {
    return this.byEmail.blocked(email) || this.byIp.blocked(ip);
  }

  failed(email: string, ip: string) {
    this.byEmail.failed(email);
    this.byIp.failed(ip);
  }

  /** Connexion réussie : les échecs de cet email sont oubliés (ceux de l'adresse restent). */
  succeeded(email: string) {
    this.byEmail.forget(email);
  }
}
