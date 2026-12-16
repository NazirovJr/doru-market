import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { httpGetJson, type HttpError } from '@/shared/api/http-client'

// Форма списана с ответа `GET /api/v1/categories` (apps/api catalog), в пакете контрактов её нет.
export interface CategoryNode {
  readonly id: number
  readonly slug: string
  readonly name: Readonly<Record<'tj' | 'ru' | 'en', string>>
  readonly children: readonly CategoryNode[]
}

const CATEGORIES_PATH = '/api/v1/categories'
const CATEGORIES_STALE_MS = 300_000

export function useCategories(): UseQueryResult<readonly CategoryNode[], HttpError> {
  return useQuery<readonly CategoryNode[], HttpError>({
    queryKey: ['categories'],
    queryFn: ({ signal }) => httpGetJson<readonly CategoryNode[]>(CATEGORIES_PATH, undefined, signal),
    staleTime: CATEGORIES_STALE_MS,
    retry: 0,
  })
}
