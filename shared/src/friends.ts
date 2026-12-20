// Amis et profils publics : réponses de l'API /api/friends et /api/players.

import type { HeroId } from './rules';
import type { AchievementView, MatchSummary, PlayerStats } from './stats';

/** Ce que tout le monde peut voir d'un compte (jamais son email). */
export interface PublicUser {
  id: number;
  username: string;
  /** Adresse de l'image envoyée, ou null : on dessine le héros `avatarHero`. */
  avatarUrl: string | null;
  avatarHero: HeroId;
}

/** Un ami, et s'il est connecté en ce moment (au moins un onglet ouvert sur le jeu). */
export interface Friend extends PublicUser {
  online: boolean;
  /** Messages de cet ami pas encore lus. */
  unread: number;
}

/** Amis et demandes en attente du compte connecté. */
export interface FriendsList {
  friends: Friend[];
  /** Demandes reçues : à accepter ou refuser. */
  received: PublicUser[];
  /** Demandes envoyées, pas encore acceptées. */
  sent: PublicUser[];
  /** Joueurs bloqués par le compte (ils ne peuvent plus lui écrire ni lui demander d'être ami). */
  blocked: PublicUser[];
}

/** Réponse de l'API des amis : la liste à jour, ou le message d'un refus (code HTTP 200, comme les comptes). */
export type FriendsReply = { ok: true; friends: FriendsList } | { ok: false; error: string };

/** Lien entre le visiteur et le joueur dont il regarde le profil. « blocked » : le visiteur l'a bloqué. */
export type Relation = 'self' | 'friend' | 'sent' | 'received' | 'blocked' | 'none';

/** Profil public d'un joueur. */
export interface PlayerProfile {
  user: PublicUser;
  /** Date de création du compte (ISO). */
  memberSince: string;
  online: boolean;
  /** null : le visiteur n'est pas connecté (un invité ne peut pas ajouter d'amis). */
  relation: Relation | null;
  stats: PlayerStats;
  achievements: AchievementView[];
  history: MatchSummary[];
}

export type PlayerReply = { ok: true; profile: PlayerProfile } | { ok: false; error: string };
