import { useEffect, useRef } from 'react';
import Phaser from 'phaser';
import { CorridorScene, HEIGHT, WIDTH } from './CorridorScene';

/** Le couloir d'un groupe, dessiné par Phaser. `primary` : groupe du joueur (avec les sons). */
export default function GameCanvas({ team, primary }: { team: number; primary: boolean }) {
  const parent = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let game: Phaser.Game | null = null;
    let cancelled = false;
    // Phaser écrit les noms avec la police du jeu : on attend qu'elle soit chargée.
    void document.fonts.load('16px "Pixelify Sans"').finally(() => {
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
