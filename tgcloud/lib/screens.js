// Pure view layer: every function returns { doc, kb } (rich document + colored inline keyboard).
// Colors: primary (blue) = navigation, success (green) = add / on / confirm, danger (red) = remove / pause.
import {
  H1, H2, H3, P, QUOTE, ASIDE, FOOT, HR, UL, IMG, DETAILS, TABLE, BTNS,
  b, i, code, link, tm, h, raw, btn, urlBtn, copyBtn, markup,
} from './doc.js';
import { BOT_NAME, CATALOG, HOURS, TZ_OFFSETS, STORY_CHOICES, SECTION_EMOJIS, LIMITS, DEFAULT_FEED } from './config.js';
import { clip, chunk, plural, hostOf, fmtDate, fmtDateTime, fmtOffset, fmtHour, hashtag, esc, escAttr } from './util.js';

const onOff = (v) => (v ? 'On ✅' : 'Off');
export const scheduleLabel = (u) => (u.deliverHour == null ? 'Every 24 hours' : `Daily at ${fmtHour(u.deliverHour)} · ${fmtOffset(u.tzMin)}`);
const nextLabel = (u) => (u.paused ? raw('Paused ⏸') : tm(u.nextDigestAt, 'wDt', fmtDateTime(u.nextDigestAt)));
const ago = (t) => (t ? tm(t, 'r', fmtDate(t)) : 'never');

// ── onboarding & home ──────────────────────────────────────────
export function welcomeScreen({ user, feed, latest = [] }) {
  const doc = [
    H1(`📡 ${BOT_NAME}`),
    P(h`Hi ${user.firstName || 'there'}! I turn the noisy web into <b>one calm digest every 24 hours</b>.`),
    ASIDE('Never miss a story. Never get spammed.'),
    H3('✨ How it works'),
    UL([h`➕ Send me any <b>website or feed link</b>`, h`🛰 I watch every feed for you, all day`, h`📰 You get a single beautiful digest every 24h`]),
  ];
  if (feed) {
    doc.push(HR(), P(h`🎁 To get you started I subscribed you to ${b(feed.title || DEFAULT_FEED.title)}.`));
    if (latest.length) doc.push(DETAILS('🔥 Latest stories', [UL(latest.map((x) => link(clip(x.title, 90), x.link || feed.url)))], true));
  }
  doc.push(FOOT(h`Your first digest arrives ${tm(user.nextDigestAt, 'r', 'in 24 hours')}`));
  return { doc, kb: homeKb(user) };
}

export function homeKb(user) {
  return markup([
    [btn('📚 My Feeds', 'm:list:0', 'primary'), btn('➕ Add Feed', 'm:add', 'success')],
    [btn('📰 Digest Now', 'd:now', 'primary'), btn('🧭 Discover', 'm:disc', 'primary')],
    [btn('⚙️ Settings', 'm:set'), user.paused ? btn('▶️ Resume', 'u:resume', 'success') : btn('⏸ Pause', 'u:pause', 'danger')],
  ]);
}

export function homeScreen({ user, subCount }) {
  const doc = [
    H1(`📡 ${BOT_NAME}`),
    P(h`Hey ${user.firstName || 'there'} — here's your newsroom at a glance.`),
    TABLE([
      ['📚 Subscriptions', `${subCount} ${plural(subCount, 'feed')}`],
      ['⏰ Next digest', nextLabel(user)],
      ['🗓 Schedule', scheduleLabel(user)],
      ['📰 Per feed', `${user.maxItems} stories`],
    ]),
    QUOTE('Tip: send me any website or feed link and I will subscribe you.'),
  ];
  return { doc, kb: homeKb(user) };
}

export function helpScreen() {
  const doc = [
    H1(`💡 How ${BOT_NAME} works`),
    P('Subscribe to blogs, news sites and podcasts. I check them all day and send you everything new in one tidy message every 24 hours — and stay quiet on days with nothing new.'),
    DETAILS('⌨️ Commands', [UL([
      h`${code('/add')} — add a feed or website link`, h`${code('/list')} — manage subscriptions`, h`${code('/digest')} — get your digest now`,
      h`${code('/discover')} — popular feeds`, h`${code('/brief')} — headline widget`, h`${code('/settings')} — time, timezone, style`,
    ])], true),
    DETAILS('🎯 Tips', [UL([
      'Paste a normal website URL — I will find its feed automatically.',
      'Pick a delivery hour and timezone in Settings to get your digest at breakfast.',
      'Use ⏸ Pause when you are on holiday; nothing is lost, you can catch up with /digest.',
    ])]),
    FOOT('Rich text, colored buttons and widgets are native Telegram features ✨'),
  ];
  return { doc, kb: markup([[btn('🏠 Home', 'm:home', 'primary')]]) };
}

