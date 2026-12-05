// A filed section: your score in red and the Chart / Questions tabs, pinned; under them, scrolling, either your rank
// among today's players over the points chart, or the questions (cards with every answer that would have counted, one
// after another); at the foot, the section's levels (newsroom characters and their point ranges) and the scoring legend.
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { usePlayer } from '../lib/player';
import type { Edition, Mode, RunEntry, RunLog } from '../../shared/types';
import { HINT_COST, capFor, hotStart, hotValue, spikeHeadline, spikeOptions, spikePeak, spikeStart } from '../../shared/game';
import { useHotList } from '../lib/hotCheck';
import { plural } from '../../shared/format';
import { statsQuery } from '../lib/api';
import { ShareButton } from '../components/ShareCard';
import { LevelKey, QuestionCard, RankChart, ScoringKey, TrendChart, hintCostText, type SearchOption } from '../components/Overview';
import { sectionShareText } from '../lib/share';
import { categoryOfQuestion } from '../../shared/categories';

/**
 * A What's Hot question's card: every answer in the category (thousands on deep editions, fetched when the card is
 * first opened; the top ones until then), searchable, with each one's rank and points (yours marked where it ranks).
 */
function HotCard({ edition, entry: e, n, open, onToggle }: { edition: Edition; entry: RunEntry; n: number; open: boolean; onToggle: (open: boolean) => void }) {
  const cat = categoryOfQuestion(e.q) ?? ''; // older runs keep the wording they were asked in
  const [seen, setSeen] = useState(open);
  const { list, loading } = useHotList(edition, cat, seen);
  const size = useMemo(() => hotStart(edition).sizes[cat] ?? list.length, [edition, cat, list.length]);
  const picked = e.ok ? e.a : undefined;
  const opts = useMemo<SearchOption[] | undefined>(() => {
    if (!cat) return e.opts;
    const all: SearchOption[] = list.map((it) => ({ n: it.n, note: `#${it.rank}`, pts: hotValue(it.rank, size), right: true, picked: it.n === picked, keys: it.keys }));
    const mine = picked && !all.some((o) => o.picked) ? e.opts?.find((o) => o.picked) : undefined;
    return mine ? [...all, mine] : all;
  }, [cat, list, size, picked, e.opts]);
  return (
    <QuestionCard entry={e} n={n} opts={opts} open={open} search={cat ? { total: size, loading } : undefined}
      onToggle={(on) => { if (on) setSeen(true); onToggle(on); }} />
  );
}

/**
 * A Spike question's card: every story within reach of the real one on the day's list (100 ranks either side), with
 * what naming each was worth, most points first (the real story at the top); searchable. The question goes under the
 * answer, like What's Hot's, and the spike's peak next to it.
 */
function SpikeCard({ edition, entry: e, i, open, onToggle }: { edition: Edition; entry: RunEntry; i: number; open: boolean; onToggle: (open: boolean) => void }) {
  const s = useMemo(() => spikeStart(edition)[i], [edition, i]);
  const opts = useMemo<SearchOption[] | undefined>(
    () => (s ? spikeOptions(edition, s, e.a).map((o) => (o.n === s.n ? { ...o, mark: 'answer' } : o)) : e.opts),
    [edition, s, e.a, e.opts],
  );
  return (
    <QuestionCard entry={e} n={i + 1} opts={opts} open={open} onToggle={onToggle} search={s && opts ? { total: opts.length, loading: false } : undefined}
      question={s && spikeHeadline(edition, s)} aside={s && spikePeak(edition, s)} />
  );
}

export function Filed({ edition, mode, log }: { edition: Edition; mode: Mode; log: RunLog | null }) {
  const cap = capFor(edition, mode);
  const points = log?.points ?? 0;
  const entries = log?.entries ?? [];
  const { data: stats } = useQuery(statsQuery(edition.date));
  const player = usePlayer();
  const dist = stats?.modes[mode];
  const avg = dist && dist.players >= 2 && dist.answers > 0 ? dist.points / dist.answers : null;
  const [view, setView] = useState<'chart' | 'questions'>('chart');
  const [open, setOpen] = useState<Set<number>>(new Set());
  const toggle = (i: number, on: boolean) => setOpen((s) => { const n = new Set(s); if (on) n.add(i); else n.delete(i); return n; });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* your score, close under the section tabs, with Share at the top right (set a little lower, clear of the tabs) */}
      <div className="-mt-1 mb-2 flex shrink-0 items-start justify-between gap-2">
        <p className="m-0 flex items-baseline gap-2" aria-label={`Your score: ${points} points`}>
          <span className="font-display text-[44px] leading-[.8] font-black text-press tabular-nums">{points}</span>
          <span className="font-sans text-[12px] font-semibold tracking-wider text-press uppercase">pts</span>
          {!!log?.hints && <span className="font-sans text-[11.5px] text-mute">after 💡 {plural(log.hints, 'hint')} ({hintCostText(log.hintCost ?? log.hints * HINT_COST)})</span>}
        </p>
        <ShareButton text={sectionShareText(mode, log)} label="Share this section" className="mt-2.5" />
      </div>
      <div role="tablist" aria-label="Review" className="flex shrink-0 self-start border border-ink font-sans text-[13px] font-semibold">
        {(['chart', 'questions'] as const).map((v) => (
          <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}
            className={`cursor-pointer px-3 py-1 capitalize ${view === v ? 'bg-ink text-paper' : 'hover:bg-line/50'}`}>{v}</button>
        ))}
      </div>

      {/* Everything under the score and tabs scrolls (they stay put): the chart or every question, then the keys. */}
      <div className="mt-2 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pb-1">
        {!player && !edition.practice && (
          <p className="m-0 shrink-0 font-sans text-[12px] text-mute">
            <Link to="/account" className="text-inherit">Create a byline</Link> to keep your score and get on Top Bylines.
          </p>
        )}

        {view === 'chart' ? (
          <div className="relative min-h-[300px] flex-1 shrink-0">
            <div className="absolute inset-0 flex items-center justify-center">
              {/* both charts a little under full size, centred in the box */}
              <div className="flex h-[94%] w-full max-w-[880px] flex-col gap-2.5">
                <RankChart className="h-[42%] min-h-[130px]" dist={dist} binSize={stats?.binSize ?? 20} points={points} />
                <TrendChart className="min-h-0 flex-1" segments={[{ key: mode, cap, entries }]} avg={avg} />
              </div>
            </div>
          </div>
        ) : (
          <div className="grid shrink-0 grid-cols-1 items-start gap-2">
            {entries.map((e, i) => mode === 'hot'
              ? <HotCard key={i} edition={edition} entry={e} n={i + 1} open={open.has(i)} onToggle={(on) => toggle(i, on)} />
              : mode === 'spike'
                ? <SpikeCard key={i} edition={edition} entry={e} i={i} open={open.has(i)} onToggle={(on) => toggle(i, on)} />
                : <QuestionCard key={i} entry={e} n={i + 1} opts={e.opts} open={open.has(i)} onToggle={(on) => toggle(i, on)} />)}
          </div>
        )}

        {/* the levels and the scoring legend under the charts, always open */}
        <LevelKey mode={mode} points={points} edition={edition} className="mt-1 shrink-0" />
        <ScoringKey mode={mode} className="mt-1.5 shrink-0" />
      </div>
    </div>
  );
}
