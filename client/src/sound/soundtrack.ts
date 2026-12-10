// Quelle musique pour quel moment : accueil et salon, couloir, boss, victoire, silence après une défaite.

import { getState, hasWon, subscribe, type ClientState } from '../net/store';
import { setMusic, type Track } from './music';

function chooseTrack(s: ClientState): Track | null {
  if (s.lobby && s.result) return hasWon(s.result, s.playerId) ? 'victory' : null;
  if (!s.lobby || s.lobby.status !== 'playing' || !s.game) return 'menu';
  // Le groupe du joueur est toujours le premier.
  const team = s.game.teams[0];
  if (team.phase === 'won') return 'victory';
  if (team.phase === 'lost') return null;
  const rank = team.monster?.rank;
  return rank === 'boss' || rank === 'final' ? 'boss' : 'corridor';
}

/** Suit l'état du jeu et change de musique au bon moment. */
export function startSoundtrack() {
  const follow = () => setMusic(chooseTrack(getState()));
  subscribe(follow);
  follow();
}
