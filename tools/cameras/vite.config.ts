import base from '../../vite.config';
// The game from its sources for one run: other people edit this tree, so nothing may reload the page half way.
export default { ...base, root: new URL('../..', import.meta.url).pathname, server: { ...base.server, port: 4391, hmr: false, watch: null } };
