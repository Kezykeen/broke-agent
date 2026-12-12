import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '../lib/queryKeys'
import { fetchPlanRegion } from '../lib/bookApi'

/** Location-based access: whether plans and spend limits are allowed where the visitor is. */
export function usePlanRegion() {
  return useQuery({
    queryKey: queryKeys.book.region(),
    queryFn: fetchPlanRegion,
    staleTime: 10 * 60_000,
  })
}
