export interface CarriedArrivalProof {
  sourceHash: string;
  observerHash: string;
  toolSha256: string;
  rows: {
    tier: string;
    expectedIds: number[];
    initial: { id: number; hp: number; max: number }[];
    idsMatch: boolean;
    allFullHealth: boolean;
    formationTicks: number;
    samples: number;
    minimumClearance: number;
    storyWeapons: string[];
    nativeStateHash: string;
    controlHash: string;
    controlIdentical: boolean;
  }[];
}

export interface CarriedProducerProof {
  sourceHash: string;
  toolSha256: string;
  rows: { tier: string; archiveSha256: string; roster: { id: number }[] }[];
}

export function carriedSaveArrivalResult(
  receipt: { sourceHash: string; observerHash: string; tier: string },
  proof: CarriedArrivalProof,
  producer: CarriedProducerProof,
  expectedToolSha: string,
  producerToolSha: string,
  archiveSha: string,
) {
  const result = proof.rows.find(item => item.tier === receipt.tier);
  const seed = producer.rows.find(item => item.tier === receipt.tier);
  const fresh =
    proof.sourceHash === receipt.sourceHash &&
    proof.observerHash === receipt.observerHash &&
    proof.toolSha256 === expectedToolSha &&
    producer.sourceHash === receipt.sourceHash &&
    producer.toolSha256 === producerToolSha &&
    seed?.archiveSha256 === archiveSha &&
    result?.nativeStateHash === result?.controlHash &&
    result?.controlIdentical;
  if (!fresh || !result || !seed) return undefined;
  const pass = result.initial.length > 0 &&
    result.idsMatch &&
    result.allFullHealth &&
    JSON.stringify(result.expectedIds) === JSON.stringify(seed.roster.map(actor => actor.id).sort((a, b) => a - b)) &&
    result.formationTicks === 600 &&
    result.samples > 0 &&
    result.minimumClearance >= 0 &&
    result.storyWeapons.length === 6;
  return { result, pass };
}
