# Prépare les décors de la forêt et du désert : copie des plans du fond, bande de sol de chaque région.
# usage: python -I build_biomes.py <dossier Evironment du marais> <dossier des dunes> <racine du dépôt>
#   marais : « GothicVania Swamp » (ansimuz, CC0), dossier « Gothicvania Swamp files/Evironment »
#   dunes  : « Multilayer scroll backgrounds - desert mountains » (Vircon32, CC-BY 4.0)
import sys, os, random
from PIL import Image

SWAMP, DUNES, REPO = sys.argv[1], sys.argv[2], sys.argv[3]
OUT = os.path.join(REPO, 'client', 'public', 'assets', 'biomes')


def save(im, biome, name):
    os.makedirs(os.path.join(OUT, biome), exist_ok=True)
    path = os.path.join(OUT, biome, name + '.png')
    im.save(path, optimize=True)
    print(f'{biome}/{name}.png', im.size)


def load(folder, name):
    return Image.open(os.path.join(folder, name)).convert('RGBA')


# ---------- Forêt (marais) ----------
save(load(SWAMP, 'background.png'), 'forest', 'sky')
save(load(SWAMP, 'mid-layer-01.png'), 'forest', 'far')
save(load(SWAMP, 'mid-layer-02.png'), 'forest', 'mid')
save(load(SWAMP, 'trees.png'), 'forest', 'trees')

# Sol : les blocs de terre du tileset (80 x 64), mis bout à bout. Leurs bords se raccordent.
tiles = load(SWAMP, 'tileset.png')
BLOCKS = {'vine': 32, 'skull': 128, 'plain': 224}
order = ['plain', 'vine', 'plain', 'skull', 'vine']
ground = Image.new('RGBA', (80 * len(order), 64))
for i, name in enumerate(order):
    ground.paste(tiles.crop((BLOCKS[name], 0, BLOCKS[name] + 80, 64)), (i * 80, 0))
save(ground, 'forest', 'ground')

# ---------- Désert (dunes) ----------
layer = lambda n: load(DUNES, f'Desert mountains - Layer {n}.png')
save(layer(1), 'desert', 'sky')
save(layer(2), 'desert', 'clouds')
save(layer(3), 'desert', 'dunes')
# Les buissons n'occupent que le bas de leur plan : on garde cette bande.
bushes = layer(4)
top = bushes.getchannel('A').getbbox()[1]
save(bushes.crop((0, top, bushes.width, bushes.height)), 'desert', 'bushes')

# Sol de sable dessiné ici, aux couleurs des dunes : rides claires et sombres, quelques cailloux.
# Les motifs reviennent par le bord opposé, pour que la bande se répète sans couture.
SAND, SHADE, DARK, LIGHT = (0xE6, 0xCA, 0x8C), (0xDF, 0xAB, 0x76), (0xCD, 0x96, 0x6A), (0xF9, 0xE9, 0xC5)
W, H = 160, 68
sand = Image.new('RGBA', (W, H), SAND + (255,))
px = sand.load()
rng = random.Random(42)
for x in range(W):
    px[x, 0] = DARK + (255,)
    px[x, 1] = SHADE + (255,)
for _ in range(70):
    x, y, length = rng.randrange(W), rng.randrange(4, H - 2), rng.randrange(4, 18)
    for i in range(length):
        px[(x + i) % W, y] = SHADE + (255,)
        if i < length - 2:
            px[(x + i + 1) % W, y - 1] = LIGHT + (255,)
for _ in range(40):
    x, y = rng.randrange(W), rng.randrange(4, H)
    px[x, y] = DARK + (255,)
save(sand, 'desert', 'ground')
