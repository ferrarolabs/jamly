import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { useAuthUser } from '@/features/auth';
import { updateMyInstruments } from '../api/band.repo';
import { bandFailure } from '../api/bandErrors';
import type { RosterMember, UpdateInstrumentsResult } from '../types';
import { bandRosterKey } from './useBandRoster';

/**
 * Story A4: save what I play in this band.
 *
 * Not optimistic. A failed save must leave the previous list on the roster
 * (the issue's acceptance criteria), so the cache changes only once the
 * database has said yes.
 */
export function useUpdateInstruments(bandId: string) {
  const user = useAuthUser();
  const queryClient = useQueryClient();
  const [isSubmitting, setSubmitting] = useState(false);

  const submit = useCallback(
    async (instruments: readonly string[]): Promise<UpdateInstrumentsResult> => {
      if (!user) return { ok: false, failure: bandFailure('notSignedIn') };

      setSubmitting(true);

      const result = await updateMyInstruments(bandId, user.id, instruments);

      if (!result.ok) {
        setSubmitting(false);
        return result;
      }

      queryClient.setQueryData<RosterMember[]>(bandRosterKey(bandId), (roster) =>
        roster?.map((member) =>
          member.userId === user.id ? { ...member, instruments: result.instruments } : member,
        ),
      );
      await queryClient.invalidateQueries({ queryKey: bandRosterKey(bandId) });

      // Only now: a button that works again before the toast shows invites a
      // second tap, and a second save.
      setSubmitting(false);
      return result;
    },
    [bandId, queryClient, user],
  );

  return { submit, isSubmitting };
}
