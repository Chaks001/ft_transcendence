// Qui est en ligne : les connexions Socket.IO ouvertes par chaque compte, gardées en mémoire (pas en base).
// Un compte est en ligne tant qu'il a au moins une connexion (plusieurs onglets, plusieurs appareils).

import { Injectable } from '@nestjs/common';
import type { ServerToClientEvents } from '@quiz/shared';
import type { GameSocket } from '../lobby/lobby';

@Injectable()
export class PresenceService {
  /** Connexions de chaque compte. */
  private readonly socketsOf = new Map<number, Set<GameSocket>>();
  /** Compte de chaque connexion, pour la retrouver à la déconnexion. */
  private readonly userOf = new Map<GameSocket, number>();

  /** Ajoute une connexion. Vrai si le compte vient de passer en ligne (c'était sa première). */
  add(userId: number, socket: GameSocket): boolean {
    this.userOf.set(socket, userId);
    const sockets = this.socketsOf.get(userId);
    if (sockets) {
      sockets.add(socket);
      return false;
    }
    this.socketsOf.set(userId, new Set([socket]));
    return true;
  }

  /** Retire une connexion. Renvoie le compte s'il vient de passer hors ligne (c'était sa dernière), sinon null. */
  remove(socket: GameSocket): number | null {
    const userId = this.userOf.get(socket);
    if (userId === undefined) return null;
    this.userOf.delete(socket);
    const sockets = this.socketsOf.get(userId)!;
    sockets.delete(socket);
    if (sockets.size > 0) return null;
    this.socketsOf.delete(userId);
    return userId;
  }

  isOnline(userId: number): boolean {
    return this.socketsOf.has(userId);
  }

  /** Compte d'une connexion (null : un invité, ou un compte pas encore reconnu). */
  userOfSocket(socket: GameSocket): number | null {
    return this.userOf.get(socket) ?? null;
  }

  /** Envoie un événement à toutes les connexions de ces comptes (ceux hors ligne n'en ont pas). */
  send<E extends keyof ServerToClientEvents>(userIds: Iterable<number>, event: E, ...args: Parameters<ServerToClientEvents[E]>) {
    for (const userId of userIds) {
      for (const socket of this.socketsOf.get(userId) ?? []) socket.emit(event, ...args);
    }
  }

  /** Prévient ces comptes que leur liste d'amis a changé : ils la rechargent. */
  notify(userIds: Iterable<number>) {
    this.send(userIds, 'friends:changed');
  }
}
