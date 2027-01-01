"""Berechnet Nebel und Ringplanet des Galaxy-Designs. Aufruf: python3 galaxy.py zielordner (braucht numpy und Pillow)"""
import sys
import numpy as np
from PIL import Image
rng = np.random.default_rng(21)
def noise(h, w, cells, seed, octaves=6, gain=.5):
    r = np.random.default_rng(seed); out = np.zeros((h, w), np.float32); amp = 1; total = 0
    for o in range(octaves):
        c = cells * 2**o; g = r.random((int(c*h/w)+3, c+3)).astype(np.float32)
        out += amp*np.asarray(Image.fromarray(g).resize((w, h), Image.BICUBIC)); total += amp; amp *= gain
    return out/total
def sample(a, y, x):
    h, w = a.shape[:2]; return a[np.clip(y, 0, h-1).astype(int), np.clip(x, 0, w-1).astype(int)]
def step(a, b, x): t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)
def col(h): return np.array([int(h[i:i+2], 16)/255 for i in (1, 3, 5)], np.float32)

def sky(W=2400, H=1350):
    y, x = np.mgrid[0:H, 0:W].astype(np.float32); u, v = x/W, y/H
    wx, wy = noise(H, W, 4, 1)-.5, noise(H, W, 4, 2)-.5
    warp = lambda a, k: sample(a, y+wy*k*H, x+wx*k*H)
    n1, n2, n3, fine = warp(noise(H, W, 5, 3, 7, .55), .9), warp(noise(H, W, 4, 4, 7, .55), .9), warp(noise(H, W, 7, 5, 7, .58), .7), warp(noise(H, W, 14, 6, 6, .6), .5)
    # Ein schräges Band wie die Milchstraße, oben rechts am hellsten.
    d = (v - (.98 - .95*u)) + (n1-.5)*.55; band = np.exp(-(d/.24)**2); core = np.exp(-(d/.11)**2)
    img = np.zeros((H, W, 3), np.float32) + col('#070618')
    img += (col('#0e1440')*.9)[None, None]*(.35+n2[..., None]*.9)
    img += col('#3a1f9a')*(band*step(.3, .75, n1))[..., None]*1.15
    img += col('#c2367f')*(band*step(.47, .76, n2)*step(.3, .7, fine))[..., None]*1.15
    img += col('#1f7fd6')*(step(.5, .8, n3)*(band*.6+.22)*step(.25, .7, fine))[..., None]*.95
    img += col('#ffb58a')*(core*step(.5, .78, n2*.5+n3*.5)*step(.4, .75, fine))[..., None]*.9
    dust = step(.5, .7, warp(noise(H, W, 9, 7, 7, .6), 1.0))*np.exp(-((d+.02)/.13)**2); img *= (1-.72*dust)[..., None]
    def glow(cy, cx, r, c, a):
        nonlocal img; img += col(c)*(a*np.exp(-(((x-cx*W)**2+(y-cy*H)**2)/(r*H)**2)))[..., None]
    glow(.17, .86, .2, '#ff9fd8', .32); glow(.17, .86, .07, '#fff0fa', .5); glow(.82, .1, .28, '#3468ff', .2)
    # Sterne: viele schwache, wenige helle mit Strahlen.
    def star(cy, cx, r, c, a, spike=0):
        R = int(max(r*5, spike))+2; y0, y1, x0, x1 = max(0, int(cy)-R), min(H, int(cy)+R+1), max(0, int(cx)-R), min(W, int(cx)+R+1)
        if y1 <= y0 or x1 <= x0: return
        yy, xx = np.mgrid[y0:y1, x0:x1]-np.array([cy, cx])[:, None, None]; q = np.hypot(yy, xx); g = a*np.exp(-(q/r)**2)+a*.22*np.exp(-q/(r*1.9))
        if spike: g = g+a*.75*(np.exp(-(yy/1.1)**2)*np.clip(1-abs(xx)/spike, 0, 1)**2.4+np.exp(-(xx/1.1)**2)*np.clip(1-abs(yy)/spike, 0, 1)**2.4)
        img[y0:y1, x0:x1] += np.asarray(c)*g[..., None]
    tints = [col(c) for c in ('#ffffff', '#cfe0ff', '#ffe2c4', '#ffd3ee', '#bfe6ff')]; made = 0
    while made < 5200:
        cy, cx = rng.random()*H, rng.random()*W
        if rng.random() > .3+.9*band[int(cy), int(cx)]: continue
        b = rng.pareto(2.2)*.16+.1; star(cy, cx, .62+min(b, 1.2)*.55, tints[rng.integers(5)], min(b*1.5, 1.1)); made += 1
    for _ in range(26): star(rng.random()*H, rng.random()*W, 1.9+rng.random()*1.2, tints[rng.integers(5)], 1.1, 16+rng.random()*30)
    for cy, cx, s in ((.17, .86, 74), (.3, .07, 58), (.62, .955, 46), (.08, .42, 40)): star(cy*H, cx*W, 3.4, tints[1], 1.5, s)
    img = 1-np.exp(-img*1.25); img += (rng.random((H, W, 1))-.5)*.012
    return Image.fromarray((np.clip(img, 0, 1)*255).astype(np.uint8))

