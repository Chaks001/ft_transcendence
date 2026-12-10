// Petites textures dessinées en code : halo de lumière, voiles sombres (bords, plafond), chaîne, étincelle, applique murale.

import Phaser from 'phaser';

function canvasTexture(scene: Phaser.Scene, key: string, width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  if (scene.textures.exists(key)) return;
  const texture = scene.textures.createCanvas(key, width, height)!;
  draw(texture.getContext());
  texture.refresh();
}

export function createTextures(scene: Phaser.Scene) {
  // Halo rond, blanc au centre : teinté et additionné pour les torches, l'ange, les coups.
  canvasTexture(scene, 'glow', 128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });

  // Voile sombre sur les bords de l'écran.
  canvasTexture(scene, 'vignette', 480, 270, (ctx) => {
    const g = ctx.createRadialGradient(240, 150, 60, 240, 150, 300);
    g.addColorStop(0, 'rgba(8,6,12,0)');
    g.addColorStop(0.6, 'rgba(8,6,12,0.25)');
    g.addColorStop(1, 'rgba(8,6,12,0.85)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 480, 270);
  });

  // Dégradé vertical : le haut de la voûte se perd dans le noir.
  canvasTexture(scene, 'shade-top', 4, 128, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(8,6,12,1)');
    g.addColorStop(1, 'rgba(8,6,12,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 128);
  });

  // Maillon de chaîne en pixels (répété verticalement).
  canvasTexture(scene, 'chain', 6, 10, (ctx) => {
    ctx.fillStyle = '#4a4452';
    ctx.fillRect(1, 0, 4, 6);
    ctx.fillStyle = '#15121b';
    ctx.fillRect(2, 1, 2, 4);
    ctx.fillStyle = '#6b6476';
    ctx.fillRect(2, 6, 2, 4);
  });

  // Carré de 2 pixels : poussière, étincelles, éclats.
  canvasTexture(scene, 'pixel', 2, 2, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 2, 2);
  });

  // Support de torche en fer.
  canvasTexture(scene, 'sconce', 8, 14, (ctx) => {
    ctx.fillStyle = '#2a2430';
    ctx.fillRect(2, 4, 4, 10);
    ctx.fillStyle = '#5a4a3a';
    ctx.fillRect(0, 2, 8, 3);
    ctx.fillStyle = '#7a5f3e';
    ctx.fillRect(1, 0, 6, 2);
  });
}
