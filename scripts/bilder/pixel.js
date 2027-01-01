// Zeichnet die Pixel-Szenen (480 x 270) und ihre Figuren. Jede Funktion gibt ein Canvas zurück.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
function stage(w = 480, h = 270, s = 5) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); let seed = s;
  const R = (a = 1, b) => { seed = (seed * 1664525 + 1013904223) % 4294967296; const r = seed / 4294967296; return b === undefined ? r * a : a + r * (b - a); };
  const I = (a, b) => Math.floor(R(a, b + 1)); const px = (x, y, w2, h2, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w2, h2); };
  // Verlauf aus wenigen Farben, die Übergänge sind gerastert.
  const dither = (y0, y1, colors, test = () => true, x0 = 0, x1 = w) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { if (!test(x, y)) continue; const t = (y - y0) / (y1 - y0) * (colors.length - 1), i = Math.min(colors.length - 2, Math.floor(t)); g.fillStyle = colors[(t - i) > (BAYER[(y & 3) * 4 + (x & 3)] + .5) / 16 ? i + 1 : i]; g.fillRect(x, y, 1, 1); } };
  const disc = (cx, cy, r, c) => { g.fillStyle = c; for (let y = -r; y <= r; y++) { const k = Math.floor(Math.sqrt(r * r - y * y + r * .8)); g.fillRect(cx - k, cy + y, 2 * k + 1, 1); } };
  const sprite = (rows, pal, x, y, flip) => rows.forEach((row, j) => [...row].forEach((ch, i) => { if (pal[ch]) px(x + (flip ? row.length - 1 - i : i), y + j, 1, 1, pal[ch]); }));
  const wave = (...p) => (x) => p.reduce((s2, [a, l, o]) => s2 + a * Math.sin(x / l + o), 0);
  const cloud = (x, y, w2, c) => { const n = Math.round(w2 / 7); for (let k = 0; k < 3; k++) for (let i = 0; i <= n; i++) { const t = i / n * 2 - 1, r = Math.round((1 - t * t) * w2 * .15 + 3); disc(Math.round(x + t * w2 / 2), Math.round(y - r * .55 - (i % 2) * r * .3) - k * 2 + 2, Math.max(2, r - k), c[2 - k]); } g.clearRect(0, 0, 0, 0); px(x - w2 / 2 - 4, y + 2, w2 + 8, 2, c[2]); };
  const pine = (x, base, h2, [dark, mid, light], trunk) => { px(x - 1, base - h2 * .18, 3, h2 * .18 + 1, trunk); const tiers = Math.max(3, Math.round(h2 / 9)); for (let y = 0; y < h2 * .88; y++) { const t = y / (h2 * .88), saw = (t * tiers) % 1, half = Math.round((t * .62 + saw * .3) * h2 * .36); px(x - half, base - h2 + y, half * 2 + 1, 1, mid); if (saw > .72) px(x - half, base - h2 + y, half * 2 + 1, 1, dark); px(x + Math.ceil(half * .35), base - h2 + y, half - Math.ceil(half * .35) + 1, 1, dark); if (saw < .6 && half > 1) px(x - half, base - h2 + y, Math.max(1, half >> 1), 1, light); } };
  const layer = (f, colors, edge, speck) => { for (let x = 0; x < w; x++) { const y = Math.round(f(x)); dither(y, h, colors, () => true, x, x + 1); px(x, y, 1, 2, edge); if (R() < .4) px(x, y + 2, 1, I(1, 3), edge); } if (speck) for (let i = 0; i < w * 2; i++) { const x = I(0, w - 1), y = Math.round(f(x)) + I(5, 90); if (y < h) px(x, y, I(1, 3), 1, speck); } };
  return { cv, g, R, I, px, dither, disc, sprite, wave, cloud, pine, layer, w, h };
}
function wiese() {
  const S = stage(), { R, I, px, dither, disc, wave, cloud, pine, layer } = S;
  dither(0, 200, ['#3f86d8', '#5aa5e8', '#86c8f2', '#bfe6f5', '#f6ecd0']); disc(372, 48, 24, '#fff0b8'); disc(372, 48, 19, '#fffbe2');
  for (let i = 0; i < 3; i++) for (let a = 0; a < 40; a++) { const t = a / 40 * 6.283, r = 29 + i * 6; if ((a + i) % 3 === 0) px(372 + Math.cos(t) * r, 48 + Math.sin(t) * r, 1, 1, '#fff6cc'); }
  const C = ['#ffffff', '#e4f2fb', '#b5d6ee']; cloud(70, 56, 92, C); cloud(226, 34, 58, C); cloud(430, 92, 74, C); cloud(150, 98, 46, C); cloud(318, 112, 52, C);
  const far = wave([11, 47, 1], [7, 19, 2], [3, 7, 0]); layer((x) => 150 + far(x), ['#8fb4dc', '#a9cbe4'], '#c4def0'); const snow = (x) => 150 + far(x); for (let x = 0; x < 480; x++) if (snow(x) < 142) px(x, snow(x), 1, 3 + ((x * 7) % 4), '#f4fbff');
  // Burg auf dem Hügel
  layer((x) => 176 - 22 * Math.exp(-(((x - 118) / 66) ** 2)) + wave([4, 31, 2])(x), ['#6fb08a', '#5b9c82'], '#98d09a', '#67a686');
  const wall = (x, y, w, h) => { px(x, y, w, h, '#b9b3c9'); px(x + w - Math.ceil(w * .3), y, Math.ceil(w * .3), h, '#8b84a6'); px(x, y, 1, h, '#e2ddeb'); for (let i = 0; i < w * h / 26; i++) px(x + I(1, w - 3), y + I(2, h - 2), 2, 1, '#a19ab7'); for (let i = 0; i < w; i += 4) px(x + i, y - 3, 2, 3, i > w * .65 ? '#8b84a6' : '#cbc5d8'); };
  const roof = (x, y, w, h) => { for (let i = 0; i < h; i++) { const k = Math.ceil(i / h * w / 2); px(x - k, y + i, k * 2 + 1, 1, '#c4455a'); px(x + Math.ceil(k * .3), y + i, k - Math.ceil(k * .3) + 1, 1, '#8f2c4b'); px(x - k, y + i, Math.max(1, k >> 2), 1, '#ea7a78'); } }; const flag = (x, y) => { px(x, y, 1, 9, '#5b4a66'); px(x + 1, y, 7, 2, '#ffd75e'); px(x + 1, y + 2, 5, 2, '#f0a93c'); };
  wall(92, 128, 54, 30); wall(104, 110, 28, 40); wall(84, 116, 13, 42); wall(141, 116, 13, 42); flag(90, 88); flag(147, 88); flag(118, 73); roof(90, 97, 18, 17); roof(147, 97, 18, 17); roof(118, 82, 32, 26); px(114, 142, 9, 15, '#4a3552'); px(115, 140, 7, 2, '#4a3552'); px(116, 144, 5, 13, '#6e4b4a'); for (const [x, y] of [[90, 124], [147, 124], [112, 118], [123, 118], [100, 137], [135, 137]]) { px(x - 1, y, 2, 4, '#4a3552'); px(x - 1, y, 1, 4, '#ffe28a'); }
  for (let i = 0; i < 46; i++) { const x = I(190, 480); pine(x, 182 + I(-2, 4), I(16, 27), ['#2f7a68', '#3f9274', '#62b383'], '#5a4a52'); }
  layer((x) => 194 + wave([6, 52, 0], [3, 21, 1])(x), ['#58b05d', '#3f9458', '#2f7d57'], '#a5e070', '#74c865');
  for (const x of [14, 38, 62, 250, 276, 420, 446, 468]) pine(x, 212 + I(0, 6), I(44, 66), ['#1f6350', '#2f8057', '#5cb464'], '#6a4436');
  // Weg, Blumen, Pilze, Zaun
  for (let y = 196; y < 246; y++) { const t = (y - 196) / 50, cx = 176 + Math.sin(t * 3.2) * 26 + t * 34, k = 3 + t * 15; for (let x = Math.round(cx - k); x < cx + k; x++) px(x, y, 1, 1, R() < .12 ? '#d9b27a' : R() < .1 ? '#b98a58' : '#cda06a'); px(cx - k - 1, y, 1, 1, '#2f7d57'); }
  layer((x) => 243 + wave([2, 60, 1])(x), ['#8a5a3c', '#6f4534', '#54322e'], '#7fd257'); for (let x = 0; x < 480; x++) { const y = Math.round(243 + wave([2, 60, 1])(x)); px(x, y + 2, 1, 2 + ((x * 13) % 5 > 2 ? 2 : 0), '#4fae4c'); px(x, y, 1, 1, '#c6f283'); if (R() < .3) px(x, y - I(1, 3), 1, 3, R() < .5 ? '#7fd257' : '#4fae4c'); }
  for (let i = 0; i < 70; i++) { const x = I(0, 478), y = I(254, 268); px(x, y, I(2, 5), 2, '#9d6c48'); px(x, y + 2, I(2, 4), 1, '#452628'); }
  for (let i = 0; i < 54; i++) { const x = I(4, 474), y = i < 30 ? I(206, 238) : 240; const c = ['#ff6f91', '#ffe066', '#ffffff', '#b78cff'][I(0, 3)]; px(x, y, 1, 3, '#2f8a4c'); px(x - 1, y - 1, 3, 1, c); px(x, y - 2, 1, 3, c); px(x, y - 1, 1, 1, '#ffb13c'); }
  const shroom = (x, y) => { px(x + 2, y + 4, 4, 4, '#f6e7cf'); px(x + 5, y + 4, 1, 4, '#cdb294'); px(x + 1, y, 6, 1, '#e8505b'); px(x, y + 1, 8, 3, '#e8505b'); px(x + 6, y + 1, 2, 3, '#a92f4a'); px(x + 2, y + 1, 2, 1, '#fff'); px(x + 5, y + 2, 1, 1, '#fff'); px(x, y + 4, 8, 1, '#7d2340'); }; shroom(52, 235); shroom(62, 237); shroom(396, 235);
  for (let x = 300; x < 372; x += 12) { px(x, 228, 3, 16, '#a8744a'); px(x + 2, 228, 1, 16, '#744a38'); px(x, 227, 3, 1, '#d9a468'); } px(298, 232, 72, 2, '#c08a58'); px(298, 234, 72, 1, '#744a38'); px(298, 238, 72, 2, '#c08a58'); px(298, 240, 72, 1, '#744a38');
  return S.cv;
}
function lager() {
  const S = stage(480, 270, 9), { R, I, px, dither, disc, wave, cloud, pine, layer, g } = S;
  dither(0, 205, ['#0b1030', '#141a47', '#25255f', '#43327a', '#7a4585']); for (let i = 0; i < 260; i++) { const y = I(0, 150); px(I(0, 479), y, 1, 1, ['#ffffff', '#aebcf5', '#6d78c9', '#ffe2b0'][I(0, 3)]); } for (const [x, y] of [[60, 30], [210, 22], [300, 66], [452, 40], [140, 74], [28, 92]]) { px(x - 2, y, 5, 1, '#8fa0f0'); px(x, y - 2, 1, 5, '#8fa0f0'); px(x, y, 1, 1, '#fff'); }
  for (let i = 0; i < 900; i++) { const t = R(-.1, 1.1); const x = t * 480, y = 120 - t * 110 + R(-1, 1) * R(0, 24); px(x, y, 1, 1, ['#3b3a86', '#4f489c', '#7d6fc6'][I(0, 2)]); }
  disc(382, 56, 27, '#3a3f86'); disc(382, 56, 22, '#f2ead0'); for (let y = -22; y <= 22; y++) for (let x = -22; x <= 22; x++) if (x * x + y * y < 470 && x + y > 12 && (x + y) / 22 > BAYER[((y + 64) & 3) * 4 + ((x + 64) & 3)] / 16 + .5) px(382 + x, 56 + y, 1, 1, '#d3c3a4'); for (const [x, y, r] of [[374, 50, 4], [390, 60, 5], [380, 68, 3], [392, 46, 2]]) { disc(x, y, r, '#d3c3a4'); px(x - r, y - r, 2, 1, '#fff9e2'); }
  cloud(262, 92, 84, ['#5d4f9c', '#4b4188', '#383472']); cloud(92, 58, 66, ['#4b4690', '#3c397c', '#2d2d66']);
  layer((x) => 148 + wave([13, 51, 2], [6, 17, 1], [3, 6, 0])(x), ['#3a3478', '#4a3a80'], '#6a5aa8'); layer((x) => 176 + wave([6, 40, 0])(x), ['#2a2a62', '#232456'], '#3f3f86');
  for (let i = 0; i < 62; i++) pine(I(0, 480), 190 + I(-4, 6), I(20, 36), ['#151a42', '#1d2450', '#2c3668'], '#15122e');
  // See mit Mondlicht
  dither(190, 222, ['#4a3f8a', '#2c2f6c', '#1b2150']); for (let i = 0; i < 130; i++) { const y = I(191, 220), near = I(0, 1); px(near ? 382 + R(-1, 1) * (8 + (y - 190) * .9) : I(0, 479), y, I(3, 11), 1, near ? '#f2ead0' : '#5d57a6'); }
  layer((x) => 216 + 10 * Math.cos((x - 240) / 76) * (Math.abs(x - 240) < 240 ? 1 : 0) + wave([2, 30, 1])(x), ['#27406a', '#1c2d56', '#141e42'], '#4c7a86', '#21365f');
  for (const [x, h] of [[10, 92], [34, 74], [64, 96], [440, 84], [466, 102], [412, 64]]) pine(x, 232, h, ['#0e1433', '#172347', '#2b4463'], '#2a1c30');
  // Zelt
  const tx = 156, ty = 236; for (let i = 0; i < 40; i++) { const k = Math.round(i * .9); px(tx - k, ty - 40 + i, k * 2 + 1, 1, '#d8703f'); px(tx - k, ty - 40 + i, Math.max(1, Math.round(k * .5)), 1, '#a84a3b'); px(tx + k - 1, ty - 40 + i, 2, 1, '#ffb067'); if (i > 9) { const d = Math.round((i - 9) * .36); px(tx - d + 6, ty - 40 + i, d * 2 + 1, 1, '#3a1d33'); px(tx - d + 6, ty - 40 + i, 1, 1, '#ffcf8a'); } } px(tx - 1, ty - 44, 2, 6, '#8a5a3c'); px(tx - 42, ty, 84, 2, '#101735');
  // Lichtschein des Feuers, gerastert
  for (let y = 196; y < 270; y++) for (let x = 168; x < 330; x++) { const d = Math.hypot((x - 246) / 82, (y - 243) / 32); if (d < 1 && (1 - d) * 1.15 > BAYER[(y & 3) * 4 + (x & 3)] / 16 + .08) { const p = g.getImageData(x, y, 1, 1).data; px(x, y, 1, 1, `rgb(${Math.min(255, p[0] + 78)},${Math.min(255, p[1] + 36)},${p[2]})`); } }
  for (const [x, w, c] of [[284, 34, 0], [198, 26, 1]]) { px(x, 244, w, 7, '#7d4f38'); px(x, 244, w, 2, '#c98a55'); px(x, 249, w, 2, '#452a2c'); px(x + w - 5, 244, 5, 7, '#e0b27a'); px(x + w - 4, 246, 3, 3, '#a8744a'); }
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; px(246 + Math.cos(a) * 15 - 2, 251 + Math.sin(a) * 4, 5, 3, '#6b6a8c'); px(246 + Math.cos(a) * 15 - 2, 251 + Math.sin(a) * 4, 4, 1, '#a9a6c4'); } px(236, 249, 20, 3, '#5d3a30'); px(238, 247, 16, 2, '#8a5a3c');
  for (let i = 0; i < 260; i++) { const x = I(0, 479), y = I(236, 268); px(x, y, 1, I(2, 4), ['#3d6a78', '#2c4c6c', '#5a8f8c'][I(0, 2)]); } for (let i = 0; i < 22; i++) { const x = I(0, 479), y = I(150, 232); px(x, y, 1, 1, '#e8ff9a'); px(x - 1, y, 3, 1, '#9fc65a55'); }
  return S.cv;
}
function verlies() {
  const S = stage(480, 270, 3), { R, I, px, disc, g } = S; px(0, 0, 480, 270, '#1a1626');
  const lights = [[86, 96], [240, 74], [394, 96]]; const lum = (x, y) => Math.max(...lights.map(([a, b]) => Math.exp(-(((x - a) / 74) ** 2 + ((y - b) / 84) ** 2))));
  const tone = (x, y, extra = 0) => { const l = lum(x, y) + extra + R(-.07, .07); return ['#221d33', '#2c2540', '#3a3050', '#4e3f5e', '#6b5266', '#8f6c6c'][Math.max(0, Math.min(5, Math.floor(l * 5.2 + .6)))]; };
  for (let r = 0; r < 23; r++) for (let c = -1; c < 31; c++) { const x = c * 17 + (r % 2) * 8, y = r * 10; const t = tone(x + 8, y + 5); px(x, y, 16, 9, t); px(x, y, 16, 1, tone(x + 8, y + 5, .17)); px(x, y + 8, 16, 1, '#1c172a'); if (R() < .16) { px(x + I(2, 11), y + I(2, 6), I(2, 4), 1, '#1c172a'); } if (R() < .06) for (let i = 0; i < 9; i++) px(x + I(0, 14), y + I(0, 7), 2, 1, '#3f5a45'); }
  // Fenster mit Nachthimmel
  const win = (x) => { px(x - 17, 54, 35, 62, '#5d4f6e'); disc(x, 54, 17, '#5d4f6e'); px(x - 14, 54, 29, 59, '#1a2352'); disc(x, 54, 14, '#1a2352'); for (let i = 0; i < 16; i++) px(x + I(-11, 11), I(44, 108), 1, 1, '#cfd8ff'); px(x - 14, 96, 29, 17, '#272f6b'); for (const k of [-7, 0, 7]) px(x + k, 41, 1, 72, '#0e0b18'); for (const k of [64, 82, 98]) px(x - 14, k, 29, 1, '#0e0b18'); px(x - 20, 113, 41, 4, '#8a7794'); px(x - 20, 116, 41, 1, '#2c2540'); }; win(163); win(317); disc(322, 62, 6, '#f2ead0'); disc(325, 60, 5, '#1a2352'); px(317, 41, 1, 72, '#0e0b18'); px(324, 41, 1, 72, '#0e0b18'); px(303, 64, 29, 1, '#0e0b18');
  const pillar = (x) => { for (let y = 0; y < 226; y++) for (let i = 0; i < 26; i++) { const k = i < 3 ? .1 : i < 9 ? .3 : i < 16 ? .12 : -.1; if (y % 24 === 0) px(x + i, y, 1, 1, '#1c172a'); else px(x + i, y, 1, 1, tone(x + i, y, k)); } px(x - 5, 212, 36, 15, '#4e3f5e'); px(x - 5, 212, 36, 2, '#8a7794'); px(x + 20, 214, 11, 13, '#2c2540'); px(x - 4, 0, 34, 9, '#4e3f5e'); px(x - 4, 8, 34, 2, '#1c172a'); }; pillar(20); pillar(112); pillar(342); pillar(434);
  const banner = (x, c, d) => { px(x - 13, 38, 27, 2, '#c49a4a'); px(x - 11, 40, 23, 66, c); px(x + 6, 40, 6, 66, d); for (let i = 0; i < 11; i++) { px(x - 11 + i, 106, 1, i, c); px(x + 11 - i, 106, 1, i, d); } px(x - 11, 44, 23, 1, '#e8c46a'); px(x - 11, 101, 23, 1, '#e8c46a'); S.sprite(['..g.g.g..', '..ggggg..', '...ggg...', '.ggggggg.', '...ggg...', '...ggg...', '....g....', '....g....', '...ggg...'], { g: '#e8c46a' }, x - 4, 62); }; banner(68, '#8f2c4b', '#611c3c'); banner(412, '#8f2c4b', '#611c3c');
  // Torbogen in der Mitte
  disc(240, 138, 42, '#6b5266'); px(198, 138, 85, 88, '#6b5266'); for (let a = 0; a <= 10; a++) { const t = Math.PI + a / 10 * Math.PI; px(240 + Math.cos(t) * 38 - 1, 138 + Math.sin(t) * 38 - 1, 3, 3, '#3a3050'); } for (let y = 146; y < 226; y += 10) { px(198, y, 9, 1, '#3a3050'); px(274, y, 9, 1, '#3a3050'); } disc(240, 138, 33, '#0e0b18'); px(207, 138, 67, 88, '#0e0b18');
  for (let i = 0; i < 9; i++) { px(212 + i * 7, 108 + Math.abs(i - 4) * 3, 2, 118 - Math.abs(i - 4) * 3, '#4a465e'); px(212 + i * 7, 108 + Math.abs(i - 4) * 3, 1, 118 - Math.abs(i - 4) * 3, '#7f7a96'); } for (const y of [128, 156, 184, 210]) { px(208, y, 65, 2, '#5d5874'); px(208, y + 2, 65, 1, '#1c172a'); } for (const k of [-1, 1]) { px(240 + k * 14 - 3, 168, 2, 2, '#ffe066'); px(240 + k * 14 + 2, 168, 2, 2, '#ffe066'); }
  // Boden
  for (let r = 0; r < 5; r++) { const y = 226 + r * 9; for (let c = -1; c < 13; c++) { const w = 42, x = c * w + (r % 2) * 21; const t = tone(x + 20, 150 + r * 6, .08); px(x, y, w - 1, 8, t); px(x, y, w - 1, 1, tone(x + 20, 130, .2)); px(x, y + 8, w, 1, '#14101f'); if (R() < .3) px(x + I(4, 30), y + 3, I(3, 8), 1, '#1c172a'); } }
  for (let y = 226; y < 270; y++) { const k = 30 + (y - 226) * .7; for (let x = Math.round(240 - k); x < 240 + k; x++) { const e = Math.abs(x - 240) > k - 4; px(x, y, 1, 1, e ? '#c49a4a' : ((x + y) & 3) === 0 ? '#a83a52' : '#8f2c4b'); } }
  // Truhe, Fässer, Schädel, Spinnweben
  const chest = (x, y) => { px(x, y, 34, 22, '#7d4a34'); px(x, y, 34, 9, '#a8683e'); px(x, y, 34, 2, '#d99a5c'); px(x, y + 9, 34, 2, '#3a2028'); px(x, y + 20, 34, 2, '#4a2a2c'); for (const k of [3, 27]) { px(x + k, y, 4, 22, '#e8b84a'); px(x + k + 3, y, 1, 22, '#a8742e'); } px(x + 14, y + 6, 7, 9, '#ffe08a'); px(x + 16, y + 9, 3, 4, '#3a2028'); px(x + 6, y - 3, 22, 3, '#ffd75e'); for (let i = 0; i < 12; i++) px(x + I(5, 28), y - I(2, 6), 2, 2, ['#ffd75e', '#fff3b8', '#f0a93c'][I(0, 2)]); px(x + 10, y - 6, 3, 3, '#ff6f91'); px(x + 20, y - 6, 3, 3, '#74e3ff'); }; chest(296, 214);
  const barrel = (x, y) => { for (let i = 0; i < 24; i++) { const k = 9 + Math.round(Math.sin(i / 23 * 3.14) * 2); px(x - k, y + i, k * 2, 1, '#8a5738'); px(x - k, y + i, 4, 1, '#b57b4a'); px(x + k - 5, y + i, 5, 1, '#5a3530'); } for (const k of [4, 18]) { px(x - 11, y + k, 22, 2, '#6b6a8c'); px(x - 10, y + k, 5, 1, '#a9a6c4'); } px(x - 4, y, 1, 24, '#5a3530'); px(x + 3, y, 1, 24, '#5a3530'); }; barrel(162, 205); barrel(184, 212); px(384, 226, 9, 6, '#d9d3c2'); px(385, 232, 7, 2, '#b5ad9c'); px(386, 228, 2, 2, '#1c172a'); px(390, 228, 2, 2, '#1c172a');
  g.strokeStyle = '#6b6482'; for (const [x, k] of [[0, 1], [480, -1]]) for (let i = 1; i < 5; i++) for (let a = 0; a <= 12; a++) { const t = a / 12 * 1.57; px(x + k * Math.cos(t) * i * 9 - (k < 0 ? 1 : 0), Math.sin(t) * i * 9, 1, 1, '#6b6482'); }
  for (const [x, y] of lights) if (y > 80) { px(x - 2, y + 2, 5, 15, '#7d4a34'); px(x - 2, y + 2, 1, 15, '#b57b4a'); px(x - 4, y, 9, 3, '#6b6a8c'); px(x - 4, y, 9, 1, '#a9a6c4'); px(x - 1, y + 17, 3, 3, '#3a2028'); }
  px(240, 0, 1, 52, '#6b6a8c'); px(216, 74, 49, 3, '#6b6a8c'); px(216, 74, 49, 1, '#a9a6c4'); for (let i = 0; i < 24; i++) { px(240 - i, 50 + i, 1, 1, '#6b6a8c'); px(240 + i, 50 + i, 1, 1, '#6b6a8c'); } for (const x of [218, 240, 262]) { px(x - 1, 69, 3, 5, '#f6e7cf'); }
  return S.cv;
}
/** Sechs Bilder nebeneinander: kleine Feuersimulation mit festen Farben. */
function feuer(w = 20, h = 26, n = 6) {
  const S = stage(w * n, h, 17), { R, px } = S; const f = Array.from({ length: h }, () => new Float32Array(w)); const pal = [null, '#8f2c3a', '#d8493a', '#f58a3a', '#ffc44d', '#fff2b0'];
  for (let t = 0; t < 60 + n * 3; t++) { for (let x = 0; x < w; x++) { const c = 1 - Math.abs((x - (w - 1) / 2) / (w * .46)) ** 2.2; f[h - 1][x] = Math.max(0, c) * R(.85, 1.25); } for (let y = 0; y < h - 1; y++) for (let x = 0; x < w; x++) { const s = Math.round(R(-1, 1)); f[y][x] = Math.max(0, (f[y + 1][Math.max(0, Math.min(w - 1, x + s))] * .55 + f[y + 1][x] * .45) - R(.005, 1.9 / h)); }
    if (t >= 60 && (t - 60) % 3 === 0) { const k = (t - 60) / 3; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = pal[Math.min(5, Math.floor(f[y][x] * 5.6))]; if (c) px(k * w + x, y, 1, 1, c); } } }
  return S.cv;
}
/** Ritter, vier Laufbilder zu je 20 x 24. */
function ritter() {
  const S = stage(80, 24), pal = { o: '#1c172a', s: '#b9c3dc', l: '#eef3ff', d: '#717b9e', r: '#e0455e', R: '#a22a4c', k: '#f2c29a', b: '#3f6fd0', B: '#2a4691', g: '#ffd75e', w: '#7d4a34', e: '#1c172a' };
  const top = ['.......rrr..........', '......rrRRr.........', '.....oooooRo........', '....olllssdo........', '...olllsssddo.......', '...ollssssddo.......', '...oleooooodo.......', '...olekekkedo.......', '...osssssddo........', '....oooooooo........', '..oRobbbbBoo......o.', '.oRRobbgbbBoo....olo', '.oRRobgggbBsso..olo.', '.oRRobbgbbBoslooolo.', '.oRRobbbbbBo.ogglo..', '.oRRoowwwwoo.owgo...', '.oRRobbbbBBo..o.....', '..oo.obbbBo.........'];
  const legs = [['.....osodso.........', '.....osodso.........', '.....odo.odo........', '.....oddoodo........', '.....oooooooo.......'], ['.....osodso.........', '....oso..oso........', '...odo....odo.......', '...oddo...oddo......', '...oooo...oooo......'], ['.....osodso.........', '.....ososo..........', '.....ododo..........', '.....oddodo.........', '.....ooooooo........'], ['......odsso.........', '....oddoso..........', '...odo..osso........', '...oddo..oddo.......', '...oooo..oooo.......']];
  legs.forEach((l, i) => S.sprite([...top, ...l], pal, i * 20, i % 2 ? 0 : 1)); return S.cv;
}
/** Schlafender Fuchs am Lagerfeuer, zwei Bilder zu je 26 x 13. */
function fuchs() {
  const S = stage(52, 13), pal = { o: '#2a1420', f: '#f08a3c', d: '#bd5a2c', w: '#fff0dc', k: '#3a1d2a' };
  const A = ['....oo.....................', '...ofdo..oooooo............', '..offfdoofffffdoo..........', '.offfffoffffffffdoo........', 'offfffffffffffffffdo.......', 'owkkffffffffffffffddo......', 'kwwfffffdffffffffffdoooo...', '.owwfffddfffffffffdofffdo..', '..ooowwwffffffffdddffffdo..', '....owwooffdddfffffffwwo...', '.....ooo.oooooooowwwwoo....', '..................oooo.....'].map((r) => r.slice(0, 26));
  S.sprite(A, pal, 0, 1); S.sprite([A[0], ...A.slice(0, 11)].map((r, i) => (i < 2 ? '.'.repeat(26) : r)), pal, 26, 1); S.sprite(A.slice(0, 2), pal, 26, 1); S.sprite(A.slice(2), pal, 26, 3); S.sprite([A[1], A[2]], pal, 26, 2); return S.cv;
}
/** Flatternder Schmetterling und Glühwürmchen teilen sich ein Blatt: zwei Bilder zu je 9 x 7. */
function falter() { const S = stage(18, 7), pal = { a: '#ff8fc4', b: '#ffd0e6', o: '#4a2a4c' }; S.sprite(['aa.....aa', 'abao.oaba', 'abbaoabba', '.aaaoaaa.', '.abaoaba.', '..a.o.a..'], pal, 0, 0); S.sprite(['..a...a..', '..aao.aa.'.slice(0, 9), '..baoab..', '..aaoaa..', '..baoab..', '....o....'], pal, 9, 0); return S.cv; }
