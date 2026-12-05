// End-of-run overview in the language of media ratings:
//   - a ticker strip (points, streak, ▲/▼ against today's average, rank), like a ratings or market quote;
//   - a trend chart: points per question drawn left to right like an episode-ratings graph, each answer
//     a tier-shaded marker, a dashed trend line through the run, and today's average as a dotted reference.
//     For the whole edition the three sections sit side by side as shaded "seasons".
import { useEffect, useMemo, useRef, useState } from 'react';
import { MODE_IDS, type Distribution, type Mode, type RunEntry, type RunOption } from '../../shared/types';
import { HINT_COST, PERFECT_BONUS, PERFECT_SECTION, TIERS, deskLadder, hasStreak, maxPoints, partOf, rankFor, rankRange, tierFor, tierRule, tiersFor, typoOf, type Tier } from '../../shared/game';
import { fmt, norm, plural } from '../../shared/format';
import { useSize } from './useSize';

const FONT = 'Libre Franklin,system-ui,sans-serif';
export const TIER_COLOR: Record<Tier['name'], string> = {
  'The Scoop': '#c8141c', Breaking: '#c8141c', Exclusive: '#1c1a16', Headline: '#4d473b', Bulletin: '#857d6c', Brief: '#aaa290',
};

/* ---------------------------------------------------------------- ticker strip */

export interface Cell { label: string; value: React.ReactNode; tone?: 'up' | 'down' | 'accent' }

export function StatStrip({ cells, compact }: { cells: Cell[]; compact?: boolean }) {
  if (compact) return (
    <div className="grid grid-cols-4 border-t border-ink border-b border-b-line">
      {cells.map((c, i) => (
        <div key={c.label} className={`min-w-0 py-1 ${i ? 'border-l border-line pl-2' : ''}`}>
          <div className="truncate font-sans text-[8.5px] font-semibold tracking-[.1em] text-mute uppercase">{c.label}</div>
          <div className={`truncate font-display text-[16px] leading-tight font-black tabular-nums md:text-[18px] ${c.tone === 'up' ? 'text-ok' : c.tone === 'down' || c.tone === 'accent' ? 'text-press' : ''}`}>{c.value}</div>
        </div>
      ))}
    </div>
  );
  return (
    <div className="grid grid-cols-2 border-t-2 border-b border-ink md:grid-cols-4">
      {cells.map((c, i) => (
        <div key={c.label} className={`py-2 pr-2 ${i % 2 ? 'border-l border-line pl-3' : 'md:pl-0'} ${i >= 2 ? 'border-t border-line md:border-t-0' : ''} ${i === 2 ? 'md:border-l md:pl-3' : ''}`}>
          <div className="font-sans text-[10px] font-semibold tracking-[.12em] text-mute uppercase">{c.label}</div>
          <div className={`font-display text-[26px] leading-tight font-black tabular-nums ${c.tone === 'up' ? 'text-ok' : c.tone === 'down' || c.tone === 'accent' ? 'text-press' : ''}`}>{c.value}</div>
        </div>
      ))}
    </div>
  );
}

/** "▲ 32" / "▼ 12" against today's average total for the same board. */
export function vsAverage(dist: Distribution | undefined, you: number): Cell {
  if (!dist || dist.players < 2) return { label: "vs today's avg", value: '—' };
  const d = Math.round(you - dist.points / dist.players);
  return { label: "vs today's avg", value: `${d >= 0 ? '▲' : '▼'} ${fmt(Math.abs(d))}`, tone: d >= 0 ? 'up' : 'down' };
}

/** Rank as "Top 18%" among today's players on the same board. */
export function rankCell(dist: Distribution | undefined, binSize: number, you: number): Cell {
  if (!dist || dist.players < 2) return { label: 'Rank', value: '—' };
  const mine = Math.floor(you / binSize);
  let above = 0;
  dist.bins.forEach((n, b) => { if (b > mine) above += n; });
  const same = Math.max(0, (dist.bins[mine] ?? 0) - 1);
  const top = Math.max(1, Math.round((100 * (above + same / 2 + 1)) / dist.players));
  return { label: `Rank of ${fmt(dist.players)}`, value: `Top ${top}%`, tone: top <= 25 ? 'accent' : undefined };
}

