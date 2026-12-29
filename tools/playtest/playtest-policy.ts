/** Shared playtest policy contract; each QA level package supplies its own composition. */
import type { CompanionProbe } from './companion-probe';
import type { SearchSession } from './search-policy';
import type { ExercisePolicy } from './exercise-policy';
import type { EndingPolicy } from './ending-policy';
import type { LifecyclePolicy } from './lifecycle-policy';
import type { NavigationPolicy } from './navigation-policy';
import type { CombatPolicy } from './combat-policy';
import type { LevelCaptures } from './capture-context';
export interface LevelScript {
  exercises: ExercisePolicy;
  ending: EndingPolicy;
  lifecycle: LifecyclePolicy;
  navigation: NavigationPolicy;
  combat: CombatPolicy;
  captures(): LevelCaptures;
  search(visibleOnly: boolean): SearchSession;
  companion: CompanionProbe;
}
