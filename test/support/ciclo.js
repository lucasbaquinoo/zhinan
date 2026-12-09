import { join } from 'node:path';
import { appendFileSync } from 'node:fs';
import { baseFiles, baseManifest, createKitRepo, initGit, originAt, snapshot, tempDir, writeFiles, zhinan } from './fixtures.js';

/** Kit local com a tag v1, um projeto vazio e atalhos para os comandos. */
export function setup(t, files) {
  const repo = createKitRepo(t, files);
  const project = tempDir(t, 'zhinan-proj-');
  const at = (ref) => originAt(repo.dir, ref);
  const run = (argv, io) => zhinan(project, argv, { ...at('v1'), ...io });
  const install = async (...scopes) => {
    const result = await run(['install', ...scopes, '--yes']);
    if (result.code !== 0) throw new Error(result.stderr);
    return result;
  };
  const update = (args = [], io, ref = 'v2') => run(['update', ...args], { ...at(ref), ...io });
  const files_ = () => snapshot(project);
  const read = (path) => files_()[path];
  const lock = () => JSON.parse(read('.zhinan/lock.json'));
  const edit = (path, text = 'minha edição\n') => appendFileSync(join(project, path), text);
  const write = (changes) => writeFiles(project, changes);

  /** v2: padrões novos, agente alterado e um arquivo de padrões retirado. */
  // Um valor `undefined` em `changes` deixa o arquivo fora das alterações.
  const releaseV2 = ({ manifest = {}, changes = {}, remove = ['.zhinan/docs/standards/codigo.md'] } = {}) => {
    const all = {
      'kit.json': JSON.stringify({ ...baseManifest(), ...manifest, version: '2.0.0' }),
      '.zhinan/docs/standards/README.md': '# Padrões v2\n',
      '.claude/agents/zn-dev.md': '---\nname: zn-dev\n---\nv2\n',
      ...changes,
    };
    const present = Object.entries(all).filter(([, content]) => content !== undefined);
    return repo.release(Object.fromEntries(present), 'v2', { remove });
  };

  return { repo, project, at, run, install, update, snapshot: files_, read, lock, edit, write, releaseV2, initGit: () => initGit(project) };
}

export { baseFiles, baseManifest };