export const addPromptScreen = () => ({
  doc: [H2('➕ Add a feed'), P(h`Send me a <b>website</b> or <b>feed link</b> — for example ${code('blog.google/rss')} — and I will do the rest.`),
    FOOT(`Up to ${LIMITS.maxFeedsPerUser} feeds per account`)],
  kb: markup([[btn('🧭 Browse popular feeds', 'm:disc', 'primary')], [btn('✖️ Cancel', 'm:home')]]),
});

export const hintScreen = () => ({
  doc: [P(h`🤔 I didn't recognise that. Send me a <b>website or feed link</b> to subscribe, or pick an action below.`)],
  kb: markup([[btn('➕ Add Feed', 'm:add', 'success'), btn('🏠 Home', 'm:home', 'primary')]]),
});

// ── feeds ──────────────────────────────────────────────────────
export function listScreen({ rows, page, pageSize = 6 }) {
  if (!rows.length) {
    return {
      doc: [H2('📚 My Feeds'), P('You have no subscriptions yet.'), ASIDE('Start with one tap — or send me a link.')],
      kb: markup([[btn('🧭 Discover', 'm:disc', 'primary'), btn('➕ Add Feed', 'm:add', 'success')], [btn('🏠 Home', 'm:home')]]),
    };
  }
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  page = Math.min(Math.max(page, 0), pages - 1);
  const view = rows.slice(page * pageSize, page * pageSize + pageSize);
  const dot = (r) => (r.failCount >= 3 ? '⚠️' : '🟢');
  const doc = [
    H2('📚 My Feeds'),
    P(h`${rows.length} ${plural(rows.length, 'subscription')} · tap a feed to manage it`),
    UL(view.map((r) => h`${dot(r)} ${b(clip(r.title || hostOf(r.url), 60))} — ${hostOf(r.siteUrl || r.url)}`)),
  ];
  const kbRows = view.map((r) => [btn(`${dot(r)} ${clip(r.title || hostOf(r.url), 34)}`, `f:v:${r.feedId}`, 'primary')]);
  if (pages > 1) kbRows.push([btn('‹ Prev', `m:list:${Math.max(0, page - 1)}`), btn(`${page + 1}/${pages}`, 'noop'), btn('Next ›', `m:list:${Math.min(pages - 1, page + 1)}`)]);
  kbRows.push([btn('➕ Add Feed', 'm:add', 'success'), btn('🏠 Home', 'm:home')]);
  return { doc, kb: markup(kbRows) };
}

export function feedScreen({ feed, sub, latest = [] }) {
  const healthy = feed.failCount < 3;
  const doc = [
    H2(`🔹 ${feed.title || hostOf(feed.url)}`),
    TABLE([
      ['🌐 Site', link(hostOf(feed.siteUrl || feed.url), feed.siteUrl || feed.url)],
      ['🔗 Feed', code(clip(feed.url, 60))],
      ['📅 Subscribed', tm(sub.createdAt, 'D', fmtDate(sub.createdAt))],
      ['🛰 Last checked', ago(feed.lastPolledAt)],
      ['❤️ Status', healthy ? 'Healthy' : '⚠️ Having trouble'],
    ]),
  ];
  if (latest.length) doc.push(DETAILS('🔥 Latest stories', [UL(latest.map((x) => link(clip(x.title, 90), x.link || feed.url)))]));
  const kb = markup([
    [urlBtn('🌐 Open site', feed.siteUrl || feed.url), copyBtn('📋 Copy feed URL', feed.url)],
    [btn('🔕 Unsubscribe', `f:rm:${feed.id}`, 'danger'), btn('⬅️ Back', 'm:list:0', 'primary')],
  ]);
  return { doc, kb };
}

