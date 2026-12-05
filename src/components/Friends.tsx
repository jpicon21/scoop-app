// Your friends, on the Account page: your friend link to send, and the friends you have (each can be removed).
// They're who Top Bylines' Friends board lists with you. By link only: when someone opens yours, you're friends
// both ways, with no request to accept; removing a friend takes you off their list too.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { friendsQuery, useRemoveFriend } from '../lib/api';
import { usePlayer } from '../lib/player';
import { shareText } from '../lib/share';
import { Button, Dek } from './ui';

export function Friends() {
  const player = usePlayer();
  // No friend link without a byline.
  return player ? <FriendList key={player.id} playerId={player.id} /> : null;
}

function FriendList({ playerId }: { playerId: string }) {
  const { data, isPending, isError } = useQuery(friendsQuery(playerId));
  const remove = useRemoveFriend();
  const [status, setStatus] = useState<string | null>(null);
  const url = data ? `${location.origin}/friend/${data.code}` : '';
  const share = async () => {
    const r = await shareText(url);
    if (r === 'copied' || r === 'failed') { setStatus(r === 'copied' ? 'Copied' : 'Copy failed'); setTimeout(() => setStatus(null), 1600); }
  };
  const friends = data?.friends ?? [];

  return (
    <section>
      <h2 className="m-0 mb-2 font-serif text-xl font-bold">Friends</h2>
      <Dek>Send your friend link to someone. When they open it, you're friends, and you'll see how you rank against each other on <Link to="/leaderboard" search={{ who: 'friends' }} className="text-inherit">Top Bylines</Link>.</Dek>
      {isPending ? (
        <p className="m-0 font-sans text-[13px] text-mute">Loading your friends…</p>
      ) : isError ? (
        <p className="m-0 font-sans text-[13px] text-mute">Your friends couldn't be loaded. Try again in a moment.</p>
      ) : (
        <>
          <label className="grid max-w-md gap-1.5">
            <span className="font-sans text-xs font-semibold">Your friend link</span>
            <span className="flex gap-2">
              <input readOnly value={url} onFocus={(e) => e.target.select()}
                className="min-h-[42px] w-full min-w-0 rounded-[2px] border-[1.5px] border-ink bg-field px-3 font-sans text-[14px] text-ink" />
              <Button tone="primary" type="button" className="shrink-0" onClick={share}><span role={status ? 'status' : undefined}>{status ?? 'Share link'}</span></Button>
            </span>
          </label>
          <span className="block min-h-5 font-sans text-[13px] text-press" aria-live="polite">{remove.error?.message}</span>
          {friends.length === 0 ? (
            <p className="m-0 font-sans text-[13px] text-mute">No friends yet.</p>
          ) : (
            <ul aria-label="Your friends" className="m-0 max-w-md list-none border-t border-line p-0">
              {friends.map((f) => (
                <li key={f} className="flex items-center justify-between gap-2 border-b border-line py-1.5">
                  <span className="min-w-0 truncate font-serif text-[15px]">@{f}</span>
                  <Button small type="button" aria-label={`Remove ${f}`} disabled={remove.isPending} onClick={() => remove.mutate(f)}>Remove</Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
