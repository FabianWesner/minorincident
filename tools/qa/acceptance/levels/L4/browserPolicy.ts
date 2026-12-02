/** Owns the level's acceptance browser entry, admission budget and saved-session rules. */
import { ordinaryBrowserPolicy } from '../browserPolicy';
export const browserPolicy = { ...ordinaryBrowserPolicy, levelMinutes: 9 };