export const removeConfirmScreen = (feed) => ({
  doc: [H2('🔕 Unsubscribe?'), P(h`You will stop receiving stories from ${b(feed.title || hostOf(feed.url))}.`)],
  kb: markup([[btn('✅ Yes, unsubscribe', `f:rmok:${feed.id}`, 'danger')], [btn('↩️ Keep it', `f:v:${feed.id}`, 'success')]]),
});

export function feedAddedScreen({ feed, latest = [], user }) {
  const doc = [
    H2('✅ Subscribed'),
    P(h`${b(feed.title || hostOf(feed.url))} · ${hostOf(feed.siteUrl || feed.url)}`),
  ];
  if (latest.length) doc.push(DETAILS('🔥 Latest stories', [UL(latest.map((x) => link(clip(x.title, 90), x.link || feed.url)))], true));
  doc.push(FOOT(h`New stories arrive in your digest ${user.paused ? raw('once you resume') : tm(user.nextDigestAt, 'wDt', fmtDateTime(user.nextDigestAt))}`));
  return { doc, kb: markup([[btn('📚 My Feeds', 'm:list:0', 'primary'), btn('➕ Add another', 'm:add', 'success')], [btn('🔕 Unsubscribe', `f:rm:${feed.id}`, 'danger'), btn('🏠 Home', 'm:home')]]) };
}

export const alreadyScreen = (feed) => ({
  doc: [H2('👌 Already subscribed'), P(h`You already follow ${b(feed.title || hostOf(feed.url))}.`)],
  kb: markup([[btn('📚 My Feeds', 'm:list:0', 'primary'), btn('🏠 Home', 'm:home')]]),
});

export const limitScreen = () => ({
  doc: [H2('🧺 Feed limit reached'), P(`You can follow up to ${LIMITS.maxFeedsPerUser} feeds. Unsubscribe from one to add another.`)],
  kb: markup([[btn('📚 My Feeds', 'm:list:0', 'primary')]]),
});

const ERRORS = {
  BAD_URL: ['🔗 That link looks off', "I couldn't read that as a web address."],
  UNREACHABLE: ['📡 I could not reach that site', 'The server did not answer — it may be down or blocking bots.'],
  NOT_A_FEED: ['🕵️ No feed found', "That page doesn't seem to offer an RSS or Atom feed."],
};
export function errorScreen(code_, input) {
  const [title, text] = ERRORS[code_] || (String(code_).startsWith('HTTP_') ? ['⚠️ The site returned an error', `It answered with status ${String(code_).slice(5)}.`] : ERRORS.NOT_A_FEED);
  return {
    doc: [H2(title), P(text), input ? QUOTE(clip(String(input), 120)) : P(''), DETAILS('💡 Try this', [UL(['Paste the exact feed URL (often ending in /feed, /rss or .xml).', 'Or paste the site’s home page — I look for the feed automatically.'])], true)].filter((k) => k.k !== 'p' || k.t),
    kb: markup([[btn('🧭 Discover', 'm:disc', 'primary'), btn('🏠 Home', 'm:home')]]),
  };
}

export function discoverScreen({ subscribedUrls = [] }) {
  const has = new Set(subscribedUrls);
  const doc = [H1('🧭 Discover'), P('Tap to subscribe in one go.'), UL(CATALOG.map((c) => h`${c.emoji} ${b(c.title)} — ${c.blurb}`))];
  const rows = chunk(CATALOG.map((c, n) => (has.has(c.url) ? btn(`✅ ${c.title}`, `a:c:${n}`, 'success') : btn(`➕ ${c.title}`, `a:c:${n}`, 'primary'))), 2);
  rows.push([btn('🏠 Home', 'm:home')]);
  return { doc, kb: markup(rows) };
}

// ── settings ───────────────────────────────────────────────────
export function settingsScreen(u) {
  const doc = [
    H2('⚙️ Settings'),
    TABLE([
      ['⏰ Delivery', scheduleLabel(u)],
      ['📰 Stories per feed', String(u.maxItems)],
      ['📝 Summaries', onOff(u.showSummary)],
      ['🖼 Images', onOff(u.showImages)],
      ['🧩 Widget brief', onOff(u.showWidget)],
      ['🔔 Status', u.paused ? 'Paused ⏸' : 'Active'],
    ]),
    FOOT(h`Next digest ${nextLabel(u)}`),
  ];
  const t = (label, on, data) => btn(`${label}: ${on ? 'On' : 'Off'}`, data, on ? 'success' : undefined);
  const kb = markup([
    [btn('⏰ Delivery time', 'm:hr', 'primary'), btn('🌍 Timezone', 'm:tz', 'primary')],
    [btn(`📰 Stories: ${u.maxItems}`, 's:items', 'primary'), t('📝 Summaries', u.showSummary, 's:sum')],
    [t('🖼 Images', u.showImages, 's:img'), t('🧩 Widget', u.showWidget, 's:wdg')],
    [btn('⬅️ Back', 'm:home')],
  ]);
  return { doc, kb };
}

