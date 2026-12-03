import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { USERNAME_RE, USERNAME_RULE } from '../../shared/types';
import { usernameAvailableQuery } from '../lib/api';

/** Username input with live format + availability checks. Reports whether it can be submitted. */
export function useUsernameCheck(value: string, current?: string) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => { const t = setTimeout(() => setDebounced(value), 300); return () => clearTimeout(t); }, [value]);

  const v = value.trim(), d = debounced.trim();
  const valid = USERNAME_RE.test(v);
  const unchanged = !!current && v.toLowerCase() === current.toLowerCase() && v === current;
  const caseOnly = !!current && v.toLowerCase() === current.toLowerCase();
  const q = useQuery({ ...usernameAvailableQuery(d), enabled: USERNAME_RE.test(d) && !caseOnly });

  let message = '', ok = false;
  if (!v) message = USERNAME_RULE;
  else if (!valid) message = USERNAME_RULE;
  else if (unchanged) message = "That's your current username.";
  else if (caseOnly) { message = 'Looks good.'; ok = true; }
  else if (d.trim() !== v || q.isFetching) message = 'Checking…';
  else if (q.data?.available) { message = 'Available.'; ok = true; }
  else if (q.data) message = q.data.reason || 'That username is taken.';
  else if (q.isError) { message = "Couldn't check right now. You can still try."; ok = true; }
  return { ok, message };
}

export function UsernameField({ value, onChange, message, ok, autoFocus }: {
  value: string; onChange: (v: string) => void; message: string; ok: boolean; autoFocus?: boolean;
}) {
  return (
    <label className="grid gap-1.5">
      <span className="font-sans text-xs font-semibold">Username</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoFocus={autoFocus}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        maxLength={20}
        placeholder="e.g. front_page_fan"
        className="min-h-[50px] w-full rounded-[2px] border-[1.5px] border-ink bg-field px-3 font-serif text-[17px] text-ink"
      />
      <span className={`min-h-5 font-sans text-[13px] ${ok ? 'text-ok' : 'text-mute'}`} aria-live="polite">{message}</span>
    </label>
  );
}
