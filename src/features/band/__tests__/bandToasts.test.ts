/** The words of issue 78, one case per action and one per reason. */

import { bandFailure } from '../api/bandErrors';
import {
  createBandToast,
  instrumentsToast,
  joinFailureWords,
  joinToast,
  resetLinkToast,
} from '../bandToasts';
import type { BandFailureReason } from '../types';

const band = {
  id: 'b-1',
  name: 'The Midnight Hours',
  inviteCode: 'a1b2c3d4e5f6',
  inviteExpiresAt: '2026-09-23T09:00:00.000Z',
  createdBy: 'u-1',
  createdAt: '2026-09-16T09:00:00.000Z',
};
const joined = { ok: true, bandId: 'b-1', bandName: 'The Midnight Hours' } as const;
const failed = (reason: BandFailureReason) =>
  ({ ok: false, failure: bandFailure(reason) }) as const;

describe('R1: it worked', () => {
  it.each([
    [
      instrumentsToast({ ok: true, instruments: ['drums', 'vox'] }),
      'Instruments saved',
      'You play drums, vox.',
    ],
    [
      instrumentsToast({ ok: true, instruments: [] }),
      'Instruments saved',
      'Your list is empty.',
    ],
    [
      createBandToast({ ok: true, band }),
      'Band created',
      'Now send the link to the rest of the band.',
    ],
    [resetLinkToast({ ok: true, band }), 'Link reset', 'The old link no longer works.'],
    [
      joinToast({ ...joined, outcome: 'joined' }),
      "You're in",
      'You joined The Midnight Hours.',
    ],
    [
      joinToast({ ...joined, outcome: 'alreadyMember' }),
      "You're already in",
      'You were in The Midnight Hours before.',
    ],
  ])('%j', (toast, title, description) => {
    expect(toast).toEqual({ kind: 'success', title, description });
  });
});

describe("R2: it didn't", () => {
  it.each([
    [instrumentsToast(failed('offline')), 'Instruments not saved'],
    [createBandToast(failed('offline')), 'Band not created'],
    [resetLinkToast(failed('offline')), 'Link not reset'],
    [joinToast({ ...failed('offline'), outcome: 'failed' }), "You haven't joined"],
  ])('%j', (toast, title) => {
    expect(toast).toEqual({
      kind: 'error',
      title,
      problem: "Can't reach Jamly.",
      solution: 'Check your connection, then try again.',
    });
  });

  it.each([
    [
      'notSignedIn',
      'Your sign-in has expired.',
      'Sign out and sign in again. You may need to enter this again.',
    ],
    ['notAllowed', 'Only a band leader can do that.', 'Ask your band leader to do it.'],
    [
      'notInBand',
      'You may no longer be in this band.',
      'Ask your band leader for a new invite.',
    ],
    ['nameRequired', 'The band has no name.', 'Type a name, then create it.'],
    [
      'backendUnconfigured',
      "This build isn't connected to Jamly.",
      'Install the latest build.',
    ],
    ['unknown', 'Something went wrong.', 'Wait a minute, then try again.'],
  ] as const)('%s', (reason, problem, solution) => {
    expect(bandFailure(reason)).toEqual({ reason, problem, solution });
  });

  it('a code that is unknown, or expired', () => {
    expect(joinFailureWords({ ok: false, outcome: 'invalid' })).toEqual({
      problem: "That code doesn't match any band.",
      solution: 'Check it, or ask your band leader to send it again.',
    });
    expect(joinFailureWords({ ok: false, outcome: 'expired' })).toEqual({
      problem: 'That invite has expired.',
      solution: 'Ask your band leader for a new one.',
    });
  });

  it('R14: a malformed code in a link reads as an unknown one', () => {
    expect(joinFailureWords({ ok: false, outcome: 'malformed' })).toEqual(
      joinFailureWords({ ok: false, outcome: 'invalid' }),
    );
  });
});
