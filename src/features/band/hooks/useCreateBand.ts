import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { useAuthUser } from '@/features/auth';
import { createBand } from '../api/band.repo';
import type { CreateBandResult } from '../types';
import { myBandsKey } from './useMyBands';

/**
 * Story A2: a band exists as soon as it has a name.
 *
 * Not useMutation: this is a single call whose result the screen navigates on,
 * and the hook boundary is where errors stop being exceptions
 * (docs/tech/33-conventions.md).
 */
export function useCreateBand() {
  const user = useAuthUser();
  const queryClient = useQueryClient();
  const [isSubmitting, setSubmitting] = useState(false);

  const submit = useCallback(
    async (name: string): Promise<CreateBandResult> => {
      setSubmitting(true);

      const result = await createBand(name);

      if (!result.ok) {
        setSubmitting(false);
        return result;
      }

      if (user) {
        await queryClient.invalidateQueries({ queryKey: myBandsKey(user.id) });
      }

      // Only now: a button that works again before the toast shows invites a
      // second tap, and a second band.
      setSubmitting(false);
      return result;
    },
    [queryClient, user],
  );

  return { submit, isSubmitting };
}
