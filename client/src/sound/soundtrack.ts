// Quelle musique pour quel moment : accueil et salon, une par région, boss, victoire, silence après une défaite.

import type { BiomeId } from '@quiz/shared';
import { getState, hasWon, subscribe, type ClientState } from '../net/store';
import { setMusic, type Track } from './music';

/** Musique de chaque région, entre les boss, puis contre ses boss. */
const REGION_TRACK: Record<BiomeId, Track> = { forest: 'forest', desert: 'desert', castle: 'corridor' };
const BOSS_TRACK: Record<BiomeId, Track> = { forest: 'bossForest', desert: 'bossDesert', castle: 'boss' };

function chooseTrack(s: ClientState): Track | null {
  // Onglet écarté (« Partie ouverte ailleurs ») : silence, sinon deux onglets jouaient leur musique en même temps.
  if (s.kicked) return null;
  if (s.lobby && s.result) return hasWon(s.result, s.playerId) ? 'victory' : null;
  if (!s.lobby || s.lobby.status !== 'playing' || !s.game) return 'menu';
  // Le groupe du joueur est toujours le premier.
  const team = s.game.teams[0];
  if (team.phase === 'won') return 'victory';
  if (team.phase === 'lost') return null;
  const rank = team.monster?.rank;
  const biome = team.path[team.step].biome;
  return rank === 'boss' || rank === 'final' ? BOSS_TRACK[biome] : REGION_TRACK[biome];
}

/** Suit l'état du jeu et change de musique au bon moment. */
export function startSoundtrack() {
  const follow = () => setMusic(chooseTrack(getState()));
  subscribe(follow);
  follow();
}
