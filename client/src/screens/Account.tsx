import { useId, useState, type FormEvent, type InputHTMLAttributes } from 'react';
import {
  AVATAR_MAX_BYTES,
  AVATAR_TYPES,
  HERO_NAMES,
  HEROES,
  checkEmail,
  checkPassword,
  checkUsername,
  EMAIL_MAX_LENGTH,
  NAME_MAX_LENGTH,
  normalizeEmail,
  PASSWORD_MAX_LENGTH,
  type Me,
} from '@quiz/shared';
import {
  chooseHero,
  login,
  logout,
  openAccountPage,
  rename,
  signup,
  uploadAvatar,
  useAccount,
  type AccountPage,
} from '../net/account';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import ErrorMessage from '../ui/ErrorMessage';
import { LegalLink } from '../ui/LegalLinks';
import Sprite from '../ui/Sprite';
import Friends from './Friends';
import Player from './Player';
import { Leaderboard, MyStats } from './Stats';
import { useAction } from './useAction';

/** Écrans du compte (connexion, inscription, profil, amis), classement et profil des autres joueurs, à la place de l'accueil. */
export default function Account({ page }: { page: AccountPage }) {
  const me = useAccount((s) => s.me);
  const playerId = useAccount((s) => s.playerId);
  const returnTo = useAccount((s) => s.returnTo);
  const back = (
    <Button variant="secondary" onClick={() => openAccountPage(null)}>
      Retour à l’accueil
    </Button>
  );

  if (page === 'leaderboard') {
    return (
      <section className="flex w-full max-w-3xl flex-col gap-4">
        <Leaderboard />
        {back}
      </section>
    );
  }
  if (page === 'player' && playerId !== null) {
    // Retour à la page d'où l'on vient (classement, amis…), sinon à l'accueil.
    const backTo = (
      <Button variant="secondary" onClick={() => openAccountPage(returnTo)}>
        {returnTo ? 'Retour' : 'Retour à l’accueil'}
      </Button>
    );
    // key : un autre joueur recharge son propre profil.
    return <Player key={playerId} id={playerId} back={backTo} />;
  }
  if (me && page === 'friends') {
    return (
      <section className="flex w-full max-w-3xl flex-col gap-4">
        <Friends />
        {back}
      </section>
    );
  }
  if (me) {
    return (
      <section className="grid w-full max-w-6xl items-start gap-6 lg:grid-cols-[400px_1fr]">
        <div className="flex flex-col gap-4 lg:sticky lg:top-6">
          <Profile me={me} />
          {back}
        </div>
        {/* key : un autre compte recharge ses propres statistiques. */}
        <MyStats key={me.id} />
      </section>
    );
  }
  return (
    <section className="flex w-full max-w-md flex-col gap-4">
      {page === 'signup' ? <Signup /> : <Login />}
      {back}
    </section>
  );
}

// ---------- Connexion et inscription ----------

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { run, pending, error } = useAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(() => (email.trim() && password ? login({ email: normalizeEmail(email), password }) : 'Remplissez l’email et le mot de passe.'));
  }

  return (
    <div className="panel flex flex-col gap-5 p-6">
      <h2 className="title-gothic text-5xl">Connexion</h2>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label="Email" name="email" type="email" autoComplete="email" maxLength={EMAIL_MAX_LENGTH} value={email} onChange={setEmail} />
        <Field label="Mot de passe" name="password" type="password" autoComplete="current-password" maxLength={PASSWORD_MAX_LENGTH} value={password} onChange={setPassword} />
        <Button type="submit" disabled={pending}>
          Se connecter
        </Button>
      </form>
      <ErrorMessage error={error} />
      <FortyTwoButton />
      <p className="border-t-2 border-ink/70 pt-4">
        Pas encore de compte ?{' '}
        <button type="button" onClick={() => openAccountPage('signup')} className="font-semibold text-gold-300 underline">
          Créer un compte
        </button>
      </p>
    </div>
  );
}

