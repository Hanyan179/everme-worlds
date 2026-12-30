import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { linksDraftQuery, personalAtlasQuery } from './worlds';
import { projectedAtlas, readingPlan } from '@/lib/scenicReading';

/** Both views read the editor's existing, resolved index. Only authorized
 * owners request it. The summary contains no documents or project notebooks. */
export function useReadingPlan(enabled: boolean) {
  return useQuery({ ...linksDraftQuery('private'), enabled, select: readingPlan });
}
export function useReadingAtlas(enabled: boolean) {
  const overview = useQuery({ ...personalAtlasQuery, enabled });
  const plan = useReadingPlan(enabled);
  const data = useMemo(
    () =>
      enabled && overview.data && plan.data && !plan.isError && !overview.isError
        ? projectedAtlas(overview.data, plan.data)
        : undefined,
    [enabled, overview.data, overview.isError, plan.data, plan.isError],
  );
  return {
    data,
    isError: overview.isError || plan.isError,
    refetch: () => Promise.all([overview.refetch(), plan.refetch()]),
  };
}
