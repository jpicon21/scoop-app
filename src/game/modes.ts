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
 * How each section works: a few words a line, read at a glance. What each answer is worth isn't spelled out
 * here: the intro shows the scoring legend at the foot.
 */
export const RULES: Record<Mode, { h: string; points: string[] }> = {
  hot: {
    h: 'Hottest read',
    points: [
      'One category',
      'Name what was MOST POPULAR in it',
      `${HOT_SECONDS} seconds · ${CAPS.hot} questions`,
      'Closer to #1, higher points',
    ],
  },
  pulse: {
    h: 'Higher or lower?',
    points: [
      'Two topics',
      'Guess if the second is HIGHER or LOWER',
      `${CAPS.pulse} questions`,
      'Longer streak, higher points',
    ],
  },
};
