/** Refreshes campaign level picker controls from id-based progress and resume state. */
import { firstLevel, isAfter, previousLevel } from '../sim/level/level';
import { levelPackages } from '../sim/level/levelRegistry';
import { resumableLevel, type CampaignSave } from '../sim/progression/Campaign';
import { levelOrdinal } from './levelOrdinal';
import { node } from './dom';

export function refreshLevelPicker(root: HTMLElement, campaign: CampaignSave | null): void {
  const unlocked = campaign?.unlockedLevel ?? firstLevel(),
    resume = campaign ? resumableLevel(campaign) : null;
  root.querySelector<HTMLElement>('.lock-hint')!.hidden = true;
  for (const level of levelPackages()) {
    const id = level.id,
      i = levelOrdinal(id),
      b = root.querySelector<HTMLButtonElement>(`[data-testid=level-${id}]`)!,
      locked = isAfter(id, unlocked);
    if (locked) b.setAttribute('aria-disabled', 'true');
    else b.removeAttribute('aria-disabled');
    b.classList.toggle('is-locked', locked);
    b.textContent = `${locked ? '🔒 ' : ''}${id} · ${level.title}`;
    b.classList.toggle('is-recommended', id === unlocked);
    if (!locked && id === resume) {
      const tag = node('small', `level-resume-${id}`, 'Resume');
      tag.className = 'resume-tag';
      b.append(tag);
    }
    root.querySelector<HTMLButtonElement>(`[data-testid=level-restart-${id}]`)!.hidden = locked || id !== resume;
    if (locked) {
      b.title = `Complete Level ${previousLevel(id)} first`;
      b.setAttribute('aria-label', `Level ${i}, locked. Complete Level ${previousLevel(id)} first`);
    } else {
      b.removeAttribute('title');
      b.removeAttribute('aria-label');
    }
  }
}
