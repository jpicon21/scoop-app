// Things on the editor's desk around the paper: a press badge on its lanyard (with your byline),
// a mug of coffee and the ring it left, a pencil, a reporter's notepad, paper clips, and
// crumpled-up drafts. Purely decorative, behind everything, and only where the screen has room beside the paper.
import { useQuery } from '@tanstack/react-query';
import { issueNo } from '../lib/format';
import { editionQuery } from '../lib/api';
import { releasedDate } from '../../shared/day';
import { usePlayer } from '../lib/player';


/** Small seeded RNG so each paper ball keeps its shape between renders. */
function rng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
}

/**
 * A crumpled-up draft: an irregular outline broken into flat facets, each lit by which way it faces
 * (light from the top-left), with darker creases along some folds and scraps of print showing through.
 */
function PaperBall({ seed, className }: { seed: number; className: string }) {
  const r = rng(seed);
  const C = 50, N = 15;
  const rim = Array.from({ length: N }, (_, i) => {
    const a = (i / N) * Math.PI * 2 + (r() - 0.5) * 0.3, d = 37 + r() * 9;
    return { x: C + Math.cos(a) * d, y: C + Math.sin(a) * d * 0.92 };
  });
  const core = Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2 + r() * 0.8, d = 10 + r() * 16;
    return { x: C + Math.cos(a) * d, y: C + Math.sin(a) * d };
  });
  const mid = { x: C + (r() - 0.5) * 8, y: C + (r() - 0.5) * 8 };
  const near = (p: { x: number; y: number }) => core.reduce((b, q) => (Math.hypot(q.x - p.x, q.y - p.y) < Math.hypot(b.x - p.x, b.y - p.y) ? q : b));
  type P = { x: number; y: number };
  const tris: P[][] = [];
  rim.forEach((p, i) => {
    const q = rim[(i + 1) % N], m = near({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
    tris.push([p, q, m]);
    const m2 = near(q);
    if (m2 !== m) tris.push([q, m2, m]);
  });
  core.forEach((p, i) => tris.push([p, core[(i + 1) % core.length], mid]));
  const shade = (t: P[]) => {
    const cx = (t[0].x + t[1].x + t[2].x) / 3, cy = (t[0].y + t[1].y + t[2].y) / 3;
    const lit = (-(cx - C) - (cy - C)) / 60; // facing the light (top-left) is brighter
    const v = Math.max(0, Math.min(1, 0.62 + lit * 0.45 + (r() - 0.5) * 0.34));
    const c = Math.round(168 + v * 82);
    return `rgb(${c} ${c - 4} ${c - 14})`;
  };
  const outline = rim.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const id = `ball-${seed}`;
  return (
    <svg className={`dd-ball ${className}`} viewBox="0 0 100 100">
      <defs>
        <clipPath id={id}><polygon points={outline} /></clipPath>
        <radialGradient id={`${id}-g`} cx=".38" cy=".34" r=".75">
          <stop offset="0" stopColor="#fff" stopOpacity=".35" />
          <stop offset=".6" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#3a2a14" stopOpacity=".45" />
        </radialGradient>
      </defs>
      <g clipPath={`url(#${id})`}>
        <polygon points={outline} fill="#e9e3d4" />
        {tris.map((t, i) => (
          <polygon key={i} points={t.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} fill={shade(t)} stroke="rgb(90 70 40 / .18)" strokeWidth=".4" strokeLinejoin="round" />
        ))}
        {/* print showing through on a few facets */}
        {tris.filter((_, i) => i % 5 === 1).map((t, i) => {
          const cx = (t[0].x + t[1].x + t[2].x) / 3, cy = (t[0].y + t[1].y + t[2].y) / 3, a = r() * 60 - 30;
          return <g key={i} transform={`rotate(${a} ${cx} ${cy})`} stroke="rgb(40 35 30 / .35)" strokeWidth="1">
            <line x1={cx - 6} x2={cx + 5} y1={cy - 2} y2={cy - 2} /><line x1={cx - 6} x2={cx + 3} y1={cy + 1} y2={cy + 1} />
          </g>;
        })}
        {/* deeper creases */}
        {tris.filter((_, i) => i % 3 === 0).map((t, i) => (
          <line key={i} x1={t[0].x} y1={t[0].y} x2={t[2].x} y2={t[2].y} stroke="rgb(70 50 25 / .32)" strokeWidth=".8" strokeLinecap="round" />
        ))}
        <polygon points={outline} fill={`url(#${id}-g)`} />
      </g>
      <polygon points={outline} fill="none" stroke="rgb(90 70 40 / .35)" strokeWidth=".6" strokeLinejoin="round" />
    </svg>
  );
}

export function DeskDecor() {
  const player = usePlayer();
  const { data } = useQuery(editionQuery);
  const no = issueNo(data && !data.practice ? data.date : releasedDate());
  return (
    <div aria-hidden className="desk-decor">
      {/* ---- left of the paper ---- */}
      <div className="dd-lanyard">
        <i className="dd-strap dd-strap-l" />
        <i className="dd-strap dd-strap-r" />
        <i className="dd-clip" />
        <div className="dd-badge">
          <div className="dd-card">
            <div className="dd-card-top">PRESS</div>
            <div className="dd-card-pub">The Daily Scoop<span>.</span></div>
            <div className="dd-photo">
              <svg viewBox="0 0 60 70"><rect width="60" height="70" fill="#d8d1c2" /><circle cx="30" cy="27" r="13" fill="#8c8474" /><path d="M6 70c2-17 12-25 24-25s22 8 24 25z" fill="#8c8474" /></svg>
            </div>
            <div className="dd-name">{player ? `@${player.username}` : 'Your byline'}</div>
            <div className="dd-role">Staff Reporter</div>
            <div className="dd-foot">
              <span className="dd-barcode" />
              <span>No. {String(no).padStart(4, '0')}</span>
            </div>
          </div>
        </div>
      </div>

      <svg className="dd-clips" viewBox="0 0 120 70">
        <g fill="none" stroke="url(#dd-steel)" strokeWidth="2.6" strokeLinecap="round">
          <path d="M14 18 L70 18 A9 9 0 0 1 70 36 L22 36 A6 6 0 0 1 22 24 L64 24" transform="rotate(-14 40 27)" />
          <path d="M40 48 L96 48 A9 9 0 0 1 96 66 L48 66 A6 6 0 0 1 48 54 L90 54" transform="rotate(9 68 57)" />
        </g>
        <defs>
          <linearGradient id="dd-steel" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#f2f2f2" /><stop offset=".5" stopColor="#9a9a9a" /><stop offset="1" stopColor="#d6d6d6" /></linearGradient>
        </defs>
      </svg>

      <PaperBall seed={7} className="dd-ball-1" />
      <PaperBall seed={23} className="dd-ball-2" />
      <PaperBall seed={41} className="dd-ball-4" />

      {/* ---- right of the paper ---- */}
      <i className="dd-ring" />
      <div className="dd-mug">
        <i className="dd-mug-handle" />
        <i className="dd-mug-body" />
        <i className="dd-mug-coffee" />
      </div>

      <div className="dd-pad">
        <i className="dd-spiral" />
        <p>Call source re: ratings — 3pm</p>
        <p>Check #2 on the list??</p>
        <p className="dd-strike">Pulse streak: 8</p>
        <p>Deadline: <u>midnight</u></p>
      </div>

      <PaperBall seed={88} className="dd-ball-3" />

      <svg className="dd-pencil" viewBox="0 0 300 26">
        <defs>
          <linearGradient id="dd-yellow" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ffd84d" /><stop offset=".35" stopColor="#f6c21c" /><stop offset=".7" stopColor="#e0a80c" /><stop offset="1" stopColor="#b88505" /></linearGradient>
          <linearGradient id="dd-wood" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#f3d3a4" /><stop offset="1" stopColor="#c99a62" /></linearGradient>
          <linearGradient id="dd-metal" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#eee" /><stop offset=".5" stopColor="#a6a6a6" /><stop offset="1" stopColor="#cfcfcf" /></linearGradient>
        </defs>
        <path d="M0 13 L34 3 L34 23 Z" fill="url(#dd-wood)" />
        <path d="M0 13 L11 9.8 L11 16.2 Z" fill="#2d2d2d" />
        <rect x="34" y="3" width="210" height="20" fill="url(#dd-yellow)" />
        <rect x="34" y="9" width="210" height="1" fill="rgb(0 0 0 / .12)" />
        <rect x="34" y="16" width="210" height="1" fill="rgb(0 0 0 / .12)" />
        <rect x="244" y="2" width="22" height="22" fill="url(#dd-metal)" />
        <rect x="249" y="2" width="1.5" height="22" fill="rgb(0 0 0 / .2)" /><rect x="259" y="2" width="1.5" height="22" fill="rgb(0 0 0 / .2)" />
        <rect x="266" y="2.5" width="30" height="21" rx="5" fill="#e58b8b" />
        <rect x="266" y="2.5" width="30" height="6" rx="3" fill="rgb(255 255 255 / .25)" />
      </svg>
    </div>
  );
}
