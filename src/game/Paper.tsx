// The play screen: full screen, a newspaper laid on the editor's desk, written as you go.
//
// Each question is a fresh page with the question as its headline. Answer it and your answer becomes
// the headline, and a stamp slams down with the score and its icon (a miss stamps a 0). In What's Hot
// the pencil first scribbles copy under it, as much as the answer was worth, and a miss snaps its point;
// in Pulse (`copy={false}`) the stamp lands straight over the page. Next turns the page.
// Getting every question to its top value (a perfect score) brings on the celebration.
//
// Layout (fits the screen, phone first): a HUD (leave, progress, score), the desk with the
// paper scaled to fit, and the answer controls floating at the bottom, above the keyboard.
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { Edition, Mode } from '../../shared/types';
import { SCOOP, capFor, maxPoints, sectionMax, tierFor } from '../../shared/game';
import { usePageTurn } from './pageTurn';
import { modeInfo } from './modes';
import { Button } from '../components/ui';
import { DockText } from './Dock';
import { Mug, StickyNote, type Tally } from './Hud';

/**
 * One answered question: what it's headlined as and what it scored (0 for a miss). `kicker` goes above the
 * scribbled copy; `stamp` is a line on the score stamp (big What's Hot answers get "The Scoop").
 */
export interface Story { label: string; pts: number; kicker?: string; stamp?: string }
export interface PaperVerdict { pts: number; text: ReactNode; last: boolean; onNext: () => void }

/** What the play route hands the paper: where the sheet lives (for page turns), and the scene's phase. */
export interface SceneCtx {
  pageRef: RefObject<HTMLElement | null>;
  hostRef: RefObject<HTMLDivElement | null>;
  /** enter: the paper is being carried to the desk · play · leave: the finished paper goes off to press. */
  phase: 'enter' | 'play' | 'leave';
  onLeave: () => void;
}
export const SceneContext = createContext<SceneCtx | null>(null);

const EPS = 1e-6;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// The answer's timeline, in seconds (the CSS animations get the same numbers through custom properties).
/** The pencil's trip from its resting spot to the first line of copy. */
const LEAD = 0.35;
/** Each scribbled line of copy (quicker when there are many, so a full sheet stays under ~2s). */
const LINE = 0.15;
/** The most time the scribbling gets, however many lines. */
const SCRIBBLE_MAX = 1.8;
/** A scribbled line's height in the copy area (px). */
const LINE_H = 16;
/** With the keyboard up: the controls' soft top edge (px), and the paper left showing under the question. */
const KB_GAP = 12, KB_CLEAR = 30;
/** The stamp coming down. */
const STAMP = 0.45;
/** How far across each scribbled line runs: nearly full, with a short last line like the end of a paragraph. */
const lineWidth = (i: number, n: number, seed: number) => {
  const r = ((Math.sin((seed + 1) * 31.7 + i * 12.9898) * 43758.5453) % 1 + 1) % 1;
  return n > 1 && i === n - 1 ? 0.35 + r * 0.3 : 0.86 + r * 0.14;
};

/**
 * The screen: `h` is the visible part (it shrinks when the on-screen keyboard opens) and `top` where it starts;
 * `full` is the whole height without a keyboard (the tallest seen at this width), which is what the paper is fitted
 * to; with the keyboard up the fitted paper is only scaled down (below), so the question stays clear of the controls.
 * `lost`: how much of the bottom safe area (the strip under Android's gesture bar) has gone since the tallest reading.
 * Edge-to-edge Chrome on Android gives that strip to the keyboard without counting it in `h`, so the keyboard covers
 * that much more than `full - h` says. (On iOS the safe area doesn't change with the keyboard, so it's 0 there.)
 */