export function hoursScreen(u) {
  const doc = [H2('⏰ Delivery time'), P(h`Pick the hour your digest should arrive (${b(fmtOffset(u.tzMin))}). Wrong timezone? Change it first.`),
    FOOT(`Currently: ${scheduleLabel(u)}`)];
  const cells = HOURS.map((x) => (u.deliverHour === x ? btn(`✅ ${fmtHour(x)}`, `s:hr:${x}`, 'success') : btn(fmtHour(x), `s:hr:${x}`)));
  const rows = chunk(cells, 4);
  rows.push([btn(u.deliverHour == null ? '✅ Rolling 24h' : '🔁 Rolling 24h', 's:hr:r', u.deliverHour == null ? 'success' : 'primary')]);
  rows.push([btn('🌍 Timezone', 'm:tz', 'primary'), btn('⬅️ Back', 'm:set')]);
  return { doc, kb: markup(rows) };
}

export function tzScreen(u) {
  const doc = [H2('🌍 Timezone'), P('Choose your UTC offset. Dhaka is UTC+6, London UTC, New York UTC-5.'), FOOT(`Currently: ${fmtOffset(u.tzMin)}`)];
  const cells = TZ_OFFSETS.map((m) => (u.tzMin === m ? btn(`✅ ${fmtOffset(m)}`, `s:tz:${m}`, 'success') : btn(fmtOffset(m), `s:tz:${m}`)));
  const rows = chunk(cells, 3);
  rows.push([btn('⬅️ Back', 'm:set', 'primary')]);
  return { doc, kb: markup(rows) };
}

// ── digest ─────────────────────────────────────────────────────
const sectionEmoji = (feedId) => SECTION_EMOJIS[feedId % SECTION_EMOJIS.length];

export function digestNavKb(user) {
  return markup([
    [btn('📚 My Feeds', 'n:list', 'primary'), btn('➕ Add Feed', 'n:add', 'success')],
    [btn('⚙️ Settings', 'n:set'), user.paused ? btn('▶️ Resume', 'u:resume:n', 'success') : btn('⏸ Pause', 'u:pause:n', 'danger')],
  ]);
}

/**
 * sections: [{ feedId, title, site, count, more, items: [{ title, link, summary, image, author, tags[], publishedAt }] }]
 * Returns an array of rich documents (one per Telegram message).
 */
export function digestDocs({ sections, total, now, user, latestMode = false }) {
  const flat = [];
  for (const s of sections) s.items.forEach((it, n) => flat.push({ s, it, first: n === 0, last: n === s.items.length - 1 }));
  const pages = chunk(flat, LIMITS.digestPartSize);
  return pages.map((pg, pi) => {
    const d = [];
    if (pi === 0) {
      d.push(H1(latestMode ? '🔎 Latest from your feeds' : '📰 Your Daily Digest'));
      d.push(P(h`🗓 ${tm(now, 'wD', fmtDate(now))} · ${b(total)} ${latestMode ? 'recent' : 'new'} ${plural(total, 'story', 'stories')} from ${b(sections.length)} ${plural(sections.length, 'feed')}`));
      d.push(HR());
    } else d.push(FOOT(`Part ${pi + 1} of ${pages.length}`));
    let cur = null;
    for (const e of pg) {
      const { s, it } = e;
      if (cur !== s.feedId) {
        d.push(H2(`${sectionEmoji(s.feedId)} ${clip(s.title, 60)}`));
        cur = s.feedId;
      }
      if (e.first && user.showImages && it.image) d.push(IMG(it.image));
      d.push(P(b(it.link ? link(clip(it.title, 140), it.link) : clip(it.title, 140))));
      if (user.showSummary && it.summary) d.push(QUOTE(clip(it.summary, 320), { expandable: true }));
      const meta = [h`🕒 ${tm(it.publishedAt, 'r', fmtDate(it.publishedAt))}`];
      if (it.author) meta.push(h`✍️ ${clip(it.author, 40)}`);
      const tags = (it.tags || []).map(hashtag).filter(Boolean).slice(0, 3);
      if (tags.length) meta.push(raw(esc(tags.join(' '))));
      d.push(FOOT(raw(meta.map((m) => m.toString()).join(' · '))));
      if (it.link) d.push(BTNS([{ text: '📖 Read', url: it.link, style: 'primary' }, { text: '🔗 Copy link', copy: it.link }]));
      if (e.last && s.more > 0) d.push(P(i(`+${s.more} more ${plural(s.more, 'story', 'stories')} in ${clip(s.title, 40)}`)));
    }
    if (pi === pages.length - 1) {
      d.push(HR());
      d.push(FOOT(h`${BOT_NAME} · next digest ${user.paused ? raw('paused') : tm(user.nextDigestAt, 'wDt', fmtDateTime(user.nextDigestAt))}`));
    }
    return d;
  });
}

