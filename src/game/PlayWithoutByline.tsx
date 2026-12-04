// The first "Let's play" without a byline: you can just play, or create a byline first (on the Account page)
// to save your runs and get on Top Bylines. Asked once per device; runs played meanwhile are kept and filed
// to the byline when one is created (lib/api.ts claimRuns).
import { useEffect, useRef } from 'react';
import { Link } from '@tanstack/react-router';
import { store } from '../lib/storage';
import { Button, Dek, Headline, Kicker } from '../components/ui';

const SEEN = 'scoop:play-without-byline';
/** Whether to ask before playing: no byline, and not asked on this device yet. */
export const askBeforePlaying = (hasPlayer: boolean) => !hasPlayer && !store.get(SEEN);

export function PlayWithoutByline({ onPlay, onClose }: { onPlay: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="play-anon-title"
      className="m-auto w-[min(92vw,440px)] border border-ink bg-paper grain p-0 text-ink outline outline-offset-3 outline-ink backdrop:bg-ink/55"
    >
      <div className="grid gap-2 p-5 md:p-7">
        <Kicker>Before you start</Kicker>
        <div id="play-anon-title"><Headline>Save your runs?</Headline></div>
        <Dek>
          You can play right now. To keep your runs and get on Top Bylines, today's leaderboard, create a byline in
          Account: a username, plus a PIN to sign in on your other devices. Anything you play first is saved when you do.
        </Dek>
        <div className="mt-2 grid gap-2">
          <Link to="/account" className="block border border-ink bg-ink py-2.5 text-center font-sans text-[15px] font-semibold text-paper no-underline">
            Create a byline
          </Link>
          <Button wide onClick={() => { store.set(SEEN, '1'); dialog.current?.close(); onPlay(); }}>Just play</Button>
        </div>
      </div>
    </dialog>
  );
}
