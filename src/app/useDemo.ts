import { useSyncExternalStore } from 'react'
import type { DemoState, DemoStore } from './store'

export function useDemo(store: DemoStore): DemoState {
  return useSyncExternalStore(store.subscribe, store.getState)
}
