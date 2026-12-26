import data from '../.claude/use-as-user.json';

/**
 * The screen sizes a user pass can look at, in CSS pixels at device scale
 * factor 1. `.claude/use-as-user.json` is the one source: the Playwright config reads the
 * primary from here, and specs switch with `useViewport` (fixtures.ts).
 */
export type Viewport = { name: string; width: number; height: number };
export type ViewportFile = { primary: string; viewports: Viewport[] };

/** More than this and a pass that shoots every viewport stops being cheap. */
export const MAX_VIEWPORTS = 8;

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

/** Throws on the first problem it finds, naming it. Returns the file, typed. */
export function validateViewports(input: unknown): ViewportFile {
  if (typeof input !== 'object' || input === null) {
    throw new Error('viewports: expected an object with "primary" and "viewports"');
  }
  const { primary, viewports } = input as Record<string, unknown>;
  if (!Array.isArray(viewports) || viewports.length === 0) {
    throw new Error('viewports: "viewports" must be a non-empty list');
  }
  if (viewports.length > MAX_VIEWPORTS) {
    throw new Error(`viewports: ${viewports.length} viewports, at most ${MAX_VIEWPORTS}`);
  }

  const names = new Set<string>();
  for (const [i, entry] of viewports.entries()) {
    const { name, width, height } = (entry ?? {}) as Record<string, unknown>;
    if (typeof name !== 'string' || name === '') {
      throw new Error(`viewports: entry ${i} has no name`);
    }
    if (names.has(name)) throw new Error(`viewports: duplicate name "${name}"`);
    names.add(name);
    if (!isPositiveInt(width) || !isPositiveInt(height)) {
      throw new Error(`viewports: "${name}" needs a positive whole width and height`);
    }
  }

  if (typeof primary !== 'string' || !names.has(primary)) {
    throw new Error(
      `viewports: primary "${String(primary)}" is not one of ${[...names].join(', ')}`,
    );
  }
  return { primary, viewports: viewports as Viewport[] };
}

export const viewportFile = validateViewports(data);

/** The viewport called `name`. An unknown name throws, listing the known ones. */
export function viewport(name: string, file: ViewportFile = viewportFile): Viewport {
  const found = file.viewports.find((v) => v.name === name);
  if (!found) {
    const known = file.viewports.map((v) => v.name).join(', ');
    throw new Error(`Unknown viewport "${name}". Known: ${known}`);
  }
  return found;
}

export const primaryViewport = viewport(viewportFile.primary);
