"""Zeichnet das Logo: ein B als Regal, oben ein Controller, unten die Spiele. Aufruf: python3 logo.py ordner, danach png.mjs für die PNG-Dateien."""
import re, sys
D='''<linearGradient id="g" x1=".1" y1="0" x2=".9" y2="1"><stop offset="0" stop-color="#e23d80"/><stop offset=".5" stop-color="#a3235f"/><stop offset="1" stop-color="#3d1a6b"/></linearGradient><linearGradient id="w" gradientUnits="userSpaceOnUse" x1="0" y1="84" x2="0" y2="428"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#ffe3d3"/></linearGradient><linearGradient id="d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c0c36"/><stop offset="1" stop-color="#341a5c"/></linearGradient><clipPath id="a"><path d="M164 126H282a52 52 0 0 1 0 104H164a8 8 0 0 1-8-8v-88a8 8 0 0 1 8-8z"/></clipPath><clipPath id="b"><path d="M164 282H310a52 52 0 0 1 0 104H164a8 8 0 0 1-8-8v-88a8 8 0 0 1 8-8z"/></clipPath>'''
OUT='M138 84H276a92 92 0 0 1 61.8 160.1A94 94 0 0 1 310 428H138a26 26 0 0 1-26-26V110a26 26 0 0 1 26-26z'
Y,B,O,G='#ffc02e','#3da5f7','#ff6540','#35cc96'
def sp(x,y,w,c,bot,label=True):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{bot-y+10}" rx="5" fill="{c}"/><rect x="{x}" y="{y}" width="{w*.2:.1f}" height="{bot-y+10}" rx="4" fill="#000" opacity=".14"/>'+(f'<rect x="{x+w*.32:.1f}" y="{y+15}" width="{w*.46:.1f}" height="9" rx="4.500" fill="#fff" opacity=".9"/>' if label else '')
shelf2=sp(168,300,38,G,386)+sp(210,292,38,O,386)+sp(252,304,38,Y,386)+sp(294,294,38,B,386)
pad='<path d="M200 146h22v21h21v22h-21v21h-22v-21h-21v-22h21z" fill="#fff" stroke="#fff" stroke-width="5" stroke-linejoin="round"/><circle cx="272" cy="197" r="14" fill="#ffc02e"/><circle cx="303" cy="160" r="14" fill="#ff6540"/>'
def icon(r,scale):
    s=f'<g transform="translate(256 256) scale({scale}) translate(-258 -256)"><path d="{OUT}" fill="#16062b" opacity=".38" transform="translate(0 12)"/><path d="{OUT}" fill="url(#w)"/><g clip-path="url(#a)"><path d="M150 120h200v116H150z" fill="url(#d)"/>{pad}</g><g clip-path="url(#b)"><path d="M150 276h230v116H150z" fill="url(#d)"/>{shelf2}</g></g>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>{D}</defs><rect width="512" height="512" rx="{r}" fill="url(#g)"/>{s}</svg>'

# Drei Fassungen: abgerundet für Browser und App, randlos für iPhone, mit Sicherheitsrand für runde Android-Icons.
for name, r, scale in (('icon', 116, 1.14), ('full', 0, 1.06), ('mask', 0, .86)):
    open(f'{sys.argv[1]}/{name}.svg', 'w').write(re.sub(r'(\.\d*?[1-9])0+(?=\D)', r'\1', icon(r, scale)))
