// Your friends, on the Account page: add a byline by its username, or take one off. They're who Top Bylines'
// Friends board lists with you. Mutual, with no request: adding someone makes you their friend too, and removing
// them takes you off their list.
import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { friendsQuery, useFriendChange } from '../lib/api';
import { usePlayer } from '../lib/player';
import { Button, Dek } from './ui';

export function Friends() {
  const player = usePlayer();
  // Nothing to add friends to without a byline.
  return player ? <FriendList key={player.id} playerId={player.id} /> : null;
}

function FriendList({ playerId }: { playerId: string }) {
  const { data, isPending, isError } = useQuery(friendsQuery(playerId));
  const change = useFriendChange(playerId);
  const [name, setName] = useState('');
  const [added, setAdded] = useState('');
  const typed = name.trim().replace(/^@/, '');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!typed || change.isPending) return;
    change.mutate({ add: typed }, { onSuccess: () => { setAdded(typed); setName(''); } });
  };
  const friends = data?.friends ?? [];

  return (
    <section>
      <h2 className="m-0 mb-2 font-serif text-xl font-bold">Friends</h2>
      <Dek>Add friends by their username to see how you rank among them on <Link to="/leaderboard" search={{ who: 'friends' }} className="text-inherit">Top Bylines</Link>. You become their friend too.</Dek>
      <form onSubmit={submit} className="grid max-w-md gap-1.5">
        <label className="grid gap-1.5">
          <span className="font-sans text-xs font-semibold">Friend's username</span>
          <span className="flex gap-2">
            <input
              value={name}
              onChange={(e) => { setName(e.target.value); setAdded(''); change.reset(); }}
              autoCapitalize="off" autoCorrect="off" spellCheck={false} maxLength={21}
              placeholder="their_username"
              className="min-h-[42px] w-full min-w-0 rounded-[2px] border-[1.5px] border-ink bg-field px-3 font-serif text-[16px] text-ink"
            />
            <Button tone="primary" className="shrink-0" disabled={!typed || change.isPending}>Add friend</Button>
          </span>
        </label>
        <span className={`min-h-5 font-sans text-[13px] ${change.isError ? 'text-press' : added ? 'text-ok' : 'text-mute'}`} aria-live="polite">
          {change.isError ? change.error.message : added ? `You and @${added} are now friends.` : ''}
        </span>
      </form>

      {isPending ? (
        <p className="m-0 font-sans text-[13px] text-mute">Loading your friends…</p>
      ) : isError ? (
        <p className="m-0 font-sans text-[13px] text-mute">Your friends couldn't be loaded. Try again in a moment.</p>
      ) : friends.length === 0 ? (
        <p className="m-0 font-sans text-[13px] text-mute">No friends added yet.</p>
      ) : (
        <ul aria-label="Your friends" className="m-0 max-w-md list-none border-t border-line p-0">
          {friends.map((f) => (
            <li key={f} className="flex items-center justify-between gap-2 border-b border-line py-1.5">
              <span className="min-w-0 truncate font-serif text-[15px]">@{f}</span>
              <Button small type="button" aria-label={`Remove ${f}`} disabled={change.isPending} onClick={() => { setAdded(''); change.mutate({ remove: f }); }}>Remove</Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
