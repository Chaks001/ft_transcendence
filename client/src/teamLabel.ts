// Nom d'un groupe en course : « Les Lions » n'a pas de sens pour un groupe d'une seule personne.

/**
 * Ce qu'on affiche pour un groupe : le pseudo de son joueur s'il est seul, sinon le nom du groupe.
 * `single` sert à accorder les phrases (« remporte » ou « remportent »).
 */
export function teamLabel(teamName: string, players: { name: string }[]): { label: string; single: boolean } {
  const single = players.length === 1;
  return { label: single ? players[0].name : teamName, single };
}
