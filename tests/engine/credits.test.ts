import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import '../../src/levels/audio';
import { audioCategories, audioCues, proceduralBanks } from '../../src/data/audioCues';
import { codeCredits, originalCredit, technologyCredits, toolchainCredits, type Credit } from '../../src/data/credits';
import { audioCredits } from '../../src/data/credits/audio';
import { madeBy } from '../../src/data/madeBy';
import { CampaignUI } from '../../src/ui/CampaignUI';
import { GameUI } from '../../src/ui/GameUI';
import imports from '../../assets/audio/imports.json' with { type: 'json' };

interface AudioSource {
  title: string;
  author: string;
  license: string;
  licenseUrl: string;
  url: string;
  member: string;
  downloadUrl: string;
}
const sources = imports.sources as unknown as Record<string, AudioSource>;
const recipes = imports.cues as unknown as Record<string, { source: string }>;
const streams = imports.streams as unknown as Record<string, { source: string }>;
const fanfares = imports.fanfare as unknown as Record<string, readonly { source: string }[]>;
const packKey = (s: Pick<AudioSource, 'url' | 'author' | 'license'>) => `${s.url}|${s.author}|${s.license}`;
/** A source pack credited from the recordings the shipped cues, fanfares and streams actually use. */
function loadedPacks(): Map<string, { source: AudioSource; titles: Set<string>; files: Set<string> }> {
  const loaded = new Set<string>();
  for (const [id, recipe] of Object.entries(recipes)) {
    const cue = audioCues[id];
    if (!cue || proceduralBanks.has(cue.category)) continue;
    loaded.add(recipe.source);
  }
  for (const layers of Object.values(fanfares)) for (const layer of layers) loaded.add(layer.source);
  for (const stream of Object.values(streams)) loaded.add(stream.source);
  const packs = new Map<string, { source: AudioSource; titles: Set<string>; files: Set<string> }>();
  for (const id of loaded) {
    const source = sources[id];
    expect(source, `missing audio source ${id}`).toBeDefined();
    const key = packKey(source);
    let pack = packs.get(key);
    if (!pack) {
      pack = { source, titles: new Set(), files: new Set() };
      packs.set(key, pack);
    }
    pack.titles.add(source.title.split(': ')[0]!);
    pack.files.add(source.member.split('/').at(-1)!);
  }
  return packs;
}

