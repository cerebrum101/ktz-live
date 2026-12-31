#!/usr/bin/env node
// Refresh the committed fallback timetable from the live feed.
//
// The scheduled job that talks to bilet.railways.kz directly fails on GitHub
// runners because KTZ blocks their addresses. The Cloudflare Worker already
// fetches that board successfully from Cloudflare's network and serves it at
// FEED_URL, so the runner only has to read the feed and merge it into the
// seven-day window the page keeps as its offline fallback.
//
//   node scripts/merge-feed.js [feed.json] [docs/timetable.json]
//
// Nothing is written unless the feed parses, carries a day, and that day is
// newer than the newest day already stored.
const fs = require('fs');
const path = require('path');

const FEED_URL = process.env.KTZ_FEED_URL || 'https://ktz-live-feed.ataykimwork.workers.dev/timetable.json';
const WINDOW = 7;

function dayKey(day) {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(day.date || '');
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
}

function merge(oldData, feed) {
  if (!feed || !Array.isArray(feed.days) || !feed.days.length) {
    throw new Error('feed carries no days');
  }
  const incoming = feed.days.filter((d) => dayKey(d));
  if (!incoming.length) throw new Error('feed days have no usable date');

  const days = new Map();
  for (const d of oldData.days || []) if (dayKey(d)) days.set(dayKey(d), d);
  const newestOld = [...days.keys()].sort().pop() || '';
  for (const d of incoming) {
    const key = dayKey(d);
    if (key >= newestOld) days.set(key, d);
  }
  const kept = [...days.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-WINDOW);
  if (!kept.length) throw new Error('nothing survived the merge');

  const newest = kept[kept.length - 1][0];
  if (newest < newestOld) throw new Error(`merge would move backwards: ${newest} < ${newestOld}`);

  return {
    ...oldData,
    date: kept[kept.length - 1][1].date,
    updated: new Date().toISOString(),
    stations: feed.stations && feed.stations.length ? feed.stations : oldData.stations,
    source: feed.source || oldData.source,
    trains: kept[kept.length - 1][1].trains,
    days: kept.map(([, d]) => d),
  };
}

async function main() {
  const [feedPath, dataPath] = process.argv.slice(2);
  const target = dataPath || path.join(__dirname, '..', 'docs', 'timetable.json');
  const oldData = JSON.parse(fs.readFileSync(target, 'utf8'));
  const feed = feedPath
    ? JSON.parse(fs.readFileSync(feedPath, 'utf8'))
    : await (await fetch(FEED_URL, { signal: AbortSignal.timeout(45000) })).json();

  const merged = merge(oldData, feed);
  const changed = merged.date !== oldData.date || merged.days.length !== oldData.days.length;
  fs.writeFileSync(target, JSON.stringify(merged));
  console.log(changed
    ? `fallback refreshed: ${oldData.date} -> ${merged.date}, ${merged.days.length} days, ${merged.trains.length} trains`
    : `fallback already current: ${merged.date}`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`refresh failed, nothing written: ${err.message}`);
    process.exit(1);
  });
}

module.exports = { merge, dayKey };
