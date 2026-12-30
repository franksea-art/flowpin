import { useCallback, useSyncExternalStore } from 'react'

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      const list = matchMedia(query)
      list.addEventListener('change', notify)
      return () => list.removeEventListener('change', notify)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches)
}

/** From this width the top row has room for words. In classes, the same is xl:. */
export const WIDE_HEADER = '(min-width: 80rem)'

/** The compact size is for a mouse on a wide screen only: a finger can't hit 28 px. In classes, the same is lg:pointer-fine:. */
export function useDense(): boolean {
  return useMediaQuery('(min-width: 64rem) and (pointer: fine)')
}
