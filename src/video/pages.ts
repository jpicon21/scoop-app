// The share video's printed matter, drawn on 2D canvases and used as textures in the 3D scene (scene.ts):
// the newspaper's cover, its filler page, the page with the player's score, and the frame around the video.
// Spoiler-free, like the text share: points and icons, never questions or answers.

/** What the score page prints. */
export interface VideoData {
  /** "Vol. I, No. 12" */
  issue: string;
  /** "Saturday, December 5, 2026" */
  date: string;
  /** The player's byline, without the @; none when playing without one. */
  byline?: string;
  points: number;
  /** The day's title for those points: "Editor" and its icon. */
  title: { name: string; icon: string };
  /** The perfect-edition bonus, when earned. */
  bonus?: number;
  /** "#12 of 340", when known. */
  rank?: string;
  sections: { name: string; points: number; right: number; of: number; icons: string[]; streak?: number }[];
}

export const INK = '#1c1a16', PAPER = '#f4f0e6', PRESS = '#c8141c', MUTE = '#6b665b', LINE = '#cdc6b6', BG = '#e9e4d8';
const DISPLAY = '"Playfair Display", Georgia, serif', SERIF = '"Newsreader Variable", Newsreader, Georgia, serif', SANS = '"Libre Franklin", system-ui, sans-serif';

/** The fonts the pages are set in must be loaded before a canvas can draw with them. */
export async function loadFonts() {
  if (!('fonts' in document)) return;
  await Promise.all(['900 40px "Playfair Display"', '700 40px "Newsreader Variable"', '400 40px "Newsreader Variable"', '600 40px "Libre Franklin"', '400 40px "Libre Franklin"']
    .map((f) => document.fonts.load(f).catch(() => [])));
}

const sheet = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = PAPER; g.fillRect(0, 0, w, h);
  g.textBaseline = 'alphabetic';
  return { c, g };
};
const rule = (g: CanvasRenderingContext2D, x: number, y: number, w: number, t = 3, color = INK) => { g.fillStyle = color; g.fillRect(x, y, w, t); };
/** Grey bars standing in for a column of body text. */
function greek(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: number) {
  g.fillStyle = '#b9b2a2';
  let s = seed;
  for (let yy = y; yy < y + h - 8; yy += 20) {
    s = (s * 9301 + 49297) % 233280;
    const last = (yy + 40 > y + h) || s % 7 === 0;
    g.fillRect(x, yy, last ? w * (0.4 + (s % 50) / 100) : w, 9);
  }
}
/** Shrinks the font until the text fits `max` wide; returns the size used. */
function fit(g: CanvasRenderingContext2D, text: string, font: (px: number) => string, px: number, max: number) {
  for (; px > 12; px -= 2) { g.font = font(px); if (g.measureText(text).width <= max) break; }
  return px;
}

const W = 848, H = 1200, M = 56;

/** The front page, seen while the paper is still folded. */
export function coverPage(d: VideoData) {
  const { c, g } = sheet(W, H);
  g.fillStyle = INK; g.textAlign = 'center';
  g.font = `400 26px ${SANS}`; g.fillText(`${d.issue.toUpperCase()}  ·  ${d.date.toUpperCase()}`, W / 2, 70);
  rule(g, M, 88, W - 2 * M, 2);
  g.font = `900 112px ${DISPLAY}`; g.fillText('The Daily Scoop', W / 2, 200);
  rule(g, M, 232, W - 2 * M, 8); rule(g, M, 246, W - 2 * M, 2);
  g.fillStyle = PRESS; g.font = `900 150px ${DISPLAY}`; g.fillText('EXTRA!', W / 2, 410);
  g.fillStyle = INK; g.font = `700 56px ${SERIF}`; g.fillText("Today's scores are in", W / 2, 490);
  rule(g, M, 530, W - 2 * M, 2);
  // a picture box and three columns
  g.fillStyle = '#d9d2c2'; g.fillRect(M, 560, 420, 300);
  g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(M, 560, 420, 300);
  g.fillStyle = MUTE; g.font = `900 120px ${DISPLAY}`; g.fillText('?', M + 210, 755);
  greek(g, M + 450, 560, W - 2 * M - 450, 300, 3);
  const cw = (W - 2 * M - 2 * 30) / 3;
  for (let i = 0; i < 3; i++) greek(g, M + i * (cw + 30), 900, cw, 250, 11 + i);
  return c;
}

