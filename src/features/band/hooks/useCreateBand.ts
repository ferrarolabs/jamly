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

      setSubmitting(false);

      if (!result.ok) return result;

      if (user) {
        await queryClient.invalidateQueries({ queryKey: myBandsKey(user.id) });
      }

      return result;
    },
    [queryClient, user],
  );

  return { submit, isSubmitting };
}
