declare const sandboxMissionBrand: unique symbol;
/** A non-campaign scenario or mission identity. */
export type SandboxMissionId = string & { readonly [sandboxMissionBrand]: true };
export function sandboxMissionId(id: string): SandboxMissionId { return id as SandboxMissionId; }