function useViewport() {
  const seen = useRef({ w: 0, full: 0, safe: 0 });
  /** As tall as the bottom safe area, to measure it. */
  const probe = useRef<HTMLElement | null>(null);
  const read = () => {
    const v = visualViewport, h = v?.height ?? innerHeight, safe = probe.current?.offsetHeight ?? 0;
    if (seen.current.w !== innerWidth) seen.current = { w: innerWidth, full: 0, safe: 0 }; // turned: start over
    seen.current.full = Math.max(seen.current.full, h, innerHeight);
    seen.current.safe = Math.max(seen.current.safe, safe);
    return { h, top: v?.offsetTop ?? 0, full: seen.current.full, lost: seen.current.safe - safe };
  };
  const [vp, setVp] = useState(read);
  useEffect(() => {
    const v = visualViewport;
    const on = () => { const n = read(); setVp((p) => (p.h === n.h && p.top === n.top && p.full === n.full && p.lost === n.lost ? p : n)); };
    const el = probe.current = document.body.appendChild(document.createElement('i'));
    el.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:env(safe-area-inset-bottom);visibility:hidden;pointer-events:none';
    on();
    v?.addEventListener('resize', on); v?.addEventListener('scroll', on); addEventListener('resize', on);
    // While a text box has focus, look again a few times a second: nothing announces the safe area changing, and
    // a stale reading leaves the controls half under the keyboard.
    const poll = setInterval(() => { if (document.activeElement instanceof HTMLInputElement) on(); }, 250);
    return () => { clearInterval(poll); el.remove(); probe.current = null; v?.removeEventListener('resize', on); v?.removeEventListener('scroll', on); removeEventListener('resize', on); };
  }, []);
  return vp;
}

/** Position of `el` inside `root` in layout pixels (ignores transforms, so the scaled, tilted sheet is fine). */
function offsetIn(el: HTMLElement, root: HTMLElement) {
  let x = 0, y = 0, n: HTMLElement | null = el;
  while (n && n !== root) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent as HTMLElement | null; }
  return { x, y };
}

/** A hand-scribbled line of copy: a wobbly stroke, the same each time for the same seed. */
function scribble(seed: number) {
  let r = seed * 9301 + 49297;
  const rnd = () => { r = (r * 9301 + 49297) % 233280; return r / 233280; };
  let d = 'M1 5';
  for (let x = 1; x < 99;) {
    const step = 3 + rnd() * 4, nx = Math.min(99, x + step);
    d += ` Q${(x + nx) / 2} ${rnd() < 0.5 ? 1 + rnd() * 2 : 7 + rnd() * 2} ${nx} ${4 + rnd() * 2}`;
    x = nx;
  }
  return d;
}

