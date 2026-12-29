/** Links from civilian routine pose selection back to its batch coordinator. */
import type { CivilianRoutine } from './CivilianRoutine';
import type { CivilianBatch } from '../CivilianBatch';
export interface CivilianServices {
  routine: CivilianRoutine;
  tintOf: CivilianBatch['tintOf'];
}
