import type { ToastContent } from '@/components';
import type {
  BandFailure,
  CreateBandResult,
  JoinResult,
  RotateInviteResult,
  UpdateInstrumentsResult,
} from './types';

/**
 * What the band's four saving actions say when the database has answered.
 *
 * Each takes the whole result a submit returned, never a hook's state: right
 * after the submit, that state is still the one from the previous try.
 */

type Words = Pick<BandFailure, 'problem' | 'solution'>;

function errorToast(title: string, { problem, solution }: Words): ToastContent {
  return { kind: 'error', title, problem, solution };
}

export function instrumentsToast(result: UpdateInstrumentsResult): ToastContent {
  if (!result.ok) return errorToast('Instruments not saved', result.failure);

  return {
    kind: 'success',
    title: 'Instruments saved',
    description: result.instruments.length
      ? `You play ${result.instruments.join(', ')}.`
      : 'Your list is empty.',
  };
}

export function createBandToast(result: CreateBandResult): ToastContent {
  if (!result.ok) return errorToast('Band not created', result.failure);

  return {
    kind: 'success',
    title: 'Band created',
    description: 'Now send the link to the rest of the band.',
  };
}

export function resetLinkToast(result: RotateInviteResult): ToastContent {
  if (!result.ok) return errorToast('Link not reset', result.failure);

  return {
    kind: 'success',
    title: 'Link reset',
    description: 'The old link no longer works.',
  };
}

export function joinToast(result: JoinResult): ToastContent {
  if (!result.ok) return errorToast("You haven't joined", joinFailureWords(result));

  return result.outcome === 'joined'
    ? { kind: 'success', title: "You're in", description: `You joined ${result.bandName}.` }
    : {
        kind: 'success',
        title: "You're already in",
        description: `You were in ${result.bandName} before.`,
      };
}

/** Also what the page an invite link opens says, where there is no toast. */
export function joinFailureWords(result: Extract<JoinResult, { ok: false }>): Words {
  switch (result.outcome) {
    case 'failed':
      return result.failure;
    case 'expired':
      return {
        problem: 'That invite has expired.',
        solution: 'Ask your band leader for a new one.',
      };
    // In a link, a code that can't be one is as unknown as any other.
    case 'malformed':
    case 'invalid':
      return {
        problem: "That code doesn't match any band.",
        solution: 'Check it, or ask your band leader to send it again.',
      };
  }
}
