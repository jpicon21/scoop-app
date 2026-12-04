// Settings/History panel: save runs to Google, or show who you're signed in as with a sign-out.
import { useState } from 'react';
import { useGoogleAuth, useLogout } from '../lib/api';
import { usePlayer } from '../lib/player';
import { plural } from '../../shared/format';
import { Button } from './ui';
import { GoogleButton, useGoogleEnabled } from './GoogleButton';

export function GoogleAccount({ compact }: { compact?: boolean }) {
  const player = usePlayer();
  const enabled = useGoogleEnabled();
  const auth = useGoogleAuth();
  const logout = useLogout();
  const [note, setNote] = useState<string | null>(null);
  if (!player) return null;

  if (player.email) {
    return (
      <div className="grid gap-2">
        <p className="m-0 font-sans text-sm">Signed in with Google as <b>{player.email}</b>. Your runs and daily streak are saved to your account on any device.</p>
        {note && <p className="m-0 font-sans text-sm text-ok">{note}</p>}
        {!compact && (
          <div><Button onClick={() => logout.mutate()} disabled={logout.isPending}>{logout.isPending ? 'Signing out…' : 'Sign out'}</Button></div>
        )}
      </div>
    );
  }

  if (!enabled) return null; // not set up on this server
  return (
    <div className="grid gap-2">
      <p className="m-0 font-sans text-sm">
        {player.pin
          ? 'Add Google to sign in on other devices without your PIN.'
          : <><b>Save your runs.</b> You're playing as a guest in this browser. Sign in with Google to keep your history and daily streak if you clear your browser or switch devices.</>}
      </p>
      <GoogleButton text="continue_with" onCredential={(c) => auth.mutate(c, {
        onSuccess: (r) => setNote(r.status === 'signed-in'
          ? `Signed in as @${r.player.username}.${r.merged ? ` ${plural(r.merged, 'run')} from this browser moved into your account.` : ''}`
          : r.status === 'linked' ? 'Saved. Your runs now follow your Google account.' : null),
      })} />
      {auth.isPending && <p className="m-0 font-sans text-[13px] text-mute">Signing in…</p>}
      {auth.error && <p className="m-0 font-sans text-[13px] text-press">{auth.error.message}</p>}
    </div>
  );
}
