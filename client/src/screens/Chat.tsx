import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { MESSAGE_MAX_LENGTH, type ChatMessage, type Friend } from '@quiz/shared';
import { openAccountPage, openPlayer, useAccount } from '../net/account';
import { backToList, closeChat, inviteFriend, loadOlder, markRead, notifyTyping, openChat, sendMessage, useChat } from '../net/chat';
import { blockPlayer, useFriends } from '../net/friends';
import { request, socket } from '../net/socket';
import { useStore } from '../net/store';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import ErrorMessage from '../ui/ErrorMessage';
import { FriendsLoading, Presence } from './Friends';
import { useAction } from './useAction';

const timeFormat = new Intl.DateTimeFormat('fr-FR', { timeStyle: 'short' });
const dayFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

/** Heure seule pour un message du jour, sinon la date aussi. */
function when(iso: string): string {
  const date = new Date(iso);
  return date.toDateString() === new Date().toDateString() ? timeFormat.format(date) : dayFormat.format(date);
}

/**
 * Le chat privé, en bas à droite de l'écran : un bouton (avec le nombre de messages non lus) qui ouvre la fenêtre.
 * App ne l'affiche pas pendant une partie : le vote doit rester secret.
 */
export default function ChatDock() {
  const open = useChat((s) => s.open);
  const list = useFriends();
  const unread = list?.friends.reduce((sum, f) => sum + f.unread, 0) ?? 0;
  const toggle = useRef<HTMLButtonElement>(null);
  // Échap ferme le chat ; le focus revient sur ce bouton, au lieu de repartir en haut de la page.
  const closeWithKeyboard = () => {
    closeChat();
    toggle.current?.focus();
  };

  return (
    <>
      {open && <ChatWindow onEscape={closeWithKeyboard} />}
      <button
        ref={toggle}
        type="button"
        onClick={() => (open ? closeChat() : openChat())}
        onKeyDown={(e) => e.key === 'Escape' && open && closeWithKeyboard()}
        aria-expanded={open}
        // Le nom lu contient le texte visible (« Fermer » ou « Messages ») : la commande vocale le retrouve.
        aria-label={open ? 'Fermer les messages' : unread > 0 ? `Messages, ${unread} non lu${unread > 1 ? 's' : ''}` : 'Messages'}
        className="fixed right-3 bottom-3 z-40 flex items-center gap-1.5 border-[3px] border-ink bg-stone-800 px-2 py-1 text-sm font-semibold shadow-[0_3px_0_var(--color-ink)] hover:bg-stone-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-gold-300"
      >
        {open ? 'Fermer' : 'Messages'}
        {unread > 0 && <span className="bg-blood-500 px-1.5 text-parchment">{unread}</span>}
      </button>
    </>
  );
}

function ChatWindow({ onEscape }: { onEscape: () => void }) {
  const friendId = useChat((s) => s.friendId);
  const list = useFriends();
  const friend = list?.friends.find((f) => f.id === friendId) ?? null;

  return (
    <section
      aria-label="Messages"
      // Échap ferme le chat, où que soit le curseur dans la fenêtre.
      onKeyDown={(e) => e.key === 'Escape' && onEscape()}
      className="panel fixed right-3 bottom-14 z-40 flex h-[min(55dvh,22rem)] w-[min(calc(100vw-1.5rem),20rem)] flex-col overflow-hidden text-sm text-parchment"
    >
      {/* Une seule colonne, pour cacher le moins possible de l'écran : la liste des amis OU une conversation. */}
      {friend ? (
        // key : chaque ami a sa propre conversation (champ de saisie, défilement).
        <ConversationView key={friend.id} friend={friend} />
      ) : (
        <FriendList selected={friendId} />
      )}
    </section>
  );
}

