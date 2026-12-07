import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '../lib/queryKeys'
import { fetchX402Status } from '../lib/x402Api'

export function useX402Status() {
  return useQuery({
    queryKey: queryKeys.x402.status(),
    queryFn: fetchX402Status,
    staleTime: 30_000,
  })
}
