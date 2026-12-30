import { useState } from 'react';
import type { Ack } from '@quiz/shared';
import { request } from './socket';

/**
 * Demandes d'un écran au serveur : `pending` pendant l'attente, puis `error` si la dernière a été refusée.
 * `setError` permet d'en refuser une sans l'envoyer.
 */
export function useRequest() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(emit: (ack: Ack) => void) {
    setPending(true);
    // L'ancienne erreur s'efface : la même erreur deux fois de suite se voit (et s'entend) à nouveau.
    setError(null);
    setError(await request(emit));
    setPending(false);
  }
  return { send, pending, error, setError };
}
