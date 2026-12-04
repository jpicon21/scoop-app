import type { Edition } from '../../shared/types';

/** What the orchestrator hands each running section. */
export interface RunProps {
  edition: Edition;
  /** Questions answered so far, how many were right, the current streak, and points. */
  answered: number;
  right: number;
  inRow: number;
  points: number;
  /** False while the paper is still being carried to the desk: timers wait for it. */
  landed: boolean;
  /** Records the answer to the current question, worth `value` if right. The question stays up. */
  answer: (raw: string, ok: boolean, value: number) => void;
  /** Spike: takes a hint on the current question (its cost comes off the score at once; never below 0). Returns the cost. */
  hint: () => number;
  /**
   * The player is ready for the next question: applies `update` (under a page turn if the last answer
   * scored). After the last question the run is filed instead.
   */
  next: (update: () => void) => void;
}
