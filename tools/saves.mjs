// Sauvegarde sur disque pour la version lancée sur l'ordinateur : le jeu l'écrit dans sauvegarde/
// et l'envoie sur la branche « sauvegarde » du dépôt, sans toucher aux fichiers ni aux commits du projet.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';

const NAME = 'deepdrift.json', BRANCH = 'sauvegarde';
const parse = (t) => { try { const s = JSON.parse(t); return s && typeof s === 'object' && typeof s.ts === 'number' ? s : null; } catch { return null; } };
const git = (cwd, args, input) => new Promise((ok, ko) => {
  const p = execFile('git', args, { cwd, timeout: 60000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (e, out, err) => (e ? ko(new Error(err || e.message)) : ok(out.trim())));
  p.stdin.on('error', () => {}); p.stdin.end(input ?? ''); // git peut finir avant d'avoir lu l'entrée
});

export const readSave = (dir) => { const f = join(dir, NAME); return existsSync(f) ? parse(readFileSync(f, 'utf8')) : null; };
/** Écrit si c'est plus récent ; garde la partie d'avant quand on en commence une nouvelle. */
export function writeSave(dir, text) {
  const s = parse(text); if (!s) throw new Error('sauvegarde invalide');
  const old = readSave(dir), f = join(dir, NAME); if (old && old.ts > s.ts) return false;
  mkdirSync(dir, { recursive: true });
  if (old && !old.neuf && s.neuf) copyFileSync(f, join(dir, 'deepdrift.partie-precedente.json'));
  writeFileSync(f + '.tmp', text); renameSync(f + '.tmp', f); return true;
}
/** Ajoute la sauvegarde à la branche dédiée. Les commits portent un nom neutre, jamais l'adresse du joueur. */
export async function pushSave(repo, dir) {
  const s = readSave(dir); if (!s || s.neuf) return 'rien';
  let parent = ''; try { await git(repo, ['fetch', '-q', 'origin', BRANCH]); parent = await git(repo, ['rev-parse', 'FETCH_HEAD']); } catch (e) { if (!/couldn't find remote ref|find remote ref/i.test(e.message)) throw e; }
  const blob = await git(repo, ['hash-object', '-w', '--stdin'], readFileSync(join(dir, NAME), 'utf8')), tree = await git(repo, ['mktree'], `100644 blob ${blob}\t${NAME}\n`);
  if (parent && (await git(repo, ['rev-parse', parent + '^{tree}'])) === tree) return 'à jour';
  const c = await git(repo, ['-c', 'user.name=Deep Drift', '-c', 'user.email=deepdrift@localhost', 'commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', 'Sauvegarde']);
  await git(repo, ['push', '-q', 'origin', `${c}:refs/heads/${BRANCH}`]); return 'envoyée';
}
/** Récupère la sauvegarde de GitHub, pour un ordinateur qui n'en a pas encore. */
export async function pullSave(repo) { try { await git(repo, ['fetch', '-q', 'origin', BRANCH]); return parse(await git(repo, ['show', 'FETCH_HEAD:' + NAME])); } catch { return null; } }

/** Greffon Vite : actif seulement avec « npm run dev ». */
export function savesPlugin() {
  return {
    name: 'deepdrift-sauvegarde', apply: 'serve',
    configureServer(server) {
      const repo = server.config.root, dir = process.env.DEEPDRIFT_SAVES || join(repo, 'sauvegarde'); let sending = null;
      server.middlewares.use('/__sauvegarde', (req, res) => {
        const end = (code, o) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
        // en-tête maison : un autre site ouvert dans le navigateur ne peut pas l'envoyer
        if (req.headers['x-deepdrift'] !== '1') return end(403, { ok: false });
        const url = req.url ?? '/', fail = (e) => end(500, { ok: false, message: String(e.message).split('\n')[0].slice(0, 200) });
        if (req.method === 'GET') return void (async () => end(200, { save: readSave(dir) ?? (url.includes('github') ? await pullSave(repo) : null) }))().catch(fail);
        if (url.startsWith('/github')) { sending ??= pushSave(repo, dir).finally(() => (sending = null)); return void sending.then((r) => end(200, { ok: true, etat: r }), fail); }
        let t = ''; req.setEncoding('utf8'); req.on('data', (d) => { t += d; if (t.length > 5e6) req.destroy(); }); req.on('end', () => { try { writeSave(dir, t); end(200, { ok: true }); } catch (e) { fail(e); } });
      });
    },
  };
}
