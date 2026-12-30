import { useState } from 'react';
import { closeNotice, openAccountPage, useAccount } from './net/account';
import { useFriends } from './net/friends';
import { resumeHere } from './net/socket';
import { useStore } from './net/store';
import Account from './screens/Account';
import ChatDock from './screens/Chat';
import GameScreen from './screens/GameScreen';
import Home from './screens/Home';
import Lobby from './screens/Lobby';
import ResultDialog from './screens/ResultDialog';
import { isMusicOff, isMuted, setMusicOff, setMuted } from './sound';
import Avatar from './ui/Avatar';
import Button from './ui/Button';
import LegalLinks from './ui/LegalLinks';

export default function App() {
  const lobby = useStore((s) => s.lobby);
  const result = useStore((s) => s.result);
  const kicked = useStore((s) => s.kicked);
  const accountPage = useAccount((s) => s.page);
  const me = useAccount((s) => s.me);

  const playing = lobby?.status === 'playing';
  let screen;
  // Les écrans du compte remplacent l'accueil (jamais une partie en cours).
  if (!lobby) screen = accountPage ? <Account page={accountPage} /> : <Home />;
  // `key` : une nouvelle partie repart d'une scène neuve.
  else if (playing) screen = <GameScreen key={lobby.gameNumber} />;
  else screen = <Lobby lobby={lobby} />;
  const showResult = !!lobby && !!result && !kicked;

  // En partie, la page fait exactement la hauteur de la fenêtre : tout est visible sans faire défiler.
  // min-h : sur un écran vraiment trop petit, on accepte de faire défiler plutôt que de tout écraser.
  // Hors partie, un compte voit le bouton flottant « Messages » en bas à droite : pb-16 lui réserve la place,
  // pour qu'il ne recouvre jamais les liens du pied de page (pages légales).
  const layout = playing
    ? 'h-dvh min-h-[640px] gap-3 pt-2 pb-4 short:min-h-0 short:gap-2.5 short:pt-1 short:pb-3'
    : `min-h-screen gap-6 pt-4 ${me ? 'pb-16' : 'pb-4'}`;

  return (
    // overflow-x-clip : le bord transparent des images des héros dépasse des petits écrans et élargissait la page.
    <main className={`dungeon-bg flex flex-col items-center overflow-x-clip px-4 text-parchment sm:px-8 ${layout}`}>
      {/* Sous une fenêtre, le reste de la page ne répond plus (ni à la souris, ni au clavier). */}
      <div className="contents" inert={kicked || showResult}>
        {/* Le titre ramène à l'accueil depuis les pages du compte ; dans un salon ou en partie, il reste du texte (on en sort avec « Quitter »). */}
        <Header showTitle={!!lobby || !!accountPage} titleLinksHome={!lobby && !!accountPage} showAccount={!lobby} compact={playing} />
        <Notice />
        {screen}
        {/* Pas de chat pendant une partie : le vote doit rester secret. Les messages reçus attendent, avec leur badge. */}
        {me && !playing && <ChatDock />}
        {!playing && <LegalLinks newTab={!!lobby} />}
      </div>
      {showResult && <ResultDialog result={result} />}
      {kicked && (
        <div role="alertdialog" aria-modal="true" aria-labelledby="kicked-title" className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/90 p-4">
          <div className="panel flex max-w-md flex-col gap-4 p-6 text-center">
            <h2 id="kicked-title" className="title-gothic text-5xl">Partie ouverte ailleurs</h2>
            <p>Votre session a été reprise dans un autre onglet. Vous pouvez la récupérer ici.</p>
            <Button autoFocus onClick={resumeHere}>
              Reprendre ici
            </Button>
          </div>
        </div>
      )}
    </main>
  );
}

const HEADER_BUTTON = 'border-2 border-ink bg-stone-800 px-2 py-1 font-semibold shadow-[0_3px_0_var(--color-ink)] disabled:opacity-50';

/** Message de retour de la connexion 42 (les erreurs s'affichent sur l'écran de connexion). */
function Notice() {
  const notice = useAccount((s) => s.notice);
  if (!notice) return null;
  return (
    <p
      role={notice.error ? 'alert' : 'status'}
      className={`flex w-full max-w-md items-center justify-between gap-3 border-[3px] border-ink px-3 py-2 font-semibold ${notice.error ? 'bg-blood-500 text-parchment' : 'bg-emerald-600 text-parchment'}`}
    >
      {notice.text}
      <button type="button" onClick={closeNotice} aria-label="Fermer le message" className="px-2 text-xl leading-none">
        ×
      </button>
    </p>
  );
}

