// Le couloir du donjon d'un groupe : décor qui défile sur trois plans, héros à gauche, monstre ou ange à droite.
// La scène ne décide de rien : elle suit l'état envoyé par le serveur (net/store.ts) et joue les animations
// à chaque changement d'étape (`beat`).

import Phaser from 'phaser';
import { monsterInfo, type BiomeId, type MonsterView, type TeamPlayerView, type TeamView } from '@quiz/shared';
import { getState, subscribe } from '../net/store';
import { playAngel, playBadAnswer, playGoodAnswer, playHurt, playMonsterDeath, playParry, playSlash } from '../sound';
import { Character, createCharacterAnims, preloadCharacters, type CharacterId } from './art/characters';
import { createTextures } from './art/textures';

export const WIDTH = 960;
export const HEIGHT = 480;
/** Ligne des pieds des personnages. */
const FLOOR_Y = 400;
/** Taille d'affichage des tuiles du décor (16 px dans le pack). */
const TILE_SCALE = 3;
/** Haut du mur principal ; au-dessus, la voûte lointaine. */
const WALL_TOP = 44;
const FLOOR_TOP = 344;
/** Distance parcourue entre deux rencontres. */
const WALK_DISTANCE = 900;
/** Vitesse relative des plans : lointain, mur, sol (et personnages), premier plan. */
const SPEED = { far: 0.35, wall: 0.85, floor: 1, front: 1.6 };
const MONSTER_X = { minion: 720, boss: 740, final: 770 };
const ANGEL_X = 720;
const TORCH_SPACING = 384;
const COLUMN_SPACING = 576;
const CHAIN_SPACING = 420;
/** Écart entre les monstres d'un groupe (le premier est le plus proche des héros). */
const PACK_SPACING = 62;

/** Plan du fond d'une région en plein air (forêt, désert). Les images sont affichées 2 fois plus grandes. */
interface Backdrop {
  /** Image dans /assets/biomes/<région>/ (préparée par tools/build_biomes.py). */
  key: string;
  y: number;
  height: number;
  /** Vitesse de défilement par rapport au sol : les plans lointains bougent moins. */
  speed: number;
  /** Première ligne de l'image affichée, pour cadrer. */
  offsetY?: number;
  /** Défilement tout seul, en pixels par seconde (les nuages). */
  drift?: number;
}
type OutdoorBiome = Exclude<BiomeId, 'castle'>;
const BACKDROP_SCALE = 2;
/** Plans de chaque région, du plus lointain au plus proche. */
const BACKDROPS: Record<OutdoorBiome, Backdrop[]> = {
  forest: [
    { key: 'sky', y: 0, height: HEIGHT, speed: 0.05 },
    { key: 'far', y: 0, height: HEIGHT, speed: 0.2 },
    { key: 'mid', y: 0, height: HEIGHT, speed: 0.4 },
    { key: 'trees', y: FLOOR_TOP + 16 - 208 * BACKDROP_SCALE, height: 208 * BACKDROP_SCALE, speed: 0.7 },
    { key: 'ground', y: FLOOR_TOP, height: 64 * BACKDROP_SCALE, speed: 1 },
  ],
  desert: [
    { key: 'sky', y: 0, height: FLOOR_TOP, speed: 0.05, offsetY: 90 },
    { key: 'clouds', y: 0, height: FLOOR_TOP, speed: 0.12, offsetY: 90, drift: 4 },
    { key: 'dunes', y: 0, height: FLOOR_TOP, speed: 0.35, offsetY: 90 },
    { key: 'bushes', y: FLOOR_TOP + 10 - 72 * BACKDROP_SCALE, height: 72 * BACKDROP_SCALE, speed: 0.8 },
    { key: 'ground', y: FLOOR_TOP, height: HEIGHT - FLOOR_TOP, speed: 1 },
  ],
};
/** Ce qui flotte dans l'air : poussière dans la lumière des torches, lucioles, grains de sable. */
const DUST_TINT: Record<BiomeId, number> = { castle: 0xffe2b0, forest: 0xc8ff6a, desert: 0xfff0c8 };

interface MonsterGroup {
  view: MonsterView;
  /** Monstres encore debout, le premier devant. `homeX` : sa place au repos. */
  members: { sprite: Character; homeX: number }[];
  hearts: Phaser.GameObjects.Image[];
  name: Phaser.GameObjects.Text;
  /** Place du premier monstre. */
  restX: number;
}

interface HeroSprite {
  player: TeamPlayerView;
  /** Place du héros au repos. */
  homeX: number;
  homeY: number;
  sprite: Character;
  label: Phaser.GameObjects.Text;
  bubble: Phaser.GameObjects.Text;
}