function Signup() {
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const { run, pending, error } = useAction();
  const cleanEmail = normalizeEmail(email);
  const cleanName = username.trim().normalize('NFC'); // comme le serveur (lettres accentuées « décomposées »)

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(() => {
      const problem = checkEmail(cleanEmail) ?? checkUsername(cleanName) ?? checkPassword(password);
      if (problem) return problem;
      if (password !== confirm) return 'Les deux mots de passe sont différents.';
      return signup({ email: cleanEmail, username: cleanName, password });
    });
  }

  return (
    <div className="panel flex flex-col gap-5 p-6">
      <h2 className="title-gothic text-5xl">Créer un compte</h2>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label="Email" name="email" type="email" autoComplete="email" maxLength={EMAIL_MAX_LENGTH} value={email} onChange={setEmail} invalid={email !== '' && checkEmail(cleanEmail) !== null} />
        <Field label="Pseudo" name="username" autoComplete="username" maxLength={NAME_MAX_LENGTH} value={username} onChange={setUsername} invalid={username !== '' && checkUsername(cleanName) !== null} />
        <Field
          label="Mot de passe"
          name="password"
          hint="8 caractères au moins."
          type="password"
          autoComplete="new-password"
          maxLength={PASSWORD_MAX_LENGTH}
          value={password}
          onChange={setPassword}
          invalid={password !== '' && checkPassword(password) !== null}
        />
        <Field label="Mot de passe (encore)" name="password-confirm" type="password" autoComplete="new-password" maxLength={PASSWORD_MAX_LENGTH} value={confirm} onChange={setConfirm} invalid={confirm !== '' && confirm !== password} />
        <Button type="submit" disabled={pending}>
          Créer mon compte
        </Button>
        {/* Nouvel onglet : le formulaire déjà rempli n'est pas perdu. */}
        <p className="text-sm text-parchment/85">
          En créant un compte, vous acceptez les <LegalLink to="/terms" newTab />. Vos données sont décrites dans la <LegalLink to="/privacy" newTab />.
        </p>
      </form>
      <ErrorMessage error={error} />
      <FortyTwoButton />
      <p className="border-t-2 border-ink/70 pt-4">
        Déjà un compte ?{' '}
        <button type="button" onClick={() => openAccountPage('login')} className="font-semibold text-gold-300 underline">
          Se connecter
        </button>
      </p>
    </div>
  );
}

/** Lien vers la connexion 42, seulement si le serveur a les clés de l'application 42. */
function FortyTwoButton() {
  const available = useAccount((s) => s.providers.fortyTwo);
  if (!available) return null;
  return (
    // Un vrai lien : le navigateur part sur l'intra 42, puis revient sur l'accueil.
    <a
      href="/api/auth/42"
      className="border-[3px] border-ink bg-stone-950 px-4 py-2 text-center text-lg font-semibold text-parchment shadow-[0_4px_0_var(--color-ink)] hover:bg-stone-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-gold-300"
    >
      {/* « 42 » dans une police normale : dans la police pixel, le 2 ressemble à un 8. */}
      Se connecter avec <span className="font-[system-ui,sans-serif] font-bold">42</span>
    </a>
  );
}

// ---------- Profil ----------