export function Paper({ edition, mode, answered, points, stories, headline, deck, art, controls, verdict, copy = true, tally, mug, dockNote }: {
  edition: Edition;
  mode: Mode;
  /** Questions answered so far (counts the one under a verdict). */
  answered: number;
  points: number;
  /** Every answer so far, in order (misses included). */
  stories: Story[];
  /** The current question. */
  headline: ReactNode;
  /** Under the question while it's open: what counts as an answer. */
  deck?: ReactNode;
  art?: ReactNode;
  /** The answer controls, floating at the bottom while the question is open. */
  controls: ReactNode;
  /** Set once the question is answered: the result, then a Next button once the stamp is down. */
  verdict: PaperVerdict | null;
  /** The pencil scribbles copy under a right answer (ruled lines wait for it). Off: no pencil, no lines. */
  copy?: boolean;
  /** How the sticky note marks answered questions. */
  tally?: Tally;
  /** What the coffee shows: the score unless given. */
  mug?: { value: number; label: string; aria: string };
  /** A line above the controls that stays through the answer and the Next button (Pulse's streak), so the dock keeps its height. */
  dockNote?: ReactNode;
}) {
  const scene = useContext(SceneContext)!;
  const turn = usePageTurn();
  const md = modeInfo(mode);
  const cap = capFor(edition, mode);
  const last = verdict ? stories[stories.length - 1] : undefined;
  const hit = !!last && last.pts > 0;
  const missed = !!last && !hit;
  const total = stories.reduce((s, x) => s + x.pts, 0);
  const perfect = total >= sectionMax(edition, mode) - EPS;
  const [readyAt, setReadyAt] = useState(-1); // `answered` once the stamp is down
  const ready = !verdict || readyAt === answered;
  const q = verdict ? answered : answered + 1;

  // ---- Fit the sheet to the desk.
  const vp = useViewport();
  /** How much of the screen's bottom the on-screen keyboard covers. */
  const keyboard = vp.full - vp.h > 80 ? Math.round(vp.full - vp.h + vp.lost) : 0;
  const stage = useRef<HTMLDivElement>(null);
  // The copy area grows to fill the desk (within limits); past that, the whole sheet scales down.
  // `sh`: the desk's height; `qb`: where the open question (headline and deck) ends on the sheet.
  const [fit, setFit] = useState({ w: 360, k: 1, h: 0, colh: 140, top: 6, sw: 380, sh: 0, qb: 0 });
  useLayoutEffect(() => {
    const st = stage.current!, sheet = scene.pageRef.current!;
    const measure = () => {
      const w = Math.min(st.clientWidth - 20, 420);
      const room = st.clientHeight - 14;
      const body = sheet.querySelector<HTMLElement>('.paper-body');
      const h = sheet.offsetHeight, other = h - (body?.offsetHeight ?? 0);
      const ask = sheet.querySelector<HTMLElement>('.paper-type');
      setFit((f) => {
        const colh = body ? Math.round(Math.max(110, Math.min(room - other - 9, 300))) : f.colh;
        const full = other + (body ? colh + 9 : 0);
        const k = Math.min(1, room / full);
        const top = Math.max(6, (st.clientHeight - full * k) / 2 - 4);
        const n = { w, k, h: full, colh, top, sw: st.clientWidth, sh: st.clientHeight, qb: ask ? offsetIn(ask, sheet).y + ask.offsetHeight : f.qb };
        return Object.keys(n).every((key) => Math.abs(n[key as keyof typeof n] - f[key as keyof typeof f]) < 0.5) && Math.abs(n.k - f.k) < 0.002 ? f : n;
      });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(st); ro.observe(sheet);
    measure();
    return () => ro.disconnect();
  }, [scene.pageRef]);

  // With the keyboard up the controls ride over the desk's lower part: the sheet zooms out just enough for the
  // question to sit clear above them (the whole sheet, if that takes less), and no smaller than half.
  const open = fit.sh - keyboard - KB_GAP;
  const zoom = keyboard && fit.h ? Math.min(1, Math.max(open / (fit.h * fit.k), (open - 6 - KB_CLEAR) / (fit.qb * fit.k || 1), 0.5)) : 1;
  const k = fit.k * zoom;
  const top = keyboard ? Math.max(6, (open - fit.h * k) / 2 - 4) : fit.top;
  /** Once a keyboard has come up, the sheet eases between its sizes (not before: the first fit shouldn't animate). */
  const eased = useRef(false);
  if (keyboard) eased.current = true;

  // The copy runs as far as the answer is worth: a 50 fills the whole sheet, a 5 is a line or two.
  const rows = Math.max(1, Math.floor((fit.colh - 14) / LINE_H));
  const lines = copy && hit ? Math.max(1, Math.round(rows * Math.min(1, last!.pts / maxPoints(mode)))) : 0;
  const lineD = lines ? Math.min(LINE, SCRIBBLE_MAX / lines) : LINE;
  const widths = Array.from({ length: lines }, (_, i) => lineWidth(i, lines, answered));
  // Without copy the stamp comes straight down; with it, once the pencil is done (or has snapped).
  const stampAt = !copy ? 0.1 : hit ? LEAD + lines * lineD + 0.1 : 1.15;

  // ---- The pencil. It rests by the page, writes the answer in, and snaps on a miss.
  const pen = useRef<HTMLDivElement>(null);
  const penAt = useRef<{ x: number; y: number } | null>(null);
  const [snap, setSnap] = useState<{ x: number; y: number } | null>(null);
  // Resting spot: off the page's right edge on wide screens; on phones pulled in so the whole pencil stays on screen.
  const rest = () => {
    const room = (fit.sw - (fit.sw - fit.w * fit.k) / 2) / fit.k; // the screen's right edge, in sheet pixels
    return { x: Math.min(fit.w - 18, room - 128), y: Math.max(90, fit.h * 0.58) };
  };
  const penTo = (frames: { x: number; y: number; o: number }[], ms: number) => {
    const el = pen.current;
    if (!el) return;
    const from = penAt.current ?? rest();
    const t = (p: { x: number; y: number }) => `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    el.getAnimations().forEach((a) => a.cancel());
    const end = frames[frames.length - 1];
    el.style.transform = t(end);
    penAt.current = end;
    if (reduced()) return;
    // Keyframe offsets must run 0→1 without going back.
    let o = 0;
    const keys = frames.map((f) => { o = Math.min(1, Math.max(o, Number.isFinite(f.o) ? f.o : o)); return { transform: t(f), offset: o }; });
    el.animate([{ transform: t(from), offset: 0 }, ...keys], { duration: ms, easing: 'linear' });
  };
  // Park it at rest whenever the sheet's size changes and it isn't busy.
  useLayoutEffect(() => {
    if (verdict && !ready) return;
    const r = rest();
    penAt.current = r;
    if (pen.current) pen.current.style.transform = `translate(${r.x}px, ${r.y}px)`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fit.w, fit.h]);
  useEffect(() => { if (!verdict) setSnap(null); }, [verdict]);

  // A right answer: the headline is set straight away; the pencil scribbles each line of copy, then goes back to rest.
  useLayoutEffect(() => {
    const sheet = scene.pageRef.current;
    if (!copy || !verdict || !sheet) return;
    const r = rest(), headEl = sheet.querySelector<HTMLElement>('.answer-head');
    if (hit) {
      const lines = [...sheet.querySelectorAll<HTMLElement>('.squig')];
      const end = stampAt + 0.25;
      const frames: { x: number; y: number; o: number }[] = [];
      let t = LEAD;
      lines.forEach((l, i) => {
        const { x, y } = offsetIn(l, sheet);
        frames.push({ x: x + 2, y: y + 5, o: t / end });
        t += lineD;
        frames.push({ x: x + l.offsetWidth * (widths[i] ?? 1) - 3, y: y + 6, o: t / end });
      });
      frames.push({ ...r, o: 1 });
      pen.current?.classList.add('writing');
      penTo(frames, end * 1000);
      const t1 = setTimeout(() => pen.current?.classList.remove('writing'), stampAt * 1000);
      return () => clearTimeout(t1);
    }
    // A miss: down to the end of the headline, a press, snap, and back.
    let p = { x: 40, y: 120 };
    if (headEl) { const o = offsetIn(headEl, sheet); p = { x: o.x + Math.min(headEl.offsetWidth - 10, 160), y: o.y + headEl.offsetHeight * 0.6 }; }
    penTo([{ ...p, o: 0.3 }, { x: p.x - 2, y: p.y + 4, o: 0.4 }, { x: p.x - 2, y: p.y + 4, o: 0.62 }, { ...r, o: 1 }], 1700);
    const t2 = setTimeout(() => setSnap(p), 700);
    return () => clearTimeout(t2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answered, verdict != null]);

  // Next comes up once the stamp is down.
  useEffect(() => {
    if (!verdict) return;
    const t = setTimeout(() => setReadyAt(answered), reduced() ? 150 : (stampAt + STAMP + 0.25) * 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answered, verdict != null]);

  // Next turns to a fresh page for the next question (the last one files the section instead).
  const onNext = verdict && (verdict.last ? verdict.onNext : () => turn(verdict.onNext));
  const timing = { ['--copy-at' as string]: `${LEAD}s`, ['--line-d' as string]: `${lineD}s`, ['--stamp-at' as string]: `${stampAt}s`, ['--stamp-d' as string]: `${STAMP}s` };

  return (
    <div className={`scene scene-${scene.phase}`} style={{ top: vp.top, height: vp.full }}>
      <div className="desk-ring" aria-hidden />

      {/* HUD: leave, a sticky note of questions, and the score (or streak) in a cup of joe */}
      <div className="hud-row relative z-10 mx-auto flex w-full max-w-[440px] items-center gap-2 px-3 pt-[max(10px,env(safe-area-inset-top))] pb-1">
        <button onClick={scene.onLeave} aria-label="Leave and file this section" className="hud grid size-11 shrink-0 cursor-pointer place-items-center text-xl leading-none">×</button>
        <div className="flex min-w-0 flex-1 justify-center">
          <StickyNote q={Math.min(q, cap)} cap={cap} scores={stories.map((s) => s.pts)} tally={tally} />
        </div>
        <Mug {...(mug ?? { value: points, label: 'pts', aria: `Score: ${points} points` })} />
      </div>

      {/* The desk, with the paper laid on it */}
      <div ref={stage} className="relative min-h-0 flex-1">
        <div className={`desk-fit ${eased.current ? 'is-eased' : ''}`} style={{ width: fit.w, top, transform: `translateX(-50%) scale(${k})` }}>
          <div className="paper-rest">
            <section ref={scene.pageRef} className="page desk-sheet bg-paper grain" style={timing}>
              <div className="sheet-ink">
                {/* Running head */}
                <div className="flex items-baseline justify-between gap-3 border-b-[3px] border-double border-ink pb-1.5 font-sans text-[11px] font-semibold tracking-wider uppercase">
                  <span className="truncate"><span className="font-display text-[17px] font-black tracking-normal normal-case">Daily Scoop<span className="text-press">.</span></span> <span className="text-press">{md.icon} {md.nm}</span></span>
                  <span className="shrink-0 tabular-nums">No. {Math.min(q, cap)}</span>
                </div>

                <div className="relative">{/* the headline, the art and the copy: what a stamp without copy lands over */}
                  {last && copy ? (
                    // Answered: the answer is the headline. (Without copy the question stays: the stamp and the art say how it went.)
                    <div key={`a${answered}`} className="mt-2 mb-2.5">
                      <div className="truncate font-sans text-[10px] font-semibold tracking-wider text-mute uppercase">{headline}</div>
                      <h2 className={`answer-head m-0 mt-0.5 font-serif text-[clamp(24px,6.4vw,32px)]/[1.06] font-extrabold ${missed ? 'is-miss' : ''}`}>
                        <span>{last.label}</span>
                      </h2>
                    </div>
                  ) : (
                    <div key={`${q}:${scene.phase === 'enter'}`} className="paper-type mt-2.5 mb-2.5">
                      <h2 className="m-0 font-serif text-[clamp(24px,6.4vw,34px)]/[1.06] font-extrabold">{headline}</h2>
                      {deck && <p className="m-0 mt-1.5 font-serif text-[15px]/[1.3] text-mute italic">{deck}</p>}
                    </div>
                  )}

                  {art}

                  {/* The copy: faint ruled lines waiting, scribbled under a right answer, with the stamp on top. */}
                  {copy && (
                    <div className="paper-body" style={{ ['--colh' as string]: `${fit.colh}px` }}>
                      {hit && (
                        <div key={`s${answered}`} className="pt-1.5" aria-hidden>
                          {last.kicker && <div className="squig-kicker font-sans text-[9px] font-semibold tracking-wider text-press uppercase">{last.kicker}</div>}
                          {widths.map((w, i) => (
                            <div key={i} className="squig" style={{ ['--i' as string]: i }}>
                              <svg viewBox="0 0 100 10" preserveAspectRatio="none" style={{ width: `${w * 100}%` }}>
                                <path d={scribble(answered * 7 + i)} pathLength={1} />
                              </svg>
                            </div>
                          ))}
                        </div>
                      )}
                      {last && <ScoreStamp key={`t${answered}`} story={last} />}
                    </div>
                  )}
                  {/* No copy: the stamp lands over the whole page under the running head. */}
                  {!copy && last && <ScoreStamp key={`t${answered}`} story={last} />}
                </div>
              </div>
            </section>
            <div ref={scene.hostRef} className="contents" />
            {copy && snap && <i className="lead-mark" style={{ left: snap.x - 3, top: snap.y - 1 }} aria-hidden />}
            {copy && (
              <div className="pencil-slot" aria-hidden>
                <div ref={pen} className={`pencil ${snap ? 'snapped' : ''}`}><Pencil /></div>
              </div>
            )}
          </div>
        </div>
      </div>

      {verdict && ready && verdict.last && perfect && <PerfectScore section={md.nm} />}

      {/* Answer controls. With the keyboard up they ride above it, and the paper zooms out to keep the question clear of them. */}
      <div className={`dock relative z-10 mx-auto w-full max-w-[440px] px-2 pb-[max(8px,env(safe-area-inset-bottom))] ${keyboard ? 'dock-raised' : ''}`}
        style={keyboard ? { transform: `translateY(${-keyboard}px)` } : undefined}>
        <div className="dock-float px-1 pt-2 pb-2">
          {dockNote != null && <p className="m-0 mb-2 min-h-[19px] font-sans text-[14px]/[1.35] font-semibold" aria-live="polite">{dockNote}</p>}
          {verdict ? (
            <div className="grid gap-2.5" aria-live="polite">
              {/* no blurb about what was popular here: the score is stamped on the page, and the rankings wait for the review */}
              {ready
                ? <Button tone="primary" autoFocus onClick={onNext!}>{verdict.last ? 'File section →' : 'Next question →'}</Button>
                : copy ? <DockText muted center>{verdict.pts ? 'Writing…' : 'Sharpening…'}</DockText> : <div className="min-h-[42px]" />}
            </div>
          ) : scene.phase === 'enter' ? (
            <DockText muted center>Fresh paper on the desk…</DockText>
          ) : controls}
        </div>
      </div>
    </div>
  );
}

/**
 * The score, slammed down in red ink: its tier icon and points (a miss: ❌ 0, in black), and a line under them.
 * `mini`: a small one that sits in the flow, already down (the examples).
 */
export function ScoreStamp({ story, mini }: { story: Story; mini?: boolean }) {
  const hit = story.pts > 0;
  const label = story.stamp ?? (story.pts >= SCOOP.min ? 'The Scoop' : undefined);
  return (
    <div className={`score-stamp ${mini ? 'is-mini' : ''} ${hit ? '' : 'is-miss'} ${label ? 'has-label' : ''}`} role="img" aria-label={`${hit ? `${story.pts} points` : 'No points'}${label ? `, ${label}` : ''}`}>
      <span className="score-stamp-icon">{hit ? tierFor(story.pts).icon : '❌'}</span>
      <span>{hit ? `+${story.pts}` : '0'}</span>
      {label && <span className="score-stamp-label">{label}</span>}
    </div>
  );
}

/** A perfect score (every question at its top value): confetti of newsprint and a big stamp. */
function PerfectScore({ section }: { section: string }) {
  const bits = Array.from({ length: 46 }, (_, i) => {
    const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
    return { left: r(1) * 100, delay: r(2) * 1.4, dur: 2.4 + r(3) * 1.8, rot: r(4) * 720 - 360, w: 6 + r(5) * 8, c: ['#c8141c', '#1c1a16', '#f4f0e6', '#f3b72f'][i % 4] };
  });
  return (
    <div className="perfect" role="status" aria-live="assertive">
      {bits.map((b, i) => (
        <i key={i} className="perfect-bit" style={{ left: `${b.left}%`, width: b.w, height: b.w * 1.4, background: b.c, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, ['--rot' as string]: `${b.rot}deg` }} />
      ))}
      <div className="perfect-card">
        <div className="perfect-stamp">Perfect score</div>
        <p className="m-0 mt-3 font-display text-[26px] leading-tight font-black">Stop the presses!</p>
        <p className="m-0 mt-1 font-serif text-[16px] text-mute italic">Every answer in {section} at full marks. Congrats, editor.</p>
      </div>
    </div>
  );
}

/** A yellow pencil, drawn pointing left with its point at (0, 7); the pose tilts it up to the right. */
function Pencil() {
  return (
    <div className="pencil-pose">
      <svg width="150" height="14" viewBox="0 0 150 14">
        <path d="M8 3.6 L26 0 L26 14 L8 10.4 Z" fill="#e7c393" />
        <path d="M8 3.6 L26 0 L26 4.7 Z" fill="#d9ad74" />
        <rect x="26" y="0" width="98" height="14" fill="#f3b72f" />
        <rect x="26" y="0" width="98" height="4.7" fill="#f8cc55" />
        <rect x="26" y="9.3" width="98" height="4.7" fill="#dd9e1c" />
        <rect x="124" y="0" width="10" height="14" fill="#b8b8b2" />
        <rect x="126.5" y="0" width="1.4" height="14" fill="#8d8d87" />
        <rect x="130.5" y="0" width="1.4" height="14" fill="#8d8d87" />
        <rect x="134" y="0" width="16" height="14" rx="3" fill="#e88a86" />
        <g className="pencil-tip"><path d="M0 7 L8.4 3.5 L8.4 10.5 Z" fill="#2a2724" /></g>
      </svg>
      <i className="snap-burst" />
    </div>
  );
}
