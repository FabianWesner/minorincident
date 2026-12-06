/** Defines authoring-only build inputs and outputs for a district; level packages own special recipes. */
export interface LayoutBuildSpec {
  id: string;
  order: number;
  hashInputs: (string | { value: unknown })[];
  dressingFiles: string[];
  extraAssets: string[];
  prepareFiles: { path: string; value: unknown }[];
  terrainCommand: string | null;
  terrainArgs: string[];
  legacyCanopy: boolean;
}
export function layoutSpec(id: string, order: number, overrides: Partial<LayoutBuildSpec> = {}): LayoutBuildSpec {
  return {
    id,
    order,
    hashInputs: [],
    dressingFiles: [],
    extraAssets: [],
    prepareFiles: [],
    terrainCommand: null,
    terrainArgs: [],
    legacyCanopy: false,
    ...overrides,
  };
}
