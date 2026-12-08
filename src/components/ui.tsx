import type { ButtonHTMLAttributes, ReactNode } from 'react';


type Tone = 'default' | 'primary' | 'ink' | 'ok' | 'no';

const TONES: Record<Tone, string> = {
  default: 'bg-transparent text-ink border-ink hover:bg-ink hover:text-paper disabled:opacity-40',
  primary: 'bg-ink text-paper border-ink hover:bg-press hover:border-press hover:text-white disabled:opacity-40',
  // black that stays black on hover (Pulse's Higher, beside a red Lower: turning red would look like Lower)
  ink: 'bg-ink text-paper border-ink disabled:opacity-40',
  ok: 'bg-ok text-white border-ok',
  no: 'bg-press text-white border-press',
};

export function Button({ tone = 'default', wide, small, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; wide?: boolean; small?: boolean }) {
  return (
    <button
      {...rest}
      className={`cursor-pointer touch-manipulation rounded-[2px] border-[1.5px] font-sans font-semibold disabled:cursor-default ${small ? 'min-h-[32px] px-3 text-[13px]' : 'min-h-[42px] px-4 text-[15px]'} ${TONES[tone]} ${wide ? 'w-full' : ''} ${className}`}
    />
  );
}

export const Kicker = ({ children }: { children: ReactNode }) => (
  <p className="m-0 font-sans text-xs font-semibold text-press">{children}</p>
);

export const Headline = ({ children }: { children: ReactNode }) => (
  <h2 className="mt-1 mb-2 pr-14 font-serif text-[clamp(22px,5.4vw,30px)]/[1.1] font-extrabold">{children}</h2>
);

export const Dek = ({ children }: { children: ReactNode }) => (
  <p className="mt-0 mb-4 max-w-[60ch] italic text-mute">{children}</p>
);

/** The app's one info mark: an i drawn dead centre in a small circle, in the colour of the text around it. */
export const InfoIcon = ({ size = 14 }: { size?: number }) => (
  <svg viewBox="0 0 14 14" width={size} height={size} className="block" aria-hidden>
    <circle cx="7" cy="7" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <circle cx="7" cy="4.1" r="1" fill="currentColor" />
    <rect x="6.15" y="6" width="1.7" height="4.4" rx=".4" fill="currentColor" />
  </svg>
);