export class CorridorScene extends Phaser.Scene {
  /** Distance totale parcourue par le groupe (fait défiler le décor). */
  private distance = 0;
  private far!: Phaser.GameObjects.TileSprite;
  private wall!: Phaser.GameObjects.TileSprite;
  private floor!: Phaser.GameObjects.TileSprite;
  private torches: { x: number; sconce: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image; flame: Phaser.GameObjects.Particles.ParticleEmitter }[] = [];
  private columns: { x: number; image: Phaser.GameObjects.Image }[] = [];
  private chains: { x: number; image: Phaser.GameObjects.TileSprite }[] = [];
  /** Tout ce qui n'appartient qu'au château (murs, torches, colonnes, chaînes). */
  private castleDecor: (Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible)[] = [];
  private backdrops = {} as Record<OutdoorBiome, { layer: Backdrop; sprite: Phaser.GameObjects.TileSprite }[]>;
  private dust!: Phaser.GameObjects.Particles.ParticleEmitter;

  private heroes = new Map<string, HeroSprite>();
  private monster: MonsterGroup | null = null;
  private biome: BiomeId | null = null;
  private angel: { sprite: Phaser.GameObjects.Sprite; glow: Phaser.GameObjects.Image; rays: Phaser.GameObjects.Image; restX: number } | null = null;
  private walkTween: Phaser.Tweens.Tween | null = null;
  private flash!: Phaser.GameObjects.Rectangle;

  private lastView: TeamView | undefined;
  private lastBeat = -1;
  private lastStep = -1;

  /**
   * `team` : groupe affiché. `primary` : vrai pour le groupe du joueur (les sons ne sont joués que pour lui).
   */
  constructor(
    private readonly team: number,
    private readonly primary: boolean,
  ) {
    super({ key: `corridor-${team}` });
  }

  preload() {
    preloadCharacters(this);
    for (const name of ['wall', 'floor', 'column', 'heart-full', 'heart-empty']) this.load.image(name, `/assets/decor/${name}.png`);
    this.load.spritesheet('angel', '/assets/decor/angel.png', { frameWidth: 16, frameHeight: 16 });
    for (const biome of Object.keys(BACKDROPS) as OutdoorBiome[])
      for (const { key } of BACKDROPS[biome]) this.load.image(`${biome}-${key}`, `/assets/biomes/${biome}/${key}.png`);
  }

  create() {
    createTextures(this);
    createCharacterAnims(this);
    if (!this.anims.exists('angel-idle'))
      this.anims.create({ key: 'angel-idle', frames: this.anims.generateFrameNumbers('angel', { start: 0, end: 3 }), frameRate: 6, repeat: -1 });

    this.buildDecor();
    this.flash = this.add.rectangle(0, 0, WIDTH, HEIGHT, 0xff2020, 0).setOrigin(0).setDepth(900);
    this.add.image(0, 0, 'vignette').setOrigin(0).setDisplaySize(WIDTH, HEIGHT).setDepth(950);

    const unsubscribe = subscribe(() => this.sync());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
    this.events.once(Phaser.Scenes.Events.DESTROY, unsubscribe);
    this.sync();
  }

  private view(): TeamView | undefined {
    return getState().game?.teams.find((t) => t.team === this.team);
  }

  // ---------- Décor ----------

  private buildDecor() {
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0c0a10).setOrigin(0);
    // ----- Château -----
    // Plan lointain : la voûte, plus petite et plus sombre.
    this.far = this.add.tileSprite(0, 0, WIDTH, 170, 'wall').setOrigin(0).setTileScale(2).setTint(0x3b3148);
    const shade = this.add.image(0, 0, 'shade-top').setOrigin(0).setDisplaySize(WIDTH, 100);
    // Mur du couloir.
    this.wall = this.add.tileSprite(0, WALL_TOP, WIDTH, FLOOR_TOP - WALL_TOP, 'wall').setOrigin(0).setTileScale(TILE_SCALE).setTint(0xb8aec8);
    // Sol.
    this.floor = this.add.tileSprite(0, FLOOR_TOP, WIDTH, HEIGHT - FLOOR_TOP, 'floor').setOrigin(0).setTileScale(TILE_SCALE).setTint(0x9a90a8);
    // Ombre au pied du mur.
    const footShadow = this.add.rectangle(0, FLOOR_TOP, WIDTH, 10, 0x000000, 0.35).setOrigin(0);
    this.castleDecor.push(this.far, shade, this.wall, this.floor, footShadow);

