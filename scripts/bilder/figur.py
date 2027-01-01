"""Zeichnet die Figur des Anime-Designs als SVG. Aufruf: python3 figur.py ziel.svg [zu], mit zu sind die Augen geschlossen."""
import math, random, sys
R = random.Random(7)
out = []
def add(s): out.append(s)
def bez(p, t):
    a, b, c, d = p; u = 1 - t
    return tuple(u**3*a[i] + 3*u*u*t*b[i] + 3*u*t*t*c[i] + t**3*d[i] for i in (0, 1))
def smooth(pts, close=True):
    """Weiche Kurve durch alle Punkte (Catmull-Rom)."""
    n = len(pts); s = f'M{pts[0][0]:.1f} {pts[0][1]:.1f}'
    for i in range(n if close else n - 1):
        p0, p1, p2, p3 = (pts[(i+k) % n] if close else pts[max(0, min(n-1, i+k))] for k in (-1, 0, 1, 2))
        s += f'C{p1[0]+(p2[0]-p0[0])/6:.1f} {p1[1]+(p2[1]-p0[1])/6:.1f} {p2[0]-(p3[0]-p1[0])/6:.1f} {p2[1]-(p3[1]-p1[1])/6:.1f} {p2[0]:.1f} {p2[1]:.1f}'
    return s + ('Z' if close else '')
def lock(p, w, fill, line, lw=2.2, w0=.55, peak=.35, strands=2, shine=None, shine_at=(.2, .42), tip=0):
    """Eine Haarsträhne entlang einer Kurve: am Ansatz w0, am dicksten bei peak, zur Spitze schmal."""
    N = 14; L = []; Q = []
    def width(t):
        if t < peak: k = w0 + (1-w0)*math.sin(t/peak*math.pi/2)
        else: k = math.cos((t-peak)/(1-peak)*math.pi/2)**.85
        return max(k*w/2, tip)
    def frame(t):
        a, b = bez(p, max(0, t-.01)), bez(p, min(1, t+.01)); x, y = bez(p, t); dx, dy = b[0]-a[0], b[1]-a[1]; m = math.hypot(dx, dy) or 1
        return x, y, -dy/m, dx/m
    for i in range(N+1):
        t = i/N; x, y, nx, ny = frame(t); k = width(t); L.append((x+nx*k, y+ny*k)); Q.append((x-nx*k, y-ny*k))
    add(f'<path d="{smooth(L + Q[::-1][1:])}" fill="{fill}" stroke="{line}" stroke-width="{lw}" stroke-linejoin="round"/>')
    for s in range(strands):
        o = (s+1)/(strands+1)*2-1 + R.uniform(-.12, .12); a, b = R.uniform(.05, .2), R.uniform(.7, .95); pts = []
        for i in range(9):
            t = a+(b-a)*i/8; x, y, nx, ny = frame(t); k = width(t)*o; pts.append((x+nx*k, y+ny*k))
        add(f'<path d="{smooth(pts, False)}" fill="none" stroke="{line}" stroke-width="{lw*.6:.1f}" stroke-linecap="round" opacity=".5"/>')
    if shine:
        a, b = shine_at; up = []; lo = []
        for i in range(7):
            t = a+(b-a)*i/6; x, y, nx, ny = frame(t); k = width(t); e = math.sin(i/6*math.pi)
            up.append((x+nx*k*.5*e-nx*k*.2, y+ny*k*.5*e)); lo.append((x-nx*k*.5*e-nx*k*.2, y-ny*k*.5*e))
        add(f'<path d="{smooth(up + lo[::-1][1:-1])}" fill="{shine}" opacity=".55"/>')
