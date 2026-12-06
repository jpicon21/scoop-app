import type { Mode } from '../../shared/types';
import { CAPS, HOT_SECONDS } from '../../shared/game';

/** Each game's name, letter, icon (beside its name, and on the leaderboard for the games a player filed) and color (its part of a leaderboard bar). */
export const MODES: { id: Mode; sec: string; nm: string; letter: string; icon: string; color: string }[] = [
  { id: 'hot', sec: 'Section A', nm: "What's Hot", letter: 'A', icon: '🔥', color: '#ef7d1a' },
  { id: 'pulse', sec: 'Section B', nm: 'Pulse', letter: 'B', icon: '💓', color: '#e0458f' },
];
/** The day's leaderboard's name on its page (the menu just says Leaderboard). */
export const BOARD_NAME = 'Top Bylines';

export const modeInfo = (m: Mode) => MODES.find((x) => x.id === m)!;

/**
 * How each section works: two short lines under its headline, read in seconds. What each answer is worth
 * isn't spelled out here: the intro shows the scoring legend under the last line.
 */
export const RULES: Record<Mode, { h: string; points: string[] }> = {
  hot: {
    h: 'Hottest read',
    points: [
      'We give you a category. You name what was most popular in it yesterday.',
      `You have ${HOT_SECONDS} seconds. ${CAPS.hot} questions. The closer to #1, the more points:`,
    ],
  },
  pulse: {
    h: 'Higher or lower?',
    points: [
      'We show you two topics. Guess if the second had more or fewer views.',
      `${CAPS.pulse} guesses. Each right one in a row is worth more:`,
    ],
  },
};
