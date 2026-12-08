// The answer controls under the paper (Paper.tsx's dock). They sit on the dark desk, so text is white (the
// dock's own color, with a shadow lifting it off the wood) and buttons are solid: black, or red.
import type { FormEvent, ReactNode, Ref } from 'react';
import { Button } from '../components/ui';

/**
 * A line of white text on the desk, with an optional note at the right. `muted`: a quieter aside (italic);
 * `center`: centered in a row as tall as a button (a placeholder while the controls aren't up).
 */
export function DockText({ children, aside, muted, center }: { children: ReactNode; aside?: ReactNode; muted?: boolean; center?: boolean }) {
  return (
    <div className={`flex gap-3 font-sans text-[14px]/[1.35] ${center ? 'min-h-[42px] items-center justify-center text-center' : 'items-baseline justify-between'} ${muted ? 'italic opacity-80' : ''}`}>
      <span className="min-w-0">{children}</span>
      {aside != null && aside !== false && <span className="shrink-0 font-semibold">{aside}</span>}
    </div>
  );
}

/** A question's clock: a red bar running down, and what's left in words. */
export function Countdown({ left, total, children }: { left: number; total: number; children: ReactNode }) {
  return (
    <div className="mb-2 flex items-center gap-3 font-sans text-[13px]" aria-live="polite">
      <div className="dock-track h-1 flex-1">
        <i className="block h-full origin-left bg-press" style={{ transform: `scaleX(${left / total})` }} />
      </div>
      <span className="text-right">{children}</span>
    </div>
  );
}

/** A nudge above the answer box (misspelled, or not on the list), in yellow. */
export const DockHint = ({ children }: { children: ReactNode }) =>
  children ? <p role="status" className="hint-line m-0 mb-2 font-sans text-[14px] font-semibold">{children}</p> : null;

/** Type an answer and file it. */
export function AnswerBox({ inputRef, value, onChange, onSubmit, placeholder }: {
  inputRef: Ref<HTMLInputElement>;
  value: string;
  onChange: (v: string) => void;
  onSubmit: (e: FormEvent) => void;
  placeholder: string;
}) {
  return (
    <form onSubmit={onSubmit} autoComplete="off" className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
      <input
        ref={inputRef}
        // A search box, by type and name: Android Chrome leaves those alone, where a plain text box (with "name" in
        // its placeholder) gets the autofill bar for passwords, cards and addresses over the keyboard.
        type="search"
        name="q"
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Your answer"
        placeholder={placeholder}
        autoCapitalize="words"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        maxLength={120}
        className="min-h-[42px] w-full appearance-none rounded-[2px] border-[1.5px] border-ink bg-field px-3 font-serif text-[16px] text-ink [&::-webkit-search-cancel-button]:hidden"
      />
      <Button tone="primary">File</Button>
    </form>
  );
}

/** Two answers side by side, as big as the Next button: the first in black, the second in red (neither changes color on hover). */
export function Choices({ first, second }: { first: { label: ReactNode; onClick: () => void }; second: { label: ReactNode; onClick: () => void } }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <Button tone="ink" onClick={first.onClick}>{first.label}</Button>
      <Button tone="no" onClick={second.onClick}>{second.label}</Button>
    </div>
  );
}
