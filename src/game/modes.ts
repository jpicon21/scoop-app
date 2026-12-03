import type { Mode } from '../../shared/types';

export const MODES: { id: Mode; sec: string; nm: string; letter: string }[] = [
  { id: 'hot', sec: 'Section A', nm: "What's Hot", letter: 'A' },
  { id: 'pulse', sec: 'Section B', nm: 'Pulse', letter: 'B' },
  { id: 'spike', sec: 'Section C', nm: 'Spike Detective', letter: 'C' },
];
export const modeInfo = (m: Mode) => MODES.find((x) => x.id === m)!;

export const RULES: Record<Mode, { h: string; steps: string[]; tip: string }> = {
  hot: {
    h: "Name what everyone's reading",
    steps: [
      'You get a category, like a movie or an athlete.',
      "Name anything in that category from yesterday's most-read list. You have 25 seconds per round.",
      'Every right answer turns a page. A wrong answer, or running out of time, ends your run.',
    ],
    tip: "Small typos are fine, and last names work for people. You can't use the same answer twice.",
  },
  pulse: {
    h: 'Higher or lower?',
    steps: [
      'You see a topic and how many people looked it up yesterday.',
      'Guess whether the next topic got more or fewer views.',
      'Every right guess turns a page. One wrong guess ends your run.',
    ],
    tip: 'No timer here. Take your time.',
  },
  spike: {
    h: 'Whose spike is this?',
    steps: [
      'You see a month of daily views for one mystery topic.',
      'Pick the topic that made that spike. When it peaked is your best clue.',
      'Every right pick turns a page. One wrong pick ends your run.',
    ],
    tip: 'No timer here. Think about what was in the news that day.',
  },
};
