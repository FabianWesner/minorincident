import table from './figureTable.json' with { type: 'json' };

/**
 * Which look of the game is drawn by which film figure. The switch between the old and the new figures is this table and nothing else:
 * a look without an entry is drawn by the crowd as before. It goes away with the old figures, when every look has an approved entry.
 */
export interface FilmFigure {
  /** Name of its files. */
  readonly file: string;
  /** The files it changes to when the person turns; null for a look that never does (children, the infected themselves). */
  readonly turned: string | null;
  /** Others in the same clothes, who take turns with the first by number. The street of tools/filmmotion does so; FigureRoster draws only the first. */
  readonly also?: readonly { readonly file: string; readonly turned: string | null }[];
  /** The same figure in other colours for this look: a set under `looks` in tools/filmfig/kit/palettes.json. */
  readonly palette?: string;
  /** One single person wears this look: he keeps the hair and the clothes he was made with, wherever he is met. */
  readonly one?: boolean;
  /** 'trial' is drawn in builds for the PO only, 'approved' everywhere. */
  readonly stage: 'trial' | 'approved';
}
/** By the look the crowd would draw (`crowdModelOf`, `CrowdView.figureKey`). */
export type FigureTable = Readonly<Record<string, FilmFigure>>;

export const figureTable = table as FigureTable;

/**
 * How large the player's film figure stands in the game: 'game' as present in the picture as the figure she replaces, 'own' as her approved
 * file is. Only drawn: the simulation knows nothing of it. The numbers are in tools/filmpack/her.ts, which sizes the files.
 */
export const heroineSize: 'game' | 'own' = 'game';

/** The entries a build draws. */
export function offered(from: FigureTable, trials: boolean): FigureTable {
  return Object.fromEntries(Object.entries(from).filter(([, figure]) => trials || figure.stage === 'approved'));
}

/** Every file that the looks of a level need, twins included: a person can turn at any moment. */
export function filesOf(from: FigureTable, looks: Iterable<string>): string[] {
  const files = new Set<string>();
  for (const look of looks) {
    const figure = from[look];
    if (!figure) continue;
    files.add(figure.file);
    if (figure.turned) files.add(figure.turned);
  }
  return [...files];
}
