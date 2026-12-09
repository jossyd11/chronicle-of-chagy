/**
 * The offline writer: deterministic drafts built only from facts.json, the lore folder and the
 * shot library. Used when no LLM is configured, and as the baseline the LLM must beat. Every line
 * is assembled from real facts, so the claims guard has nothing to invent around.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Brand, Fact, FactsFile, Shot } from '../core/types.ts';
import { GAME_ROOT } from '../server/paths.ts';
import { hookBank, loreSections } from './context.ts';

const fact = (f: FactsFile, id: string): Fact | undefined => f.facts.find((x) => x.id === id);
const title = (s: string): string => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const pick = <T>(arr: T[], seed: number): T => arr[Math.abs(seed) % arr.length];

function seedOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Hooks: the Hook Bank first, then lines built from verified facts. */
export function hooks(f: FactsFile, n = 10, angle = ''): string[] {
  const bank = hookBank();
  const has = (id: string): boolean => fact(f, id)?.status === 'available';
  const built: string[] = [];
  if (has('feat-echo-shadow')) built.push('His shadow lags half a second behind.', 'Every move echoes. Half a second late.');
  if (has('feat-time-debt')) built.push('Time is a debt. CHAGY is overdrawn.', 'Every shot adds to the debt.');
  if (has('feat-materialize')) built.push('Weapons from thin air.', 'Seven weapons. Zero hesitation.');
  if (has('enemy-maru')) built.push('MARU came for him. Bad idea.');
  if (has('feat-tornado')) built.push('Outrun the tornado. Then the machines.');
  if (has('vehicle-crab')) built.push('He took the Robotic Crab. It has twin gatlings.');
  if (has('char-squirrel')) built.push('Free the Squirrel. He brought snacks.');
  if (has('char-pako')) built.push('PAKO thawed. CHAGY owes him a Christmas.');
  if (has('region-winter')) built.push('Pure Winter. Same debt, colder.');
  const all = [...bank, ...built];
  const s = seedOf(angle);
  return all.map((_, i) => all[(i + s) % all.length]).filter((v, i, a) => a.indexOf(v) === i).slice(0, n);
}

/** Short on-screen lines for a shot, from its tags and the facts. */
export function shotLine(shot: Shot): string {
  const t = new Set(shot.tags ?? []);
  if (t.has('echo')) return 'His shadow strikes half a second late';
  if (t.has('finisher')) return 'Brutes hit hard. CHAGY hits back';
  if (t.has('tornado')) return 'The tornado uproots trees';
  if (t.has('lightning')) return 'Lightning finds the machines';
  if (t.has('fire')) return 'The savanna burns';
  if (t.has('crab')) return 'Robotic Crab. Twin gatlings';
  if (t.has('chase')) return 'Hoverbike, full speed';
  if (t.has('rift')) return 'A Rift opens';
  if (t.has('winter')) return 'Pure Winter';
  if (t.has('waterfall')) return 'Find the waterfall';
  if (t.has('pako') && t.has('story')) return 'PAKO wakes up';
  if (t.has('pako')) return 'PAKO raises his Stasis Shield';
  if (t.has('squirrel')) return 'The Squirrel squad joins the fight';
  if (t.has('ensemble')) return 'CHAGY, PAKO and the Squirrel';
  if (t.has('combat')) return 'Weapons from thin air';
  return 'CHAGY in the Yawa Zone';
}

