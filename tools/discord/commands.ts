/**
 * The slash commands of the YAWA ZONE Discord app. One list for the registration script and for
 * the tests that check the bot answers every one. Names are lower case, 1 to 32 characters;
 * descriptions are at most 100 (Discord's limits).
 */
export interface SlashCommand {
  name: string;
  description: string;
  /** 1 = a slash command. */
  type: 1;
  /** Usable in a server only, never in direct messages. */
  contexts: [0];
}

export const COMMANDS: readonly SlashCommand[] = [
  { name: 'daily', description: "Today's Daily Challenge modifier", type: 1, contexts: [0] },
  { name: 'streamers', description: "This week's top Kick streamers on the public leaderboard", type: 1, contexts: [0] },
  { name: 'debt', description: 'Check your Time Debt for today (just for fun)', type: 1, contexts: [0] },
  { name: 'play', description: 'Links to play the game and set up the streamer kit', type: 1, contexts: [0] },
];
