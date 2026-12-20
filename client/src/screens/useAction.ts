import { useState } from 'react';

/** Une action envoyée au serveur : `pending` pendant l'attente, puis `error` si elle est refusée. */
export function useAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => string | null | Promise<string | null>) {
    setPending(true);
    setError(await action());
    setPending(false);
  }
  return { run, pending, error };
}