export function socialPost(brand: Brand, channel: string, angle: string, shot: Shot | null, f: FactsFile): { text: string; altText: string; hashtags: string[] } {
  const hook = pick(hooks(f, 12, angle + channel), seedOf(channel));
  const line = shot ? shotLine(shot) : 'Fight MARU\'s machines with weapons that materialize from thin air.';
  const cta = 'Play free in your browser';
  const tags = brand.hashtags.slice(0, 3);
  const link = brand.links.play;
  const bodies: Record<string, string> = {
    x: `${hook}\n\n${line}.\n\n${cta}: ${link}`,
    tiktok: `${hook} ${line}.`,
    instagram: `${hook}\n\n${line}. ${cta}, link in bio.`,
    telegram: `${hook}\n\n${line}. This is real gameplay from Chronicle of CHAGY.\n\n${cta}: ${link}`,
    discord: `**${hook}**\n${line}. Captured straight from the game.\n${cta}: ${link}`,
    youtube: `${hook} ${line}. ${cta}: ${link}`,
  };
  // CHAGY leads every post: name him if the hook does not
  for (const k of Object.keys(bodies)) if (!/CHAGY/.test(bodies[k])) bodies[k] = bodies[k].replace(hook, `${hook} CHAGY is in.`);
  const who = shot ? shot.cast.map((c) => (c.id === 'chagy' ? 'CHAGY' : c.id === 'pako' ? 'PAKO' : 'the Hedonistic Squirrel')).join(', ') : 'CHAGY';
  return {
    text: bodies[channel] ?? bodies.x,
    altText: shot ? `In-game frame from Chronicle of CHAGY: ${who}. ${shot.name}.` : 'In-game frame from Chronicle of CHAGY.',
    hashtags: tags,
  };
}

export function storeListing(brand: Brand, f: FactsFile): Record<string, string> {
  const weapons = f.facts.filter((x) => x.kind === 'weapon').map((x) => title(x.name));
  const powers = f.facts.filter((x) => x.kind === 'powerup').map((x) => title(x.name));
  const regions = f.facts.filter((x) => x.kind === 'region').map((x) => title(x.name.replace(/^THE /, '')));
  return {
    'app-name': 'Chronicle of CHAGY',
    'short-description': 'Your shadow lags. Time is a debt.',
    'long-description': [
      'You are CHAGY, a self-proclaimed mad scientist who opened a door in time. Now his shadow lags half a second behind him, and MARU\'s machines are hunting him.',
      '',
      'What you do:',
      `- Fight with weapons that materialize from thin air: ${weapons.join(', ')}.`,
      '- Dash, punch, swing, boost-hop, jump and levitate, and charge your visor beam.',
      `- Power-ups come from skill: ${powers.join(', ')}.`,
      '- Manage your Time Debt. Higher stages hit harder and score more. At 100, a Temporal Backlash hits back.',
      '- Ride buggies, hoverbikes and the Robotic Crab with its twin gatlings.',
      '- Free the Hedonistic Squirrel from Rift Cages and thaw PAKO from stasis. They fight beside you.',
      '- Survive storms, lightning, tornadoes and grass fires, from day to night.',
      `- Explore ${regions.slice(0, 6).join(', ')} and more.`,
      '- A new seeded Daily Challenge every day, with a share card for your run.',
      '',
      'Plays in landscape. Touch controls built in. Plays offline once installed.',
    ].join('\n'),
    'whats-new': 'First release on the Solana Mobile dApp Store.',
  };
}

export interface Article { title: string; description: string; sections: { heading: string; body: string }[]; markdown: string; sources: string[] }

const toMarkdown = (a: Omit<Article, 'markdown'>): string =>
  `# ${a.title}\n\n_${a.description}_\n\n${a.sections.map((s) => `## ${s.heading}\n\n${s.body}`).join('\n\n')}\n`;

