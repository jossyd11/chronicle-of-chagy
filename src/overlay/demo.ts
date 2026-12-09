import { DEFAULT_SHOW, type AlertKind, type OverlayAlert, type OverlayFeed } from '../core/kick/overlayState';
import { POLL_OPTIONS } from '../core/kick/poll';

/**
 * A made-up channel for overlay.html?demo: what the overlay looks like during a busy run,
 * without Kick or the game. Each next() is one second later.
 */
export function demoFeed(): { next(): OverlayFeed } {
  let t = 0;
  let score = 18_400;
  let hp = 82;
  const alerts: OverlayAlert[] = [];
  const script: [number, AlertKind, string, string][] = [
    [2, 'follow', 'NEW FOLLOWER', '@NeonFox joined the zone'],
    [5, 'effect', 'ROBOT SWARM', 'by @Glitchy'],
    [9, 'sub', 'NEW SUBSCRIBER', '@TealTiger · supply drop incoming'],
    [12, 'effect', 'SUPPLY DROP', 'by @TealTiger'],
    [16, 'kicks', '500 KICKS', '@BigGifter sent an ELITE SWARM'],
    [19, 'effect', 'ELITE SWARM', 'by @BigGifter'],
    [24, 'reward', 'CHANNEL REWARD', '@ChronoCat · REPAIR SURGE'],
    [31, 'vote', 'CHAT VOTED', 'ROBOT SWARM · 23 votes'],
    [36, 'gift', '5 GIFTED SUBS', '@Riftwalker · 3 supply drops'],
    [44, 'rank', 'NEW WEEKLY BEST', '#3 of 41 streamers · 24,950'],
  ];
  return {
    next(): OverlayFeed {
      t = (t + 1) % 50;
      score += 60 + Math.floor(Math.random() * 140);
      hp = Math.max(18, Math.min(100, hp + (Math.random() < 0.5 ? -7 : 5)));
      for (const [at, kind, title, sub] of script) if (at === t) alerts.push({ id: `demo-${Date.now()}-${at}`, kind, title, sub, at: Date.now() });
      while (alerts.length > 8) alerts.shift();
      const pollOpen = t >= 2 && t < 31;
      const votes = [Math.floor(t * 0.4), Math.floor(t * 0.75), Math.floor(t * 0.3)];
      return {
        state: {
          v: 1,
          at: Date.now(),
          chatOn: true,
          daily: false,
          run: { playing: true, score, tier: 4, region: 'OLD CAMPUS', hp, seconds: 312 + t },
          poll: pollOpen ? { options: POLL_OPTIONS.map((o, i) => ({ label: o.label, votes: votes[i] })), secondsLeft: 31 - t, total: votes.reduce((a, b) => a + b, 0) } : null,
          cooldowns: { heal: t % 25 < 10 ? 10 - (t % 25) : 0, swarm: 0, power: t % 30 < 18 ? 18 - (t % 30) : 0 },
          alerts: [...alerts],
          show: DEFAULT_SHOW,
        },
        streamer: { name: 'ZoneQueen', slug: 'zonequeen', avatar: '' },
        live: true,
        rank: { rank: 3, best: 24_950, of: 41 },
        supporters: [
          { name: 'BigGifter', amount: 2400 },
          { name: 'NeonFox', amount: 900 },
          { name: 'Zappy', amount: 500 },
          { name: 'EchoKid', amount: 250 },
        ],
        site: location.origin,
      };
    },
  };
}
