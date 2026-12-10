/** "Your sets": for each set, six slots that fill with the Memories found, and a button to replay a finished set's story. */
import { memoryByFile, type SetSlug } from '../core/market/memories';
import { setProgress } from '../core/market/sets';
import { S } from './strings';
import { el } from './ui';

export function renderSets(box: HTMLElement, owned: ReadonlySet<string>, onStory: (set: SetSlug) => void): void {
  const rows = setProgress(owned).map((p) => {
    const head = el('header', '', '');
    head.append(el('strong', '', S.sets.count(p.name, p.have, p.total)));
    if (p.complete) {
      head.append(el('span', 'tag new', S.sets.complete));
      const story = el('button', '', S.sets.story);
      story.type = 'button';
      story.addEventListener('click', () => onStory(p.set));
      head.append(story);
    }
    const slots = el('div', 'slots');
    for (const slot of p.slots) {
      if (slot.owned) {
        const img = el('img');
        img.src = `relics/${slot.file}.svg`;
        img.alt = slot.name;
        img.title = slot.name;
        slots.append(img);
      } else {
        const empty = el('span', 'slot', '?');
        empty.ariaLabel = S.sets.missing;
        slots.append(empty);
      }
    }
    const row = el('div', `set-row${p.complete ? ' done' : ''}`);
    row.append(head, slots);
    return row;
  });
  const knot = memoryByFile('the-knot');
  const knotRow = el('div', `set-row${owned.has('the-knot') ? ' done' : ''}`);
  const head = el('header', '');
  head.append(el('strong', '', S.sets.knot));
  if (owned.has('the-knot')) head.append(el('span', 'tag new', S.sets.knotTitle));
  const slots = el('div', 'slots');
  if (knot && owned.has('the-knot')) {
    const img = el('img');
    img.src = 'relics/the-knot.svg';
    img.alt = knot.name;
    img.title = knot.name;
    slots.append(img);
  } else {
    const empty = el('span', 'slot', '?');
    empty.ariaLabel = S.sets.missing;
    slots.append(empty);
  }
  knotRow.append(head, slots);
  box.replaceChildren(...rows, knotRow);
}
