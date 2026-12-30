import { useEffect, useRef } from 'react';
import Phaser from 'phaser';
import { CorridorScene, HEIGHT, WIDTH } from './CorridorScene';

/** Le couloir d'un groupe, dessiné par Phaser. `primary` : groupe du joueur (avec les sons). */
export default function GameCanvas({ team, primary }: { team: number; primary: boolean }) {
  const parent = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let game: Phaser.Game | null = null;
    let cancelled = false;
    // Phaser écrit les noms avec la police du jeu : on attend qu'elle soit chargée. Si elle ne se charge pas, le jeu démarre
    // quand même, avec une autre police (avant : « finally » laissait l'échec sans traitement, erreur dans la console).
    void document.fonts.load('16px "Pixelify Sans"').catch(() => []).then(() => {
      if (cancelled || !parent.current) return;
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: parent.current,
        width: WIDTH,
        height: HEIGHT,
        pixelArt: true,
        backgroundColor: '#0c0a10',
        scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
        audio: { noAudio: true },
        // Le couloir ne se joue pas à la souris ni au doigt. Sans cela, Phaser annule le toucher sur le canevas :
        // sur un téléphone, glisser le doigt sur le couloir ne faisait pas défiler la page.
        input: { keyboard: false, mouse: false, touch: false, gamepad: false },
        banner: false,
        scene: new CorridorScene(team, primary),
      });
      // En développement seulement : accès aux scènes depuis la console pour déboguer.
      if (import.meta.env.DEV) Object.assign(window, { [`__corridor${team}`]: game });
    });
    return () => {
      cancelled = true;
      game?.destroy(true);
    };
  }, [team, primary]);

  return <div ref={parent} className="aspect-[2/1] w-full overflow-hidden bg-[#0c0a10]" />;
}
