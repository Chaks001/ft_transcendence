import { useState, type FormEvent, type ReactNode } from 'react';
import { NAME_MAX_LENGTH, type PublicUser } from '@quiz/shared';
import { openPlayer } from '../net/account';
import { openChat } from '../net/chat';
import { acceptRequest, addFriend, loadFriends, removeFriend, unblockPlayer, useFriends, useFriendsFailed } from '../net/friends';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import ErrorMessage from '../ui/ErrorMessage';
import { useAction } from './useAction';

/** Petit bouton des lignes de la liste. */
const SMALL = 'px-2 py-1 text-base';

/** Page « Amis » : ajouter un ami par son pseudo, répondre aux demandes, voir qui est en ligne. */
export default function Friends() {
  const list = useFriends();
  const [username, setUsername] = useState('');
  const [done, setDone] = useState<string | null>(null);
  /** Ami dont on confirme le retrait. */
  const [confirming, setConfirming] = useState<number | null>(null);
  const { run, pending, error } = useAction();

  function act(action: () => Promise<string | null>) {
    setDone(null);
    void run(action);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const name = username.trim().normalize('NFC');
    act(async () => {
      if (!name) return 'Entrez le pseudo d’un joueur.';
      const { problem, nowFriends } = await addFriend(name);
      if (!problem) {
        setUsername('');
        // Si ce joueur nous avait déjà demandé, le serveur a accepté tout de suite.
        setDone(nowFriends ? `${name} et vous êtes maintenant amis.` : `Demande envoyée à ${name}.`);
      }
      return problem;
    });
  }

  if (!list) return <FriendsLoading className="panel p-6" />;
  const online = list.friends.filter((f) => f.online).length;

  return (
    <div className="panel flex flex-col gap-5 p-6">
      <h2 className="title-gothic text-5xl">Mes amis</h2>

      <form onSubmit={submit} className="flex flex-col gap-2" noValidate>
        <label htmlFor="ami-pseudo" className="font-semibold">
          Ajouter un ami
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id="ami-pseudo"
            name="friend"
            autoComplete="off"
            placeholder="Son pseudo"
            maxLength={NAME_MAX_LENGTH}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="min-w-0 flex-1 border-[3px] border-ink bg-parchment px-3 py-2 text-lg text-ink outline-none focus:ring-4 focus:ring-gold-300"
          />
          <Button type="submit" disabled={pending}>
            Envoyer la demande
          </Button>
        </div>
      </form>
      {done && (
        <p role="status" className="text-emerald-400">
          {done}
        </p>
      )}
      <ErrorMessage error={error} />

      {list.received.length > 0 && (
        <Section title={`Demandes reçues (${list.received.length})`}>
          {list.received.map((user) => (
            <Row key={user.id} user={user}>
              <Button className={SMALL} disabled={pending} onClick={() => act(() => acceptRequest(user.id))}>
                Accepter
              </Button>
              <Button variant="secondary" className={SMALL} disabled={pending} onClick={() => act(() => removeFriend(user.id))}>
                Refuser
              </Button>
            </Row>
          ))}
        </Section>
      )}

      <Section title={`Amis (${list.friends.length})${list.friends.length > 0 ? ` · ${online} en ligne` : ''}`}>
        {list.friends.length === 0 && (
          <p className="text-parchment/80">Pas encore d’amis. Ajoutez un joueur avec son pseudo, ou depuis son profil (cliquez sur un nom du classement).</p>
        )}
        {list.friends.map((friend) => (
          <Row key={friend.id} user={friend} online={friend.online}>
            {confirming !== friend.id && (
              <Button className={SMALL} onClick={() => openChat(friend.id)}>
                Message
                {friend.unread > 0 && (
                  <span className="ml-1 bg-blood-500 px-1 text-parchment">
                    {friend.unread}
                    <span className="sr-only"> non lu{friend.unread > 1 ? 's' : ''}</span>
                  </span>
                )}
              </Button>
            )}
            {confirming === friend.id ? (
              <>
                <span className="text-sm">Retirer {friend.username} ?</span>
                <Button
                  variant="danger"
                  className={SMALL}
                  disabled={pending}
                  onClick={() => {
                    setConfirming(null);
                    act(() => removeFriend(friend.id));
                  }}
                >
                  Oui
                </Button>
                <Button variant="secondary" className={SMALL} onClick={() => setConfirming(null)}>
                  Non
                </Button>
              </>
            ) : (
              <Button variant="secondary" className={SMALL} disabled={pending} onClick={() => setConfirming(friend.id)}>
                Retirer
              </Button>
            )}
          </Row>
        ))}
      </Section>

      {list.sent.length > 0 && (
        <Section title={`Demandes envoyées (${list.sent.length})`}>
          {list.sent.map((user) => (
            <Row key={user.id} user={user}>
              <span className="text-sm text-parchment/70">En attente</span>
              <Button variant="secondary" className={SMALL} disabled={pending} onClick={() => act(() => removeFriend(user.id))}>
                Annuler
              </Button>
            </Row>
          ))}
        </Section>
      )}

      {list.blocked.length > 0 && (
        <Section title={`Joueurs bloqués (${list.blocked.length})`}>
          {list.blocked.map((user) => (
            <Row key={user.id} user={user}>
              <Button variant="secondary" className={SMALL} disabled={pending} onClick={() => act(() => unblockPlayer(user.id))}>
                Débloquer
              </Button>
            </Row>
          ))}
        </Section>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xl font-semibold text-gold-300">{title}</h3>
      <ul className="flex flex-col gap-2">{children}</ul>
    </section>
  );
}

/** Une personne de la liste : son nom ouvre son profil, ses boutons sont à droite. `online` : seulement pour un ami. */
function Row({ user, online, children }: { user: PublicUser; online?: boolean; children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 border-[3px] border-ink bg-stone-950 px-3 py-2">
      <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <PlayerName user={user} />
        {online !== undefined && <Presence online={online} />}
      </span>
      <span className="flex flex-wrap items-center gap-2">{children}</span>
    </li>
  );
}

/** Avatar et pseudo d'un joueur ; un clic ouvre son profil. */
function PlayerName({ user }: { user: PublicUser }) {
  return (
    <button type="button" onClick={() => openPlayer(user.id)} className="flex min-w-0 items-center gap-2 text-left font-semibold hover:text-gold-300 hover:underline">
      <Avatar me={user} size={36} />
      <span className="truncate">{user.username}</span>
    </button>
  );
}

/** Pastille verte (en ligne) ou grise (hors ligne), avec le texte : la couleur seule ne suffit pas. */
export function Presence({ online }: { online: boolean }) {
  return (
    <span className="flex items-center gap-1.5 text-sm text-parchment/80">
      <span aria-hidden="true" className={`inline-block h-2.5 w-2.5 border border-ink ${online ? 'bg-emerald-400' : 'bg-stone-500'}`} />
      {online ? 'En ligne' : 'Hors ligne'}
    </span>
  );
}

/** En attendant la liste d'amis : « Chargement… », ou l'échec avec un bouton pour réessayer. */
export function FriendsLoading({ className }: { className: string }) {
  const failed = useFriendsFailed();
  if (!failed) return <p className={className}>Chargement des amis…</p>;
  return (
    <div className={`flex flex-col items-start gap-2 ${className}`}>
      <ErrorMessage error="Impossible de charger vos amis." />
      <Button variant="secondary" className="px-2 py-1 text-sm" onClick={() => void loadFriends()}>
        Réessayer
      </Button>
    </div>
  );
}
