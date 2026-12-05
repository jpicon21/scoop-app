import type { Mode } from '../../shared/types';
import { CAPS } from '../../shared/game';

/** Each game's name, letter, icon (beside its name, and on the leaderboard for the games a player filed) and color (its part of a leaderboard bar). */
export const MODES: { id: Mode; sec: string; nm: string; letter: string; icon: string; color: string }[] = [
  { id: 'hot', sec: 'Section A', nm: "What's Hot", letter: 'A', icon: '🔥', color: '#ef7d1a' },
  { id: 'pulse', sec: 'Section B', nm: 'Pulse', letter: 'B', icon: '💓', color: '#e0458f' },
];
/** The day's leaderboard's name on its page (the menu just says Leaderboard). */
export const BOARD_NAME = 'Top Bylines';

export const modeInfo = (m: Mode) => MODES.find((x) => x.id === m)!;

/**
 * How each section works: a few short lines under its headline, read in seconds. What each answer is worth
 * isn't spelled out here: the intro shows the scoring legend under the last line.
 */
export const RULES: Record<Mode, { h: string; points: string[] }> = {
  hot: {
    h: 'Hottest read',
    points: [
      'You get a category, like movies or athletes, with what counts under it.',
      "Name anything in it that people read about on Wikipedia yesterday. 25 seconds, as many guesses as you like.",
      `${CAPS.hot} questions. The higher your answer ranks, the more it’s worth:`,
    ],
  },
  pulse: {
    h: 'Higher or lower?',
    points: [
      'Did the next topic get more or fewer views than this one yesterday? No timer.',
      `${CAPS.pulse} guesses. Each right guess in a row is worth more, and a miss resets the streak:`,
    ],
  },
};
