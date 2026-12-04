// Sign in on this device with a byline and its PIN: from the first-visit dialog, or from Account.
import { useState, type FormEvent } from 'react';
import { PIN_RE, USERNAME_RE, type PinAuthResponse } from '../../shared/types';
import { usePinSignIn } from '../lib/api';
import { Button } from './ui';
import { PinField } from './PinField';
import { UsernameField } from './UsernameField';

export function PinSignIn({ autoFocus, onSignedIn }: { autoFocus?: boolean; onSignedIn?: (r: PinAuthResponse) => void }) {
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const signIn = usePinSignIn();
  const ready = USERNAME_RE.test(name.trim()) && PIN_RE.test(pin);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready && !signIn.isPending) signIn.mutate({ username: name.trim(), pin }, { onSuccess: onSignedIn });
  };

  return (
    <form onSubmit={submit} className="grid gap-2">
      <UsernameField value={name} onChange={(v) => { setName(v); signIn.reset(); }} message="" ok={false} autoFocus={autoFocus} />
      <PinField label="PIN" hidden value={pin} onChange={(v) => { setPin(v); signIn.reset(); }} message={signIn.error?.message ?? ''} />
      <Button tone="primary" wide disabled={!ready || signIn.isPending}>{signIn.isPending ? 'Signing in…' : 'Sign in'}</Button>
    </form>
  );
}
