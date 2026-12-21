import { readFileSync } from 'node:fs';

interface BrowserGlobals {
  document?: unknown;
  ProgressEvent?: unknown;
  fetch: typeof fetch;
  Request: typeof Request;
}
/** The character and weapon registries stream their GLBs through fetch in the browser; map the same public files here. */
export function installBrowserShims(): () => void {
  const globals = globalThis as unknown as BrowserGlobals;
  const saved = { document: globals.document, ProgressEvent: globals.ProgressEvent, fetch: globals.fetch, Request: globals.Request };
  globals.document ??= {
    createElement: () => ({ dataset: {}, setAttribute() {}, remove() {}, style: {}, append() {}, getContext: () => null }),
    querySelector: () => null,
    addEventListener() {},
    body: { append() {} },
  };
  globals.ProgressEvent ??= class ProgressEvent extends Event {
    lengthComputable = false;
    loaded = 0;
    total = 0;
    constructor(type: string, init: { lengthComputable?: boolean; loaded?: number; total?: number } = {}) {
      super(type);
      Object.assign(this, init);
    }
  };
  const RealRequest = globals.Request;
  globals.Request = class extends RealRequest {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      super(raw.startsWith('/') ? 'http://localhost' + raw : raw, init);
    }
  } as typeof Request;
  globals.fetch = (async (input: RequestInfo | URL) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const path = 'public' + new URL(raw, 'http://localhost').pathname;
    try {
      return new Response(readFileSync(path), { status: 200, headers: { 'content-type': 'model/gltf-binary' } });
    } catch {
      return new Response(null, { status: 404 });
    }
  }) as typeof fetch;
  return () => {
    globals.fetch = saved.fetch;
    globals.Request = saved.Request;
    if (saved.ProgressEvent === undefined) delete globals.ProgressEvent;
    else globals.ProgressEvent = saved.ProgressEvent;
    if (saved.document === undefined) delete globals.document;
    else globals.document = saved.document;
  };
}
