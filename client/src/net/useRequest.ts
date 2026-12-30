import { useState } from 'react';
import type { Ack } from '@quiz/shared';
import { request } from './socket';

/**
 * Demandes d'un écran au serveur : `pending` pendant l'attente, puis `error` si la dernière a été refusée.
 * `setError` permet d'en refuser une sans l'envoyer.
 * `errorKey` change à chaque refus : donné comme `key` au message d'erreur, il le fait réapparaître (et réannoncer,
 * avec son son) même quand c'est la même erreur que la fois d'avant.
 */
export function useRequest() {
  const [pending, setPending] = useState(false);
  const [error, setErrorState] = useState<{ text: string | null; key: number }>({ text: null, key: 0 });
  const setError = (text: string | null) => setErrorState((old) => ({ text, key: old.key + 1 }));

  async function send(emit: (ack: Ack) => void) {
    setPending(true);
    // L'ancienne erreur s'efface pendant l'attente de la réponse.
    setError(null);
    setError(await request(emit));
    setPending(false);
  }
  return { send, pending, error: error.text, errorKey: error.key, setError };
}
