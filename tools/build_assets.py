# Prépare les images du quiz : copie des planches utiles, mesure des personnages, décor du couloir.
# usage: python -I build_assets.py <dossier assets extraits> <racine du dépôt>
import sys, os, json, shutil, random
from PIL import Image

SRC, REPO = sys.argv[1], sys.argv[2]
OUT = os.path.join(REPO, 'client', 'public', 'assets')
MANIFEST = os.path.join(REPO, 'client', 'src', 'game', 'art', 'characters.json')

# id : (dossier, largeur d'image, hauteur visée en jeu, décalage vers le haut (volants), {anim: (fichier, ips, boucle)})
CHARS = {
  'knight':   ('hero-knight/Sprites', 180, 78, 0, {'idle': ('Idle.png', 10, True), 'run': ('Run.png', 12, True), 'attack': ('Attack1.png', 14, False), 'hit': ('Take Hit.png', 10, False), 'death': ('Death.png', 10, False)}),
  'wizard':   ('wizard-pack', 231, 92, 0, {'idle': ('Idle.png', 8, True), 'run': ('Run.png', 12, True), 'attack': ('Attack1.png', 14, False), 'hit': ('Hit.png', 10, False), 'death': ('Death.png', 10, False)}),
  'huntress': ('huntress/Sprites', 150, 72, 0, {'idle': ('Idle.png', 10, True), 'run': ('Run.png', 12, True), 'attack': ('Attack1.png', 12, False), 'hit': ('Take hit.png', 10, False), 'death': ('Death.png', 10, False)}),
  'fighter':  ('martial-hero/Sprites', 200, 80, 0, {'idle': ('Idle.png', 10, True), 'run': ('Run.png', 12, True), 'attack': ('Attack1.png', 14, False), 'hit': ('Take Hit.png', 10, False), 'death': ('Death.png', 10, False)}),
  'skeleton': ('monsters-1/Skeleton', 150, 86, 0, {'idle': ('Idle.png', 6, True), 'attack': ('Attack.png', 12, False), 'hit': ('Take Hit.png', 10, False), 'death': ('Death.png', 8, False)}),
  'goblin':   ('monsters-1/Goblin', 150, 66, 0, {'idle': ('Idle.png', 6, True), 'attack': ('Attack.png', 14, False), 'hit': ('Take Hit.png', 10, False), 'death': ('Death.png', 8, False)}),
  'mushroom': ('monsters-1/Mushroom', 150, 68, 0, {'idle': ('Idle.png', 6, True), 'attack': ('Attack.png', 12, False), 'hit': ('Take Hit.png', 10, False), 'death': ('Death.png', 8, False)}),
  'eye':      ('monsters-1/Flying eye', 150, 64, 60, {'idle': ('Flight.png', 12, True), 'attack': ('Attack.png', 14, False), 'hit': ('Take Hit.png', 10, False), 'death': ('Death.png', 8, False)}),
  'bat':      ('monsters-2/Bat', 87, 80, 64, {'idle': ('fly.png', 14, True), 'attack': ('attack.png', 16, False), 'hit': ('hurt.png', 10, False), 'death': ('death.png', 8, False)}),
  'rat':      ('monsters-2/Rat', 70, 44, 0, {'idle': ('idle.png', 10, True), 'attack': ('attack_bite.png', 14, False), 'hit': ('hurt.png', 10, False), 'death': ('rat-death.png', 8, False)}),
  'slime':    ('monsters-2/Slime', 156, 48, 0, {'idle': ('idle.png', 12, True), 'attack': ('attack.png', 20, False), 'hit': ('hurt.png', 10, False), 'death': ('death.png', 14, False)}),
  'mimic':    ('monsters-2/Mimic', 146, 66, 0, {'idle': ('idle_transformed.png', 10, True), 'attack': ('attack_1.png', 18, False), 'hit': ('hurt.png', 10, False), 'death': ('death.png', 10, False)}),
  'worm':     ('fire-worm/Sprites/Worm', 90, 120, 0, {'idle': ('Idle.png', 10, True), 'attack': ('Attack.png', 16, False), 'hit': ('Get Hit.png', 8, False), 'death': ('Death.png', 8, False)}),
  'sorcerer': ('evil-wizard/Sprites', 150, 140, 0, {'idle': ('Idle.png', 8, True), 'attack': ('Attack.png', 12, False), 'hit': ('Take Hit.png', 8, False), 'death': ('Death.png', 7, False)}),
  'king':     ('medieval-king-2/Sprites', 160, 132, 0, {'idle': ('Idle.png', 8, True), 'attack': ('Attack1.png', 10, False), 'hit': ('Take Hit.png', 8, False), 'death': ('Death.png', 8, False)}),
  'archmage': ('evil-wizard-2/Sprites', 250, 230, 0, {'idle': ('Idle.png', 8, True), 'attack': ('Attack1.png', 12, False), 'hit': ('Take hit.png', 8, False), 'death': ('Death.png', 7, False)}),
}

