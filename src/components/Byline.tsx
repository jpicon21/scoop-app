// Your byline (username) and how to sign in to it elsewhere (Google, PIN), on the Account page.
import { useState, type FormEvent } from 'react';
import { useRename } from '../lib/api';
import { usePlayer } from '../lib/player';
import { Button, Dek } from './ui';
import { UsernameField, useUsernameCheck } from './UsernameField';
import { GoogleAccount } from './GoogleAccount';
import { PinAccount } from './PinAccount';

export function Byline() {
  const player = usePlayer();
  // Remount when the account changes (Google sign-in can switch players) so the form resets.
  return <SettingsForm key={player?.id ?? 'none'} />;
}

function SettingsForm() {
  const player = usePlayer();
  const [name, setName] = useState(player?.username ?? '');
  const check = useUsernameCheck(name, player?.username);
  const rename = useRename();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (check.ok && !rename.isPending) rename.mutate(name.trim());
  };

  return (
    <section>
      <h2 className="m-0 mb-2 font-serif text-xl font-bold">Your byline</h2>
      {player ? (
        <form onSubmit={submit} className="grid max-w-md gap-2">
          <Dek>Usernames are unique. Your scores and leaderboard spots move with you when you change it.</Dek>
          <UsernameField
            value={name}
            onChange={(v) => { setName(v); rename.reset(); }}
            ok={rename.isSuccess || (check.ok && !rename.isError)}
            message={rename.isSuccess ? `Saved. You're @${player.username}.` : rename.error?.message ?? check.message}
          />
          <Button tone="primary" disabled={!check.ok || rename.isPending || rename.isSuccess}>
            {rename.isPending ? 'Saving…' : 'Save username'}
          </Button>
        </form>
      ) : (
        <Dek>Pick a username to get started.</Dek>
      )}
      {player && (
        <div className="mt-5 grid max-w-md gap-2 border-t border-line pt-3">
          <h3 className="m-0 font-serif text-lg font-bold">Sign in</h3>
          <GoogleAccount />
          <PinAccount />
        </div>
      )}
    </section>
  );
}
