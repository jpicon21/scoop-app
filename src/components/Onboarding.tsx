// First visit: pick a username before playing (it's the name on the leaderboard), optionally with a PIN,
// or sign in to a player you already have (Google, or byline + PIN) to bring it to this device.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { pinProblem } from '../../shared/types';
import { configQuery, useGoogleAuth, useRegister } from '../lib/api';
import { usePlayer } from '../lib/player';
import { Button, Dek, Headline, Kicker } from './ui';
import { UsernameField, useUsernameCheck } from './UsernameField';
import { GoogleButton, useGoogleEnabled } from './GoogleButton';
import { PinField } from './PinField';
import { PinSignIn } from './PinSignIn';

export function Onboarding() {
  const player = usePlayer();
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<'new' | 'pin'>('new');
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [credential, setCredential] = useState<string | null>(null); // new Google account waiting on a username
  const check = useUsernameCheck(name);
  const register = useRegister();
  const googleAuth = useGoogleAuth();
  const google = useGoogleEnabled();
  const pins = useQuery(configQuery).data?.pins ?? false;

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (!player && !d.open) d.showModal();
    if (player && d.open) d.close();
  }, [player]);

  if (player) return null;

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
  const link = 'font-sans text-[13px] text-mute underline';

  return (
    <dialog
      ref={dialog}
      onCancel={(e) => e.preventDefault()} // a username is required: Escape doesn't dismiss
      aria-labelledby="onboard-title"
      className="m-auto w-[min(92vw,460px)] border border-ink bg-paper grain p-0 text-ink outline outline-offset-3 outline-ink backdrop:bg-ink/55"
    >
      <div className="grid gap-2 p-5 md:p-7">
        <Kicker>Welcome to The Daily Scoop</Kicker>
        <div id="onboard-title"><Headline>{mode === 'pin' ? 'Sign in to your byline' : 'Pick your byline'}</Headline></div>

        {mode === 'pin' ? (
          <>
            <Dek>Your runs and daily streak come with you.</Dek>
            <PinSignIn autoFocus />
            <button type="button" onClick={() => setMode('new')} className={`justify-self-center ${link}`}>New here? Pick a byline</button>
          </>
        ) : (
          <form onSubmit={submit} className="grid gap-2">
            <Dek>
              {credential
                ? "Google's connected. Pick a username to finish your account."
                : "This is your byline on Top Bylines, the day's leaderboard. You can change it any time in Account."}
            </Dek>
            <UsernameField value={name} onChange={(v) => { setName(v); register.reset(); }} autoFocus
              ok={check.ok && !err} message={err ?? check.message} />
            {pins && !credential && (
              <PinField label="PIN (optional)" value={pin} onChange={(v) => { setPin(v); register.reset(); }}
                message={pinBad ?? 'Lets you sign in on your other devices. You can add one later in Account.'} />
            )}
            <Button tone="primary" wide disabled={!check.ok || !!pinBad || register.isPending}>
              {register.isPending ? 'Signing you up…' : 'Start reading'}
            </Button>
          </form>
        )}

        {!credential && (google || (pins && mode === 'new')) && (
          <div className="mt-3 grid justify-items-center gap-2 border-t border-line pt-4">
            <p className="m-0 font-sans text-[13px] text-mute">Played before? Sign in to bring your runs and streak.</p>
            {google && <GoogleButton onCredential={onGoogle} />}
            {pins && mode === 'new' && <button type="button" onClick={() => setMode('pin')} className={link}>Sign in with your byline and PIN</button>}
          </div>
        )}
      </div>
    </dialog>
  );
}
