import { useEffect, useState, type ReactNode } from 'react';
import type { FriendsList, PlayerReply, PublicUser, Relation } from '@quiz/shared';
import { openAccountPage } from '../net/account';
import { openChat } from '../net/chat';
import { acceptRequest, blockPlayer, fetchPlayer, removeFriend, sendRequest, unblockPlayer, useFriends } from '../net/friends';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import ErrorMessage from '../ui/ErrorMessage';
import { Presence } from './Friends';
import { StatsSections } from './Stats';
import { useAction } from './useAction';

const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' });

/** Lien avec ce joueur d'après la liste d'amis, qui est tenue à jour en direct (contrairement au profil chargé). */
function relationIn(list: FriendsList, userId: number): Relation {
  if (list.blocked.some((u) => u.id === userId)) return 'blocked';
  if (list.friends.some((u) => u.id === userId)) return 'friend';
  if (list.received.some((u) => u.id === userId)) return 'received';
  if (list.sent.some((u) => u.id === userId)) return 'sent';
  return 'none';
}

/** Profil public d'un autre joueur : avatar, statut, bouton d'ami, statistiques. */
export default function Player({ id, back }: { id: number; back: ReactNode }) {
  const [reply, setReply] = useState<PlayerReply | null>(null);
  const list = useFriends();

  useEffect(() => {
    let current = true;
    void fetchPlayer(id).then((r) => current && setReply(r));
    return () => {
      current = false;
    };
  }, [id]);

  if (!reply)
    return (
      <section className="flex w-full max-w-md flex-col gap-4">
        <p className="panel p-6">Chargement du profil…</p>
        {back}
      </section>
    );
  if (!reply.ok)
    return (
      <section className="flex w-full max-w-md flex-col gap-4">
        <ErrorMessage error={reply.error} />
        {back}
      </section>
    );

  const { profile } = reply;
  // Valeurs en direct si la liste d'amis est chargée ; sinon celles du profil (ou null pour un invité).
  const relation = list && profile.relation !== 'self' ? relationIn(list, id) : profile.relation;
  const online = list?.friends.find((f) => f.id === id)?.online ?? profile.online;

  return (
    <section className="grid w-full max-w-6xl items-start gap-6 lg:grid-cols-[400px_1fr]">
      <div className="flex flex-col gap-4 lg:sticky lg:top-6">
        <div className="panel flex flex-col gap-4 p-6">
          <div className="flex items-center gap-4">
            <Avatar me={profile.user} size={96} />
            <div className="flex min-w-0 flex-col gap-1">
              <h2 className="title-gothic truncate text-4xl">{profile.user.username}</h2>
              {/* Le statut n'est montré qu'aux amis (le sujet : « voir le statut en ligne de ses amis »). */}
              {relation === 'friend' && <Presence online={online} />}
              <span className="text-sm text-parchment/70">Membre depuis le {dateFormat.format(new Date(profile.memberSince))}</span>
            </div>
          </div>
          <FriendActions user={profile.user} relation={relation} />
        </div>
        {back}
      </div>
      <StatsSections
        title="Statistiques"
        noGames="Aucune partie enregistrée pour l’instant."
        stats={profile.stats}
        achievements={profile.achievements}
        history={profile.history}
      />
    </section>
  );
}

/** Le bouton qui correspond au lien avec ce joueur : ajouter, annuler, accepter ou retirer. */
function FriendActions({ user, relation }: { user: PublicUser; relation: Relation | null }) {
  const [confirming, setConfirming] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const { run, pending, error } = useAction();

  let content;
  if (relation === null) {
    content = (
      <>
        <p>Connectez-vous pour ajouter {user.username} en ami.</p>
        <Button variant="secondary" onClick={() => openAccountPage('login')}>
          Se connecter
        </Button>
      </>
    );
  } else if (relation === 'none') {
    content = (
      <Button disabled={pending} onClick={() => void run(() => sendRequest(user.username))}>
        Ajouter en ami
      </Button>
    );
  } else if (relation === 'sent') {
    content = (
      <>
        <p>Demande d’ami envoyée. Elle attend sa réponse.</p>
        <Button variant="secondary" disabled={pending} onClick={() => void run(() => removeFriend(user.id))}>
          Annuler la demande
        </Button>
      </>
    );
  } else if (relation === 'received') {
    content = (
      <>
        <p>{user.username} vous a demandé en ami.</p>
        <div className="grid grid-cols-2 gap-2">
          <Button disabled={pending} onClick={() => void run(() => acceptRequest(user.id))}>
            Accepter
          </Button>
          <Button variant="secondary" disabled={pending} onClick={() => void run(() => removeFriend(user.id))}>
            Refuser
          </Button>
        </div>
      </>
    );
  } else if (relation === 'blocked') {
    content = (
      <>
        <p>Vous avez bloqué {user.username} : il ne peut plus vous écrire ni vous demander en ami.</p>
        <Button variant="secondary" disabled={pending} onClick={() => void run(() => unblockPlayer(user.id))}>
          Débloquer
        </Button>
      </>
    );
  } else if (relation === 'friend') {
    content = confirming ? (
      <>
        <p>Retirer {user.username} de vos amis ?</p>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="danger"
            disabled={pending}
            onClick={() => {
              setConfirming(false);
              void run(() => removeFriend(user.id));
            }}
          >
            Retirer
          </Button>
          <Button variant="secondary" onClick={() => setConfirming(false)}>
            Annuler
          </Button>
        </div>
      </>
    ) : (
      <>
        <p className="font-semibold text-gold-300">★ Vous êtes amis.</p>
        <Button onClick={() => openChat(user.id)}>Envoyer un message</Button>
        <Button variant="secondary" disabled={pending} onClick={() => setConfirming(true)}>
          Retirer de mes amis
        </Button>
      </>
    );
  } else {
    return null;
  }

  // Bloquer est possible quel que soit le lien (sauf s'il est déjà bloqué), avec une confirmation.
  const canBlock = relation === 'none' || relation === 'sent' || relation === 'received' || relation === 'friend';

  return (
    <div className="flex flex-col gap-3">
      {content}
      {canBlock &&
        (blocking ? (
          <div className="flex flex-col gap-2 border-[3px] border-ink bg-stone-950 p-3">
            <p>Bloquer {user.username} ? Vous ne serez plus amis, et il ne pourra plus vous écrire ni vous redemander.</p>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="danger"
                disabled={pending}
                onClick={() => {
                  setBlocking(false);
                  void run(() => blockPlayer(user.id));
                }}
              >
                Bloquer
              </Button>
              <Button variant="secondary" onClick={() => setBlocking(false)}>
                Annuler
              </Button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setBlocking(true)} className="self-start text-sm text-parchment/70 underline hover:text-blood-400">
            Bloquer ce joueur
          </button>
        ))}
      <ErrorMessage error={error} />
    </div>
  );
}
