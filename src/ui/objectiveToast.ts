export function trackerLabel(objective: string, distance: number | null): string {
  return distance === null ? objective : `${objective} · ${Math.round(distance)}\u00a0m`;
}

/** Compact mode has a persistent tracker. Keep distinct announcements,
 * including the original objective while the tracker shows an action prompt. */
export function repeatsObjective(toast: string, tracker: string): boolean {
  const prefix = 'New objective: ';
  if (!toast.startsWith(prefix)) return false;
  const objective = toast.slice(prefix.length).trim();
  return objective !== '' && (tracker === objective || tracker.startsWith(objective + ' · '));
}

export function syncObjectiveToast(tracker: string | null): void {
  const toast = document.querySelector<HTMLElement>('.mission-toast:not([hidden])');
  if (!toast) return;
  const repeat = tracker !== null && repeatsObjective(toast.textContent ?? '', tracker);
  toast.classList.toggle('is-repeat', repeat);
}