test('every shipped audio recording and only shipped recordings are credited once with the right attribution', () => {
  const packs = loadedPacks();
  expect(audioCredits).toHaveLength(packs.size);
  const rows = new Map<string, Credit>();
  for (const row of audioCredits) {
    const key = packKey(row);
    expect(rows.has(key), `duplicate audio credit for ${key}`).toBe(false);
    rows.set(key, row);
  }
  for (const [key, pack] of packs) {
    const row = rows.get(key);
    expect(row, `loaded recording pack has no credit row: ${key}`).toBeDefined();
    expect(row!.author).toBe(pack.source.author);
    expect(row!.url).toBe(pack.source.url);
    expect(row!.license).toBe(pack.source.license);
    expect(row!.licenseUrl).toBe(pack.source.licenseUrl);
    expect(new Set(row!.title.split('; '))).toEqual(pack.titles);
    expect(new Set(row!.files)).toEqual(pack.files);
    if (row!.license.startsWith('CC-BY')) {
      expect(row!.url).toMatch(/^https?:\/\//);
      expect(row!.licenseUrl).toMatch(/^https:\/\/creativecommons\.org\/licenses\/by\//);
      expect(row!.author.length).toBeGreaterThan(0);
    }
  }
  for (const key of rows.keys()) expect(packs.has(key), `credit has no shipped recording: ${key}`).toBe(true);
  // The generated notices carry the same CC-BY attribution and the modification statement.
  const notices = readFileSync('THIRD_PARTY_NOTICES.md', 'utf8');
  expect(notices).toContain('Every recording below was modified for the game');
  for (const row of audioCredits.filter(r => r.license.startsWith('CC-BY'))) {
    expect(notices).toContain(`${row.title} — ${row.author}`);
    expect(notices).toContain(row.licenseUrl);
    expect(notices).toContain(row.url);
  }
});

test('shipped audio files, license snapshots and evidence match the credited recordings', () => {
  const expectedStems = [
    ...audioCategories.filter(category => !proceduralBanks.has(category)),
    ...Object.keys(streams).map(state => `score-${state}`),
  ];
  const audioFiles = readdirSync('public/assets/audio');
  const shipped = audioFiles.filter(file => /\.(webm|m4a)$/.test(file));
  const stems = [...new Set(shipped.map(file => file.replace(/\.(webm|m4a)$/, '')))];
  for (const stem of expectedStems) {
    expect(stems, `missing shipped audio ${stem}.webm`).toContain(stem);
    expect(shipped, `missing shipped audio ${stem}.m4a`).toContain(`${stem}.m4a`);
  }
  const licenses = readFileSync('public/assets/audio/LICENSES.md', 'utf8');
  expect(readFileSync('assets/audio/LICENSES.md', 'utf8')).toBe(licenses);
  const listed = new Set([...licenses.matchAll(/^\| ([^|]+\.(?:webm|m4a)) \|/gm)].map(match => match[1]!));
  expect([...listed].sort()).toEqual([...shipped].sort());
  // Evidence snapshots: every active pack has a snapshot agreeing on source URL, author, license and license URL.
  const evidence = new Map<string, { author?: string; license?: string; licenses?: string[] }>();
  const norm = (url: string) => url.replace(/^http:\/\//, 'https://').replace(/\/$/, '');
  for (const file of readdirSync('docs/licenses/audio').filter(name => name.endsWith('.json'))) {
    const parsed = JSON.parse(readFileSync(`docs/licenses/audio/${file}`, 'utf8')) as
      | { url: string; author?: string; license?: string; licenses?: string[] }
      | { url: string; author?: string; license?: string; licenses?: string[] }[];
    // Our own recordings have no page: each date is its own evidence.
    for (const entry of Array.isArray(parsed) ? parsed : [parsed]) evidence.set(entry.url || entry.license!, entry);
  }
  for (const [, pack] of loadedPacks()) {
    const snapshot = evidence.get(pack.source.url || pack.source.license);
    expect(snapshot, `missing license evidence for ${pack.source.url || pack.source.license}`).toBeDefined();
    expect(snapshot!.author).toBe(pack.source.author);
    expect(snapshot!.license).toBe(pack.source.license);
    expect((snapshot!.licenses ?? []).map(norm)).toContain(norm(pack.source.licenseUrl));
  }
});

test('runtime dependencies, toolchain and original work credits match package metadata', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  };
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as {
    packages: Record<string, { version?: string; license?: string; link?: boolean; resolved?: string }>;
  };
  const locked = (name: string) => {
    let entry = lock.packages[`node_modules/${name}`];
    if (entry?.link && entry.resolved) entry = lock.packages[entry.resolved];
    if (!entry?.version || !entry.license) throw new Error(`missing lock entry ${name}`);
    return entry as { version: string; license: string };
  };
  const npmRows = (rows: readonly Credit[]) => rows.filter(row => row.url.startsWith('https://www.npmjs.com/package/'));
  const deps = Object.keys(pkg.dependencies).sort();
  const depRows = npmRows(codeCredits);
  expect(depRows.map(row => row.title)).toEqual(deps.map(name => `${name} ${locked(name).version}`));
  for (const [index, name] of deps.entries()) {
    const row = depRows[index]!,
      entry = locked(name);
    expect(row.author).toBe(name);
    expect(row.url).toBe(`https://www.npmjs.com/package/${name}`);
    expect(row.license).toBe(entry.license);
    expect(row.licenseUrl).toBe(`https://spdx.org/licenses/${entry.license}.html`);
  }
  // Non-npm runtime credits are authored references and third-party code labelled in technology.ts.
  const authoredRows = codeCredits.filter(row => !row.url.startsWith('https://www.npmjs.com/package/'));
  expect(authoredRows).toHaveLength(4);
  expect(authoredRows.find(row => row.title.startsWith('Mesh2Motion'))).toMatchObject({
    author: 'Mesh2Motion (Scott Petrovic and contributors)',
    license: 'CC0 1.0',
  });
  expect(authoredRows.find(row => row.title.startsWith('folio-2025'))).toMatchObject({ author: 'Bruno Simon', license: 'MIT' });
  expect(authoredRows.some(row => row.title.startsWith('meshoptimizer decoder'))).toBe(true);
  expect(authoredRows.some(row => row.title.startsWith('Basis Universal transcoder'))).toBe(true);
  expect(technologyCredits.some(row => row.title === 'WebGPU')).toBe(true);
  expect(originalCredit).toMatchObject({ author: 'Minor Incident contributors', license: 'MIT' });
  const devs = Object.keys(pkg.devDependencies).sort();
  const devRows = npmRows(toolchainCredits);
  expect(devRows.map(row => row.title)).toEqual(devs.map(name => `${name} ${locked(name).version}`));
  for (const [index, name] of devs.entries()) {
    const row = devRows[index]!,
      entry = locked(name);
    expect(row.url).toBe(`https://www.npmjs.com/package/${name}`);
    expect(row.license).toBe(entry.license);
    expect(row.licenseUrl).toBe(`https://spdx.org/licenses/${entry.license}.html`);
  }
});

class FakeClassList {
  private readonly names = new Set<string>();
  add(...names: string[]): void {
    for (const name of names) this.names.add(name);
  }
  remove(...names: string[]): void {
    for (const name of names) this.names.delete(name);
  }
  toggle(name: string, force?: boolean): boolean {
    const on = force ?? !this.names.has(name);
    if (on) this.names.add(name);
    else this.names.delete(name);
    return on;
  }
  contains(name: string): boolean {
    return this.names.has(name);
  }
}
class FakeElement extends EventTarget {
  readonly dataset: Record<string, string | undefined> = {};
  readonly style: Record<string, unknown> = {};
  readonly classList = new FakeClassList();
  readonly attributes = new Map<string, string>();
  readonly children: FakeElement[] = [];
  parent: FakeElement | null = null;
  hidden = false;
  className = '';
  textContent = '';
  id = '';
  type = '';
  href = '';
  target = '';
  rel = '';
  tabIndex = 0;
  scrollTop = 0;
  clientHeight = 0;
  scrollHeight = 0;
  constructor(readonly tag: string) {
    super();
    this.style.setProperty = (name: string, value: string) => {
      this.style[name] = value;
    };
  }
  setAttribute(name: string, value: unknown): void {
    this.attributes.set(name, String(value));
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  append(...nodes: (FakeElement | string)[]): void {
    for (const item of nodes) {
      const node = typeof item === 'string' ? Object.assign(new FakeElement('#text'), { textContent: item }) : item;
      node.parent = this;
      this.children.push(node);
    }
  }
  replaceChildren(...nodes: (FakeElement | string)[]): void {
    this.children.length = 0;
    this.append(...nodes);
  }
  replaceWith(...nodes: (FakeElement | string)[]): void {
    const parent = this.parent;
    if (!parent) return;
    const index = parent.children.indexOf(this);
    if (index < 0) return;
    const converted = nodes.map(item => (typeof item === 'string' ? Object.assign(new FakeElement('#text'), { textContent: item }) : item));
    for (const node of converted) node.parent = parent;
    parent.children.splice(index, 1, ...converted);
    this.parent = null;
  }
  querySelector(selector: string): FakeElement | null {
    const all = (element: FakeElement): FakeElement[] => [element, ...element.children.flatMap(all)];
    if (selector === '.credits-list') return all(this).find(e => e.classList.contains('credits-list')) ?? null;
    if (selector.startsWith('button')) return all(this).find(e => e.tag === 'button') ?? null;
    return null;
  }
  focus(): void {}
  remove(): void {
    const parent = this.parent;
    if (!parent) return;
    const index = parent.children.indexOf(this);
    if (index >= 0) parent.children.splice(index, 1);
    this.parent = null;
  }
}
afterEach(() => vi.unstubAllGlobals());

test('madeBy is first and visible without scrolling on the menu credits and L10 end-credits roll', () => {
  const gameRoot = new FakeElement('div');
  const document = Object.assign(new EventTarget(), {
    body: new FakeElement('body'),
    createElement: (tag: string) => new FakeElement(tag),
    querySelector: (selector: string) => (selector === '#game' ? gameRoot : null),
  });
  vi.stubGlobal('document', document);

  // Menu Credits & Licenses: the madeBy headline, name and groups precede every generated section.
  const panel = new FakeElement('section');
  const fakeUi = { panel: () => panel } as unknown as GameUI;
  (GameUI.prototype as unknown as { buildCredits(this: unknown): void }).buildCredits.call(fakeUi);
  const list = panel.children[0]!;
  const descendants = (element: FakeElement): FakeElement[] => [element, ...element.children.flatMap(descendants)];
  const nodes = descendants(list);
  expect(list.children[0]!.textContent).toBe(madeBy.headline);
  const headingIndex = list.children.findIndex(child => child.dataset.testid === 'credits-made-heading');
  const author = nodes.find(child => child.dataset.testid === 'credits-made-author-link');
  const codeHeading = list.children.findIndex(child => child.dataset.testid === 'credits-code-heading');
  expect(headingIndex).toBe(0);
  expect(author?.textContent).toBe('Fabian Wesner');
  expect(codeHeading).toBeGreaterThan(headingIndex);

  // L10 end-credits roll: the madeBy block starts the roll; title and survivor lines follow it.
  const game = {
    ui: { show: () => {} },
    clock: { pause: () => {}, resume: () => {} },
    input: { clear: () => {} },
    world: {
      level: null,
      tick: 0,
      clearInput: () => {},
      events: { emit: () => {} },
      systems: { missions: null },
    },
  } as never;
  const campaign = new CampaignUI(game);
  campaign.credits({} as never, true);
  const campaignRoot = gameRoot.children[0]!;
  const content = campaignRoot.children[1]!;
  const viewport = content.children[0]!;
  const roll = viewport.children[0]!;
  const lines = roll.children.map(child => child.textContent);
  expect(lines[0]).toBe(madeBy.headline);
  expect(lines[1]).toBe(`${madeBy.author.name}: ${madeBy.author.role.toLowerCase()}`);
  expect(lines.slice(2, 2 + madeBy.groups.length)).toEqual(madeBy.groups.map(g => `${g.heading}: ${g.names.join(', ')}`));
  expect(lines.indexOf('Minor Incident')).toBe(2 + madeBy.groups.length);
});
