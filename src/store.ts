import { defineStore } from 'pinia'
import { shallowRef } from 'vue'
import { workspace } from './core/state'
import { mergeHub } from './core/mergeHub'

export const useWorkspace = defineStore('workspace', () => {
  const state = shallowRef(workspace.state())
  workspace.subscribe(() => { state.value = workspace.state() })
  return { state }
})

export const useMerge = defineStore('merge', () => {
  const state = shallowRef(mergeHub.state())
  mergeHub.subscribe(() => { state.value = mergeHub.state() })
  return { state }
})

export { workspace }
