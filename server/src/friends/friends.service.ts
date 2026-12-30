// Amis : demandes, acceptation, retrait, statut en ligne, et profil public des joueurs.

import { Injectable } from '@nestjs/common';
import { checkUsername, type FriendsList, type PlayerProfile, type PublicUser, type Relation } from '@quiz/shared';
import { field } from '../accounts/accounts.service';
import { avatarView } from '../accounts/avatars';
import type { GameSocket } from '../lobby/lobby';
import { PrismaService } from '../prisma.service';
import { StatsService } from '../stats/stats.service';
import { PresenceService } from './presence.service';

/** Refus prévu, avec un message à montrer au joueur. */
export class FriendsError extends Error {}

/** Les colonnes d'un compte que tout le monde peut voir. */
const PUBLIC = { id: true, username: true, avatar: true, avatarHero: true } as const;

function toPublic(user: { id: number; username: string; avatar: string | null; avatarHero: string | null }): PublicUser {
  return { id: user.id, username: user.username, ...avatarView(user) };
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

  /** Amis (en ligne d'abord, avec leurs messages non lus), demandes en attente et joueurs bloqués. */
  async list(userId: number): Promise<FriendsList> {
    const [rows, unread, blocks] = await Promise.all([
      this.prisma.friendship.findMany({
        where: { OR: [{ askerId: userId }, { askedId: userId }] },
        include: { asker: { select: PUBLIC }, asked: { select: PUBLIC } },
      }),
      // Une ligne par expéditeur : combien de ses messages n'ont pas été lus.
      this.prisma.message.groupBy({ by: ['senderId'], where: { receiverId: userId, readAt: null }, _count: { _all: true } }),
      this.prisma.block.findMany({ where: { blockerId: userId }, include: { blocked: { select: PUBLIC } } }),
    ]);
    const unreadOf = new Map(unread.map((u) => [u.senderId, u._count._all]));
    const list: FriendsList = { friends: [], received: [], sent: [], blocked: blocks.map((b) => toPublic(b.blocked)) };
    for (const row of rows) {
      const mine = row.askerId === userId;
      const other = toPublic(mine ? row.asked : row.asker);
      if (row.accepted) list.friends.push({ ...other, online: this.presence.isOnline(other.id), unread: unreadOf.get(other.id) ?? 0 });
      else (mine ? list.sent : list.received).push(other);
    }
    list.friends.sort((a, b) => Number(b.online) - Number(a.online) || byName(a, b));
    list.received.sort(byName);
    list.sent.sort(byName);
    list.blocked.sort(byName);
    return list;
  }

  /** Vrai si les deux comptes sont amis (une demande pas encore acceptée ne compte pas). */
  async areFriends(a: number, b: number): Promise<boolean> {
    const link = await this.linkBetween(a, b);
    return link?.accepted ?? false;
  }

  // ---------- Actions (le contrôleur renvoie ensuite la liste à jour) ----------

  /** Demande d'ami par pseudo. Si l'autre nous avait déjà demandé, c'est accepté tout de suite. */
  async request(userId: number, body: unknown) {
    const username = field(body, 'username').trim().normalize('NFC');
    if (!username) throw new FriendsError('Entrez le pseudo d’un joueur.');
    // Un texte qui ne peut pas être un pseudo n'est pas cherché : aucun compte ne le porte (et l'octet NUL ferait échouer la requête).
    const other = checkUsername(username) ? null : await this.prisma.user.findUnique({ where: { usernameKey: username.toLowerCase() } });
    if (!other) throw new FriendsError(`Aucun joueur ne s’appelle « ${username} ».`);
    if (other.id === userId) throw new FriendsError('C’est votre propre pseudo !');
    const block = await this.blockBetween(userId, other.id);
    if (block?.blockerId === userId) throw new FriendsError(`Vous avez bloqué ${other.username}. Débloquez-le d’abord.`);
    // On ne dit pas qu'il nous a bloqués : ce serait révéler un choix qui le regarde.
    if (block) throw new FriendsError(`Impossible d’envoyer une demande à ${other.username}.`);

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
    // Demandes croisées au même moment (il nous demandait pendant qu'on le demandait) : chacune a vu « aucun lien »,
    // et deux lignes existent. Les deux demandes faites ensemble valent une acceptation : on garde la ligne
    // de l'identifiant le plus petit, acceptée. La règle est la même des deux côtés, donc sans danger si les deux le font.
    if (await this.prisma.friendship.count({ where: { askerId: other.id, askedId: userId } })) {
      const [low, high] = userId < other.id ? [userId, other.id] : [other.id, userId];
      await this.prisma.$transaction([
        this.prisma.friendship.deleteMany({ where: { askerId: high, askedId: low } }),
        this.prisma.friendship.updateMany({ where: { askerId: low, askedId: high, accepted: false }, data: { accepted: true, acceptedAt: new Date() } }),
      ]);
    }
    this.presence.notify([userId, other.id]);
  }

  /** Accepte une demande reçue. */
  async accept(userId: number, otherId: number) {
    // Une demande passée pendant un blocage (au même moment) ne doit pas faire des amis de deux comptes bloqués.
    if (await this.blockBetween(userId, otherId)) {
      await this.remove(userId, otherId);
      throw new FriendsError('Cette demande n’existe plus.');
    }
    const { count } = await this.prisma.friendship.updateMany({
      where: { askerId: otherId, askedId: userId, accepted: false },
      data: { accepted: true, acceptedAt: new Date() },
    });
    if (count === 0) throw new FriendsError('Cette demande n’existe plus.');
    this.presence.notify([userId, otherId]);
  }

  /** Retire un ami, refuse une demande reçue ou annule une demande envoyée : le lien disparaît, dans les deux sens. */
  async remove(userId: number, otherId: number) {
    await this.prisma.friendship.deleteMany({
      where: { OR: [{ askerId: userId, askedId: otherId }, { askerId: otherId, askedId: userId }] },
    });
    this.presence.notify([userId, otherId]);
  }

  /**
   * Bloque un joueur : l'amitié et les demandes entre les deux disparaissent, et il ne peut plus écrire ni redemander.
   * Les deux suppressions et l'ajout se font dans une transaction : tout ou rien.
   */
  async block(userId: number, otherId: number) {
    if (otherId === userId) throw new FriendsError('Vous ne pouvez pas vous bloquer vous-même.');
    if (!(await this.prisma.user.findUnique({ where: { id: otherId }, select: { id: true } }))) throw new FriendsError('Joueur inconnu.');
    await this.prisma.$transaction([
      this.prisma.friendship.deleteMany({
        where: { OR: [{ askerId: userId, askedId: otherId }, { askerId: otherId, askedId: userId }] },
      }),
      // Pas d'upsert : dans un lot, il devient SELECT puis INSERT, et deux blocages simultanés (deux onglets)
      // insèrent tous les deux la ligne → erreur P2002 (500). skipDuplicates : INSERT … ON CONFLICT DO NOTHING.
      this.prisma.block.createMany({ data: [{ blockerId: userId, blockedId: otherId }], skipDuplicates: true }),
    ]);
    this.presence.notify([userId, otherId]);
  }

  /** Débloque un joueur. Il redevient un inconnu : pour être amis, il faut une nouvelle demande. */
  async unblock(userId: number, otherId: number) {
    await this.prisma.block.deleteMany({ where: { blockerId: userId, blockedId: otherId } });
    this.presence.notify([userId]);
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

  /**
   * Pseudo ou avatar changé : les amis et les demandes en attente le montrent, leurs listes se rechargent.
   * Sans cela, un ami gardait l'adresse de l'ancien avatar (déjà effacé) : erreur 404 dans sa console.
   */
  async profileChanged(userId: number) {
    const rows = await this.prisma.friendship.findMany({
      where: { OR: [{ askerId: userId }, { askedId: userId }] },
      select: { askerId: true, askedId: true },
    });
    this.presence.notify(rows.map((r) => (r.askerId === userId ? r.askedId : r.askerId)));
  }

  private async notifyFriendsOf(userId: number) {
    const rows = await this.prisma.friendship.findMany({
      where: { accepted: true, OR: [{ askerId: userId }, { askedId: userId }] },
      select: { askerId: true, askedId: true },
    });
    this.presence.notify(rows.map((r) => (r.askerId === userId ? r.askedId : r.askerId)));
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
      // Seuls les amis voient si le joueur est en ligne (comme dans l'interface, et comme le dit la politique
      // de confidentialité) : un inconnu ou un joueur bloqué ne doit pas pouvoir surveiller ses connexions.
      online: relation === 'friend' && this.presence.isOnline(playerId),
      relation,
      stats: stats.stats,
      achievements: stats.achievements,
      history: stats.history,
    };
  }

  private async relation(viewerId: number, playerId: number): Promise<Relation> {
    if (viewerId === playerId) return 'self';
    if (await this.prisma.block.findUnique({ where: { blockerId_blockedId: { blockerId: viewerId, blockedId: playerId } } })) return 'blocked';
    const link = await this.linkBetween(viewerId, playerId);
    if (!link) return 'none';
    if (link.accepted) return 'friend';
    return link.askerId === viewerId ? 'sent' : 'received';
  }

  /** Le blocage entre deux comptes, dans un sens ou dans l'autre. S'ils se sont bloqués tous les deux, celui de `a`. */
  private async blockBetween(a: number, b: number) {
    const blocks = await this.prisma.block.findMany({ where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] } });
    return blocks.find((x) => x.blockerId === a) ?? blocks[0] ?? null;
  }

  /** Le lien entre deux comptes, dans un sens ou dans l'autre (il n'y en a qu'un). */
  private linkBetween(a: number, b: number) {
    return this.prisma.friendship.findFirst({ where: { OR: [{ askerId: a, askedId: b }, { askerId: b, askedId: a }] } });
  }
}
