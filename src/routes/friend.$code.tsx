import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { inviteQuery, useAcceptInvite } from '../lib/api';
import { usePlayer } from '../lib/player';
import { Join } from '../components/Join';

export const Route = createFileRoute('/friend/$code')({ component: FriendLink });

/**
 * A player's friend link, opened: you and they become friends, both ways, with nothing more to tap (sending the link
 * was their yes, opening it is yours). Without a byline you make one first, right here, and then you're friends.
 */
function FriendLink() {
  const { code } = Route.useParams();
  const player = usePlayer();
  const invite = useQuery(inviteQuery(code));
  const accept = useAcceptInvite();
  const from = invite.data?.username;
  const own = !!player && !!from && from.toLowerCase() === player.username.toLowerCase();

  // Once per byline: as soon as we know whose link it is and who you are.
  const done = useRef<string | null>(null);
  const { mutate } = accept;
  useEffect(() => {
    if (!player || !from || own || done.current === player.id) return;
    done.current = player.id;
    mutate(code);
  }, [player, from, own, code, mutate]);

  const h1 = 'm-0 font-display text-[26px] leading-tight font-black';
  const p = 'm-0 max-w-md font-serif text-[16px]';
  const links = (
    <p className="m-0 flex flex-wrap gap-x-4 gap-y-1 font-sans text-[14px]">
      <Link to="/leaderboard" search={{ who: 'friends' }} className="text-inherit">See the Friends board</Link>
      <Link to="/" className="text-inherit">Play today's edition</Link>
    </p>
  );

  return (
    <section className="page grid content-start gap-3">
      {invite.isPending ? (
        <p className={`${p} italic text-mute`}>Opening the friend link…</p>
      ) : invite.isError ? (
        <><h1 className={h1}>That link didn't work</h1><p className={p}>{invite.error.message}</p>{links}</>
      ) : own ? (
        <><h1 className={h1}>This is your own friend link</h1><p className={p}>Send it to a friend. When they open it, you're friends, and each of you is on the other's Friends board.</p>{links}</>
      ) : !player ? (
        <>
          <h1 className={h1}>@{from} wants to be friends</h1>
          <p className={p}>Create a byline and you're friends on The Daily Scoop: you'll see how you rank against each other every day.</p>
          <Join />
        </>
      ) : accept.isError ? (
        <><h1 className={h1}>That link didn't work</h1><p className={p}>{accept.error.message}</p>{links}</>
      ) : accept.isSuccess ? (
        <><h1 className={h1}>You and @{accept.data.added} are now friends</h1><p className={p}>Each of you is on the other's Friends board on Top Bylines.</p>{links}</>
      ) : (
        <p className={`${p} italic text-mute`}>Adding @{from}…</p>
      )}
    </section>
  );
}
