// No byline yet, on the Account page: pick one (with an optional PIN), or sign in to one you already have
// (byline + PIN, or Google). Runs played on this device before then are filed to it.
import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { pinProblem } from '../../shared/types';
import { configQuery, useGoogleAuth, useRegister } from '../lib/api';
import { Button, Dek } from './ui';
import { UsernameField, useUsernameCheck } from './UsernameField';
import { GoogleButton, useGoogleEnabled } from './GoogleButton';
import { PinField } from './PinField';
import { PinSignIn } from './PinSignIn';

export function Join() {
  const [mode, setMode] = useState<'new' | 'signin'>('new');
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [credential, setCredential] = useState<string | null>(null); // new Google account waiting on a username
  const check = useUsernameCheck(name);
  const register = useRegister();
  const googleAuth = useGoogleAuth();
  const google = useGoogleEnabled();
  const pins = useQuery(configQuery).data?.pins ?? false;

  const pinBad = pin ? pinProblem(pin) : null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (check.ok && !pinBad && !register.isPending) {
      register.mutate({ username: name.trim(), credential: credential ?? undefined, pin: pin || undefined });
    }
  };
  const onGoogle = (cred: string) =>
    googleAuth.mutate(cred, { onSuccess: (r) => { if (r.status === 'needs-username') { setCredential(cred); setMode('new'); } } });
  const err = register.error?.message ?? googleAuth.error?.message;
  const link = 'justify-self-start font-sans text-[13px] text-mute underline';

  if (mode === 'signin') {
    return (
      <div className="grid max-w-md gap-2">
        <Dek>Sign in to the byline you made on another device. Your runs and daily streak come with it.</Dek>
        {pins && <PinSignIn />}
        {google && <div className="mt-1"><GoogleButton onCredential={onGoogle} /></div>}
        {googleAuth.error && <p className="m-0 font-sans text-[13px] text-press">{googleAuth.error.message}</p>}
        <button type="button" onClick={() => setMode('new')} className={link}>New here? Create a byline</button>
      </div>
    );
  }

  return (
    <div className="grid max-w-md gap-2">
      <Dek>
        {credential
          ? "Google's connected. Pick a username to finish your account."
          : "You're playing without one. Create a byline to save your runs and get on Top Bylines, today's leaderboard. Anything you've played today comes with you."}
      </Dek>
      <form onSubmit={submit} className="grid gap-2">
        <UsernameField value={name} onChange={(v) => { setName(v); register.reset(); }} ok={check.ok && !err} message={err ?? check.message} />
        {pins && !credential && (
          <PinField label="PIN (optional)" value={pin} onChange={(v) => { setPin(v); register.reset(); }}
            message={pinBad ?? 'Lets you sign in on your other devices. You can add one later.'} />
        )}
        <Button tone="primary" wide disabled={!check.ok || !!pinBad || register.isPending}>
          {register.isPending ? 'Creating your byline…' : 'Create byline'}
        </Button>
      </form>
      {(pins || google) && !credential && (
        <button type="button" onClick={() => setMode('signin')} className={link}>Already have a byline? Sign in</button>
      )}
    </div>
  );
}
