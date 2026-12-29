/** L10 automatically leaves its result frame after the credits clock completes. */
export function campaignEndingComplete(ending: {
  level: string | null;
  phase: string | null;
  creditsFinished: boolean;
  endingPhase: string | null;
  completedThrough: string | null;
}): boolean {
  return (
    ending.level === 'L10' &&
    ending.phase === 'progression' &&
    ending.creditsFinished &&
    ending.endingPhase === 'done' &&
    ending.completedThrough === 'L10'
  );
}
