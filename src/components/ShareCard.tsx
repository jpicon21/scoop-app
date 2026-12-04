import { useState, type ReactNode } from 'react';
import { shareText } from '../lib/share';
import { Button } from './ui';

/** Boxed share module: title, a preview of exactly what gets shared, and Share / Copy. */
export function ShareCard({ title, note, text, className = '', children }: { title: string; note?: string; text: string | null; className?: string; children?: ReactNode }) {
  const [status, setStatus] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const flash = (s: string) => { setStatus(s); setTimeout(() => setStatus(null), 1600); };
  const share = async () => {
    if (!text) return;
    const r = await shareText(text);
    if (r === 'copied') flash('Copied');
    else if (r === 'failed') flash('Copy failed');
  };

  return (
    <section className={`grid gap-3 border border-ink bg-paper grain p-3.5 outline outline-offset-3 outline-ink md:px-[18px] ${className}`}>
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <div>
          <h3 className="m-0 font-serif text-xl/[1.2] font-bold">{title}</h3>
          {note && <p className="mt-0.5 mb-0 font-sans text-sm text-mute">{note}</p>}
        </div>
        {text && (
          <div className="flex gap-2">
            <Button tone="primary" onClick={share} className="flex-1 md:flex-none">{status ?? 'Share'}</Button>
            <Button onClick={() => setOpen((o) => !o)} aria-expanded={open}>{open ? 'Hide' : 'Preview'}</Button>
          </div>
        )}
      </div>
      {children}
      {text && open && (
        <pre className="m-0 max-h-72 overflow-auto border-t border-line pt-3 font-sans text-[13px]/[1.5] whitespace-pre-wrap">{text}</pre>
      )}
    </section>
  );
}

/** Just the Share button (copies where the share sheet isn't available). */
export function ShareButton({ text, label = 'Share', className = '' }: { text: string | null; label?: string; className?: string }) {
  const [status, setStatus] = useState<string | null>(null);
  const share = async () => {
    if (!text) return;
    const r = await shareText(text);
    if (r === 'copied' || r === 'failed') { setStatus(r === 'copied' ? 'Copied' : 'Copy failed'); setTimeout(() => setStatus(null), 1600); }
  };
  return (
    <span className={`relative inline-flex ${className}`}>
      <button type="button" aria-label={label} title={label} disabled={!text} onClick={share}
        className="grid size-8 cursor-pointer place-items-center rounded-[2px] border-[1.5px] border-ink bg-transparent text-ink hover:bg-ink hover:text-paper disabled:opacity-40">
        {/* share: a box with an arrow out of the top */}
        <svg aria-hidden viewBox="0 0 24 24" className="size-[17px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 15V3M7.5 7.5 12 3l4.5 4.5M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2" />
        </svg>
      </button>
      {status && <span role="status" className="absolute top-1/2 right-full mr-1.5 -translate-y-1/2 font-sans text-[11px] font-semibold whitespace-nowrap">{status}</span>}
    </span>
  );
}