# Agrandissement général des personnages dans le couloir.
SIZE = 1.25

def bbox(im, fw):
    box = None
    for i in range(im.width // fw):
        b = im.crop((i*fw, 0, (i+1)*fw, im.height)).getchannel('A').point(lambda a: 255 if a > 20 else 0).getbbox()
        if b: box = b if box is None else (min(box[0],b[0]), min(box[1],b[1]), max(box[2],b[2]), max(box[3],b[3]))
    return box

manifest = {}
for cid, (folder, fw, target, lift, anims) in CHARS.items():
    dest = os.path.join(OUT, 'characters', cid); os.makedirs(dest, exist_ok=True)
    idle = Image.open(os.path.join(SRC, folder, anims['idle'][0])).convert('RGBA')
    fh = idle.height
    l, t, r, b = bbox(idle, fw)
    entry = {'frameWidth': fw, 'frameHeight': fh, 'originX': round((l + r) / 2 / fw, 4), 'originY': round(b / fh, 4),
             'scale': round(target * SIZE / (b - t), 3), 'height': round(target * SIZE), 'lift': round(lift * SIZE), 'anims': {}}
    for name, (file, fps, loop) in anims.items():
        im = Image.open(os.path.join(SRC, folder, file))
        assert im.width % fw == 0 and im.height == fh, (cid, file, im.size)
        shutil.copyfile(os.path.join(SRC, folder, file), os.path.join(dest, name + '.png'))
        entry['anims'][name] = {'frames': im.width // fw, 'fps': fps, 'loop': loop}
    manifest[cid] = entry
os.makedirs(os.path.dirname(MANIFEST), exist_ok=True)
with open(MANIFEST, 'w', encoding='utf-8') as f: json.dump(manifest, f, indent=2)

# ---------- Décor (0x72 DungeonTileset II) ----------
FR = os.path.join(SRC, '0x72', 'frames')
tile = lambda n: Image.open(os.path.join(FR, n + '.png')).convert('RGBA')
deco = os.path.join(OUT, 'decor'); os.makedirs(deco, exist_ok=True)
rnd = random.Random(42)
COLS, ROWS = 24, 8
# Mur du fond : arête en haut, briques, quelques trous, des bannières.
wall = Image.new('RGBA', (COLS*16, ROWS*16))
banners = {3: 'red', 11: 'blue', 19: 'green'}
for x in range(COLS):
    for y in range(ROWS):
        name = 'wall_top_mid' if y == 0 else 'wall_mid'
        if y >= 2 and rnd.random() < 0.05: name = rnd.choice(['wall_hole_1', 'wall_hole_2'])
        if y == 2 and x in banners: name = 'wall_banner_' + banners[x]
        wall.alpha_composite(tile(name), (x*16, y*16))
wall.save(os.path.join(deco, 'wall.png'))
# Sol : dalles variées.
floor = Image.new('RGBA', (COLS*16, 4*16))
for x in range(COLS):
    for y in range(4):
        floor.alpha_composite(tile('floor_%d' % rnd.choice([1]*10 + [2,3,4,5,6,7,8])), (x*16, y*16))
floor.save(os.path.join(deco, 'floor.png'))
tile('column').save(os.path.join(deco, 'column.png'))
# Ange : 4 images de 16 × 16 côte à côte.
angel = Image.new('RGBA', (64, 16))
for i in range(4): angel.alpha_composite(tile('angel_idle_anim_f%d' % i), (i*16, 0))
angel.save(os.path.join(deco, 'angel.png'))
for n in ['skull', 'crate', 'chest_full_open_anim_f0', 'flask_big_red', 'flask_big_blue']:
    tile(n).save(os.path.join(deco, n.replace('_anim_f0', '') + '.png'))
print('ok', len(manifest), 'personnages')
