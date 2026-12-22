import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { pullSave, pushSave, readSave, writeSave } from '../tools/saves.mjs';

const tmp = () => mkdtempSync(tmpdir() + '/dd-') as string;
const git = (cwd: string, ...a: string[]) => (execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) as string).trim();

describe('sauvegarde sur disque', () => {
  it('garde la plus récente, et la partie précédente quand on recommence', () => {
    const d = tmp(); expect(readSave(d)).toBe(null);
    expect(writeSave(d, '{"ts":10,"a":1}')).toBe(true); expect(writeSave(d, '{"ts":5,"a":2}')).toBe(false); expect(readSave(d)!.a).toBe(1);
    expect(() => writeSave(d, 'n’importe quoi')).toThrow(); expect(writeSave(d, '{"ts":20,"neuf":true}')).toBe(true);
    expect(JSON.parse(readFileSync(d + '/deepdrift.partie-precedente.json', 'utf8')).a).toBe(1); expect(readSave(d)!.neuf).toBe(true);
  });
  it('va sur une branche à part, sans toucher au projet, et se récupère ailleurs', async () => {
    const hub = tmp(), pc = tmp() + '/jeu', other = tmp() + '/jeu', d = tmp(); git(hub, 'init', '-q', '--bare', '-b', 'main');
    git(hub, 'clone', '-q', hub, pc); writeFileSync(pc + '/code.txt', 'v1'); git(pc, 'add', '.'); git(pc, 'commit', '-qm', 'x'); git(pc, 'push', '-q', 'origin', 'HEAD:main'); writeFileSync(pc + '/code.txt', 'en cours');
    const head = git(pc, 'rev-parse', 'HEAD'); expect(await pushSave(pc, d)).toBe('rien');
    writeSave(d, '{"ts":1,"a":1}'); expect(await pushSave(pc, d)).toBe('envoyée'); expect(await pushSave(pc, d)).toBe('à jour');
    writeSave(d, '{"ts":2,"a":2}'); expect(await pushSave(pc, d)).toBe('envoyée');
    expect(git(pc, 'rev-parse', 'HEAD')).toBe(head); expect(git(pc, 'status', '--porcelain')).toBe('M code.txt'); expect(git(hub, 'log', '--format=%an %ae', 'sauvegarde')).toBe('Deep Drift deepdrift@localhost\nDeep Drift deepdrift@localhost');
    git(hub, 'clone', '-q', hub, other); expect((await pullSave(other))!.a).toBe(2);
  });
  it('dit quand GitHub est injoignable', async () => {
    const pc = tmp(), d = tmp(); git(pc, 'init', '-q'); git(pc, 'remote', 'add', 'origin', pc + '/absent'); writeSave(d, '{"ts":1}');
    await expect(pushSave(pc, d)).rejects.toThrow(); expect(await pullSave(pc)).toBe(null);
  });
});
