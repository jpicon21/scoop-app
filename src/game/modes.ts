import type { Mode } from '../../shared/types';

export const MODES: { id: Mode; sec: string; nm: string; letter: string }[] = [
  { id: 'hot', sec: 'Section A', nm: "What's Hot", letter: 'A' },
  { id: 'spike', sec: 'Section B', nm: 'Spike Detective', letter: 'B' },
  { id: 'pulse', sec: 'Section C', nm: 'Pulse', letter: 'C' },
];
/** The day's leaderboard's name on its page (the menu just says Leaderboard). */
export const BOARD_NAME = 'Top Bylines';

export const modeInfo = (m: Mode) => MODES.find((x) => x.id === m)!;

/** How each section works, as bullet points under its headline. */
export const RULES: Record<Mode, { h: string; points: string[] }> = {
  hot: {
    h: "Name what everyone's reading",
    points: [
      'You get a category, like a movie or an athlete.',
      "Name anything in that category from yesterday's most-read list. You have 25 seconds per question.",
      "The category's #1 most-read story is The Scoop, worth 75. After that it's how high up the list you are: top 0.1% scores 50, top 1% 35, top 5% 25, top 20% 10, and anything else on the list 5.",
      'Not on the list? It’s wiped and you keep guessing until time runs out. When time’s up, whatever is in the box is your answer.',
      'Misspelled? You’ll get a nudge to fix it. Last names work for people, and no repeats.',
      '8 questions, one run a day.',
    ],
  },
  spike: {
    h: 'Whose spike is this?',
    points: [
      'You see a month of daily views for one mystery story from yesterday’s most-read list.',
      'Under it, a few other stories big that day, often from the same category: clues, never the answer, and naming one scores nothing.',
      'Type the story you think made that spike. You have 30 seconds.',
      'The exact story scores 50. A story ranked near it on the list still scores: within 3 ranks 35, 10 ranks 25, 25 ranks 10, 50 ranks 5.',
      'A guess that wouldn’t score is wiped and you keep guessing until time runs out. When time’s up, whatever is in the box is your answer.',
      '8 spikes, one run a day.',
    ],
  },
  pulse: {
    h: 'Higher or lower?',
    points: [
      'You see a topic and how many people looked it up yesterday.',
      'Guess whether the next topic got more or fewer views. No timer.',
      'Right guesses in a row climb the ladder: 1st–2nd 5, 3rd 10, 4th 25, 5th–7th 35, 8th and on 50.',
      'A wrong guess resets your streak, and you carry on.',
      '12 guesses, one run a day. Go 12 for 12 to match a perfect What’s Hot.',
    ],
  },
};
