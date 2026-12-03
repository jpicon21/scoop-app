import { createFileRoute } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useRename } from '../lib/api';
import { usePlayer } from '../lib/player';
import { Button, Dek, Headline, Kicker } from '../components/ui';
import { UsernameField, useUsernameCheck } from '../components/UsernameField';
import { GoogleAccount } from '../components/GoogleAccount';

export const Route = createFileRoute('/settings')({ component: Settings });

function Settings() {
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
    <section className="page mt-4 bg-paper grain pt-5 pr-4 pb-[22px] pl-[26px] md:pt-[30px] md:pr-[34px] md:pb-8 md:pl-11">
      <Kicker>Settings</Kicker>
      <Headline>Your byline</Headline>
      {player ? (
        <form onSubmit={submit} className="grid max-w-md gap-2 border-t border-ink pt-4">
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
        <div className="mt-8 grid max-w-md gap-2 border-t border-ink pt-4">
          <h3 className="m-0 font-serif text-xl font-bold">Account</h3>
          <GoogleAccount />
        </div>
      )}
    </section>
  );
}