/** Bouton du classement : visible par tous (un invité y est invité à se connecter). */
function LeaderboardButton() {
  return (
    <button type="button" onClick={() => openAccountPage('leaderboard')} className={HEADER_BUTTON}>
      Classement
    </button>
  );
}

/** Bouton des amis (comptes seulement), avec le nombre de demandes reçues. */
function FriendsButton() {
  const me = useAccount((s) => s.me);
  const received = useFriends()?.received.length ?? 0;
  if (!me) return null;
  return (
    <button
      type="button"
      onClick={() => openAccountPage('friends')}
      aria-label={received > 0 ? `Amis, ${received} demande${received > 1 ? 's' : ''} reçue${received > 1 ? 's' : ''}` : undefined}
      className={`${HEADER_BUTTON} flex items-center gap-2`}
    >
      Amis
      {received > 0 && <span className="bg-blood-500 px-1.5 text-parchment">{received}</span>}
    </button>
  );
}

/** Bouton du compte : avatar et pseudo si connecté, sinon « Se connecter ». */
function AccountButton() {
  const me = useAccount((s) => s.me);
  const loaded = useAccount((s) => s.loaded);
  if (!loaded) return null;
  return (
    <button type="button" onClick={() => openAccountPage(me ? 'profile' : 'login')} className={`${HEADER_BUTTON} flex items-center gap-2`}>
      {me ? (
        <>
          <Avatar me={me} size={28} />
          <span className="max-w-32 truncate">{me.username}</span>
        </>
      ) : (
        'Se connecter'
      )}
    </button>
  );
}

/** Titre, compte, boutons du son et de la musique, état de la connexion. `compact` : version réduite pendant la partie. */
function Header({
  showTitle,
  titleLinksHome,
  showAccount,
  compact,
}: {
  showTitle: boolean;
  titleLinksHome: boolean;
  showAccount: boolean;
  compact: boolean;
}) {
  const connected = useStore((s) => s.connected);
  const ping = useStore((s) => s.ping);
  const [muted, setMutedState] = useState(isMuted);
  const [musicOff, setMusicOffState] = useState(isMusicOff);

  return (
    <header className="flex w-full max-w-6xl shrink-0 flex-wrap items-center justify-between gap-3">
      {/* Sur l'accueil, le grand titre suffit. */}
      <h1 className={`title-gothic ${compact ? 'text-2xl max-sm:sr-only' : 'text-4xl'} ${showTitle ? '' : 'invisible'}`}>
        {titleLinksHome ? (
          // Un vrai bouton : utilisable au clavier (Tab, puis Entrée), annoncé par les lecteurs d'écran.
          <button type="button" onClick={() => openAccountPage(null)} title="Retour à l’accueil" className="cursor-pointer hover:text-parchment focus:outline-none focus-visible:ring-4 focus-visible:ring-gold-300">
            Le Donjon du Savoir
          </button>
        ) : (
          'Le Donjon du Savoir'
        )}
      </h1>
      <div className={`flex flex-wrap items-center gap-3 ${compact ? 'text-xs' : 'text-sm'}`}>
        {showAccount && (
          <>
            <LeaderboardButton />
            <FriendsButton />
            <AccountButton />
          </>
        )}
        <button
          type="button"
          onClick={() => {
            setMuted(!muted);
            setMutedState(!muted);
          }}
          className={HEADER_BUTTON}
        >
          {muted ? 'Son coupé' : 'Son activé'}
        </button>
        <button
          type="button"
          onClick={() => {
            setMusicOff(!musicOff);
            setMusicOffState(!musicOff);
          }}
          disabled={muted}
          className={HEADER_BUTTON}
        >
          {musicOff || muted ? 'Musique coupée' : 'Musique activée'}
        </button>
        <span className="flex items-center gap-2 border-2 border-ink bg-stone-900 px-2 py-1">
          <span className={`inline-block h-2.5 w-2.5 ${connected ? 'bg-emerald-400' : 'bg-blood-400'}`} />
          {connected ? 'En ligne' : 'Hors ligne'}
          {ping !== null && <span className={`text-parchment/60 ${compact ? 'max-sm:hidden' : ''}`}>{ping} ms</span>}
        </span>
      </div>
    </header>
  );
}