function FriendList({ selected }: { selected: number | null }) {
  const list = useFriends();
  const inLobby = useStore((s) => s.lobby !== null);
  if (!list) return <FriendsLoading className="p-4" />;

  return (
    <>
      <h2 className="title-gothic shrink-0 border-b-[3px] border-ink px-3 py-1.5 text-2xl">Messages</h2>
      {list.friends.length === 0 ? (
        <div className="flex flex-col gap-3 p-4 text-sm">
          <p>Vous pouvez discuter avec vos amis. Ajoutez-en d’abord un !</p>
          {/* Les pages du compte ne s'ouvrent pas dans un salon (elles remplacent l'accueil). */}
          {!inLobby && (
            <Button variant="secondary" className="px-2 py-1 text-base" onClick={() => openAccountPage('friends')}>
              Ajouter un ami
            </Button>
          )}
        </div>
      ) : (
        <ul className="flex min-h-0 flex-col overflow-y-auto">
          {list.friends.map((friend) => (
            <li key={friend.id}>
              <button
                type="button"
                onClick={() => openChat(friend.id)}
                aria-current={friend.id === selected}
                className={`flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-stone-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-gold-300 focus-visible:ring-inset ${friend.id === selected ? 'bg-stone-700' : ''}`}
              >
                <Avatar me={friend} size={28} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold">{friend.username}</span>
                  <Presence online={friend.online} />
                </span>
                {friend.unread > 0 && (
                  <span className="bg-blood-500 px-1.5 text-sm font-semibold">
                    {friend.unread}
                    {/* Un aria-label sur un simple <span> est ignoré : le texte caché est lu, lui. */}
                    <span className="sr-only"> non lu{friend.unread > 1 ? 's' : ''}</span>
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function ConversationView({ friend }: { friend: Friend }) {
  const conversation = useChat((s) => s.conversations[friend.id]);
  // Une entrée est retirée quand son délai est passé : sa présence suffit.
  const typing = useChat((s) => s.typingUntil[friend.id] !== undefined);
  const me = useAccount((s) => s.me);
  const lobby = useStore((s) => s.lobby);
  const [text, setText] = useState('');
  const [confirmBlock, setConfirmBlock] = useState(false);
  const { run, pending, error } = useAction();
  const scroller = useRef<HTMLDivElement>(null);
  /** Premier message et hauteur du contenu au dernier défilement : pour reconnaître des messages plus anciens ajoutés en haut. */
  const previous = useRef<{ firstId?: number; height: number }>({ height: 0 });
  /** Un envoi attend la réponse du serveur. Un ref, et pas `pending` : deux Entrée très rapprochées
      arrivent avant que React ait affiché le bouton grisé. */
  const sending = useRef(false);

  const messages = conversation?.messages ?? [];
  const unreadFromFriend = messages.some((m) => m.from === friend.id && m.readAt === null);
  const canInvite = !!lobby && !lobby.solo && lobby.status === 'lobby';

  // Conversation affichée = messages lus. Aussi quand l'onglet redevient visible.
  useEffect(() => {
    const read = () => {
      if (unreadFromFriend && document.visibilityState === 'visible') markRead(friend.id);
    };
    read();
    document.addEventListener('visibilitychange', read);
    return () => document.removeEventListener('visibilitychange', read);
  }, [friend.id, unreadFromFriend]);

  // Défilement : en bas à chaque nouveau message, sauf quand on vient de charger des messages plus anciens
  // (on garde alors le même message sous les yeux). useLayoutEffect : avant que l'écran soit redessiné, sans saut.
  // Avant, la hauteur était notée au clic sur « Messages plus anciens » : si ce chargement échouait, elle restait notée
  // et le message suivant ne faisait plus descendre la fenêtre. On compare maintenant le premier message affiché.
  const firstId = messages[0]?.id;
  const lastId = messages.at(-1)?.id;
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const before = previous.current;
    const olderAdded = before.firstId !== undefined && firstId !== undefined && firstId < before.firstId;
    if (olderAdded) box.scrollTop += box.scrollHeight - before.height;
    else box.scrollTop = box.scrollHeight;
    previous.current = { firstId, height: box.scrollHeight };
  }, [firstId, messages.length, lastId, typing]);

  function older() {
    void loadOlder(friend.id);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    const content = text;
    void run(async () => {
      try {
        const problem = await sendMessage(friend.id, content);
        if (!problem) setText('');
        return problem;
      } finally {
        sending.current = false;
      }
    });
  }

  /** Entrée envoie, Maj + Entrée passe à la ligne. Comme le bouton Envoyer : rien si le message est vide. */
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // isComposing : l'Entrée qui valide un caractère (clavier chinois, japonais…) n'envoie pas le message.
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    // requestSubmit() envoie le formulaire même si le bouton Envoyer est grisé : on vérifie nous-mêmes.
    if (text.trim()) event.currentTarget.form?.requestSubmit();
  }

  // Le dernier de mes messages lu par l'ami porte la mention « Vu ».
  const lastSeen = [...messages].reverse().find((m) => m.from !== friend.id && m.readAt !== null)?.id;

  return (
    <>
      <header className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b-[3px] border-ink px-2 py-1.5">
        <button type="button" onClick={backToList} className="px-1 text-lg leading-none hover:text-gold-300" aria-label="Retour à la liste des amis">
          ←
        </button>
        <button
          type="button"
          // Dans un salon, les pages du compte ne s'affichent pas : le profil s'ouvre seulement depuis l'accueil.
          disabled={!!lobby}
          onClick={() => openPlayer(friend.id)}
          title={lobby ? undefined : 'Voir son profil'}
          className="flex min-w-0 items-center gap-2 text-left font-semibold enabled:hover:text-gold-300 enabled:hover:underline"
        >
          <Avatar me={friend} size={24} />
          <span className="truncate">{friend.username}</span>
        </button>
        <Presence online={friend.online} />
        <span className="ml-auto flex gap-1">
          {canInvite && (
            <Button className="px-1.5 py-0.5 text-xs" disabled={pending} onClick={() => void run(() => inviteFriend(friend.id))} title="Inviter dans mon salon">
              Inviter
            </Button>
          )}
          {confirmBlock ? (
            <>
              <Button variant="danger" className="px-1.5 py-0.5 text-xs" disabled={pending} onClick={() => void run(() => blockPlayer(friend.id))}>
                Bloquer
              </Button>
              <Button variant="secondary" className="px-1.5 py-0.5 text-xs" onClick={() => setConfirmBlock(false)}>
                Annuler
              </Button>
            </>
          ) : (
            <Button variant="secondary" className="px-1.5 py-0.5 text-xs" onClick={() => setConfirmBlock(true)}>
              Bloquer
            </Button>
          )}
        </span>
        {confirmBlock && (
          <p className="w-full text-sm">
            Bloquer {friend.username} ? Vous ne serez plus amis, et il ne pourra plus vous écrire ni vous redemander.
          </p>
        )}
      </header>

      <div ref={scroller} className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-2 py-1.5" aria-live="polite">
        {conversation?.more && (
          <button type="button" onClick={older} disabled={conversation.loading} className="self-center text-sm text-parchment/80 underline">
            {conversation.loading ? 'Chargement…' : 'Messages plus anciens'}
          </button>
        )}
        {conversation?.error && <ErrorMessage error={conversation.error} />}
        {!conversation || (conversation.loading && messages.length === 0) ? (
          <p className="m-auto text-parchment/70">Chargement…</p>
        ) : messages.length === 0 ? (
          // Après un échec, on ne sait pas s'il y a des messages : seule l'erreur est affichée.
          !conversation.error && <p className="m-auto text-center text-parchment/70">Pas encore de message. Dites bonjour à {friend.username} !</p>
        ) : (
          messages.map((message) => (
            <Bubble key={message.id} message={message} mine={message.from !== friend.id} friend={friend} seen={message.id === lastSeen} myName={me?.username ?? ''} />
          ))
        )}
        {typing && <p className="text-sm text-parchment/70 italic">{friend.username} écrit…</p>}
      </div>

      <form onSubmit={submit} className="flex shrink-0 flex-col gap-1 border-t-[3px] border-ink p-1.5" noValidate>
        <ErrorMessage error={error} />
        <div className="flex items-end gap-2">
          <label htmlFor="chat-message" className="sr-only">
            Message à {friend.username}
          </label>
          <textarea
            id="chat-message"
            name="message"
            rows={1}
            maxLength={MESSAGE_MAX_LENGTH}
            value={text}
            placeholder="Votre message…"
            onChange={(e) => {
              setText(e.target.value);
              if (e.target.value.trim()) notifyTyping(friend.id);
            }}
            onKeyDown={onKeyDown}
            className="min-w-0 flex-1 resize-none border-[3px] border-ink bg-parchment px-2 py-1 text-ink outline-none focus:ring-4 focus:ring-gold-300"
          />
          <Button type="submit" className="px-2 py-1 text-sm" disabled={pending || !text.trim()}>
            Envoyer
          </Button>
        </div>
        {text.length > MESSAGE_MAX_LENGTH - 100 && (
          <span className="self-end text-xs text-parchment/70">
            {text.length}/{MESSAGE_MAX_LENGTH}
          </span>
        )}
      </form>
    </>
  );
}

/** Un message : à droite et doré si c'est le nôtre, à gauche sinon. Une invitation a son bouton « Rejoindre ». */
function Bubble({ message, mine, friend, seen, myName }: { message: ChatMessage; mine: boolean; friend: Friend; seen: boolean; myName: string }) {
  return (
    <div className={`flex max-w-[85%] flex-col gap-0.5 ${mine ? 'items-end self-end' : 'items-start self-start'}`}>
      {message.invite ? (
        <Invitation code={message.invite} mine={mine} friend={friend} myName={myName} />
      ) : (
        // whitespace-pre-wrap : les retours à la ligne du message sont gardés. React échappe le texte :
        // « <b> » s'affiche tel quel, jamais comme du HTML.
        <p className={`border-2 border-ink px-2 py-1 break-words whitespace-pre-wrap ${mine ? 'bg-gold-400 text-ink' : 'bg-stone-700'}`}>{message.text}</p>
      )}
      <span className="text-xs text-parchment/60">
        {when(message.sentAt)}
        {seen && ' · Vu'}
      </span>
    </div>
  );
}

function Invitation({ code, mine, friend, myName }: { code: string; mine: boolean; friend: Friend; myName: string }) {
  const lobby = useStore((s) => s.lobby);
  const { run, pending, error } = useAction();

  if (mine) {
    return (
      <p className="border-2 border-dashed border-ink bg-stone-800 px-2 py-1">
        Vous avez invité {friend.username} dans votre salon <strong className="text-gold-300">{code}</strong>.
      </p>
    );
  }
  const here = lobby?.code === code;
  return (
    <div className="flex flex-col gap-2 border-2 border-dashed border-gold-400 bg-stone-800 px-2 py-2">
      <p>
        {friend.username} vous invite dans son salon <strong className="text-gold-300">{code}</strong>.
      </p>
      {here ? (
        <span className="text-sm text-emerald-400">Vous êtes dans ce salon.</span>
      ) : lobby ? (
        <span className="text-sm text-parchment/70">Quittez votre salon pour le rejoindre.</span>
      ) : (
        <Button
          className="px-2 py-1 text-base"
          disabled={pending}
          onClick={() => void run(() => request((ack) => socket.emit('lobby:join', { name: myName, code }, ack)))}
        >
          Rejoindre
        </Button>
      )}
      <ErrorMessage error={error} />
    </div>
  );
}
