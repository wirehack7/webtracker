/**
 * Import links: `#import=<url>&name=<file>` opens the module at that address,
 * so another site (a module archive, a player) can send a song straight into
 * the tracker. The file is fetched by the browser without cookies, so the
 * other site has to allow it with CORS; a login-only site hands out a
 * short-lived signed address for it.
 */

/** `#import=…` in the address fetches and opens that module. */
export const IMPORT_PARAM = 'import';
/** Biggest file an import link may bring in; real modules stay far below it. */
export const MAX_IMPORT_BYTES = 64 * 1024 * 1024;

export interface ImportLink {
  url: string;
  name: string;
}

/** The module address in an `#import=…` fragment, or null when there is none or it isn't http(s). */
export function importFromHash(hash: string): ImportLink | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const raw = params.get(IMPORT_PARAM);
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const given = params.get('name')?.trim();
  let fromPath = url.pathname.split('/').pop() ?? '';
  try {
    fromPath = decodeURIComponent(fromPath);
  } catch {
    // Keep the name as written.
  }
  return { url: url.href, name: given || fromPath || 'imported.xm' };
}

/** Fetches the module of an import link as a file, refusing errors, empty and oversized answers. */
export async function fetchImport(link: ImportLink, fetcher: typeof fetch = fetch): Promise<File> {
  const response = await fetcher(link.url, { credentials: 'omit', redirect: 'follow' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const size = Number(response.headers.get('content-length') ?? 0);
  if (size > MAX_IMPORT_BYTES) throw new Error('file too large');
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > MAX_IMPORT_BYTES) throw new Error('file too large');
  if (buffer.byteLength === 0) throw new Error('empty file');
  return new File([buffer], link.name);
}
