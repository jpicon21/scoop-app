import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { configQuery } from '../lib/api';
import { usePageTitle } from '../lib/pageTitle';
import { PROSE } from '../components/prose';

export const Route = createFileRoute('/contact')({ component: Contact });

/** How to reach the game, and what to include so a report can be acted on. */
function Contact() {
  usePageTitle('/contact');
  const { data } = useQuery(configQuery);
  const contact = data?.contact;
  return (
    <article className={PROSE}>
      <h1 className="m-0 font-display text-[26px] leading-none font-black">Contact</h1>

      <p>We read everything that's sent in, and we'd like to hear from you.</p>
      <p className="text-[17px]">
        {contact ? <>Email <a href={`mailto:${contact}`}><b>{contact}</b></a></> : 'Our email address is loading. If it doesn\'t appear, please try again in a moment.'}
      </p>

      <h2>What to write about</h2>
      <ul>
        <li><b>A wrong or missing answer.</b> Tell us the date of the edition, the category or question, and what you typed. Lists are built from public data each night, so mistakes happen and reports help us fix the cause.</li>
        <li><b>Feedback and ideas.</b> A category you'd like to see, something confusing, something you love.</li>
        <li><b>Something broken.</b> Say what device and browser you're on and what happened.</li>
        <li><b>Your account.</b> To change a username or delete your account and scores, write from the email on your Google sign-in, or include your username. More on the <Link to="/privacy">privacy page</Link>.</li>
        <li><b>Business and advertising.</b> Partnerships, press and anything about the ads on the site.</li>
      </ul>

      <p>We usually reply within a few days.</p>
      <p>New here? <Link to="/about">Read about the game</Link>.</p>
    </article>
  );
}
