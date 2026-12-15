/**
 * Prints the usage-counts report (docs/ANALYTICS.md). Run `npm run analytics:report [-- --days=30]`.
 * Needs ANALYTICS_REPORT_KEY in the environment: the same secret set on Netlify. It is sent only
 * in an Authorization header to the site, and is never printed.
 */
import process from 'node:process';
import type { Summary } from '../../src/core/analytics/report';

const SITE = 'https://yawazoneera.netlify.app';
const key = process.env.ANALYTICS_REPORT_KEY;
if (!key) {
  console.error('analytics: set ANALYTICS_REPORT_KEY (the secret you set on Netlify).');
  process.exit(2);
}
const days = Math.min(Math.max(Number((process.argv.find((a) => a.startsWith('--days=')) ?? '').slice(7)) || 30, 1), 120);

const res = await fetch(`${SITE}/api/a/report?days=${days}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
if (!res) {
  console.error('analytics: the site could not be reached.');
  process.exit(1);
}
if (res.status === 404) {
  console.error('analytics: the report answered 404. The key is wrong, or ANALYTICS_REPORT_KEY is not set on Netlify (or the site is not redeployed since).');
  process.exit(1);
}
if (!res.ok) {
  console.error(`analytics: the report answered ${res.status}.`);
  process.exit(1);
}
const { today, summary: s } = (await res.json()) as { today: string; summary: Summary };

const pct = (v: number | null): string => (v === null ? 'not enough data yet' : `${(v * 100).toFixed(1)}%`);
const num = (v: number | null, d = 1): string => (v === null ? 'not enough data yet' : v.toFixed(d));

console.log(`YAWA ZONE usage counts · last ${s.days} day(s) with data · to ${today} (UTC)`);
console.log('Only visitors who chose to share counts are included. These numbers describe them, not all visitors.\n');
console.log(`Active installs per day (mean)     ${num(s.avgDau)}`);
console.log(`New installs                       ${s.newInstalls}`);
console.log(`Visits                             ${s.sessions}`);
console.log(`Friend links opened                ${s.linkOpens}`);
console.log(`Runs started / daily               ${s.runsStarted} / ${s.dailyRunsStarted}`);
console.log(`Runs ended, win rate               ${s.runsEnded}, ${pct(s.winRate)}`);
console.log(`Started a run within 60 s          ${pct(s.activation60)}`);
console.log(`Shares per 100 runs                ${num(s.sharesPer100Runs)}`);
console.log(`Came back the next day (D1)        ${pct(s.retentionD1)}`);
console.log(`Came back after 7 days (D7)        ${pct(s.retentionD7)}`);
console.log('\nVisits by origin:');
for (const r of s.sessionsByRef.slice(0, 15)) console.log(`  ${String(r.sessions).padStart(6)}  ${r.ref}`);