    // Torches accrochées au mur : flamme, halo qui vacille.
    for (let x = 160; x < WIDTH + TORCH_SPACING; x += TORCH_SPACING) {
      const glow = this.add.image(x, 0, 'glow').setTint(0xff9a3c).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.55).setScale(3.2);
      const sconce = this.add.image(x, 0, 'sconce').setScale(TILE_SCALE);
      const flame = this.add.particles(x, 0, 'pixel', {
        lifespan: 520,
        speedY: { min: -60, max: -30 },
        speedX: { min: -8, max: 8 },
        scale: { start: 2.6, end: 0.4 },
        alpha: { start: 1, end: 0 },
        tint: [0xfff1a8, 0xffb547, 0xff6a2a],
        frequency: 28,
        blendMode: Phaser.BlendModes.ADD,
      });
      this.tweens.add({ targets: glow, alpha: 0.4, scale: 2.9, duration: 120 + Math.random() * 160, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      this.torches.push({ x, sconce, glow, flame });
      this.castleDecor.push(sconce, glow, flame);
    }

    // Colonnes posées devant le mur.
    for (let x = 40; x < WIDTH + COLUMN_SPACING; x += COLUMN_SPACING) {
      const image = this.add.image(x, FLOOR_TOP + 14, 'column').setOrigin(0.5, 1).setScale(TILE_SCALE).setTint(0xc8bed6);
      this.columns.push({ x, image });
      this.castleDecor.push(image);
    }

    // ----- Forêt et désert : cachés tant que le groupe n'y est pas -----
    for (const biome of Object.keys(BACKDROPS) as OutdoorBiome[]) {
      this.backdrops[biome] = BACKDROPS[biome].map((layer) => {
        const sprite = this.add.tileSprite(0, layer.y, WIDTH, layer.height, `${biome}-${layer.key}`).setOrigin(0).setTileScale(BACKDROP_SCALE).setVisible(false);
        sprite.tilePositionY = layer.offsetY ?? 0;
        return { layer, sprite };
      });
    }

    // Poussière qui flotte dans la lumière.
    this.dust = this.add.particles(0, 0, 'pixel', {
      x: { min: 0, max: WIDTH },
      y: { min: 60, max: FLOOR_TOP },
      lifespan: 6000,
      speedX: { min: -6, max: 6 },
      speedY: { min: -4, max: 4 },
      alpha: { start: 0, end: 0.5, ease: 'Sine.inOut' },
      scale: { min: 0.5, max: 1 },
      tint: 0xffe2b0,
      frequency: 220,
      blendMode: Phaser.BlendModes.ADD,
    }).setDepth(800);

    // Premier plan : chaînes qui pendent de la voûte et passent devant tout.
    for (let x = 90; x < WIDTH + CHAIN_SPACING; x += CHAIN_SPACING) {
      const length = 30 + ((x * 7) % 70);
      const image = this.add.tileSprite(x, 0, 6, length, 'chain').setOrigin(0.5, 0).setScale(3).setDepth(850).setTint(0x8a8296);
      this.chains.push({ x, image });
      this.castleDecor.push(image);
    }
    this.placeDecor();
  }