function Profile({ me }: { me: Me }) {
  const [username, setUsername] = useState(me.username);
  const [saved, setSaved] = useState(false);
  const { run, pending, error } = useAction();
  const cleanName = username.trim().normalize('NFC'); // comme le serveur (lettres accentuées « décomposées »)

  function submitName(event: FormEvent) {
    event.preventDefault();
    setSaved(false);
    void run(async () => {
      const problem = checkUsername(cleanName) ?? (await rename(cleanName));
      setSaved(problem === null);
      return problem;
    });
  }

  function chooseAvatar(file: File | undefined) {
    setSaved(false);
    if (!file) return;
    void run(() => {
      if (!(AVATAR_TYPES as readonly string[]).includes(file.type)) return 'L’avatar doit être une image PNG, JPEG ou WebP.';
      if (file.size > AVATAR_MAX_BYTES) return 'Image trop lourde (2 Mo au plus).';
      return uploadAvatar(file);
    });
  }

  return (
    <div className="panel flex flex-col gap-5 p-6">
      <h2 className="title-gothic text-5xl">Mon profil</h2>

      {/* flex-wrap : sur un écran étroit, les héros et le bouton passent sous le grand avatar. */}
      <div className="flex flex-wrap items-center gap-4">
        <Avatar me={me} size={96} />
        <div className="flex min-w-0 flex-col gap-2">
          <fieldset>
            <legend className="mb-1 text-sm font-semibold">Choisissez votre avatar</legend>
            <div className="flex gap-2">
              {HEROES.map((hero) => {
                // Choisi : seulement s'il n'y a pas d'image envoyée (sinon c'est l'image qu'on voit).
                const selected = !me.avatarUrl && me.avatarHero === hero;
                return (
                  <button
                    key={hero}
                    type="button"
                    aria-pressed={selected}
                    aria-label={HERO_NAMES[hero]}
                    title={HERO_NAMES[hero]}
                    disabled={pending}
                    onClick={() => {
                      setSaved(false);
                      if (!selected) void run(() => chooseHero(hero));
                    }}
                    className={`flex h-12 w-12 items-end justify-center overflow-hidden border-[3px] focus:outline-none focus-visible:ring-4 focus-visible:ring-gold-300 ${selected ? 'border-gold-400 bg-gold-500/30' : 'border-ink bg-stone-700 hover:bg-stone-600'}`}
                  >
                    <Sprite id={hero} height={38} />
                  </button>
                );
              })}
            </div>
          </fieldset>
          {/* Le vrai champ fichier est caché : le label sert de bouton, et reste utilisable au clavier.
              Les formats acceptés sont dans l'infobulle ; un fichier refusé affiche de toute façon un message clair. */}
          <label title="PNG, JPEG ou WebP, 2 Mo au plus" className="cursor-pointer whitespace-nowrap border-[3px] border-ink bg-stone-600 px-3 py-1 text-center font-semibold shadow-[0_3px_0_var(--color-ink)] focus-within:ring-4 focus-within:ring-gold-300 hover:bg-stone-700">
            Importer une image
            <input
              type="file"
              name="avatar"
              accept={AVATAR_TYPES.join(',')}
              disabled={pending}
              className="sr-only"
              onChange={(e) => {
                chooseAvatar(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>

      <form onSubmit={submitName} className="flex flex-col gap-2" noValidate>
        <Field label="Pseudo" name="username" autoComplete="username" maxLength={NAME_MAX_LENGTH} value={username} onChange={setUsername} invalid={username !== '' && checkUsername(cleanName) !== null} />
        <Button type="submit" variant="secondary" disabled={pending || cleanName === me.username}>
          Enregistrer le pseudo
        </Button>
      </form>
      {saved && (
        <p role="status" className="text-emerald-400">
          Pseudo enregistré.
        </p>
      )}

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-parchment/85">
        <dt>Email</dt>
        <dd className="truncate">{me.email}</dd>
        <dt>Connexion</dt>
        <dd>{me.fortyTwo ? 'Intra 42' : 'Email et mot de passe'}</dd>
      </dl>

      <ErrorMessage error={error} />
      <Button variant="danger" disabled={pending} onClick={() => void run(logout)}>
        Se déconnecter
      </Button>
    </div>
  );
}

// ---------- Petits outils ----------

const INPUT = 'border-[3px] border-ink bg-parchment px-3 py-2 text-lg text-ink outline-none focus:ring-4 focus:ring-gold-300 aria-invalid:border-blood-500';

function Field({
  label,
  hint,
  value,
  onChange,
  invalid = false,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> & {
  label: string;
  /** Obligatoire : Chrome signale un champ sans `name` ni `id`, et l'autoremplissage s'en sert. */
  name: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
}) {
  const hintId = useId();
  return (
    <label className="flex flex-col gap-1">
      <span className="font-semibold">{label}</span>
      <input
        {...props}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={invalid}
        aria-describedby={hint ? hintId : undefined}
        className={INPUT}
      />
      {hint && (
        <span id={hintId} className="text-sm text-parchment/70">
          {hint}
        </span>
      )}
    </label>
  );
}
