import { useState } from 'react';
import { shareText } from '../lib/share';
import { Button } from './ui';

/** Boxed share module: title, a preview of exactly what gets shared, and Share / Copy. */
export function ShareCard({ title, note, text, className = '' }: { title: string; note?: string; text: string | null; className?: string }) {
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
      {text && open && (
        <pre className="m-0 max-h-72 overflow-auto border-t border-line pt-3 font-sans text-[13px]/[1.5] whitespace-pre-wrap">{text}</pre>
      )}
    </section>
  );
}
