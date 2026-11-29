/**
 * Names for data a spec creates on the live project.
 *
 * There is no reset (ADR-0009): a band an agent makes stays. A unique name
 * lets a spec find and check only its own rows, and lets a person spot agent
 * leftovers at a glance.
 */

let last = 0;

function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0');
}

/** `yyyymmddThhmmssSSS`, always in UTC. */
export function utcStamp(ms: number): string {
  const d = new Date(ms);
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}` +
    pad(d.getUTCMilliseconds(), 3)
  );
}

/**
 * `agent-<UTC timestamp>-<what>`, different on every call: two calls in the
 * same millisecond get stamps one millisecond apart.
 */
export function uniqueName(what: string, now: () => number = Date.now): string {
  const ms = Math.max(now(), last + 1);
  last = ms;
  return `agent-${utcStamp(ms)}-${what}`;
}
