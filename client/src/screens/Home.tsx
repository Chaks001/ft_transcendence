import { useEffect, useState, type FormEvent } from 'react';
import { CODE_LENGTH, MAX_TEAM_SIZE, NAME_MAX_LENGTH, NAME_PATTERN, NAME_RULE, type Ack } from '@quiz/shared';
import { useAccount } from '../net/account';
import { socket } from '../net/socket';
import { useStore } from '../net/store';
import { useRequest } from '../net/useRequest';
import { readStored, writeStored } from '../storage';
import Button from '../ui/Button';
import ErrorMessage from '../ui/ErrorMessage';
import Sprite from '../ui/Sprite';

const NAME_KEY = 'quiz-pseudo';

/** Réduction de la scène du bandeau selon la largeur de son cadre (la scène fait environ 555 px). */
const BANNER_ZOOM = '@max-[560px]:[zoom:0.85] @max-[475px]:[zoom:0.6] @max-[335px]:[zoom:0.5]';

const RULES = [
  { title: 'Une question par coup', text: 'Chaque monstre vous pose une question de culture générale.' },
  { title: 'Vote secret', text: 'Chacun répond sans voir les autres. La majorité décide.' },
  { title: 'Frappez ou encaissez', text: 'Bonne réponse : le groupe frappe, deux fois si tous avaient juste. Égalité avec la bonne réponse : parade, personne n’est touché. Sinon, le monstre frappe.' },
];

/** Écran titre : la troupe de héros, et le formulaire pour partir seul, créer un salon ou en rejoindre un. */
export default function Home() {
  const connected = useStore((s) => s.connected);
  const [typedName, setTypedName] = useState(() => readStored(NAME_KEY) ?? '');
  // Joueur connecté : son pseudo de compte remplit le champ (il peut encore le changer pour une partie).
  const accountName = useAccount((s) => s.me?.username);
  useEffect(() => {
    if (accountName) setTypedName(accountName);
  }, [accountName]);
  const [code, setCode] = useState('');
  const { send, pending, error, errorKey, setError } = useRequest();
  const disabled = !connected || pending;
  // NFC, comme le serveur : un « é » écrit en deux caractères (e + accent, copié depuis macOS) devient un seul.
  const name = typedName.trim().normalize('NFC');

  function enter(emit: (ack: Ack) => void) {
    if (!NAME_PATTERN.test(name)) return setError(NAME_RULE);
    writeStored(NAME_KEY, name);
    void send(emit);
  }

  function join(event: FormEvent) {
    event.preventDefault();
    enter((ack) => socket.emit('lobby:join', { name, code }, ack));
  }

  return (
    <section className="grid w-full max-w-6xl items-start gap-10 lg:grid-cols-[1fr_380px]">
      <div className="flex min-w-0 flex-col gap-6">
        <div>
          <p className="text-lg tracking-widest text-gold-300">Quiz coopératif · 1 à {MAX_TEAM_SIZE} aventuriers</p>
          <h2 className="title-gothic text-7xl sm:text-9xl">Le Donjon du Savoir</h2>
        </div>

        {/* La troupe face au boss final. */}
        {/* Il faut environ 555 px pour toute la scène : quand le cadre est plus étroit (téléphone, tablette, deux
            colonnes sur un petit portable), la scène est réduite (zoom, selon la largeur du cadre). Si la place
            manque encore, ce sont les héros qui sont coupés à droite (min-w-0), jamais Archimède. */}
        <div className="@container panel relative flex h-64 items-end justify-between overflow-hidden px-3 pb-6 sm:px-6">
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-[url('/assets/decor/floor.png')] bg-[length:384px_192px] pixelated opacity-80" />
          <div className={`relative flex min-w-0 items-end gap-1 overflow-x-clip ${BANNER_ZOOM}`}>
            <Sprite id="wizard" height={92} />
            <Sprite id="huntress" height={72} />
            <Sprite id="fighter" height={80} />
            <Sprite id="knight" height={80} />
          </div>
          <Sprite id="archmage" height={170} flip className={`relative ${BANNER_ZOOM}`} />
        </div>

        <ul className="grid gap-4 sm:grid-cols-3">
          {RULES.map(({ title, text }) => (
            <li key={title} className="panel px-4 py-3">
              <span className="block text-lg font-semibold text-gold-400">{title}</span>
              <span className="text-parchment/85">{text}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="panel flex flex-col gap-5 p-6 lg:sticky lg:top-6">
        <div>
          <h3 className="title-gothic text-5xl">Prêts à entrer ?</h3>
          <p className="mt-2 text-parchment/85">Traversez la forêt et le désert jusqu'au château, où Archimède vous attend. Un ange veille sur chaque région.</p>
        </div>

        <label className="flex flex-col gap-1">
          <span className="font-semibold">Votre pseudo</span>
          <input
            name="pseudo"
            value={typedName}
            onChange={(e) => setTypedName(e.target.value)}
            maxLength={NAME_MAX_LENGTH}
            // « nickname » est dans la norme, mais Chrome le signale comme non standard. Le jeu remplit déjà ce champ.
            autoComplete="off"
            aria-invalid={name !== '' && !NAME_PATTERN.test(name)}
            className="border-[3px] border-ink bg-parchment px-3 py-2 text-lg text-ink outline-none focus:ring-4 focus:ring-gold-300"
            placeholder="Ex. : Perceval"
          />
        </label>

        <div className="flex flex-col gap-3">
          <Button disabled={disabled} onClick={() => enter((ack) => socket.emit('lobby:solo', { name }, ack))} className="text-xl">
            Aventure en solo
          </Button>
          <Button variant="secondary" disabled={disabled} onClick={() => enter((ack) => socket.emit('lobby:create', { name }, ack))}>
            Créer un salon
          </Button>
        </div>

        <form onSubmit={join} className="flex flex-col gap-2 border-t-2 border-ink/70 pt-4">
          <span className="font-semibold">Rejoindre avec un code</span>
          <div className="flex gap-2">
            <input
              name="code"
              value={code}
              onChange={(e) => setCode(e.target.value.trim().toUpperCase().slice(0, CODE_LENGTH))}
              aria-label="Code du salon"
              autoComplete="off"
              className="w-28 border-[3px] border-ink bg-parchment px-3 py-2 text-center text-xl font-semibold tracking-[0.3em] text-ink outline-none focus:ring-4 focus:ring-gold-300"
              placeholder="ABCD"
            />
            <Button type="submit" variant="secondary" disabled={disabled || code.length < CODE_LENGTH} className="flex-1">
              Rejoindre
            </Button>
          </div>
        </form>

        <ErrorMessage key={errorKey} error={error} />
        {!connected && <p className="text-gold-300">Connexion au serveur…</p>}
      </div>
    </section>
  );
}
