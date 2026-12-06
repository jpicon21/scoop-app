import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { configQuery } from '../lib/api';

export const Route = createFileRoute('/privacy')({ component: Privacy });

const UPDATED = 'December 5, 2026';

/** The privacy policy: what the game keeps, and what Google's ads and sign-in do. */
function Privacy() {
  const { data } = useQuery(configQuery);
  const contact = data?.contact;
  return (
    <article className="page grid gap-3 pb-6 font-serif text-[15px] leading-snug [&_h2]:m-0 [&_h2]:mt-2 [&_h2]:font-display [&_h2]:text-[18px] [&_p]:m-0 [&_ul]:m-0 [&_ul]:list-disc [&_ul]:pl-5 [&_li]:mb-1">
      <h1 className="m-0 font-display text-[26px] leading-none font-black">Privacy</h1>
      <p className="font-sans text-[12px] text-mute">Last updated {UPDATED}</p>

      <p>The Daily Scoop is a daily news game. This page explains what we keep about you and why.</p>

      <h2>What we keep</h2>
      <ul>
        <li><b>On your device:</b> a random device id, your sign-in token and today's answers, stored in your browser so you can pick up where you left off. If you play without a byline, your runs are kept here until you create one. Clearing your browser data removes them.</li>
        <li><b>If you play without a byline:</b> each section's score is also sent, under a random id that changes every day, so today's averages and rankings include everyone who played. Nothing else about you is sent with it, and it never appears on the leaderboard. If you create a byline later, those scores move to it.</li>
        <li><b>On our server:</b> your username, the answers and scores you file each day (for the leaderboard, your history and streaks) and the date you joined.</li>
        <li><b>If you sign in with Google:</b> your Google account id and email address, so your account works on every device. We don't post anything to your Google account.</li>
        <li><b>If you add friends:</b> who your friends are, so the Friends board can show how you rank among them. Friends are made by link only: you send someone your friend link, and when they open it you're on each other's friends list and Friends board. Nobody can add you without your link, and either of you can remove the other. It shows nothing that isn't already on the public leaderboard.</li>
        <li><b>If you set a PIN:</b> a scrambled, one-way form of it (a keyed hash), never the PIN itself, and a count of wrong tries so it can be locked against guessing.</li>
      </ul>
      <p>We don't sell your information. Your username and scores appear on the public leaderboard.</p>

      <h2>Ads</h2>
      <p>
        The game is paid for by ads from Google AdSense. Google and its partners use cookies to show ads, and may use them to show ads based on your visits to this
        and other sites. Where the law requires it, you're asked before any of that happens, and you can change your choice from the privacy link Google shows with the ads.
        You can turn off personalized ads in <a href="https://adssettings.google.com" target="_blank" rel="noreferrer">Google's ad settings</a>, and read how Google uses
        information from sites that show its ads at <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noreferrer">policies.google.com/technologies/partner-sites</a>.
      </p>

      <h2 id="sources" className="scroll-mt-3">Where the questions come from</h2>
      <p>
        Each edition is built from public data: Wikipedia page view counts (Wikimedia) and Wikidata, news coverage from
        the <a href="https://www.gdeltproject.org" target="_blank" rel="noreferrer">GDELT Project</a>, live channel
        counts from Twitch, and what's popular right now
        on <a href="https://anilist.co" target="_blank" rel="noreferrer">AniList</a> (anime and manga), Steam
        (games), <a href="https://openlibrary.org" target="_blank" rel="noreferrer">Open Library</a> (books)
        and <a href="https://listenbrainz.org" target="_blank" rel="noreferrer">ListenBrainz</a> and Apple Music's
        charts (music). Nothing about you is sent to them.
      </p>

      <h2>Credits</h2>
      <p>
        The level names (Olsen, Bradshaw, O'Neil, Burgundy, Jameson) are a nod to fictional newspeople. The Daily Scoop isn't
        affiliated with or endorsed by their creators or owners.
      </p>

      <h2>Hosting</h2>
      <p>The game runs on Cloudflare, which processes requests (including your IP address) to deliver and protect the site.</p>

      <h2>Deleting your account</h2>
      <p>
        To have your account and scores deleted, {contact ? <>email <a href={`mailto:${contact}`}>{contact}</a></> : 'contact us'} from the email on your Google sign-in,
        or with your username. Children under 13 shouldn't create an account.
      </p>

      <h2>Changes</h2>
      <p>If this policy changes, the date at the top changes with it.</p>
    </article>
  );
}
