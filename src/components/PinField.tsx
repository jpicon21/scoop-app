// A 6-digit PIN input: digits only. Shown while you pick one (so you can check it); hidden when you sign in.
// The message under it describes the field rather than being part of its label.
import { useId } from 'react';

export function PinField({ label, value, onChange, message, ok, hidden, autoFocus }: {
  label: string; value: string; onChange: (v: string) => void; message?: string; ok?: boolean; hidden?: boolean; autoFocus?: boolean;
}) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={`${id}-pin`} className="font-sans text-xs font-semibold">{label}</label>
      <input
        id={`${id}-pin`}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        type={hidden ? 'password' : 'text'}
        inputMode="numeric"
        autoComplete={hidden ? 'current-password' : 'off'}
        autoFocus={autoFocus}
        maxLength={6}
        placeholder="••••••"
        aria-describedby={message !== undefined ? `${id}-msg` : undefined}
        className="min-h-[42px] w-40 rounded-[2px] border-[1.5px] border-ink bg-field px-3 font-mono text-[18px] tracking-[0.3em] text-ink"
      />
      {message !== undefined && <span id={`${id}-msg`} className={`min-h-5 font-sans text-[13px] ${ok ? 'text-ok' : 'text-mute'}`} aria-live="polite">{message}</span>}
    </div>
  );
}
