import { createFileRoute, Link } from '@tanstack/react-router';
import { CAPS, HOT_SECOND, HOT_SECONDS, PERFECT_BONUS, RANKS, TIERS } from '../../shared/game';
import { usePageTitle } from '../lib/pageTitle';
import { PROSE } from '../components/prose';

export const Route = createFileRoute('/about')({ component: About });

/** What the game is, how each section plays and scores, and where an edition comes from. */
function About() {
  usePageTitle('/about');
  return (
    <article className={PROSE}>
      <h1 className="m-0 font-display text-[26px] leading-none font-black">About The Daily Scoop</h1>

      <p>
        The Daily Scoop is a free daily news game. Every day there's a new edition, a small newspaper with two quick
        games in it, built from what the world was reading, watching and playing the day before. It takes about five
        minutes, everyone gets the same edition, and tomorrow there's a new one.
      </p>
      <p>
        The idea is simple: the news isn't only what's on the front page. It's also the film everyone looked up last
        night, the athlete who had the game of their life, the album that came out at midnight. The Daily Scoop turns
        that into a game you can win by paying attention.
      </p>

      <h2>The two games</h2>
      <p>
        <b>🔥 What's Hot.</b> You get a question about one category, such as "What movie was trending yesterday?", and {HOT_SECONDS} seconds
        to name something that was popular in it. The closer your answer is to #1 on the day's list, the more
        it's worth. Guess as many times as you like until the clock runs out; small typos count. There
        are {CAPS.hot} questions.
      </p>
      <p>
        <b>💓 Pulse.</b> You see two topics and how many views the first one had. Guess whether the second had more or
        fewer. Every right answer in a row is worth more than the last, so a long streak is how you score big. There
        are {CAPS.pulse} questions.
      </p>

      <h2>Scoring</h2>
      <p>Every right answer is worth one of five amounts. A wrong answer scores nothing, and the game carries on.</p>
      <ul>
        {TIERS.map((t) => (
          <li key={t.name}>
            <b>{t.icon} {t.name}, {t.min} points:</b>{' '}
            {t.hot === 0 ? 'the #1 answer in a category' : t.hot === 1 ? 'anything else on the list' : `the top ${t.hot * 100}% of a category${t === TIERS[1] ? ` (always at least #2 to #${1 + HOT_SECOND})` : ''}`}
            {' '}in What's Hot, or {t.run === 1 ? 'a right answer' : `${t.run} right in a row`}{t.run === TIERS[0].run ? ' and on' : ''} in Pulse.
          </li>
        ))}
      </ul>
      <p>Get every question right in both games on the same day and the edition adds a bonus of {PERFECT_BONUS} points.</p>

      <h2>Titles</h2>
      <p>Your total for the day earns you a place in the newsroom:</p>
      <ul>
        {RANKS.map((r) => <li key={r.name}><b>{r.icon} {r.name}:</b> {r.min ? `${r.min} points and up` : 'everyone starts here'}</li>)}
      </ul>
      <p>
        Pick a byline (a username) and your scores go on the day's <Link to="/leaderboard">leaderboard</Link>, your
        history and streaks are kept, and you can add friends by link to see how you rank among them. You can also play
        without one.
      </p>

      <h2>Where an edition comes from</h2>
      <p>
        Nobody picks the answers by hand. Each night, the game reads the full day of public Wikipedia page views and
        sorts millions of pages into categories using Wikidata: movies, TV shows, musicians, athletes, games, books
        and many more. The pages people read most become the day's lists. A few categories use other measures: news
        coverage from the GDELT Project, and the most-watched channels on Twitch.
      </p>
      <p>
        Views aren't the whole story, so some categories get a second opinion. What's trending on AniList (anime and
        manga), Steam (games), Open Library (books), and ListenBrainz and Apple Music's charts (music) raises the
        score of the answers fans care about right now. The full list of sources is on
        the <Link to="/privacy" hash="sources">privacy page</Link>.
      </p>
      <p>A new edition comes out every day, and the footer of every page shows which day's data it was built from.</p>

      <h2>Who makes it</h2>
      <p>
        The Daily Scoop is an independent project. It's free to play and paid for by ads. It isn't affiliated with Wikipedia, the Wikimedia Foundation or
        any of the other sources it draws on.
      </p>
      <p>
        Found a wrong answer, or have an idea? <Link to="/contact">Get in touch</Link>.
      </p>
    </article>
  );
}
