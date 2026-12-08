export const BOT_NAME = 'FeedPulse';

export const DEFAULT_FEED = { url: 'https://blog.google/rss/', title: 'News from Google' };

export const LIMITS = {
  maxFeedsPerUser: 25,
  digestPartSize: 6,        // stories per Telegram message (long digests are split into parts)
  itemAgeMaxDays: 10,       // never ingest stories older than this
  itemRetentionDays: 45,    // delete stories older than this
  feedStaleSecs: 2 * 3600,  // poll a feed when it has not been checked for this long
  pollBatch: 6,             // feeds per pollFeeds run (it re-enqueues itself for the rest)
  dispatchBatch: 15,        // users per dispatch run (it re-enqueues itself for the rest)
  retrySecs: 30 * 60,       // retry delay after a failed digest
  maxXmlChars: 2_000_000,
};

// Widgets are currently refused for most bots by Telegram production; we probe and cache the result.
export const WIDGETS_ENABLED = true;
export const WIDGET_RECHECK_SECS = 6 * 3600;

export const STORY_CHOICES = [3, 5, 8, 10];
export const HOURS = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22];
export const TZ_OFFSETS = [-480, -420, -360, -300, -240, -180, 0, 60, 120, 180, 210, 240, 270, 300, 330, 345, 360, 420, 480, 540, 600, 720];

export const CATALOG = [
  { emoji: '🌐', title: 'News from Google', url: 'https://blog.google/rss/', blurb: 'Products, AI and company news' },
  { emoji: '☁️', title: 'Cloudflare Blog', url: 'https://blog.cloudflare.com/rss/', blurb: 'Edge, security and performance' },
  { emoji: '🐙', title: 'GitHub Blog', url: 'https://github.blog/feed/', blurb: 'Dev tools and open source' },
  { emoji: '🟠', title: 'Hacker News', url: 'https://hnrss.org/frontpage', blurb: 'The dev web front page' },
  { emoji: '📱', title: 'The Verge', url: 'https://www.theverge.com/rss/index.xml', blurb: 'Tech, science and culture' },
  { emoji: '📺', title: 'BBC News', url: 'https://feeds.bbci.co.uk/news/rss.xml', blurb: 'World headlines' },
  { emoji: '🚀', title: 'TechCrunch', url: 'https://techcrunch.com/feed/', blurb: 'Startups and venture' },
  { emoji: '🎨', title: 'CSS-Tricks', url: 'https://css-tricks.com/feed/', blurb: 'Front-end craft' },
];

export const SECTION_EMOJIS = ['🌐', '⚡', '🔭', '🧭', '🛰', '🧪', '🎯', '🪐'];
