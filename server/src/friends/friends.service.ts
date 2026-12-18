// Amis : demandes, acceptation, retrait, statut en ligne, et profil public des joueurs.

import { Injectable } from '@nestjs/common';
import { NAME_MAX_LENGTH, type FriendsList, type PlayerProfile, type PublicUser, type Relation } from '@quiz/shared';
import { field } from '../accounts/accounts.service';
import type { GameSocket } from '../lobby/lobby';
import { PrismaService } from '../prisma.service';
import { StatsService } from '../stats/stats.service';
import { PresenceService } from './presence.service';

/** Refus prévu, avec un message à montrer au joueur. */
export class FriendsError extends Error {}

/** Les colonnes d'un compte que tout le monde peut voir. */
const PUBLIC = { id: true, username: true, avatar: true } as const;

function toPublic(user: { id: number; username: string; avatar: string | null }): PublicUser {
  return { id: user.id, username: user.username, avatarUrl: user.avatar ? `/api/avatars/${user.avatar}` : null };
}

/** Ordre alphabétique français (« élodie » avant « Zoé »), sans tenir compte des majuscules. */
const byName = (a: PublicUser, b: PublicUser) => a.username.localeCompare(b.username, 'fr', { sensitivity: 'base' });

@Injectable()
export class FriendsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly presence: PresenceService,
    private readonly stats: StatsService,
  ) {}

  // ---------- Liste ----------

  /** Amis (en ligne d'abord) et demandes en attente, dans les deux sens. */
  async list(userId: number): Promise<FriendsList> {
    const rows = await this.prisma.friendship.findMany({
      where: { OR: [{ askerId: userId }, { askedId: userId }] },
      include: { asker: { select: PUBLIC }, asked: { select: PUBLIC } },
    });
    const list: FriendsList = { friends: [], received: [], sent: [] };
    for (const row of rows) {
      const mine = row.askerId === userId;
      const other = toPublic(mine ? row.asked : row.asker);
      if (row.accepted) list.friends.push({ ...other, online: this.presence.isOnline(other.id) });
      else (mine ? list.sent : list.received).push(other);
    }
    list.friends.sort((a, b) => Number(b.online) - Number(a.online) || byName(a, b));
    list.received.sort(byName);
    list.sent.sort(byName);
    return list;
  }

  // ---------- Actions (le contrôleur renvoie ensuite la liste à jour) ----------

  /** Demande d'ami par pseudo. Si l'autre nous avait déjà demandé, c'est accepté tout de suite. */
  async request(userId: number, body: unknown) {
    const username = field(body, 'username').trim().normalize('NFC');
    if (!username) throw new FriendsError('Entrez le pseudo d’un joueur.');
    const other = username.length > NAME_MAX_LENGTH ? null : await this.prisma.user.findUnique({ where: { usernameKey: username.toLowerCase() } });
    if (!other) throw new FriendsError(`Aucun joueur ne s’appelle « ${username} ».`);
    if (other.id === userId) throw new FriendsError('C’est votre propre pseudo !');

    const link = await this.linkBetween(userId, other.id);
    if (link?.accepted) throw new FriendsError(`${other.username} est déjà votre ami.`);
    if (link?.askerId === userId) throw new FriendsError(`Demande déjà envoyée à ${other.username}.`);
    if (link) {
      await this.accept(userId, other.id);
      return;
    }
    try {
      await this.prisma.friendship.create({ data: { askerId: userId, askedId: other.id } });
    } catch (e) {
      // Double clic : la même demande vient d'être enregistrée.
      if ((e as { code?: unknown } | null)?.code !== 'P2002') throw e;
    }
    this.presence.notify([userId, other.id], 'friends:changed');
  }

  /** Accepte une demande reçue. */
  async accept(userId: number, otherId: number) {
    const { count } = await this.prisma.friendship.updateMany({
      where: { askerId: otherId, askedId: userId, accepted: false },
      data: { accepted: true, acceptedAt: new Date() },
    });
    if (count === 0) throw new FriendsError('Cette demande n’existe plus.');
    this.presence.notify([userId, otherId], 'friends:changed');
  }

  /** Retire un ami, refuse une demande reçue ou annule une demande envoyée : le lien disparaît, dans les deux sens. */
  async remove(userId: number, otherId: number) {
    await this.prisma.friendship.deleteMany({
      where: { OR: [{ askerId: userId, askedId: otherId }, { askerId: otherId, askedId: userId }] },
    });
    this.presence.notify([userId, otherId], 'friends:changed');
  }

  // ---------- Statut en ligne (appelé par le gateway) ----------

  /** Une connexion d'un compte s'ouvre : s'il vient de passer en ligne, ses amis sont prévenus. */
  async connected(userId: number, socket: GameSocket) {
    if (this.presence.add(userId, socket)) await this.notifyFriendsOf(userId);
  }

  /** Une connexion se ferme : si c'était la dernière de son compte, ses amis sont prévenus. */
  async disconnected(socket: GameSocket) {
    const userId = this.presence.remove(socket);
    if (userId !== null) await this.notifyFriendsOf(userId);
  }

  private async notifyFriendsOf(userId: number) {
    const rows = await this.prisma.friendship.findMany({
      where: { accepted: true, OR: [{ askerId: userId }, { askedId: userId }] },
      select: { askerId: true, askedId: true },
    });
    this.presence.notify(rows.map((r) => (r.askerId === userId ? r.askedId : r.askerId)), 'friends:changed');
  }

  // ---------- Profil public ----------

  /** Profil d'un joueur vu par `viewerId` (null : un invité). null si le compte n'existe pas. */
  async profile(playerId: number, viewerId: number | null): Promise<PlayerProfile | null> {
    const user = await this.prisma.user.findUnique({ where: { id: playerId }, select: { ...PUBLIC, createdAt: true } });
    if (!user) return null;
    const [stats, relation] = await Promise.all([
      this.stats.statsOf(playerId),
      viewerId === null ? null : this.relation(viewerId, playerId),
    ]);
    if (!stats.ok) return null;
    return {
      user: toPublic(user),
      memberSince: user.createdAt.toISOString(),
      online: this.presence.isOnline(playerId),
      relation,
      stats: stats.stats,
      achievements: stats.achievements,
      history: stats.history,
    };
  }

  private async relation(viewerId: number, playerId: number): Promise<Relation> {
    if (viewerId === playerId) return 'self';
    const link = await this.linkBetween(viewerId, playerId);
    if (!link) return 'none';
    if (link.accepted) return 'friend';
    return link.askerId === viewerId ? 'sent' : 'received';
  }

  /** Le lien entre deux comptes, dans un sens ou dans l'autre (il n'y en a qu'un). */
  private linkBetween(a: number, b: number) {
    return this.prisma.friendship.findFirst({ where: { OR: [{ askerId: a, askedId: b }, { askerId: b, askedId: a }] } });
  }
}
