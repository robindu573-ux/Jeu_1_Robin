/** Sauvegardes : navigateur d'abord ; en plus, un fichier et GitHub quand le jeu tourne sur l'ordinateur. */
export const SAVE = 'deepdrift.save.v1';
const q = new URLSearchParams(location.search);
/** Vrai avec « npm run dev » : le petit serveur local sait écrire un fichier. */
export const onDisk = import.meta.env.DEV && (!q.has('test') || q.has('disque'));
const call = (path = '', body?: string) => fetch('/__sauvegarde' + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'x-deepdrift': '1' }, body, keepalive: body !== undefined && body.length < 60000 }).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.message ?? 'erreur'); return j; });

export const store = {
  get(k: string) { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; /* stockage indisponible */ } },
  del(k: string) { try { localStorage.removeItem(k); } catch { /* rien à effacer */ } },
};
export function writeSave(s: object) {
  const v = { ...s, ts: Date.now() }, ok = store.set(SAVE, v);
  if (onDisk) call('/', JSON.stringify(v)).catch((e) => console.warn('fichier de sauvegarde', e.message));
  return ok;
}
/** Au démarrage : la partie la plus récente, entre le fichier et le navigateur, gagne des deux côtés. */
export async function syncDisk() {
  if (!onDisk) return;
  try {
    const mine = store.get(SAVE), { save } = await call(mine ? '/' : '/?github');
    if (save && (save.ts > (mine?.ts ?? 0) || !mine)) { if (save.neuf) store.del(SAVE); else store.set(SAVE, save); }
    else if (mine) await call('/', JSON.stringify({ ...mine, ts: mine.ts ?? Date.now() }));
  } catch (e) { console.warn('fichier de sauvegarde', e); }
}
export async function eraseSave() { store.del(SAVE); if (onDisk) await call('/', JSON.stringify({ ts: Date.now(), neuf: true })).catch(() => {}); }
export const toGitHub = () => call('/github', '').then((r) => r.etat as string);

const pipe = async (bytes: Uint8Array<ArrayBuffer>, t: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(t)).arrayBuffer());
/** Code à copier-coller pour passer la partie d'une version du jeu à l'autre. */
export async function exportCode() {
  const raw = localStorage.getItem(SAVE); if (!raw) return '';
  let s = ''; for (const b of await pipe(new TextEncoder().encode(raw), new CompressionStream('deflate-raw'))) s += String.fromCharCode(b);
  return 'DEEPDRIFT1.' + btoa(s);
}
/** Accepte le code, ou le contenu du fichier deepdrift.json. L'ancienne partie est gardée à côté. */
export async function importCode(text: string) {
  let t = text.trim();
  if (!t.startsWith('{')) { const b = atob(t.replace(/\s+/g, '').replace(/^DEEPDRIFT1\./, '')); t = new TextDecoder().decode(await pipe(Uint8Array.from(b, (c) => c.charCodeAt(0)), new DecompressionStream('deflate-raw'))); }
  const s = JSON.parse(t); if (!s?.inv || !s.up || !Array.isArray(s.boat) || !Array.isArray(s.tiles) || !Array.isArray(s.mach) || !Array.isArray(s.own) || !s.sites || !s.stats) throw new Error('incomplet');
  const old = store.get(SAVE); if (old) store.set(SAVE + '.avant', old);
  if (!writeSave(s)) throw new Error('stockage');
}
