// The Account page's PIN section: set, change or remove the PIN that signs you in on other devices,
// or (as a plain guest) sign in to a byline you already have.
import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { pinProblem } from '../../shared/types';
import { plural } from '../../shared/format';
import { configQuery, meQuery, useLogout, useSetPin } from '../lib/api';
import { usePlayer } from '../lib/player';
import { Button } from './ui';
import { PinField } from './PinField';
import { PinSignIn } from './PinSignIn';

export function PinAccount() {
  const player = usePlayer();
  const { data: config } = useQuery(configQuery);
  const { data: fresh } = useQuery({ ...meQuery, enabled: !!player });
  const save = useSetPin();
  const logout = useLogout();
  const [pin, setPin] = useState('');
  const [editing, setEditing] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  if (!player || !config?.pins) return null;

  const has = fresh?.pin ?? player.pin;
  const problem = pin ? pinProblem(pin) : null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!problem && pin && !save.isPending) save.mutate(pin, { onSuccess: () => { setPin(''); setEditing(false); setNote('PIN saved.'); } });
  };
  const remove = () => {
    if (!confirm(player.email ? 'Remove your PIN? You can still sign in with Google.' : 'Remove your PIN? Without it, this byline only works in this browser.')) return;
    save.mutate(null, { onSuccess: () => setNote('PIN removed.') });
  };

  if (has && !editing) {
    return (
      <div className="grid gap-2">
        <p className="m-0 font-sans text-sm">
          <b>PIN set.</b> On another device, sign in as <b>@{player.username}</b> with your PIN.
        </p>
        {note && <p className="m-0 font-sans text-sm text-ok">{note}</p>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => { setEditing(true); setNote(null); save.reset(); }}>Change PIN</Button>
          <Button onClick={remove} disabled={save.isPending}>Remove PIN</Button>
          {!player.email && <Button onClick={() => logout.mutate()} disabled={logout.isPending}>{logout.isPending ? 'Signing out…' : 'Sign out'}</Button>}
        </div>
        {save.error && <p className="m-0 font-sans text-[13px] text-press">{save.error.message}</p>}
      </div>
    );
  }

  return (
    <div className="grid gap-2">
      <p className="m-0 font-sans text-sm">
        {editing ? 'Pick a new PIN.' : <><b>No Google? Set a PIN.</b> Pick 6 digits to sign in as <b>@{player.username}</b> on any device.</>}
      </p>
      {note && <p className="m-0 font-sans text-sm text-ok">{note}</p>}
      <form onSubmit={submit} className="grid gap-2">
        <PinField label={editing ? 'New PIN' : 'PIN'} value={pin} onChange={(v) => { setPin(v); save.reset(); }}
          message={problem ?? save.error?.message ?? "Keep it somewhere safe: a forgotten PIN can't be reset."} />
        <div className="flex flex-wrap gap-2">
          <Button tone="primary" disabled={!pin || !!problem || save.isPending}>{save.isPending ? 'Saving…' : 'Save PIN'}</Button>
          {editing && <Button type="button" onClick={() => { setEditing(false); setPin(''); save.reset(); }}>Cancel</Button>}
        </div>
      </form>
      {!has && !player.email && (signingIn ? (
        <div className="mt-2 grid gap-2 border-t border-line pt-3">
          <p className="m-0 font-sans text-sm">Sign in to your byline. Runs you've filed in this browser move into it.</p>
          <PinSignIn onSignedIn={(r) => { setSigningIn(false); setNote(`Signed in as @${r.player.username}.${r.merged ? ` ${plural(r.merged, 'run')} from this browser moved into it.` : ''}`); }} />
        </div>
      ) : (
        <button type="button" onClick={() => setSigningIn(true)} className="justify-self-start font-sans text-[13px] text-mute underline">
          Already have a byline with a PIN? Sign in to it
        </button>
      ))}
    </div>
  );
}