/** A storyline article from one chapter of the story bible (the owner's own text, reshaped). */
export function storyArticle(chapter: number, f: FactsFile): Article {
  const secs = loreSections();
  const ch = secs.find((s) => s.chapter === chapter);
  if (!ch) throw new Error(`Chapter ${chapter} is not in context/lore/story-bible.md.`);
  const logline = secs.find((s) => /logline/i.test(s.title))?.body ?? '';
  const theme = secs.find((s) => /core theme/i.test(s.title))?.body.split('\n')[0] ?? '';
  const hook = hookBank()[chapter % Math.max(1, hookBank().length)] ?? '';
  const next = secs.find((s) => s.chapter === chapter + 1);
  const inGame: string[] = [];
  const add = (id: string, line: string): void => { if (fact(f, id)?.status === 'available') inGame.push(`- ${line}`); };
  add('feat-echo-shadow', 'The Echo Shadow is a power-up: it replays CHAGY\'s moves half a second late.');
  add('feat-time-debt', 'Time Debt rises with every weapon, dash and echo. At 100, a Temporal Backlash hits back.');
  add('feat-visor-beam', 'The visor beam grew from his surviving prototype lens.');
  add('enemy-maru', 'MARU waits at the end of the waves.');
  if (/squirrel/i.test(ch.body)) add('char-squirrel', 'The Hedonistic Squirrel\'s copies wait in Rift Cages; free them and they fight beside CHAGY.');
  if (/pako/i.test(ch.body)) add('char-pako', 'PAKO is frozen in a stasis bubble in the Yawa Zone. Thaw him and he joins the squad.');
  const planned = f.facts.filter((x) => x.status === 'planned' && new RegExp(x.name, 'i').test(ch.body));
  const sections = [
    { heading: 'The story so far', body: `${logline}\n\n${theme}`.trim() },
    { heading: `Chapter ${chapter}: ${ch.title}`, body: ch.body },
    { heading: 'Where you meet it in the game', body: inGame.join('\n') || 'This chapter sets up the world you play in.' },
    ...(planned.length ? [{ heading: 'Story, not gameplay (yet)', body: `${planned.map((p) => p.name).join(', ')} ${planned.length > 1 ? 'are' : 'is'} part of the story and not playable yet.` }] : []),
    ...(next ? [{ heading: 'Next', body: `Chapter ${chapter + 1}: ${next.title}.` }] : []),
  ];
  const a = { title: `CHAGY, Chapter ${chapter}: ${ch.title}`, description: hook || `Chapter ${chapter} of the Chronicle of CHAGY story.`, sections, sources: ['context/lore/story-bible.md'] };
  return { ...a, markdown: toMarkdown(a) };
}

/** A devlog from recent commits and the status doc. */
export function devlog(f: FactsFile, sinceDays = 21): Article & { sourceText: string } {
  let log: string[] = [];
  try {
    log = execFileSync('git', ['log', `--since=${sinceDays}.days`, '--no-merges', '--pretty=%s'], { cwd: GAME_ROOT }).toString().split('\n').filter(Boolean);
  } catch { /* not a git checkout */ }
  const groups: Record<string, string[]> = { Added: [], Fixed: [], Improved: [] };
  for (const s of log) {
    const m = /^(\w+)(?:\(([^)]+)\))?:\s*(.+)$/.exec(s);
    const msg = (m ? m[3] : s).replace(/\s+/g, ' ').trim();
    if (/kiro|contest|submission/i.test(msg)) continue;
    const kind = m?.[1] ?? '';
    (kind === 'feat' ? groups.Added : kind === 'fix' ? groups.Fixed : groups.Improved).push(msg.charAt(0).toUpperCase() + msg.slice(1));
  }
  const status = (() => {
    const p = path.join(GAME_ROOT, 'docs', 'STATUS.md');
    return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
  })();
  const notDone = [...status.matchAll(/NOT (?:done|built):\s*([^.]+)\./g)].map((m) => m[1].trim()).slice(0, 3);
  const sections = Object.entries(groups).filter(([, v]) => v.length).map(([k, v]) => ({ heading: k, body: v.slice(0, 12).map((x) => `- ${x}`).join('\n') }));
  if (!sections.length) sections.push({ heading: 'This week', body: 'Quiet week in the repo: no new commits in this window.' });
  sections.push({ heading: 'Still to come', body: notDone.length ? notDone.map((x) => `- ${x}`).join('\n') : '- See docs/STATUS.md for what is next.' });
  sections.push({ heading: 'Play it', body: 'CHAGY is playable now in the browser, and the Android build is headed to the Solana Mobile dApp Store.' });
  const a = { title: `CHAGY devlog: the last ${sinceDays} days`, description: `What changed in Chronicle of CHAGY, straight from the commit log (${log.length} commits).`, sections, sources: ['git log', 'docs/STATUS.md'] };
  void f;
  return { ...a, markdown: toMarkdown(a), sourceText: `window ${sinceDays} days, ${log.length} commits\n${log.join("\n")}\n${status}` };
}