/** Any other page: headlines and columns, nothing to read. */
export function fillerPage(seed: number, head = 'Late edition') {
  const { c, g } = sheet(W, H);
  g.fillStyle = INK; g.textAlign = 'left';
  g.font = `600 24px ${SANS}`; g.fillText(head.toUpperCase(), M, 70);
  rule(g, M, 86, W - 2 * M, 4);
  const cw = (W - 2 * M - 30) / 2;
  g.fillStyle = '#8f8878'; g.fillRect(M, 120, W - 2 * M, 34); g.fillRect(M, 170, (W - 2 * M) * 0.7, 34);
  for (let i = 0; i < 2; i++) greek(g, M + i * (cw + 30), 250, cw, 420, seed + i);
  g.fillStyle = '#d9d2c2'; g.fillRect(M, 700, W - 2 * M, 200); g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(M, 700, W - 2 * M, 200);
  for (let i = 0; i < 2; i++) greek(g, M + i * (cw + 30), 930, cw, 220, seed + 5 + i);
  return c;
}

/** The page the video lands on: the player's day. */
export function scorePage(d: VideoData) {
  const { c, g } = sheet(W, H);
  const inner = W - 2 * M;
  g.textAlign = 'center';
  g.fillStyle = INK; g.font = `900 64px ${DISPLAY}`; g.fillText('The Daily Scoop', W / 2, 96);
  g.font = `400 22px ${SANS}`; g.fillStyle = MUTE; g.fillText(`${d.issue.toUpperCase()}  ·  ${d.date.toUpperCase()}`, W / 2, 134);
  rule(g, M, 154, inner, 6); rule(g, M, 166, inner, 2);

  g.fillStyle = INK; g.font = `600 26px ${SANS}`; g.fillText("TODAY'S EDITION", W / 2, 218);
  if (d.byline) { fit(g, `@${d.byline}`, (px) => `700 ${px}px ${SERIF}`, 52, inner); g.fillText(`@${d.byline}`, W / 2, 278); }

  // the total, in press red
  const y0 = d.byline ? 420 : 390;
  g.fillStyle = PRESS;
  const pts = d.points.toLocaleString('en-US');
  const px = fit(g, pts, (p) => `900 ${p}px ${DISPLAY}`, 190, inner - 150);
  const wNum = g.measureText(pts).width;
  g.textAlign = 'left';
  g.fillText(pts, (W - wNum - 110) / 2, y0);
  g.font = `600 ${Math.round(px * 0.3)}px ${SANS}`; g.fillText('PTS', (W - wNum - 110) / 2 + wNum + 14, y0);
  g.textAlign = 'center';
  g.fillStyle = INK; g.font = `700 44px ${SERIF}`; g.fillText(`${d.title.icon} ${d.title.name}`, W / 2, y0 + 70);
  const extras = [d.rank ? `${d.rank} today` : '', d.bonus ? `🗞️ Perfect edition +${d.bonus}` : ''].filter(Boolean).join('   ·   ');
  if (extras) { g.fillStyle = MUTE; fit(g, extras, (p) => `400 ${p}px ${SANS}`, 28, inner); g.fillText(extras, W / 2, y0 + 118); }

  // a box per section
  let y = y0 + 160;
  const boxH = Math.min(230, (H - 130 - y - (d.sections.length - 1) * 24) / Math.max(1, d.sections.length));
  for (const s of d.sections) {
    g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(M, y, inner, boxH);
    g.textAlign = 'left'; g.fillStyle = INK; g.font = `900 44px ${DISPLAY}`; g.fillText(s.name, M + 24, y + 62);
    g.textAlign = 'right'; g.fillStyle = PRESS; g.font = `900 44px ${DISPLAY}`; g.fillText(`${s.points} pts`, W - M - 24, y + 62);
    g.textAlign = 'left'; g.fillStyle = MUTE; g.font = `400 26px ${SANS}`;
    g.fillText([`${s.right}/${s.of} right`, s.streak != null ? `🔥 best streak ${s.streak}` : ''].filter(Boolean).join('   ·   '), M + 24, y + 106);
    // one icon per question
    const n = s.icons.length, size = Math.min(54, (inner - 48) / Math.max(1, n) - 8);
    g.font = `${size}px ${SANS}`; g.fillStyle = INK;
    s.icons.forEach((ic, i) => g.fillText(ic, M + 24 + i * (size + 8), y + boxH - 34));
    y += boxH + 24;
  }

  rule(g, M, H - 104, inner, 2);
  g.textAlign = 'center'; g.fillStyle = INK; g.font = `700 34px ${SERIF}`; g.fillText('Can you beat it?  dailyscoop.app', W / 2, H - 52);
  return c;
}

