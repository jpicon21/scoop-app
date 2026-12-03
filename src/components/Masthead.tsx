import { useQuery } from '@tanstack/react-query';
import { MODE_IDS } from '../../shared/types';
import { short } from '../../shared/format';
import { editionQuery } from '../lib/api';
import { useResults } from '../lib/results';

const LAUNCH = new Date(2026, 11, 3);

export function Masthead() {
  const { data: edition } = useQuery(editionQuery);
  const results = useResults(edition?.date ?? '');
  const total = edition ? MODE_IDS.reduce((s, m) => s + (results[m] ?? 0), 0) : 0;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const vol = Math.max(1, Math.round((+today - +LAUNCH) / 864e5) + 1);
  const ear = 'hidden max-w-[190px] border border-ink px-2.5 py-2 font-sans text-[13px]/[1.35] md:block';
  return (
    <header>
      <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-4 pt-1 pb-2 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <div className={ear}>
          <span>Yesterday's top read</span>
          <b className="block font-serif text-[15px]/[1.25] font-semibold">{edition?.top.n ?? '\u00a0'}</b>
          <span>{edition ? `${short(edition.top.v)} views` : '\u00a0'}</span>
        </div>
        <h1 className="m-0 text-center font-display text-[clamp(56px,17vw,116px)]/[.9] font-black tracking-[-.015em]">
          Scoop<span className="text-press">.</span>
        </h1>
        <div className={`${ear} justify-self-end text-right`}>
          <span>Late edition</span>
          <b className="block font-serif text-[15px]/[1.25] font-semibold">Free</b>
          Three sections inside
        </div>
      </div>
      <div className="dateline flex justify-between gap-2 py-1.5 font-sans text-xs text-mute md:text-[13px]">
        <span>{now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</span>
        <span className="hidden md:inline">Vol. I, No. {vol}</span>
        <span><b className="text-ink">{total}</b> {total === 1 ? 'page turned' : 'pages turned'}</span>
      </div>
    </header>
  );
}
