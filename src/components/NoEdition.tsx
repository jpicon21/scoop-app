import { Footer } from './Footer';

/**
 * The front page on a day with no new edition: the night's data never arrived (Wikimedia's day file and its hourly
 * files both, scripts/nightly.ts), so there's nothing to play. `date`: the last edition's, for the footer.
 */
export function NoEdition({ date }: { date: string }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <section role="status" className="flex min-h-0 flex-1 flex-col items-center justify-center px-2 pb-8 text-center">
        <p className="m-0 font-sans text-[11px] font-semibold tracking-wider text-press uppercase">Notice to readers</p>
        <h2 className="m-0 mt-2 border-y-[3px] border-double border-ink py-2 font-serif text-[30px]/[1.08] font-extrabold">No new edition today</h2>
        <p className="m-0 mt-3 max-w-[30ch] font-serif text-[17px]/[1.35]">
          The data we build each day's games from is down. Please come back tomorrow for new games.
        </p>
      </section>
      <Footer date={date} />
    </div>
  );
}