  /** Montre le décor d'une région ; avec un fondu au noir quand le groupe change de région. */
  private setBiome(biome: BiomeId, fade: boolean) {
    if (biome === this.biome) return;
    this.biome = biome;
    const apply = () => {
      for (const object of this.castleDecor) object.setVisible(biome === 'castle');
      for (const id of Object.keys(this.backdrops) as OutdoorBiome[]) for (const { sprite } of this.backdrops[id]) sprite.setVisible(id === biome);
      this.dust.particleTint = DUST_TINT[biome];
    };
    if (!fade) return apply();
    const camera = this.cameras.main;
    camera.fadeOut(350, 0, 0, 0);
    camera.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      apply();
      camera.fadeIn(450, 0, 0, 0);
    });
  }

  /** Place chaque plan du décor selon la distance parcourue. */
  private placeDecor() {
    const d = this.distance;
    this.far.tilePositionX = (d * SPEED.far) / 2;
    this.wall.tilePositionX = (d * SPEED.wall) / TILE_SCALE;
    this.floor.tilePositionX = (d * SPEED.floor) / TILE_SCALE;
    const wrap = (x: number, speed: number, spacing: number, count: number) => {
      const span = spacing * count;
      return Phaser.Math.Wrap(x - d * speed, -spacing / 2, span - spacing / 2);
    };
    const torchY = WALL_TOP + 108;
    for (const t of this.torches) {
      const x = wrap(t.x, SPEED.wall, TORCH_SPACING, this.torches.length);
      t.glow.setPosition(x, torchY);
      t.sconce.setPosition(x, torchY + 18);
      t.flame.setPosition(x, torchY);
    }
    for (const c of this.columns) c.image.x = wrap(c.x, SPEED.floor, COLUMN_SPACING, this.columns.length);
    for (const c of this.chains) c.image.x = wrap(c.x, SPEED.front, CHAIN_SPACING, this.chains.length);
  }

  // ---------- Suivi de l'état ----------

  private sync() {
    const view = this.view();
    // Le store change aussi pour d'autres raisons (ping, autre groupe) : rien à faire si ce groupe n'a pas bougé.
    if (!view || view === this.lastView) return;
    this.lastView = view;
    this.syncHeroes(view);
    this.updateBubbles(view);
    if (view.beat === this.lastBeat) {
      this.updateMonsterHearts(view);
      return;
    }
    const first = this.lastBeat === -1;
    this.lastBeat = view.beat;
    this.onPhase(view, first);
  }

  /** Crée, place et retire les héros selon les joueurs du groupe. */
  private syncHeroes(view: TeamView) {
    const you = getState().playerId;
    const ids = new Set(view.players.map((p) => p.id));
    for (const [id, hero] of this.heroes) {
      if (ids.has(id)) continue;
      // Un héros qui part pendant un bond : on arrête son tween avant de le détruire.
      this.tweens.killTweensOf(hero.sprite);
      hero.sprite.destroy();
      hero.label.destroy();
      hero.bubble.destroy();
      this.heroes.delete(id);
    }
    view.players.forEach((player, index) => {
      let hero = this.heroes.get(player.id);
      if (!hero) {
        const sprite = new Character(this, player.hero, 0, 0);
        const label = this.add
          .text(0, 0, player.name, { fontFamily: '"Pixelify Sans"', fontSize: '15px', color: player.id === you ? '#f5c95b' : '#ecdcb4', stroke: '#120e16', strokeThickness: 4 })
          .setOrigin(0.5, 1)
          .setDepth(700);
        const bubble = this.add
          .text(0, 0, '', { fontFamily: '"Pixelify Sans"', fontSize: '18px', color: '#120e16', backgroundColor: '#ecdcb4', padding: { x: 5, y: 1 } })
          .setOrigin(0.5, 1)
          .setDepth(710)
          .setVisible(false);
        hero = { player, sprite, label, bubble, homeX: 0, homeY: 0 };
        this.heroes.set(player.id, hero);
      }
      hero.player = player;
      // Deux rangs en quinconce : le rang du fond est un peu plus haut.
      const x = 420 - index * 80;
      const y = FLOOR_Y - (index % 2) * 18 - hero.sprite.info.lift;
      hero.homeX = x;
      hero.homeY = y;
      // Pas pendant un bond vers le monstre : le héros revient lui-même à `homeX` à la fin du bond.
      if (!this.tweens.isTweening(hero.sprite)) hero.sprite.setPosition(x, y);
      hero.sprite.setDepth(y);
      hero.sprite.setAlpha(player.connected ? 1 : 0.45);
    });
  }

  /** À chaque image : les plans du fond défilent, les noms et les bulles suivent les personnages. */
  update(time: number) {
    for (const layers of Object.values(this.backdrops))
      for (const { layer, sprite } of layers)
        if (sprite.visible) sprite.tilePositionX = (this.distance * layer.speed + (time / 1000) * (layer.drift ?? 0)) / BACKDROP_SCALE;
    for (const hero of this.heroes.values()) {
      hero.label.setPosition(hero.sprite.x, hero.sprite.headY - 8);
      hero.bubble.setPosition(hero.sprite.x, hero.sprite.headY - 30);
    }
    this.layoutMonsterUi();
  }

  /** Bulle au-dessus de chaque héros pendant un vote : « … » en réflexion, « ✔ » une fois le vote envoyé. */
  private updateBubbles(view: TeamView) {
    const voting = view.phase === 'question';
    for (const hero of this.heroes.values()) {
      hero.bubble.setVisible(voting);
      const text = hero.player.voted ? '✔' : '…';
      // Changer la couleur redessine le texte : seulement quand le vote change.
      if (!voting || hero.bubble.text === text) continue;
      hero.bubble.setText(text);
      hero.bubble.setBackgroundColor(hero.player.voted ? '#5fd38a' : '#ecdcb4');
    }
  }

  private onPhase(view: TeamView, first: boolean) {
    const newStep = view.step !== this.lastStep;
    this.lastStep = view.step;
    // Animations pas finies (onglet en arrière-plan, petit retard) : chacun reprend sa place tout de suite.
    if (view.phase !== 'walk' && this.walkTween?.isPlaying()) this.walkTween.complete();
    this.resetActors();
    this.setBiome(view.path[view.step].biome, !first && view.phase === 'walk');
    switch (view.phase) {
      case 'walk':
        this.startWalk(view, first);
        break;
      case 'question':
      case 'angel':
        if (first || newStep) this.placeEncounter(view);
        this.heroesLoop('idle');
        if (view.phase === 'angel' && !first && this.primary) playAngel();
        break;
      case 'reveal':
        if (first) this.placeEncounter(view);
        if (!first) this.playReveal(view);
        break;
      case 'angelReveal':
        if (first) this.placeEncounter(view);
        this.playAngelGift(view.angelGift !== 'nothing');
        break;
      case 'won':
        if (first) this.placeEncounter(view);
        this.playVictory();
        break;
      case 'lost':
        if (first) this.placeEncounter(view);
        this.playDefeat(first);
        break;
    }
  }

  /** Arrête les bonds en cours : héros et monstre reviennent à leur place, tournés du bon côté. */
  private resetActors() {
    for (const hero of this.heroes.values()) {
      if (!this.tweens.isTweening(hero.sprite)) continue;
      this.tweens.killTweensOf(hero.sprite);
      hero.sprite.setPosition(hero.homeX, hero.homeY).setFlipX(false);
    }
    // Les monstres vaincus ne sont plus dans `members` : ils finissent de disparaître.
    for (const { sprite, homeX } of this.monster?.members ?? []) {
      if (!this.tweens.isTweening(sprite)) continue;
      this.tweens.killTweensOf(sprite);
      sprite.setX(homeX).setFlipX(true);
    }
  }

  // ---------- Marche ----------

  private heroesLoop(anim: 'idle' | 'run') {
    for (const hero of this.heroes.values()) hero.sprite.playLoop(anim);
  }

  /** Le groupe avance : le décor défile et la rencontre suivante arrive de la droite. */
  private startWalk(view: TeamView, first: boolean) {
    this.walkTween?.stop();
    this.removeMonster(!first);
    this.removeAngel();
    // Rejoint en cours de marche (reconnexion) : on ne fait que la fin du trajet.
    const progress = first ? 1 - view.phaseRemainingMs / view.phaseDurationMs : 0;
    this.placeEncounter(view, WALK_DISTANCE * (1 - progress));
    this.heroesLoop('run');
    const start = this.distance;
    const target = start + WALK_DISTANCE * (1 - progress);
    const duration = Math.max(200, view.phaseRemainingMs - 250);
    const walker = { d: start };
    this.walkTween = this.tweens.add({
      targets: walker,
      d: target,
      duration,
      ease: 'Sine.inOut',
      onUpdate: () => {
        const moved = walker.d - this.distance;
        this.distance = walker.d;
        this.placeDecor();
        for (const { sprite } of this.monster?.members ?? []) sprite.x -= moved * SPEED.floor;
        if (this.angel) {
          this.angel.sprite.x -= moved;
          this.angel.glow.x = this.angel.rays.x = this.angel.sprite.x;
        }
      },
      onComplete: () => {
        this.distance = target;
        this.placeDecor();
        this.heroesLoop('idle');
        for (const member of this.monster?.members ?? []) member.sprite.x = member.homeX;
        if (this.angel) this.angel.sprite.x = this.angel.glow.x = this.angel.rays.x = this.angel.restX;
      },
    });
  }

  // ---------- Monstre et ange ----------

  /** Met en place la rencontre de l'étape en cours, décalée de `offset` pixels vers la droite. */
  private placeEncounter(view: TeamView, offset = 0) {
    const step = view.path[view.step];
    if (step.kind === 'angel') {
      this.removeMonster(false);
      if (!this.angel) this.createAngel(ANGEL_X + offset);
      return;
    }
    this.removeAngel();
    if (!view.monster) return;
    if (this.monster && this.monster.view.id === view.monster.id) {
      this.updateMonsterHearts(view);
      return;
    }
    this.removeMonster(false);
    const { sprite: characterId, size = 1, glow } = monsterInfo(view.monster.id);
    const restX = MONSTER_X[view.monster.rank];
    // Un groupe : autant de monstres que de cœurs restants (1 cœur chacun), en quinconce derrière le premier.
    const standing = view.monster.count > 1 ? view.monster.hearts : 1;
    // Groupe déjà vaincu (page rechargée pendant le dévoilement) : rien à dessiner. Avant, le nom et les cœurs
    // restaient seuls dans le coin en haut à gauche, faute de monstre à suivre.
    if (standing === 0) return;
    const members = Array.from({ length: standing }, (_, i) => {
      const homeX = restX + i * PACK_SPACING;
      const y = FLOOR_Y - 2 - (i % 2) * 16;
      const sprite = new Character(this, characterId as CharacterId, homeX + offset, y, true, size);
      sprite.setDepth(y + 1);
      // Halo (WebGL seulement ; sans lui le monstre reste visible, juste moins détaché du fond).
      if (glow !== undefined) sprite.preFX?.addGlow(glow, 3, 0, false, 0.1, 8);
      return { sprite, homeX };
    });
    const name = this.add
      .text(0, 0, view.monster.count > 1 ? `${view.monster.name} ×${view.monster.count}` : view.monster.name, {
        fontFamily: '"Pixelify Sans"',
        fontSize: view.monster.rank === 'minion' ? '16px' : '20px',
        color: view.monster.rank === 'final' ? '#ff8a7a' : '#ecdcb4',
        stroke: '#120e16',
        strokeThickness: 5,
      })
      .setOrigin(0.5, 1)
      .setDepth(720);
    const hearts = Array.from({ length: view.monster.maxHearts }, () => this.add.image(0, 0, 'heart-full').setScale(2).setDepth(720));
    this.monster = { view: view.monster, members, hearts, name, restX };
    this.updateMonsterHearts(view);
  }

  /** Cœurs et nom au-dessus du monstre (appelé à chaque image). */
  private layoutMonsterUi() {
    if (!this.monster || this.monster.members.length === 0) return;
    const { members, hearts, name } = this.monster;
    const x = members.reduce((sum, m) => sum + m.sprite.x, 0) / members.length;
    const top = Math.min(...members.map((m) => m.sprite.headY)) - 14;
    hearts.forEach((heart, i) => heart.setPosition(x + (i - (hearts.length - 1) / 2) * 30, top));
    name.setPosition(x, top - 16);
  }

  private updateMonsterHearts(view: TeamView) {
    if (!this.monster || !view.monster || view.monster.id !== this.monster.view.id) return;
    this.monster.view = view.monster;
    this.monster.hearts.forEach((heart, i) => heart.setTexture(i < view.monster!.hearts ? 'heart-full' : 'heart-empty'));
  }

  private removeMonster(fade: boolean) {
    if (!this.monster) return;
    const { members, hearts, name } = this.monster;
    this.monster = null;
    const parts = [...members.map((m) => m.sprite), name, ...hearts];
    if (fade) this.tweens.add({ targets: parts, alpha: 0, duration: 300, onComplete: () => parts.forEach((p) => p.destroy()) });
    else {
      this.tweens.killTweensOf(parts);
      parts.forEach((p) => p.destroy());
    }
  }

  private createAngel(x: number) {
    const y = FLOOR_Y - 110;
    const rays = this.add.image(x, y, 'glow').setTint(0xfff3c0).setBlendMode(Phaser.BlendModes.ADD).setScale(2.6, 5).setAlpha(0.35).setDepth(FLOOR_Y - 1);
    const glow = this.add.image(x, y, 'glow').setTint(0xffe9a0).setBlendMode(Phaser.BlendModes.ADD).setScale(2.4).setAlpha(0.8).setDepth(FLOOR_Y);
    const sprite = this.add.sprite(x, y, 'angel').setScale(5).setFlipX(true).setDepth(FLOOR_Y + 1).play('angel-idle');
    this.tweens.add({ targets: [sprite, glow], y: y - 12, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    this.tweens.add({ targets: glow, alpha: 0.55, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    // Sa place est toujours ANGEL_X : `x` est plus à droite quand il arrive pendant la marche.
    this.angel = { sprite, glow, rays, restX: ANGEL_X };
  }

  private removeAngel() {
    if (!this.angel) return;
    const { sprite, glow, rays } = this.angel;
    this.angel = null;
    for (const part of [sprite, glow, rays]) {
      this.tweens.killTweensOf(part);
      part.destroy();
    }
  }

  // ---------- Combat ----------

  private playReveal(view: TeamView) {
    const reveal = view.reveal;
    const monster = this.monster;
    const front = monster?.members[0];
    if (!reveal || !monster || !front) return;
    const heroes = [...this.heroes.values()];
    if (this.primary && reveal.outcome !== 'parry') (reveal.outcome === 'hit' ? playGoodAnswer : playBadAnswer)();

    if (reveal.outcome === 'hit') {
      // Les héros frappent l'un après l'autre, puis les monstres encaissent.
      heroes.forEach((hero, i) => {
        // Chaque héros bondit vers le premier monstre, frappe, puis revient à sa place.
        const reach = front.homeX - 120 - i * 26;
        this.lunge(hero.sprite, reach, () => hero.homeX, 200 + i * 110, false);
        if (this.primary) playSlash(0.45 + i * 0.11);
      });
      this.time.delayedCall(700, () => this.monstersTakeHit(monster, view));
    } else if (reveal.outcome === 'parry') {
      // Le premier monstre bondit, mais les héros parent : étincelles dorées, personne n'est touché.
      this.lunge(front.sprite, 560, () => front.homeX, 200, true);
      this.time.delayedCall(750, () => {
        if (this.primary) playParry();
        this.impact(500, FLOOR_Y - 60, 0xffe08a);
        this.cameras.main.shake(120, this.primary ? 0.003 : 0.0015);
      });
    } else {
      // Le premier monstre bondit, frappe, et les héros encaissent ; un coup double frappe plus fort.
      const heavy = reveal.damage > 1;
      this.lunge(front.sprite, 560, () => front.homeX, 200, true);
      this.time.delayedCall(750, () => {
        if (reveal.shield) {
          // Bouclier du Chevalier : le coup est bloqué net, éclat bleu, personne n'est blessé.
          this.impact(470, FLOOR_Y - 50, 0x8fc8ff);
          if (this.primary) playSlash(0.3);
          return;
        }
        if (this.primary) playHurt();
        for (const hero of heroes) {
          hero.sprite.playOnce('hit');
          hero.sprite.setTint(0xff7070);
          this.time.delayedCall(180, () => hero.sprite.active && hero.sprite.clearTint());
        }
        this.impact(470, FLOOR_Y - 50, 0xff5040);
        this.cameras.main.shake(heavy ? 420 : 260, (this.primary ? 0.008 : 0.004) * (heavy ? 1.6 : 1));
        this.flash.setAlpha(heavy ? 0.4 : 0.28);
        this.tweens.add({ targets: this.flash, alpha: 0, duration: 400 });
      });
    }
    // Flèche de la Chasseresse sur une erreur ou une parade : le monstre est touché quand même, une fois son attaque finie.
    // (Sur une bonne réponse, la flèche s'ajoute au coup des héros.)
    if (reveal.arrow && reveal.outcome !== 'hit') this.time.delayedCall(1500, () => this.monstersTakeHit(monster, view, 0xd4a72c));
  }

  /**
   * Les monstres encaissent (éclat de la couleur `color`) : ceux qui n'ont plus de cœur tombent (les premiers d'abord),
   * les autres avancent.
   */
  private monstersTakeHit(monster: MonsterGroup, view: TeamView, color = 0xffffff) {
    if (this.monster !== monster) return;
    this.updateMonsterHearts(view);
    const left = monster.view.count > 1 ? monster.view.hearts : monster.view.hearts > 0 ? 1 : 0;
    const fallen = monster.members.splice(0, Math.max(0, monster.members.length - left));
    const struck = fallen[0] ?? monster.members[0];
    if (!struck) return;
    const { sprite } = struck;
    this.impact(sprite.x, sprite.headY + sprite.visibleHeight / 2, color);
    sprite.setTintFill(0xffffff);
    this.time.delayedCall(90, () => sprite.active && sprite.clearTint());
    if (fallen.length === 0) {
      this.tweens.add({ targets: sprite, x: sprite.x + 14, duration: 70, yoyo: true, repeat: 1 });
      sprite.playOnce('hit');
      return;
    }
    if (this.primary) playMonsterDeath();
    for (const { sprite: dead } of fallen) {
      if (dead.has('death')) dead.playOnce('death');
      // Sans animation de mort (le hibou) : il se fige et tombe au sol.
      else {
        dead.anims.pause();
        this.tweens.add({ targets: dead, y: FLOOR_Y, angle: -25, duration: 650, delay: 150, ease: 'Quad.in' });
      }
      this.time.delayedCall(1700, () => dead.active && this.tweens.add({ targets: dead, alpha: 0, duration: 600, onComplete: () => dead.destroy() }));
    }
    if (monster.members.length === 0) this.tweens.add({ targets: [monster.name, ...monster.hearts], alpha: 0, duration: 400 });
    // Les survivants d'un groupe prennent la place des tombés.
    monster.members.forEach((member, i) => {
      member.homeX = monster.restX + i * PACK_SPACING;
      this.tweens.add({ targets: member.sprite, x: member.homeX, duration: 450, delay: 900, ease: 'Quad.inOut' });
    });
  }

  /**
   * Bond vers l'adversaire, attaque, puis retour à sa place (de dos). `home` est lu au retour : la place
   * a pu changer pendant le bond (un joueur parti). `facingLeft` : sens du personnage au repos.
   * Des tweens simples enchaînés à la main : plus fiables qu'une chaîne de tweens quand l'un d'eux ne bouge pas.
   */
  private lunge(sprite: Character, reach: number, home: () => number, delay: number, facingLeft: boolean) {
    this.tweens.add({
      targets: sprite,
      x: reach,
      duration: 230,
      delay,
      ease: 'Quad.out',
      onStart: () => sprite.playLoop('run'),
      onComplete: () => {
        sprite.playOnce('attack');
        this.time.delayedCall(560, () => {
          if (!sprite.active || sprite.anims.currentAnim?.key.endsWith('death')) return;
          sprite.setFlipX(!facingLeft);
          sprite.playLoop('run');
          this.tweens.add({
            targets: sprite,
            x: home(),
            duration: 380,
            ease: 'Quad.inOut',
            onComplete: () => {
              sprite.setFlipX(facingLeft);
              sprite.playLoop('idle');
            },
          });
        });
      },
    });
  }

  /** Éclats au point d'impact. */
  private impact(x: number, y: number, tint: number) {
    const burst = this.add.particles(x, y, 'pixel', {
      lifespan: 450,
      speed: { min: 80, max: 260 },
      scale: { start: 2.5, end: 0 },
      tint: [tint, 0xffd27a],
      emitting: false,
      blendMode: Phaser.BlendModes.ADD,
    });
    burst.setDepth(860);
    burst.explode(26);
    const glow = this.add.image(x, y, 'glow').setTint(tint).setBlendMode(Phaser.BlendModes.ADD).setScale(0.5).setAlpha(0.9).setDepth(859);
    this.tweens.add({ targets: glow, scale: 1.8, alpha: 0, duration: 300, onComplete: () => glow.destroy() });
    this.time.delayedCall(600, () => burst.destroy());
  }

  /** L'ange repart. `lucky` : il a donné un cadeau (sinon ni étincelles ni musique). */
  private playAngelGift(lucky: boolean) {
    const angel = this.angel;
    if (this.primary) (lucky ? playAngel : playBadAnswer)();
    // Pluie d'étincelles dorées sur les héros.
    for (const hero of lucky ? this.heroes.values() : []) {
      const sparkles = this.add.particles(hero.sprite.x, hero.sprite.headY - 30, 'pixel', {
        lifespan: 1100,
        speedY: { min: 30, max: 90 },
        speedX: { min: -25, max: 25 },
        scale: { start: 2, end: 0 },
        tint: [0xfff1a8, 0x9dffb0],
        frequency: 40,
        duration: 1200,
        blendMode: Phaser.BlendModes.ADD,
      });
      sparkles.setDepth(860);
      hero.sprite.setTint(0xd8ffd8);
      this.time.delayedCall(1300, () => hero.sprite.active && hero.sprite.clearTint());
      this.time.delayedCall(2600, () => sparkles.destroy());
    }
    if (angel) {
      if (lucky) this.tweens.add({ targets: angel.glow, scale: 4, alpha: 1, duration: 500, yoyo: true });
      this.time.delayedCall(1600, () => {
        if (this.angel !== angel) return;
        this.tweens.killTweensOf([angel.sprite, angel.glow]);
        this.tweens.add({ targets: [angel.sprite, angel.glow, angel.rays], y: '-=260', alpha: 0, duration: 1100, ease: 'Sine.in' });
      });
    }
  }

  private playVictory() {
    this.heroesLoop('idle');
    for (const hero of this.heroes.values()) hero.sprite.playOnce('attack', Math.random() * 300);
    const burst = this.add.particles(WIDTH / 2, 60, 'pixel', {
      lifespan: 2200,
      speedY: { min: 40, max: 160 },
      speedX: { min: -220, max: 220 },
      gravityY: 120,
      scale: { start: 3, end: 1 },
      tint: [0xf5c95b, 0xffe7a3, 0x5fd38a, 0xe05a4f],
      frequency: 30,
      duration: 2500,
    });
    burst.setDepth(870);
    this.time.delayedCall(5000, () => burst.destroy());
  }

  private playDefeat(first: boolean) {
    [...this.heroes.values()].forEach((hero, i) => hero.sprite.playOnce('death', first ? 0 : 600 + i * 150));
    this.tweens.add({ targets: this.flash, alpha: 0.18, duration: 900 });
    this.flash.setFillStyle(0x200000);
  }
}
