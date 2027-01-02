import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { useAuthUser } from '@/features/auth';
import { rotateInviteCode } from '../api/band.repo';
import type { RotateInviteResult } from '../types';
import { myBandsKey } from './useMyBands';

/** Resetting the link is the answer to "it ended up in the wrong chat". */
export function useRotateInvite() {
  const user = useAuthUser();
  const queryClient = useQueryClient();
  const [isSubmitting, setSubmitting] = useState(false);

  const submit = useCallback(
    async (bandId: string): Promise<RotateInviteResult> => {
      setSubmitting(true);

      const result = await rotateInviteCode(bandId);

      if (!result.ok) {
        setSubmitting(false);
        return result;
      }

      if (user) {
        await queryClient.invalidateQueries({ queryKey: myBandsKey(user.id) });
      }

      // Only now: a button that works again before the toast shows invites a
      // second tap, and a second reset.
      setSubmitting(false);
      return result;
    },
    [queryClient, user],
  );

  return { submit, isSubmitting };
}
