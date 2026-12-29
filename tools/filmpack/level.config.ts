// The game as it is, for level.mts: VITE_QA_HOOKS=1 NODE_ENV=production OUT_DIR=FOLDER npx vite build --config tools/filmpack/level.config.ts --configLoader runner
import type { UserConfig } from 'vite';
import live from '../../vite.config';
const own = live as UserConfig;
export default { ...own, build: { ...own.build, outDir: process.env.OUT_DIR, emptyOutDir: true, copyPublicDir: false } } satisfies UserConfig;
