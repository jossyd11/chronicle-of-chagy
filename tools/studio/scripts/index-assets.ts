/** Indexes the game's real assets and owner uploads into data/assets.json with rights status. */
import { indexAssets } from '../server/assets.ts';

const list = await indexAssets();
const by: Record<string, number> = {};
for (const a of list) by[`${a.type}/${a.rights}`] = (by[`${a.type}/${a.rights}`] ?? 0) + 1;
console.log(`assets: ${list.length} indexed`, by);