def planet(S=1100):
    W, H = S, int(S*.72); K = 2; y, x = np.mgrid[0:H*K, 0:W*K].astype(np.float32); R = .235*W*K; X, Y = (x-W*K/2)/R, (y-H*K/2)/R
    tilt = np.radians(20); px, py = X*np.cos(tilt)-Y*np.sin(tilt), X*np.sin(tilt)+Y*np.cos(tilt)
    r2 = X*X+Y*Y; r = np.sqrt(r2); z = np.sqrt(np.clip(1-r2, 0, 1)); light = np.array([-.55, -.5, .67]); light = light/np.linalg.norm(light)
    lat = py*.97+z*.24; lon = np.arctan2(px, z)
    nh, nw = 700, 1400; A, B = noise(nh, nw, 6, 11, 6, .55), noise(nh, nw, 16, 12, 5, .55)
    iy, ix = (lat*.5+.5)*nh, (lon/np.pi*.5+.5)*nw; a = sample(A, iy, ix*.6); b = sample(B, iy, ix*.45)
    t = lat*5.2+(a-.5)*2.1+(b-.5)*.9; s = .5+.5*np.sin(t*2.1); s2 = .5+.5*np.sin(t*5.3+1)
    c = col('#4a2aa8')*(1-s[..., None])+col('#e987d8')*s[..., None]; c = c*(1-.35*s2[..., None])+col('#ffd9c9')*(.35*s2*step(.35, .8, s))[..., None]
    storm = np.exp(-(((lon-.15)/.24)**2+((lat-.36)/.1)**2)); c = c*(1-.75*storm[..., None])+col('#fff0e2')*(.75*storm*(.9+.1*np.sin(storm*9+a*6)))[..., None]
    dif = np.clip(X*light[0]+Y*light[1]+z*light[2], 0, 1); lit = .07+1.1*step(0, 1, dif)
    q = np.sqrt(px**2+(py/.235)**2); ringshadow = np.exp(-(((py+.13+.06*px)/.05)**2))*step(.1, .5, z); lit = lit*(1-.5*ringshadow)
    rgb = c*lit[..., None]; fres = (1-z)**2.6; rgb += col('#8fb8ff')*(fres*(.25+1.3*dif))[..., None]; 
    alpha = np.clip((1-r)*R/1.5, 0, 1); halo = np.exp(-np.clip(r-1, 0, 9)/.055)*(r >= 1)*(.18+.5*np.clip(-(X*.6+Y*.55)+.35, 0, 1)); out = np.zeros(X.shape+(4,), np.float32)
    def over(rgb2, a2):
        nonlocal out; a0 = out[..., 3]; o = a2+a0*(1-a2); out[..., :3] = (rgb2*a2[..., None]+out[..., :3]*a0[..., None]*(1-a2[..., None]))/np.maximum(o, 1e-5)[..., None]; out[..., 3] = o
    prof = np.interp(q, np.linspace(1.24, 2.1, 420), np.clip(.55+.45*np.sin(np.linspace(0, 46, 420)+2.5*np.sin(np.linspace(0, 11, 420)))+.25*(np.random.default_rng(5).random(420)-.5), .08, 1))
    ra = prof*step(1.24, 1.29, q)*(1-step(2.03, 2.1, q)); ra = ra*(1-.92*np.exp(-((q-1.74)/.022)**2)); rc = col('#ffe3f2')*(1-step(1.3, 2, q))[..., None]+col('#9d8dff')*step(1.3, 2, q)[..., None]
    w = py/.235; along, across = .77*px-.64*w, np.abs(.64*px+.77*w); shade = 1-.88*step(.0, .25, along)*(1-step(.9, 1.03, across)); rc = rc*shade[..., None]
    back = py < 0
    over(np.broadcast_to(col('#a9b8ff'), out[..., :3].shape), halo*.9); over(rc, ra*.82*back); over(np.clip(rgb, 0, 1), alpha); over(rc*1.05, ra*.92*~back)
    im = Image.fromarray((np.clip(out, 0, 1)*255).astype(np.uint8)); return im.resize((W, H), Image.LANCZOS)
d = sys.argv[1]
sky().save(f'{d}/nebel.webp', quality=78, method=6); planet().save(f'{d}/planet.webp', quality=86, method=6)
