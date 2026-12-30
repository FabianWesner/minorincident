// The source mark is part of the filename. A missing file, old build or unsupported
// decoder falls back to generating the same array before the opening finishes.
export async function loadWeave(mark: string) {
  try {
    if (typeof DecompressionStream === 'undefined') return;
    const response = await fetch('/film/weave-' + mark + '.gz');
    if (!response.ok || !response.body) return;
    const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return;
  }
}