/** A feature explainer for one fact. */
export function featureArticle(f: FactsFile, factId: string): Article {
  const x = fact(f, factId);
  if (!x) throw new Error(`Unknown fact ${factId}.`);
  if (x.status !== 'available') throw new Error(`${x.name} is planned; explainers only cover features in the game.`);
  const related = f.facts.filter((y) => y.kind === x.kind && y.id !== x.id && y.status === 'available').slice(0, 5);
  const sections = [
    { heading: 'What it is', body: `${title(x.name)}: ${x.detail ?? 'part of Chronicle of CHAGY today'}.` },
    { heading: 'How CHAGY uses it', body: x.kind === 'weapon' ? `Press ${x.detail?.replace('key ', '') ?? 'its number key'} to materialize it. Every weapon adds to CHAGY\'s Time Debt.` : x.kind === 'powerup' ? `Power-ups are earned by skill. ${title(x.name)} ${x.detail ? `${x.detail}` : 'changes how you play'}.` : 'Find it in the game and see it in the clips below.' },
    ...(related.length ? [{ heading: 'Related', body: related.map((r) => `- ${title(r.name)}`).join('\n') }] : []),
  ];
  const a = { title: `CHAGY and the ${title(x.name)}`, description: `How the ${title(x.name)} works in Chronicle of CHAGY.`, sections, sources: [`${x.source.file}:${x.source.line}`] };
  return { ...a, markdown: toMarkdown(a) };
}

export function faq(brand: Brand, f: FactsFile): { q: string; a: string }[] {
  const has = (id: string): boolean => fact(f, id)?.status === 'available';
  const items = [
    { q: 'What is Chronicle of CHAGY?', a: `A 3D action game. You play CHAGY, a mad scientist whose shadow lags half a second behind him, fighting MARU's machines.` },
    { q: 'Where can I play it?', a: `In your browser at ${brand.links.play}${has('platform-android') ? ', and on Android through the Solana Mobile dApp Store' : ''}.` },
    { q: 'What is the Echo Shadow?', a: 'A power-up. While it is active, CHAGY\'s shadow replays his moves, shots and dashes half a second late.' },
    { q: 'What is Time Debt?', a: 'Weapons, dashes and echoes add debt. Higher stages hit harder and score more. At 100 a Temporal Backlash hits back.' },
  ];
  if (has('char-squirrel')) items.push({ q: 'Who is the Hedonistic Squirrel?', a: 'A cyborg squirrel that MARU experimented on. Free his copies from Rift Cages and they fight beside CHAGY.' });
  if (has('char-pako')) items.push({ q: 'Who is PAKO?', a: 'An ex-mercenary frozen in stasis in the Yawa Zone. Thaw him and he joins CHAGY\'s squad behind his Stasis Shield.' });
  if (has('feat-touch')) items.push({ q: 'Does it work on phones?', a: 'Yes. Touch controls appear automatically. Play in landscape.' });
  items.push({ q: 'Is there anything to buy?', a: 'No. It is an action game you play for the fight and the story.' });
  return items;
}

/** On-screen captions for a cut, one per clip, from the shot lines plus a hook and the CTA. */
export function cutCaptions(shotsInCut: Shot[], hook: string, lengths: number[], cta: string): { start: number; end: number; text: string }[] {
  const out: { start: number; end: number; text: string }[] = [];
  let t = 0;
  shotsInCut.forEach((s, i) => {
    const d = lengths[i];
    out.push({ start: +t.toFixed(3), end: +(t + d).toFixed(3), text: i === 0 ? hook : shotLine(s) });
    t += d;
  });
  void cta;
  return out;
}