export const emptyDigestScreen = ({ user, hasSubs }) => ({
  doc: hasSubs
    ? [H2('☕ All caught up'), P('No new stories since your last digest.'), ASIDE('Quiet news day.'),
      FOOT(h`Next digest ${tm(user.nextDigestAt, 'wDt', fmtDateTime(user.nextDigestAt))}`)]
    : [H2('📭 Nothing to read yet'), P('Subscribe to a feed and your digest will appear here.')],
  kb: markup([[btn('➕ Add Feed', 'm:add', 'success'), btn('🧭 Discover', 'm:disc', 'primary')], [btn('🏠 Home', 'm:home')]]),
});

// ── brief (widget fallback card) ───────────────────────────────
export function briefScreen({ stories, total, now, note }) {
  const doc = [H2(h`🧩 Daily Brief · ${tm(now, 'D', fmtDate(now))}`), P(h`${b(total)} ${plural(total, 'story', 'stories')} worth a look`)];
  doc.push(UL(stories.map((s) => h`${b(link(clip(s.title, 80), s.link || '#'))} — ${i(clip(s.feed, 24))}`)));
  if (note) doc.push(QUOTE(note));
  return { doc, kb: markup([[btn('📰 Full digest', 'd:now', 'primary'), btn('🏠 Home', 'm:home')]]) };
}

/**
 * Telegram widget (Bot API 10.4): one self-contained HTML document, <=32 KB and <=4 KB zlib-compressed,
 * sandboxed, no network. Static (no requests): collapsible headlines that open the story on tap.
 */
export function briefWidgetHtml({ stories, total, now }) {
  const rows = stories.slice(0, 5).map((s, n) => {
    const u = s.link && s.link.length <= 240 && /^https:\/\//i.test(s.link) ? s.link : '';
    return `<details${n === 0 ? ' open' : ''}><summary>${esc(clip(s.title, 80))}</summary>` +
      (s.summary ? `<p>${esc(clip(s.summary, 130))}</p>` : '') +
      `<span class=m>${esc(clip(s.feed, 24))}</span>${u ? ` <button data-u="${escAttr(u)}">Read ↗</button>` : ''}</details>`;
  }).join('');
  return `<style>body{margin:0;padding:12px 14px 6px}h3{margin:0 0 6px;display:flex;justify-content:space-between;align-items:baseline;font-size:1.05em}` +
    `.n,.m{font-size:12px;color:var(--tg-theme-hint-color)}details{padding:8px 0;border-top:1px solid var(--tg-theme-section-separator-color)}` +
    `summary{list-style:none;font-weight:600;line-height:1.3}summary::before{content:"▸ ";color:var(--tg-theme-button-color)}details[open] summary::before{content:"▾ "}` +
    `p{margin:6px 0 8px;font-size:.92em;color:var(--tg-theme-subtitle-text-color)}button{font-size:13px;padding:5px 12px;margin-left:6px}</style>` +
    `<h3><span>📰 Daily Brief</span><span class=n>${esc(fmtDate(now))} · ${total} new</span></h3>${rows}` +
    `<script>var W=window.TelegramWidget;document.addEventListener('click',function(e){var u=e.target.getAttribute&&e.target.getAttribute('data-u');if(u&&W)W.openLink(u)});if(W)W.ready()</script>`;
}
