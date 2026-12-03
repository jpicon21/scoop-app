import type { Edition } from '../../shared/types';

/** What the orchestrator hands each running section. */
export interface RunProps {
  edition: Edition;
  pages: number;
  points: number;
  /** A right answer: records it, curls the page, and applies `update` underneath the curl. */
  correct: (answer: string, pts: number, update?: () => void) => void;
  /**
   * The run is over. `answer` is the final answer (wrong, or the last right one when the deck
   * runs out), or null on a timeout. `message` is shown on the filed page.
   */
  end: (answer: string | null, how: 'miss' | 'timeout' | 'clear', message: string) => void;
}
