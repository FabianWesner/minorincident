// The film lab, for a trial with another graphics card: ?card=etc shows what a phone gets, ?card=none what a card without packed pictures gets.
import { pretend } from '../pictures';

const card = new URLSearchParams(location.search).get('card') as Parameters<typeof pretend>[0] | null;
if (card) pretend(card);
await import('../../filmlab/main');
