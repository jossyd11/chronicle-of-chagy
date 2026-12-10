/** The story card: three panels, played when a set is complete. Native <dialog>, so Escape closes it and focus stays inside. */
import type { BubbleAudio } from '../audio/bubbleAudio';
import { SETS, type SetSlug } from '../core/market/memories';
import { SET_REWARDS } from '../core/market/sets';
import { S, STORY } from './strings';
import { $, el } from './ui';

let audio: BubbleAudio | null = null;

export function initStory(sound: BubbleAudio): void {
  audio = sound;
}

export function playStory(set: SetSlug, practice: boolean): void {
  const dialog = $<HTMLDialogElement>('story');
  const name = SETS.find((s) => s.slug === set)?.name ?? set;
  const panels = STORY[set].map((p, i, all) => {
    const li = el('li', 'panel');
    const img = el('img');
    img.src = `relics/${p.file}.svg`;
    img.alt = '';
    li.append(img, el('p', '', p.line), el('span', 'count', S.story.panel(i + 1, all.length)));
    return li;
  });
  $('story-title').textContent = S.story.heading(name);
  $('story-panels').replaceChildren(...panels);
  const reward = SET_REWARDS[set];
  const next = $<HTMLButtonElement>('story-next');
  const note = $('story-reward');
  note.textContent = '';
  let at = 0;
  const show = (): void => {
    panels.forEach((p, i) => p.classList.toggle('on', i === at));
    const last = at === panels.length - 1;
    next.textContent = last ? S.story.close : S.story.next;
    // the reward is only named once the player has seen the whole card; practice grants nothing
    note.textContent = last ? (practice ? S.story.practice : `${S.story.reward(S.story.kinds[reward.kind], reward.title)}. ${S.story.pending}`) : '';
  };
  next.onclick = () => {
    if (at < panels.length - 1) {
      at++;
      show();
    } else dialog.close();
  };
  show();
  if (!dialog.open) dialog.showModal();
  next.focus();
  audio?.reveal(2);
}
