// First visit: pick a username before playing (it's the name on the leaderboard),
// or sign in with Google to pick up an existing player from another device.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useGoogleAuth, useRegister } from '../lib/api';
import { usePlayer } from '../lib/player';
import { Button, Dek, Headline, Kicker } from './ui';
import { UsernameField, useUsernameCheck } from './UsernameField';
import { GoogleButton, useGoogleEnabled } from './GoogleButton';

export function Onboarding() {
  const player = usePlayer();
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const [credential, setCredential] = useState<string | null>(null); // new Google account waiting on a username
  const check = useUsernameCheck(name);
  const register = useRegister();
  const googleAuth = useGoogleAuth();
  const google = useGoogleEnabled();

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (!player && !d.open) d.showModal();
    if (player && d.open) d.close();
  }, [player]);

  if (player) return null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (check.ok && !register.isPending) register.mutate({ username: name.trim(), credential: credential ?? undefined });
  };
  const onGoogle = (cred: string) =>
    googleAuth.mutate(cred, { onSuccess: (r) => { if (r.status === 'needs-username') setCredential(cred); } });

  const err = register.error?.message ?? googleAuth.error?.message;

  return (
    <dialog
      ref={dialog}
      onCancel={(e) => e.preventDefault()} // a username is required: Escape doesn't dismiss
      aria-labelledby="onboard-title"
      className="m-auto w-[min(92vw,460px)] border border-ink bg-paper grain p-0 text-ink outline outline-offset-3 outline-ink backdrop:bg-ink/55"
    >
      <form onSubmit={submit} className="grid gap-2 p-5 md:p-7">
        <Kicker>Welcome to The Daily Scoop</Kicker>
        <div id="onboard-title"><Headline>Pick your byline</Headline></div>
        <Dek>
          {credential
            ? "Google's connected. Pick a username to finish your account."
            : "This is your byline on Top Bylines, the day's leaderboard. You can change it any time in Account."}
        </Dek>
        <UsernameField value={name} onChange={(v) => { setName(v); register.reset(); }} autoFocus
          ok={check.ok && !err} message={err ?? check.message} />
        <Button tone="primary" wide disabled={!check.ok || register.isPending}>
          {register.isPending ? 'Signing you up…' : 'Start reading'}
        </Button>
        {google && !credential && (
          <div className="mt-3 grid justify-items-center gap-2 border-t border-line pt-4">
            <p className="m-0 font-sans text-[13px] text-mute">Played before? Sign in to bring your runs and streak.</p>
            <GoogleButton onCredential={onGoogle} />
          </div>
        )}
      </form>
    </dialog>
  );
}