/** The frame that stays put over the whole video: the nameplate above, where to play below. */
export function frameOverlay(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.textAlign = 'center';
  const band = (y: number, bh: number) => { g.fillStyle = BG; g.fillRect(0, y, w, bh); };
  band(0, h * 0.105); band(h * 0.93, h * 0.07);
  g.fillStyle = INK; g.font = `900 ${Math.round(w * 0.1)}px ${DISPLAY}`; g.fillText('The Daily Scoop', w / 2, h * 0.072);
  g.fillRect(w * 0.06, h * 0.09, w * 0.88, Math.max(3, h * 0.004)); g.fillRect(w * 0.06, h * 0.098, w * 0.88, Math.max(1, h * 0.0012));
  g.fillRect(w * 0.06, h * 0.935, w * 0.88, Math.max(1, h * 0.0012));
  g.font = `600 ${Math.round(w * 0.05)}px ${SANS}`; g.fillText('dailyscoop.app', w / 2, h * 0.972);
  return c;
}

/** The card in the reporter's hat band. */
export function pressCard() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fbf8f0'; g.fillRect(0, 0, 256, 128);
  g.strokeStyle = INK; g.lineWidth = 8; g.strokeRect(4, 4, 248, 120);
  g.fillStyle = INK; g.textAlign = 'center'; g.font = `600 76px ${SANS}`; g.fillText('PRESS', 128, 92, 220);
  return c;
}

/** The stamp that lands on the score page. */
export function filedStamp() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d')!;
  g.strokeStyle = PRESS; g.fillStyle = PRESS; g.lineWidth = 14;
  g.strokeRect(14, 14, 484, 228); g.lineWidth = 4; g.strokeRect(34, 34, 444, 188);
  g.textAlign = 'center'; g.font = `900 150px ${DISPLAY}`; g.fillText('FILED', 256, 180);
  return c;
}

/** A soft halftone backdrop, for the comic-page feel. */
export function backdrop() {
  const c = document.createElement('canvas');
  c.width = 540; c.height = 960;
  const g = c.getContext('2d')!;
  g.fillStyle = BG; g.fillRect(0, 0, 540, 960);
  for (let y = 0; y < 960; y += 18) for (let x = (y / 18) % 2 ? 9 : 0; x < 540; x += 18) {
    const r = 5.5 * Math.max(0, 1 - Math.hypot(x - 270, y - 520) / 560);
    if (r > 0.4) { g.fillStyle = 'rgba(200,20,28,0.16)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  }
  return c;
}
