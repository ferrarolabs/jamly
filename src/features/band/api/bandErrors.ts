import type { BandFailure } from '../types';

/**
 * Turns whatever Postgres said into something a musician can act on.
 *
 * The SQLSTATEs below are raised deliberately by the functions in
 * supabase/migrations/20260916090000_bands.sql — they are this layer's
 * contract with the database, not incidental Postgres noise.
 */

type Words = Pick<BandFailure, 'problem' | 'solution'>;

const words: Record<BandFailure['reason'], Words> = {
  notSignedIn: {
    problem: 'Your sign-in has expired.',
    solution: 'Sign out and sign in again. You may need to enter this again.',
  },
  nameRequired: {
    problem: 'The band has no name.',
    solution: 'Type a name, then create it.',
  },
  notAllowed: {
    problem: 'Only a band leader can do that.',
    solution: 'Ask your band leader to do it.',
  },
  notInBand: {
    problem: 'You may no longer be in this band.',
    solution: 'Ask your band leader for a new invite.',
  },
  offline: {
    problem: "Can't reach Jamly.",
    solution: 'Check your connection, then try again.',
  },
  backendUnconfigured: {
    problem: "This build isn't connected to Jamly.",
    solution: 'Install the latest build.',
  },
  unknown: {
    problem: 'Something went wrong.',
    solution: 'Wait a minute, then try again.',
  },
};

export function bandFailure(reason: BandFailure['reason']): BandFailure {
  return { reason, ...words[reason] };
}

/**
 * A dead connection reaches us in two shapes: a thrown `TypeError`, or — far
 * more often — a plain `{ message: 'TypeError: Failed to fetch', code: '' }`
 * that postgrest-js returns instead of throwing. Both carry the words; only
 * the first is an `Error`. Found by running the app offline, not by a test.
 */
function looksOffline(error: unknown): boolean {
  const message = messageOf(error);
  return (
    message !== null &&
    /network request failed|fetch failed|failed to fetch|timeout/i.test(message)
  );
}

function messageOf(error: unknown): string | null {
  if (error && typeof error === 'object' && 'message' in error) {
    const { message } = error as { message?: unknown };
    if (typeof message === 'string') return message;
  }
  return null;
}

/** postgrest-js errors carry `code`; a thrown TypeError does not. */
function codeOf(error: unknown): string | null {
  if (error && typeof error === 'object' && 'code' in error) {
    const { code } = error as { code?: unknown };
    if (typeof code === 'string') return code;
  }
  return null;
}

export function toBandFailure(error: unknown): BandFailure {
  if (looksOffline(error)) return bandFailure('offline');

  switch (codeOf(error)) {
    case '28000':
      return bandFailure('notSignedIn');
    case '22023':
      return bandFailure('nameRequired');
    case '42501':
      return bandFailure('notAllowed');
    default:
      return bandFailure('unknown');
  }
}
