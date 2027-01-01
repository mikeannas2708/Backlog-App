"""Kleine Fassungen für die Vorschau im Konto. Aufruf: python3 mini.py ordner"""
import sys
from PIL import Image
d = sys.argv[1]
for n in ('nebel', 'sakura-tag', 'sakura-nacht'): Image.open(f'{d}/{n}.webp').convert('RGB').resize((400, 225), Image.LANCZOS).save(f'{d}/mini-{n}.webp', quality=70)
Image.open(f'{d}/planet.webp').resize((140, 101), Image.LANCZOS).save(f'{d}/mini-planet.webp', quality=80); Image.open(f'{d}/girl.webp').resize((180, 225), Image.LANCZOS).save(f'{d}/mini-girl.webp', quality=85)