/* ---------------------------------------------------------------- trend chart */

export interface Segment { key: string; label?: string; cap: number; entries: RunEntry[] | null }

/** Least-squares line through (x, y) points; null with fewer than two. */
function fit(pts: { x: number; y: number }[]) {
  if (pts.length < 2) return null;
  const n = pts.length, mx = pts.reduce((s, p) => s + p.x, 0) / n, my = pts.reduce((s, p) => s + p.y, 0) / n;
  const den = pts.reduce((s, p) => s + (p.x - mx) ** 2, 0) || 1;
  const k = pts.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / den;
  return (x: number) => my + k * (x - mx);
}

export function TrendChart({ segments, avg, className = 'h-[200px] md:h-[240px]' }: {
  segments: Segment[]; avg?: number | null; className?: string;
}) {
  const [ref, { W, H }] = useSize<HTMLDivElement>();
  const slots = segments.reduce((s, g) => s + g.cap, 0);
  const multi = segments.length > 1;
  const pad = { l: 10, r: 28, t: multi ? 34 : 20, b: 22 };
  const iw = Math.max(0, W - pad.l - pad.r), ih = Math.max(0, H - pad.t - pad.b);
  const sw = iw / slots, base = pad.t + ih;
  // Scale to the best answer any section shown can give, with a line for each tier they can award.
  const shown = segments.map((g) => g.key).filter((k): k is Mode => (MODE_IDS as readonly string[]).includes(k));
  const modes = shown.length ? shown : MODE_IDS;
  const top = Math.max(...modes.map(maxPoints));
  const tiers = TIERS.filter((t) => modes.some((m) => tiersFor(m).includes(t)));
  const y = (pts: number) => base - (pts / top) * ih;
  const xs = (slot: number) => pad.l + sw * (slot + 0.5);

  let offset = 0;
  const segs = segments.map((seg) => {
    const start = offset;
    offset += seg.cap;
    const pts = (seg.entries ?? []).map((e, j) => ({ x: xs(start + j), y: e.ok ? e.pts : 0, e }));
    return { seg, start, pts, trend: fit(pts.map((p) => ({ x: p.x, y: p.y }))) };
  });

  return (
    <div ref={ref} className={`relative ${className}`}>
      {W > 0 && (
        <svg className="absolute inset-0 size-full text-ink" role="img" aria-label="Points per question">
          <defs>
            <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#c8141c" stopOpacity=".16" />
              <stop offset="1" stopColor="#c8141c" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* sections as alternating "seasons" */}
          {multi && segs.map(({ seg, start }, g) => (
            <g key={`band-${seg.key}`}>
              {g % 2 === 1 && <rect x={pad.l + sw * start} y={pad.t - 18} width={sw * seg.cap} height={ih + 18} fill="currentColor" opacity=".04" />}
              {seg.label && (
                <text x={pad.l + sw * start + 4} y={pad.t - 14} fontSize="10" fontWeight="600" fontFamily={FONT} fill="#c8141c" letterSpacing=".06em">
                  {sw * seg.cap < 110 ? seg.label.slice(0, 1) : seg.label}
                </text>
              )}
            </g>
          ))}

          {/* tier gridlines, labelled on the right like a ratings scale */}
          {tiers.map((t) => (
            <g key={t.name}>
              <line x1={pad.l} x2={pad.l + iw} y1={y(t.min)} y2={y(t.min)} stroke="#cdc6b6" strokeDasharray="1 3" />
              <text x={pad.l + iw + 6} y={y(t.min) + 4} fontSize="10">{t.icon}</text>
            </g>
          ))}
          <line x1={pad.l} x2={pad.l + iw} y1={base} y2={base} stroke="currentColor" opacity=".55" />

          {/* today's average per right answer */}
          {avg != null && (
            <g>
              <line x1={pad.l} x2={pad.l + iw} y1={y(avg)} y2={y(avg)} stroke="currentColor" strokeDasharray="4 4" opacity=".45" />
              <text x={pad.l + 2} y={y(avg) - 4} fontSize="10" fontFamily={FONT} fill="currentColor" opacity=".6" stroke="#f4f0e6" strokeWidth="3" paintOrder="stroke">avg {Math.round(avg)}</text>
            </g>
          )}

          {segs.map(({ seg, start, pts, trend }) => {
            const line = pts.map((p) => `${p.x.toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
            const first = pts[0], last = pts.at(-1);
            return (
              <g key={seg.key}>
                {/* questions not reached */}
                {Array.from({ length: Math.max(0, seg.cap - pts.length) }, (_, k) => (
                  <line key={k} x1={xs(start + pts.length + k)} x2={xs(start + pts.length + k)} y1={base} y2={base + 4} stroke="#cdc6b6" />
                ))}
                {first && last && (
                  <>
                    <polygon points={`${first.x},${base} ${line} ${last.x},${base}`} fill="url(#trend-fill)" />
                    <polyline points={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                  </>
                )}
                {trend && first && last && pts.length > 2 && (() => {
                  const clamp = (v: number) => Math.max(0, Math.min(top, v));
                  const y1 = clamp(trend(first.x)), y2 = clamp(trend(last.x));
                  const arrow = y2 - y1 > 2 ? '↗' : y1 - y2 > 2 ? '↘' : '→';
                  return (
                    <g>
                      <line x1={first.x} y1={y(y1)} x2={last.x} y2={y(y2)} stroke="#c8141c" strokeWidth="1.5" strokeDasharray="6 4" opacity=".75" />
                      {last.x + 26 < pad.l + iw && <text x={last.x + 14} y={y(y2) - 4} fontSize="12" fontWeight="700" fontFamily={FONT} fill="#c8141c">{arrow}</text>}
                    </g>
                  );
                })()}
                {pts.map((p, j) => {
                  const t = tierFor(p.y);
                  const cy = p.e.ok ? y(p.y) : base;
                  // Icons shrink to fit narrow slots (15 questions on a phone).
                  const fs = Math.round(Math.max(10, Math.min(15, sw - 8)));
                  const label = p.e.ok ? `Question ${j + 1}: ${t.icon} ${p.y} points${p.e.why ? `, ${p.e.why}` : ''}` : `Question ${j + 1}: missed`;
                  return (
                    <g key={j} aria-label={label}>
                      <title>{label}</title>
                      {p.e.ok ? (
                        <text x={p.x} y={cy + 0.5} textAnchor="middle" dominantBaseline="central" fontSize={fs}>{t.icon}</text>
                      ) : (
                        <text x={p.x} y={cy + 0.5} textAnchor="middle" dominantBaseline="central" fontSize={fs - 2} fontWeight="700" fontFamily={FONT} fill="#c8141c">✕</text>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* question numbers: all when there's room, else each section's first (and last, single section) */}
          {segs.flatMap(({ seg, start }) => Array.from({ length: seg.cap }, (_, j) =>
            sw >= 16 || j === 0 || (!multi && j === seg.cap - 1) ? (
              <text key={`${seg.key}-${j}`} x={xs(start + j)} y={H - 5} textAnchor="middle" fontSize="10" fontFamily={FONT} fill="currentColor" opacity=".45">{j + 1}</text>
            ) : null))}
        </svg>
      )}
    </div>
  );
}

/** The scoring rubric as a small key: icon, points, and what earns it. */
/** One row of a key: an icon, a number, what it means; `on` marks yours. */
interface KeyRow { icon: React.ReactNode; value: React.ReactNode; text: React.ReactNode; on?: boolean }

/**
 * A small titled key (Levels, Scoring): icon, number, meaning, one per line. `wide` makes room for ranges
 * ("140–219"); `big` is the readable size for a section's intro (the review's keys are small print).
 */
/** Whether a key folds up under its title, and how it starts. */
export type Fold = 'open' | 'closed';

export function KeyTable({ title, rows, wide, big, fold, className = '' }: { title: string; rows: KeyRow[]; wide?: boolean; big?: boolean; fold?: Fold; className?: string }) {
  // `big`: the intro's legend. Otherwise the review's keys: a size smaller, still roomy (ranges like 220–299 fit their column).
  const cols = big ? (wide ? 'grid-cols-[20px_64px_minmax(0,1fr)]' : 'grid-cols-[20px_32px_minmax(0,1fr)]') : wide ? 'grid-cols-[18px_62px_minmax(0,1fr)]' : 'grid-cols-[18px_40px_minmax(0,1fr)]';
  const heading = <h3 className={`m-0 font-sans font-semibold tracking-[.12em] text-mute uppercase ${big ? 'text-[10px]' : 'text-[9.5px]'}`}>{title}</h3>;
  const list = (
    <ul className="m-0 list-none p-0">
      {rows.map((r, i) => (
        <li key={i} className={`grid items-baseline gap-x-4 border-b border-line last:border-b-0 ${big ? 'py-1' : 'py-[3px]'} ${cols} ${r.on ? 'font-semibold text-press' : ''}`}>
          <span>{r.icon}</span><b className="tabular-nums">{r.value}</b><span>{r.text}{r.on && ' · you'}</span>
        </li>
      ))}
    </ul>
  );
  const font = `font-sans text-ink ${big ? 'text-[14px]' : 'text-[13px]'} ${className}`;
  if (!fold) return <div className={font}><div className="mb-0.5">{heading}</div>{list}</div>;
  // A folding key: the title row opens and closes it (the chevron turns when it's open).
  return (
    <details open={fold === 'open'} className={`group ${font}`}>
      <summary className="flex cursor-pointer list-none items-center gap-1.5 py-1 [&::-webkit-details-marker]:hidden">
        {heading}
        <span aria-hidden className="text-[10px] leading-none text-mute transition-transform group-open:rotate-180">▾</span>
      </summary>
      {list}
    </details>
  );
}

/** The section's desk titles and the points each takes (`best`: that day's perfect score, the top title), yours marked. */
export function LevelKey({ mode, points, best, fold, className = '' }: { mode: Mode; points: number; best: number; fold?: Fold; className?: string }) {
  const ladder = deskLadder(mode, best), mine = rankFor(points, ladder);
  return (
    <KeyTable title="Levels" wide fold={fold} className={className}
      rows={ladder.slice().reverse().map((r) => ({ icon: r.icon, value: rankRange(r, ladder), text: r === ladder[0] ? `${r.name}: a perfect score` : r.name, on: r === mine }))} />
  );
}

/** What each answer is worth in a section. `brief`: just the values, big (a section's intro); else small, with misses and bonuses (the review). */
export function ScoringKey({ mode, brief, fold, className = '' }: { mode: Mode; brief?: boolean; fold?: Fold; className?: string }) {
  const tiers = tiersFor(mode).map((t) => { const r = tierRule(mode, t); return { icon: t.icon, value: t.min, text: r[0].toUpperCase() + r.slice(1) }; });
  return (
    <KeyTable title="Scoring" big={brief} fold={fold} className={className} rows={brief ? tiers : [
      ...tiers,
      { icon: '❌', value: 0, text: hasStreak(mode) ? 'Miss (resets your streak)' : 'Miss' },
      ...(mode === 'spike' ? [{ icon: '💡', value: `−${HINT_COST}`, text: 'Each hint (never below 0)' }] : []),
      { icon: '⭐', value: `+${PERFECT_SECTION}`, text: 'Perfect section' },
      { icon: '🗞️', value: `+${PERFECT_BONUS}`, text: 'Every question right today' },
    ]} />
  );
}

/** An answer in a question card's list; `keys` (its normalized names) make it searchable; `mark` labels it (Spike: "answer"). */
export type SearchOption = RunOption & { keys?: string[]; mark?: string };

/** One answer in a question card's list: its tier, name ("you" on yours), and rank and points. */
function OptionRow({ o, style }: { o: SearchOption; style?: React.CSSProperties }) {
  return (
    <li style={style} className={`flex items-center gap-1.5 py-px font-sans text-[10px] ${o.picked ? 'font-semibold' : ''}`}>
      <span className={`w-4 shrink-0 text-center ${o.right ? 'text-ok' : 'text-mute'}`}>{o.pts != null ? tierFor(o.pts).icon : o.right ? '✓' : '·'}</span>
      <span className={`min-w-0 truncate ${o.picked && !o.right ? 'text-press line-through' : ''}`}>{o.n}</span>
      {o.mark && <span className="shrink-0 text-[8.5px] font-semibold tracking-wider text-ink uppercase">{o.mark}</span>}
      {o.picked && <span className="shrink-0 text-[8.5px] tracking-wider text-press uppercase">you</span>}
      <span className="ml-auto shrink-0 text-right text-mute tabular-nums">{[o.note, o.pts != null ? `${o.pts}` : null].filter(Boolean).join(' · ')}</span>
    </li>
  );
}

/** Rows in AnswerSearch: their height, and the list's (about 11 rows). */
const ROW_H = 18, LIST_H = 198;
/**
 * Every answer a question could have had (thousands in a What's Hot category), with a search box to find where any
 * answer ranks and what it's worth (yours is marked where it ranks). Only the rows in view are drawn, so the whole
 * list scrolls. `focus`: a row to open the list on, in the middle (Spike: the real story, between its neighbours).
 */
function AnswerSearch({ opts, total, loading, focus }: { opts: SearchOption[]; total: number; loading: boolean; focus?: string }) {
  const [query, setQuery] = useState('');
  const [top, setTop] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const i = focus ? opts.findIndex((o) => o.n === focus) : -1;
    if (i > 0 && box.current) box.current.scrollTop = Math.max(0, i * ROW_H - (LIST_H - ROW_H) / 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);
  const shown = useMemo(() => {
    const q = norm(query);
    if (!q) return opts;
    const keyed = opts.map((o) => ({ o, keys: o.keys ?? [norm(o.n)] }));
    const hits = keyed.filter((x) => x.keys.some((k) => k.includes(q))).map((x) => x.o);
    if (hits.length) return hits;
    // Nothing has it: the answer it's a typo of, if any.
    const near = typoOf(keyed, query) ?? partOf(keyed, query);
    return near ? [near.it.o] : [];
  }, [opts, query]);
  const first = Math.max(0, Math.floor(top / ROW_H) - 5), last = Math.min(shown.length, first + Math.ceil(LIST_H / ROW_H) + 10);

  return (
    <div className="border-t border-line px-2.5 pt-1.5 pb-1">
      <input
        type="search" value={query} aria-label="Search the answers"
        onChange={(e) => { setQuery(e.target.value); setTop(0); box.current?.scrollTo(0, 0); }}
        placeholder={`Search all ${fmt(total)} answers`}
        className="h-6 w-full rounded-[2px] border border-ink bg-paper px-1.5 font-sans text-[12px] outline-none placeholder:text-mute focus:border-press"
      />
      <div className="mt-1 flex justify-between font-sans text-[9.5px] tracking-wider text-mute uppercase">
        <span>{loading ? 'Loading every answer…' : query ? `${fmt(shown.length)} of ${fmt(opts.length)}` : `${fmt(opts.length)} answers`}</span>
        <span>Rank · points</span>
      </div>
      {shown.length ? (
        <div ref={box} onScroll={(e) => setTop(e.currentTarget.scrollTop)} className="relative overflow-y-auto" style={{ height: Math.min(LIST_H, shown.length * ROW_H) }}>
          <ul className="relative m-0 list-none p-0" style={{ height: shown.length * ROW_H }}>
            {shown.slice(first, last).map((o, i) => (
              <OptionRow key={`${first + i}:${o.n}`} o={o} style={{ position: 'absolute', left: 0, right: 0, top: (first + i) * ROW_H, height: ROW_H }} />
            ))}
          </ul>
        </div>
      ) : (
        <p className="m-0 py-1.5 font-sans text-[11px] text-mute">Nothing like “{query}” on this list.</p>
      )}
    </div>
  );
}

/** What hints cost, for the review: "−4", or "free" when taken at 0 points. */
export const hintCostText = (cost: number) => (cost ? `−${cost}` : 'free');

/** One question as a collapsible card: what was asked and what you said; open it for every possible answer. */
export function QuestionCard({ entry, n, opts, open, onToggle, search }: {
  entry: RunEntry; n: number; opts: SearchOption[] | undefined; open: boolean; onToggle: (open: boolean) => void;
  /** A long list (What's Hot, Spike): searchable, with `total` answers in all (`loading` while the rest arrive). */
  search?: { total: number; loading: boolean; focus?: string };
}) {
  const t = tierFor(entry.pts);
  const head = (
    <>
      <span className="min-w-0 flex-1">
        <span className={`block truncate font-serif text-[14px]/[1.2] font-bold ${entry.ok ? '' : 'text-press'}`}>
          {entry.ok ? <>{t.icon} {entry.a}</> : <>✕ {entry.a}</>}
        </span>
        <span className="mt-0.5 block font-sans text-[11.5px]/[1.3] text-mute">
          <b className="font-semibold">Q{n}</b> · {entry.q}{entry.ok && <> · <b className="text-ink">{entry.pts} pts</b></>}
          {!!entry.hints && <> · 💡 {plural(entry.hints, 'hint')} ({hintCostText(entry.hintCost ?? entry.hints * HINT_COST)})</>}
        </span>
      </span>
      <span aria-hidden className="shrink-0 font-sans text-xs leading-5 text-mute transition-transform group-open:rotate-180">▾</span>
    </>
  );
  const body = (
    <>
      {search && opts ? <AnswerSearch opts={opts} {...search} /> : opts?.length ? (
        <ul className="m-0 max-h-44 list-none overflow-y-auto border-t border-line px-2.5 py-1.5">
          {opts.map((o) => <OptionRow key={o.n} o={o} />)}
        </ul>
      ) : null}
      {/* A miss already shows in red; "Not on the list" would only repeat it. */}
      {entry.note && entry.note !== 'Not on the list' && <p className="m-0 border-t border-line px-2.5 py-1 font-sans text-[11px] text-mute">{entry.note}</p>}
    </>
  );
  return (
    <details open={open} onToggle={(e) => onToggle((e.currentTarget as HTMLDetailsElement).open)} className="group border border-line bg-field/60 open:border-ink">
      <summary className="flex cursor-pointer list-none gap-2 px-2.5 py-2 [&::-webkit-details-marker]:hidden">{head}</summary>
      {/* drawn only while open: a closed card has no size, so its list couldn't open on its focus row */}
      {open && body}
    </details>
  );
}

/** Smooth path through points (Catmull-Rom as cubic Béziers), for the distribution curve. */
function smooth(p: { x: number; y: number }[]) {
  if (!p.length) return '';
  let d = `M${p[0].x},${p[0].y}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] ?? p[i], b = p[i], c = p[i + 1], e = p[i + 2] ?? c;
    d += ` C${b.x + (c.x - a.x) / 6},${b.y + (c.y - a.y) / 6} ${c.x - (e.x - b.x) / 6},${c.y - (e.y - b.y) / 6} ${c.x},${c.y}`;
  }
  return d;
}

/** Where today's players landed, as a curve over the score range, with you marked on it and your rank as "Top N%". */
export function RankChart({ dist, binSize, points, className = '' }: { dist: Distribution | undefined; binSize: number; points: number; className?: string }) {
  const [ref, { W, H }] = useSize<HTMLDivElement>();
  const cell = rankCell(dist, binSize, points);
  const ok = !!dist && dist.players >= 2;
  const bins = ok ? Array.from({ length: Math.max(dist.bins.length, Math.floor(points / binSize) + 1) }, (_, i) => dist.bins[i] ?? 0) : [];
  const top = bins.length * binSize, max = Math.max(1, ...bins);
  const pad = { t: 14, b: 1 }, ih = Math.max(0, H - pad.t - pad.b);
  const x = (pts: number) => (pts / Math.max(1, top)) * W;
  const y = (n: number) => pad.t + ih - (n / max) * ih;
  // One point per score band, at its middle, pinned to zero at both ends.
  const pts = [{ x: 0, y: y(0) }, ...bins.map((n, i) => ({ x: x((i + 0.5) * binSize), y: y(n) })), { x: W, y: y(0) }];
  const line = smooth(pts);
  // Your spot on the curve: interpolate between the band middles around your score.
  const fx = x(Math.min(points, top));
  const k = pts.findIndex((p) => p.x >= fx);
  const p0 = pts[Math.max(0, k - 1)], p1 = pts[Math.max(0, k)];
  const fy = p1.x === p0.x ? p1.y : p0.y + ((fx - p0.x) / (p1.x - p0.x)) * (p1.y - p0.y);
  return (
    <div className={`flex min-h-0 flex-col ${className}`}>
      <div className="flex items-baseline justify-between gap-2 font-sans text-[10px] text-mute">
        <span className="font-semibold tracking-[.1em] uppercase">{ok ? `Rank of ${fmt(dist.players)} players` : 'Rank'}</span>
        <b className={`font-display text-[14px] leading-none font-black ${cell.tone === 'accent' ? 'text-press' : 'text-ink'}`}>{cell.value}</b>
      </div>
      {ok ? (
        <>
          <div className="flex gap-3 font-sans text-[10px] leading-snug text-ink">
            <span><span aria-hidden className="mr-1 inline-block h-[2px] w-3.5 bg-ink align-middle" />Today's players by score</span>
            <span><span aria-hidden className="mr-1 inline-block size-2 rounded-full bg-press align-middle" />You</span>
          </div>
          <div ref={ref} className="relative min-h-0 flex-1 border-b border-ink">
            {W > 0 && H > 0 && (
              <svg className="absolute inset-0 size-full text-ink" role="img" aria-label={`You're in the ${cell.value} of ${dist.players} players`}>
                <defs>
                  <linearGradient id="rank-fill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0" stopColor="currentColor" stopOpacity=".16" />
                    <stop offset="1" stopColor="currentColor" stopOpacity=".02" />
                  </linearGradient>
                </defs>
                <path d={`${line} L${W},${pad.t + ih} L0,${pad.t + ih} Z`} fill="url(#rank-fill)" />
                <path d={line} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
                <line x1={fx} x2={fx} y1={fy} y2={pad.t + ih} stroke="#c8141c" strokeWidth="1.5" strokeDasharray="3 3" />
                <circle cx={fx} cy={fy} r="4.5" fill="#c8141c" stroke="#f4f0e6" strokeWidth="2" />
                <text x={Math.min(Math.max(fx, 14), W - 14)} y={Math.max(10, fy - 8)} textAnchor="middle" fontSize="10" fontWeight="700" fontFamily={FONT} fill="#c8141c">You</text>
              </svg>
            )}
          </div>
          <div className="flex justify-between font-sans text-[9.5px] text-mute tabular-nums"><span>0 pts</span><span>{top} pts</span></div>
        </>
      ) : (
        <p className="m-0 flex flex-1 items-center justify-center font-sans text-xs text-mute italic">Ranks show once a few more editors have filed.</p>
      )}
    </div>
  );
}
