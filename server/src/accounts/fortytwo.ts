// Connexion avec l'intra 42 (OAuth 2.0, « authorization code »).
// 1. Le navigateur part sur l'intra avec notre identifiant d'application et un `state` aléatoire.
// 2. Le joueur accepte ; l'intra le renvoie vers notre callback avec un `code`.
// 3. Le serveur échange ce code (avec le secret, que le navigateur ne voit jamais) contre un jeton,
//    puis lit le profil du joueur avec ce jeton.

const AUTHORIZE_URL = 'https://api.intra.42.fr/oauth/authorize';
const TOKEN_URL = 'https://api.intra.42.fr/oauth/token';
const PROFILE_URL = 'https://api.intra.42.fr/v2/me';
const TIMEOUT_MS = 10_000;

export interface FortyTwoConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export interface FortyTwoProfile {
  id: number;
  login: string;
  email: string;
}

/** Réglages lus dans l'environnement (fichier .env), ou null si l'application 42 n'est pas configurée. */
export function fortyTwoConfig(): FortyTwoConfig | null {
  const { FT_CLIENT_ID: clientId, FT_CLIENT_SECRET: clientSecret, FT_REDIRECT_URI: redirectUri } = process.env;
  return clientId && clientSecret && redirectUri ? { clientId, clientSecret, redirectUri } : null;
}

/** Adresse de la page de l'intra où le joueur accepte de se connecter. */
export function authorizeUrl(config: FortyTwoConfig, state: string): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: 'public',
    state,
  });
  return `${AUTHORIZE_URL}?${params}`;
}

/** Échange le code contre un jeton, puis lit le profil. Lance une erreur si l'intra refuse ou ne répond pas. */
export async function fetchProfile(config: FortyTwoConfig, code: string): Promise<FortyTwoProfile> {
  const tokenResponse = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      redirect_uri: config.redirectUri,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!tokenResponse.ok) throw new Error(`intra 42 : jeton refusé (${tokenResponse.status})`);
  const { access_token: token } = (await tokenResponse.json()) as { access_token?: unknown };
  if (typeof token !== 'string') throw new Error('intra 42 : réponse sans jeton');

  const profileResponse = await fetch(PROFILE_URL, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!profileResponse.ok) throw new Error(`intra 42 : profil refusé (${profileResponse.status})`);
  const profile = (await profileResponse.json()) as Partial<FortyTwoProfile>;
  if (typeof profile.id !== 'number' || typeof profile.login !== 'string' || typeof profile.email !== 'string') {
    throw new Error('intra 42 : profil incomplet');
  }
  return { id: profile.id, login: profile.login, email: profile.email };
}
