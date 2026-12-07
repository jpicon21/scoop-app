// The site's public pages: each one's title and description, for the browser tab (src) and for crawlers and link
// previews, which don't run the app (the Worker writes them into the page it serves). Also the sitemap's list.
export interface PageMeta { title: string; description: string }

export const SITE_NAME = 'The Daily Scoop';
export const PAGES: Record<string, PageMeta> = {
  '/': {
    title: 'The Daily Scoop: the daily news game',
    description: "A free daily news game. Two quick games a day, built from what the world read yesterday: name what's hot, and guess higher or lower. New edition every day.",
  },
  '/about': {
    title: 'About The Daily Scoop: how the daily news game works',
    description: "What The Daily Scoop is, how to play What's Hot and Pulse, how scoring and titles work, and where each day's questions come from.",
  },
  '/contact': {
    title: 'Contact The Daily Scoop',
    description: 'How to reach The Daily Scoop: feedback, a wrong answer, account questions, or business and advertising.',
  },
  '/leaderboard': {
    title: "Top Bylines: today's leaderboard on The Daily Scoop",
    description: "Today's top scores on The Daily Scoop, for each game and for the whole edition, with a board for you and your friends.",
  },
  '/privacy': {
    title: 'Privacy on The Daily Scoop',
    description: 'What The Daily Scoop keeps about you and why, how ads and sign-in work, and where the questions come from.',
  },
};
