import path from 'node:path';

/**
 * Where a spec's screenshot named `name` goes: `<tmp>/<run>/shots/` when the
 * spec sits under `<tmp>/<run>/` (a user pass), `<tmp>/screenshots/` otherwise.
 * Pure, so it is tested without starting a run.
 */
export function shotPath(tmpDir: string, specFile: string, name: string): string {
  const fromTmp = path.relative(tmpDir, path.dirname(specFile));
  const inRun = fromTmp !== '' && !fromTmp.startsWith('..') && !path.isAbsolute(fromTmp);
  const dir = inRun
    ? path.join(tmpDir, fromTmp.split(path.sep)[0] ?? '', 'shots')
    : path.join(tmpDir, 'screenshots');
  return path.join(dir, `${name.replace(/[^A-Za-z0-9_-]+/g, '-')}.png`);
}
