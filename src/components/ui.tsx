import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Tone = 'default' | 'primary' | 'ok' | 'no';

const TONES: Record<Tone, string> = {
  default: 'bg-transparent text-ink border-ink hover:bg-ink hover:text-paper disabled:opacity-40',
  primary: 'bg-ink text-paper border-ink hover:bg-press hover:border-press hover:text-white disabled:opacity-40',
  ok: 'bg-ok text-white border-ok',
  no: 'bg-press text-white border-press',
};

export function Button({ tone = 'default', wide, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; wide?: boolean }) {
  return (
    <button
      {...rest}
      className={`min-h-[50px] cursor-pointer touch-manipulation rounded-[2px] border-[1.5px] px-4 font-sans text-base font-semibold disabled:cursor-default ${TONES[tone]} ${wide ? 'w-full' : ''} ${className}`}
    />
  );
}

export const Kicker = ({ children }: { children: ReactNode }) => (
  <p className="m-0 font-sans text-xs font-semibold text-press">{children}</p>
);

export const Headline = ({ children }: { children: ReactNode }) => (
  <h2 className="mt-1 mb-2 max-w-[15ch] pr-14 font-serif text-[clamp(28px,7.5vw,44px)]/[1.04] font-extrabold text-balance">{children}</h2>
);

export const Dek = ({ children }: { children: ReactNode }) => (
  <p className="mt-0 mb-4 max-w-[60ch] italic text-mute">{children}</p>
);

export const Folio = ({ pages, points }: { pages: number; points: number }) => (
  <div className="absolute top-3 right-3.5 text-right leading-none md:top-4 md:right-5">
    <small className="block font-sans text-[11px] text-mute">Page</small>
    <strong className="font-display text-[34px] leading-none font-black md:text-[44px]">{pages}</strong>
    <small className="mt-1 block font-sans text-[11px] font-semibold text-press">{points} pts</small>
  </div>
);
