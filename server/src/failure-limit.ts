// Compteur d'échecs récents par clé (email, adresse IP…), gardé en mémoire : au-delà de `max` échecs dans la
// fenêtre de temps, la clé est bloquée jusqu'à ce que les plus vieux échecs sortent de la fenêtre.

/** Au-delà, les entrées trop vieilles sont retirées (un attaquant qui change de clé à chaque essai). */
const SWEEP_SIZE = 10_000;

export class FailureLimit {
  private readonly failures = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  blocked(key: string): boolean {
    return this.recent(key).length >= this.max;
  }

  failed(key: string) {
    if (this.failures.size >= SWEEP_SIZE) for (const k of [...this.failures.keys()]) this.recent(k);
    this.failures.set(key, [...this.recent(key), this.now()]);
  }

  forget(key: string) {
    this.failures.delete(key);
  }

  private recent(key: string): number[] {
    const since = this.now() - this.windowMs;
    const times = (this.failures.get(key) ?? []).filter((t) => t > since);
    if (times.length) this.failures.set(key, times);
    else this.failures.delete(key);
    return times;
  }
}
