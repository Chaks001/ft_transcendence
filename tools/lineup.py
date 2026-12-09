# Aligne tous les personnages comme dans le jeu (échelle et pieds du manifeste), pour vérifier les tailles.
import sys, json
from PIL import Image, ImageDraw
repo = sys.argv[1]
m = json.load(open(repo + '/client/src/game/art/characters.json', encoding='utf-8'))
W, FLOOR = 2600, 330
out = Image.new('RGBA', (W, 380), (40, 34, 50, 255))
d = ImageDraw.Draw(out); d.line([(0, FLOOR), (W, FLOOR)], fill=(200, 200, 90), width=1)
x = 60
for cid, info in m.items():
    sheet = Image.open(f"{repo}/client/public/assets/characters/{cid}/idle.png").convert('RGBA')
    f = sheet.crop((0, 0, info['frameWidth'], info['frameHeight']))
    s = info['scale']
    f = f.resize((round(f.width * s), round(f.height * s)), Image.NEAREST)
    ox, oy = info['originX'] * f.width, info['originY'] * f.height
    out.alpha_composite(f, (round(x - ox), round(FLOOR - info['lift'] - oy)))
    d.text((x - 20, FLOOR + 10), cid, fill=(255, 255, 255))
    x += 160
out.save(sys.argv[2])