def mirror(p): return [(800-x, y) for x, y in p]
LINE = '#6b2358'; DARK = '#4b1d52'
add('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000"><defs>
<linearGradient id="hf" gradientUnits="userSpaceOnUse" x1="400" y1="110" x2="400" y2="720"><stop offset="0" stop-color="#ffb3cf"/><stop offset=".4" stop-color="#ff8fbb"/><stop offset=".72" stop-color="#ef6fb0"/><stop offset="1" stop-color="#b06be6"/></linearGradient>
<linearGradient id="hs" gradientUnits="userSpaceOnUse" x1="400" y1="200" x2="400" y2="900"><stop offset="0" stop-color="#f57db0"/><stop offset=".45" stop-color="#dd62ac"/><stop offset="1" stop-color="#8f63e6"/></linearGradient>
<linearGradient id="hb" gradientUnits="userSpaceOnUse" x1="400" y1="150" x2="400" y2="960"><stop offset="0" stop-color="#b0407f"/><stop offset=".5" stop-color="#9a3f96"/><stop offset="1" stop-color="#6a45bb"/></linearGradient>
<linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe3d6"/><stop offset=".7" stop-color="#ffe0d3"/><stop offset="1" stop-color="#ffcfc2"/></linearGradient>
<linearGradient id="ir" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b1464"/><stop offset=".4" stop-color="#5c35c9"/><stop offset=".72" stop-color="#8b6bff"/><stop offset="1" stop-color="#9df0ff"/></linearGradient>
<radialGradient id="ig" cx=".5" cy=".85" r=".5"><stop offset="0" stop-color="#d8fbff"/><stop offset="1" stop-color="#8fe6ff" stop-opacity="0"/></radialGradient>
<radialGradient id="bl"><stop offset="0" stop-color="#ff7f9c" stop-opacity=".6"/><stop offset="1" stop-color="#ff7f9c" stop-opacity="0"/></radialGradient>
<linearGradient id="ho" gradientUnits="userSpaceOnUse" x1="300" y1="660" x2="480" y2="1000"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#f3ebff"/><stop offset="1" stop-color="#cdbdf0"/></linearGradient>
<linearGradient id="hi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a74d8"/><stop offset="1" stop-color="#b9a5ef"/></linearGradient>
<linearGradient id="hp" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6c59c4"/><stop offset=".5" stop-color="#43338c"/><stop offset="1" stop-color="#2b2061"/></linearGradient>
<radialGradient id="gl"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#ff9fd0"/><stop offset="1" stop-color="#ff4f9f"/></radialGradient>
<linearGradient id="co" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4b3d96"/><stop offset="1" stop-color="#221a50"/></linearGradient>
<filter id="so" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter><filter id="s3" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>
<clipPath id="face"><path d="M232 372C232 452 262 530 318 580C350 608 378 624 400 624C422 624 450 608 482 580C538 530 568 452 568 372C568 240 500 190 400 190C300 190 232 240 232 372Z"/></clipPath>
<clipPath id="e1"><path d="M262 462C262 424 284 404 316 404C346 404 362 428 361 460C360 492 346 512 316 512C284 512 264 494 262 462Z"/></clipPath>
<clipPath id="body"><path d="M96 1000C100 860 150 776 290 738L400 800L510 738C650 776 700 860 704 1000Z"/></clipPath>
</defs>''')
# ---- Haare hinten
add('<g id="back"><path d="M400 130C240 130 180 250 186 420C190 560 130 690 150 870C240 940 560 940 650 870C670 690 610 560 614 420C620 250 560 130 400 130Z" fill="url(#hb)"/>')
for x0, x1, y1, bend, w in [(215,96,900,-60,70),(230,150,960,-50,86),(250,206,990,-30,84),(226,60,780,-40,52),(240,120,690,-10,36),(300,262,985,-10,80)]:
    for side in (0, 1):
        j = R.uniform(-14, 14); p = [(x0, 300), (x0+bend, 480+j), (x1+bend*.6+40, 690+j), (x1+(18 if side else -8), y1+j*2)]
        lock(mirror(p) if side else p, w, 'url(#hb)', '#5b2370', 2.4, .8, .45, 3, '#d979c4', (.3, .55))
add('</g>')
# ---- Hals und Hoodie
add('''<path d="M344 570H456V706C446 752 354 752 344 706Z" fill="#ffd2c3" stroke="#c9776f" stroke-width="2.5"/><path d="M345 600C368 640 432 640 455 600V668C430 706 372 694 345 648Z" fill="#ee9f97" opacity=".75"/>
<path d="M352 716C372 730 388 734 398 732M448 716C430 730 414 734 404 732" stroke="#d98c83" stroke-width="2.5" fill="none" stroke-linecap="round"/>
<path d="M262 754C250 680 306 636 348 662C360 700 384 722 400 722C416 722 440 700 452 662C494 636 550 680 538 754L400 850Z" fill="url(#hi)" stroke="#5d4aa6" stroke-width="3"/>
<path d="M288 742C286 700 316 672 342 680C352 714 380 742 400 744C420 742 448 714 458 680C484 672 514 700 512 742L400 812Z" fill="#6e59bd" opacity=".55"/>
<path d="M96 1000C100 860 150 776 290 738C304 782 352 826 400 840C448 826 496 782 510 738C650 776 700 860 704 1000Z" fill="url(#ho)" stroke="#8d78c9" stroke-width="3"/>
<g clip-path="url(#body)"><path d="M96 1000C100 900 130 830 190 790C168 850 176 930 200 1000ZM704 1000C700 900 670 830 610 790C632 850 624 930 600 1000Z" fill="#b9a6e6" opacity=".55"/><path d="M290 738C304 782 352 826 400 840C448 826 496 782 510 738L528 744C512 800 452 850 400 864C348 850 288 800 272 744Z" fill="#a994de" opacity=".55"/>
<path d="M234 800C250 850 246 900 226 950M566 800C550 850 554 900 574 950M300 850C316 880 318 910 308 940M500 850C484 880 482 910 492 940M180 830C196 860 204 890 202 930M620 830C604 860 596 890 598 930" stroke="#a593d8" stroke-width="3" fill="none" stroke-linecap="round"/>
<path d="M150 820C190 780 240 760 280 752" stroke="#fff" stroke-width="7" opacity=".9" fill="none" stroke-linecap="round"/></g>
<path d="M352 800C346 840 356 868 346 902M448 800C454 840 444 868 454 902" stroke="#ff7db4" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M352 800C346 840 356 868 346 902M448 800C454 840 444 868 454 902" stroke="#ffc1dc" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="352" cy="798" r="8" fill="#8d78c9"/><circle cx="448" cy="798" r="8" fill="#8d78c9"/><path d="M340 900h13l2 20h-16zM447 900h13l1 20h-16z" fill="#ffe08a" stroke="#b98a2b" stroke-width="2"/>''')
# ---- Kopf, leicht geneigt
add('<g transform="rotate(-4 400 620)">')
add('''<path d="M232 372C232 452 262 530 318 580C350 608 378 624 400 624C422 624 450 608 482 580C538 530 568 452 568 372C568 240 500 190 400 190C300 190 232 240 232 372Z" fill="url(#sk)" stroke="#c9776f" stroke-width="3"/>
<g clip-path="url(#face)"><path d="M220 380C260 340 300 400 330 352C350 400 384 372 404 330C420 380 460 402 480 352C510 396 540 346 580 390V180H220Z" fill="#f2a79d" opacity=".55" filter="url(#s3)"/><path d="M228 400C232 480 270 550 330 594L300 620L220 560Z" fill="#f5b0a4" opacity=".55" filter="url(#so)"/><path d="M572 400C568 480 530 550 470 594L500 620L580 560Z" fill="#f5b0a4" opacity=".7" filter="url(#so)"/></g>
<ellipse cx="290" cy="530" rx="46" ry="24" fill="url(#bl)"/><ellipse cx="510" cy="530" rx="46" ry="24" fill="url(#bl)"/>
<path d="M276 536l7-13M290 538l7-13M304 536l7-13M490 536l7-13M504 538l7-13M518 536l7-13" stroke="#f0607f" stroke-width="2.6" stroke-linecap="round" opacity=".65"/>''')
EYE = '''<g clip-path="url(#e1)"><path d="M250 390h120v130H250z" fill="#fffdfd"/><path d="M250 390h120v42q-60-22-120 6z" fill="#c9b6dc" opacity=".8"/>
<ellipse cx="316" cy="460" rx="36" ry="48" fill="url(#ir)" stroke="#24104f" stroke-width="4"/><ellipse cx="316" cy="486" rx="30" ry="24" fill="url(#ig)"/>
<g stroke="#c9b8ff" stroke-width="1.8" opacity=".55"><path d="M316 482v24M304 480l-8 20M328 480l8 20M295 472l-12 14M337 472l12 14"/></g>
<ellipse cx="316" cy="456" rx="15" ry="22" fill="#170936"/><path d="M280 420q36-22 72 0v14q-36-16-72 0z" fill="#170936" opacity=".45"/></g>'''
SHINE = '<ellipse cx="{}" cy="436" rx="12.5" ry="15" fill="#fff" transform="rotate(-12 {} 436)"/><ellipse cx="{}" cy="486" rx="6.5" ry="7.5" fill="#fff" opacity=".95"/><circle cx="{}" cy="470" r="3" fill="#fff" opacity=".85"/>'
LID = f'''<path d="M254 470C252 424 278 394 316 393C348 393 366 414 368 442C358 420 342 409 316 409C290 409 270 426 266 456C264 466 260 472 254 470Z" fill="{DARK}"/><path d="M262 438C250 434 242 426 238 416C250 424 260 424 270 420ZM272 420C262 412 256 404 254 394C264 404 274 406 284 404Z" fill="{DARK}"/>
<path d="M276 384C296 374 334 374 356 390" stroke="#c9776f" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M276 500C290 514 330 518 350 502" stroke="{DARK}" stroke-width="3.4" fill="none" stroke-linecap="round"/><path d="M270 492l-9 6M279 503l-6 8" stroke="{DARK}" stroke-width="3" stroke-linecap="round"/>'''
ZU = f'<path d="M256 448C276 484 346 486 364 444C352 502 268 504 256 448Z" fill="{DARK}" stroke="{DARK}" stroke-width="3" stroke-linejoin="round"/><path d="M272 478l-11 11M288 489l-7 13" stroke="{DARK}" stroke-width="4" stroke-linecap="round"/>'
if 'zu' in sys.argv: EYE, LID, SHINE = '', ZU, ''
add(EYE + LID + '<g transform="matrix(-1 0 0 1 800 0)">' + EYE + LID + '</g>' + SHINE.format(303, 303, 332, 337) + SHINE.format(471, 471, 500, 505))
add(f'''<path d="M272 356C294 340 328 338 352 350C328 346 298 348 272 356ZM528 352C506 336 472 334 448 346C472 342 502 344 528 352Z" fill="#a83a78" stroke="#a83a78" stroke-width="4" stroke-linejoin="round"/>
<path d="M396 526C400 532 405 533 409 530" stroke="#d17f76" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M402 500v10" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".8"/>
<path d="M362 556C380 563 420 563 440 554C438 584 420 598 401 598C382 598 366 584 362 556Z" fill="#a32a52" stroke="#7a1f45" stroke-width="3.5" stroke-linejoin="round"/><path d="M369 562C386 567 416 567 433 561L430 569C414 574 388 574 372 569Z" fill="#fff"/><path d="M376 586C386 574 416 574 426 586C418 595 410 598 401 598C392 598 384 595 376 586Z" fill="#ff8ca6"/><path d="M388 611C396 614 406 614 413 611" stroke="#e39a8f" stroke-width="3" fill="none" stroke-linecap="round"/>''')
# ---- Abstehende Haare
for p, w in [([(396,150),(376,86),(430,58),(470,84)],17),([(300,170),(262,140),(238,150),(216,184)],12),([(520,176),(556,150),(580,164),(600,204)],12)]: lock(p, w, 'url(#hf)', LINE, 2.4, .8, .3, 0)
# ---- Oberkopf
add(f'<path d="M400 122C262 122 196 226 204 372C212 360 222 330 236 312C290 250 330 236 404 232C470 236 512 250 564 312C578 330 588 360 596 372C604 226 538 122 400 122Z" fill="url(#hf)" stroke="{LINE}" stroke-width="3"/>')
# ---- Seitliche Strähnen vor den Schultern
for p, w in [([(226,300),(196,430),(246,560),(176,740)],62),([(238,310),(220,450),(262,600),(214,820)],54),([(214,330),(176,450),(206,560),(132,650)],36)]:
    for side in (0, 1):
        q = mirror(p) if side else p
        if side: q = [(x-R.uniform(-4,10), y+R.uniform(-26,18)) if i == 3 else (x, y) for i, (x, y) in enumerate(q)]
        lock(q, w, 'url(#hs)', LINE, 2.6, .6, .4, 3, '#ffc4e2', (.24, .5))
# ---- Pony, von außen nach innen
tips = [(-182,470,62,0),(-152,500,54,8),(-128,440,60,-6),(-96,418,64,10),(-62,392,54,-8),(-38,428,66,12),(168,486,60,0),(186,448,56,0),(134,436,62,-8),(104,404,60,8),(66,414,64,-12),(36,386,52,6),(2,440,72,-16)]
for dx, ty, w, kick in tips:
    lock([(400+dx*.1, 124), (400+dx*.95, 170), (400+dx*1.16, 320), (400+dx+kick, ty)], w, 'url(#hf)', LINE, 2.6, .22, .62, 3, '#fff1f8', (.34, .5))
add('<path d="M268 262C310 214 352 200 398 198C446 200 490 214 532 262C492 236 446 224 400 224C352 224 308 236 268 262Z" fill="#fff" opacity=".28" filter="url(#s3)"/>')
# ---- Kopfhörer mit Katzenohren
ear = '''<path d="M226 196L232 64C234 48 248 44 260 54L350 132C310 142 262 162 226 196Z" fill="url(#hp)" stroke="#1d1548" stroke-width="3.5" stroke-linejoin="round"/><path d="M250 160L254 88L306 134C286 140 266 148 250 160Z" fill="#ff8fc4"/><path d="M254 88L306 134L292 139L258 112Z" fill="#ffd0e6"/><path d="M237 176L241 74" stroke="#a596ef" stroke-width="4" stroke-linecap="round" opacity=".8"/>'''
add(ear + f'<g transform="matrix(-1 0 0 1 800 0)">{ear}</g>')
add('''<path d="M194 400C164 214 256 112 400 112C544 112 636 214 606 400" fill="none" stroke="#1d1548" stroke-width="35" stroke-linecap="round"/><path d="M194 400C164 214 256 112 400 112C544 112 636 214 606 400" fill="none" stroke="#4a3a9a" stroke-width="28" stroke-linecap="round"/><path d="M190 340C184 210 270 120 400 118" fill="none" stroke="#9c8cf0" stroke-width="6" stroke-linecap="round" opacity=".9"/><path d="M426 119C510 124 566 168 592 232" fill="none" stroke="#7a69d4" stroke-width="4" stroke-linecap="round" opacity=".7"/>''')
cup = '''<path d="M226 350C244 350 254 372 254 424C254 476 244 498 226 498H196V350Z" fill="#2b2061" stroke="#1d1548" stroke-width="3"/><rect x="146" y="346" width="66" height="158" rx="32" fill="url(#hp)" stroke="#1d1548" stroke-width="3.5"/><circle cx="170" cy="425" r="38" fill="#ff5fa8" opacity=".55" filter="url(#so)"/><rect x="137" y="376" width="36" height="98" rx="18" fill="url(#gl)" stroke="#8a2c6a" stroke-width="3"/><path d="M184 366C194 372 198 390 198 410" stroke="#a596ef" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M147 396V440" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".85"/>'''
add(cup + f'<g transform="matrix(-1 0 0 1 800 0)">{cup}</g>')
# ---- Blüte im Haar
def blossom(x, y, r, rot=0, c='#ffe3ee', e='#e0628f'):
    s = f'<g transform="translate({x} {y}) rotate({rot}) scale({r/40})">'
    for i in range(5): s += f'<path transform="rotate({i*72})" d="M0 -4C-22 -14 -22 -38 -7 -42L0 -35L7 -42C22 -38 22 -14 0 -4Z" fill="{c}" stroke="{e}" stroke-width="2.2"/>'
    for i in range(10): a = i*36*math.pi/180; s += f'<path d="M0 0L{math.sin(a)*15:.1f} {-math.cos(a)*15:.1f}" stroke="#e0628f" stroke-width="1.6"/><circle cx="{math.sin(a)*16:.1f}" cy="{-math.cos(a)*16:.1f}" r="2.2" fill="#ffc94a"/>'
    return s + '</g>'
add(blossom(540, 262, 44, 14) + blossom(582, 304, 28, 40, '#ffd0e2'))
add('</g>')
# ---- Arme, Controller, Hände
arm = '''<path d="M70 1000C72 912 112 856 176 850C236 850 270 888 270 940C270 972 262 990 256 1000Z" fill="url(#ho)" stroke="#8d78c9" stroke-width="3"/><path d="M96 980C104 920 134 884 176 876" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round" opacity=".85"/><path d="M128 1000C130 960 150 930 182 920M176 1000C178 976 190 958 210 950" stroke="#a593d8" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M214 862C246 872 268 902 268 944C268 964 264 980 258 994L236 984C246 940 236 896 204 878Z" fill="#8a74d8" stroke="#5d4aa6" stroke-width="2.6"/>'''
pad = '''<path d="M262 892C292 872 330 880 346 892H454C470 880 508 872 538 892C578 918 596 980 576 1004H224C204 980 222 918 262 892Z" fill="url(#co)" stroke="#150f38" stroke-width="3.5"/><path d="M270 900C296 886 326 890 344 902H456C474 890 504 886 530 900" stroke="#8c7be0" stroke-width="4" fill="none" stroke-linecap="round"/>
<path d="M298 914h17v-16h17v16h17v17h-17v16h-17v-16h-17z" fill="#a795f2" stroke="#1a1244" stroke-width="2.5"/><circle cx="482" cy="906" r="9.5" fill="#ffd25e"/><circle cx="482" cy="942" r="9.5" fill="#74e3ff"/><circle cx="464" cy="924" r="9.5" fill="#ff7db4"/><circle cx="500" cy="924" r="9.5" fill="#8ff0b0"/><rect x="376" y="908" width="48" height="24" rx="7" fill="#160f3c" stroke="#8c7be0" stroke-width="2"/><path d="M388 914l9 6-9 6z" fill="#ff8fc4"/><path d="M405 914v12M412 914v12" stroke="#ff8fc4" stroke-width="3"/><circle cx="364" cy="966" r="17" fill="#160f3c" stroke="#8c7be0" stroke-width="3"/><circle cx="436" cy="966" r="17" fill="#160f3c" stroke="#8c7be0" stroke-width="3"/>'''
S = 'fill="#ffdfd2" stroke="#c9776f" stroke-width="2.6" stroke-linejoin="round"'
hand = f'''<path d="M226 918C236 900 262 894 284 902C306 898 330 906 336 918C339 930 326 938 306 934C300 944 292 950 284 954C292 966 288 982 274 990C262 1000 240 1002 228 1000C214 974 214 942 226 918Z" {S}/><path d="M284 902C276 906 270 912 268 920M240 946C256 942 272 946 284 954M238 972C254 968 268 970 280 978" stroke="#d98c83" stroke-width="2.6" fill="none" stroke-linecap="round"/><path d="M322 911C330 912 334 917 333 922C327 924 320 921 318 916Z" fill="#ff9fc6"/><path d="M236 924C244 914 256 910 268 910" stroke="#fff" stroke-width="4" opacity=".7" fill="none" stroke-linecap="round"/>'''
add(pad + arm + f'<g transform="matrix(-1 0 0 1 800 0)">{arm}</g>' + hand + f'<g transform="matrix(-1 0 0 1 800 0)">{hand}</g>')
add('</svg>')
open(sys.argv[1], 'w').write('\n'.join(out))
