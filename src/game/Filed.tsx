// A filed section, above the fold: your score in red, then either your rank among today's players over the
// points chart, or the questions (cards with every answer that would have counted); at the foot, the
// section's levels (desk titles and their point ranges) and the scoring legend.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { usePlayer } from '../lib/player';
import type { Edition, Mode, RunEntry, RunLog } from '../../shared/types';
import { HINT_COST, HOT_QUESTIONS, REVIEW_MAX_RANK, capFor, hotOptions, hotStart } from '../../shared/game';
import { plural } from '../../shared/format';
import { statsQuery } from '../lib/api';
import { ShareButton } from '../components/ShareCard';
import { LevelKey, QuestionCard, RankChart, ScoringKey, TrendChart, hintCostText } from '../components/Overview';
import { sectionShareText } from '../lib/share';

/**
 * Every answer a question could have had. What's Hot: the category's top answers (older editions: every
 * story in it ranked 1–500 on the day's list), plus yours, wherever it ranked.
 */
function allAnswers(edition: Edition, mode: Mode, e: RunEntry): RunEntry['opts'] {
  if (mode !== 'hot') return e.opts;
  const cat = Object.keys(HOT_QUESTIONS).find((k) => HOT_QUESTIONS[k] === e.q);
  if (!cat) return e.opts;
  const { hot, sizes } = hotStart(edition);
  const opts = hotOptions(edition, hot[cat], { picked: e.ok ? e.a : undefined, limit: Infinity, maxRank: edition.deep ? Infinity : REVIEW_MAX_RANK, size: sizes[cat] });
  const mine = e.ok ? e.opts?.find((o) => o.picked) : undefined;
  return mine && !opts.some((o) => o.picked) ? [...opts, mine] : opts;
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
    <div className="flex flex-1 flex-col gap-2">
      {/* your score, close under the section tabs, with Share at the top right (set a little lower, clear of the tabs) */}
      <div className="-mt-1 mb-2 flex items-start justify-between gap-2">
        <p className="m-0 flex items-baseline gap-2" aria-label={`Your score: ${points} points`}>
          <span className="font-display text-[44px] leading-[.8] font-black text-press tabular-nums">{points}</span>
          <span className="font-sans text-[12px] font-semibold tracking-wider text-press uppercase">pts</span>
          {!!log?.hints && <span className="font-sans text-[11.5px] text-mute">after 💡 {plural(log.hints, 'hint')} ({hintCostText(log.hintCost ?? log.hints * HINT_COST)})</span>}
        </p>
        <ShareButton text={sectionShareText(mode, log)} label="Share this section" className="mt-2.5" />
      </div>
      <div role="tablist" aria-label="Review" className="flex self-start border border-ink font-sans text-[13px] font-semibold">
        {(['chart', 'questions'] as const).map((v) => (
          <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}
            className={`cursor-pointer px-3 py-1 capitalize ${view === v ? 'bg-ink text-paper' : 'hover:bg-line/50'}`}>{v}</button>
        ))}
      </div>

      {!player && !edition.practice && (
        <p className="m-0 font-sans text-[12px] text-mute">
          Saved in this browser only. <Link to="/account" className="text-inherit">Create a byline</Link> to keep it and get on Top Bylines.
        </p>
      )}

      <div className="relative min-h-[300px] flex-1 shrink-0">
        {view === 'chart' ? (
          <div className="absolute inset-0 flex items-center justify-center">
            {/* both charts a little under full size, centred in the box */}
            <div className="flex h-[94%] w-full max-w-[880px] flex-col gap-2.5">
              <RankChart className="h-[42%] min-h-[130px]" dist={dist} binSize={stats?.binSize ?? 20} points={points} />
              <TrendChart className="min-h-0 flex-1" segments={[{ key: mode, cap, entries }]} avg={avg} />
            </div>
          </div>
        ) : (
          <div className="absolute inset-0 overflow-y-auto">
            <div className="grid grid-cols-1 items-start gap-2">
              {entries.map((e, i) => (
                <QuestionCard key={i} entry={e} n={i + 1} opts={allAnswers(edition, mode, e)} open={open.has(i)} onToggle={(on) => toggle(i, on)} />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* the levels (open) and the scoring legend (closed) under the charts; folding them up gives the charts the room */}
      <LevelKey mode={mode} points={points} fold="open" className="mt-1 shrink-0" />
      <ScoringKey mode={mode} fold="closed" className="shrink-0" />
    </div>
  );
}
