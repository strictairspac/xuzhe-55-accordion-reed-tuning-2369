import {
  adoptRoundPair,
  chooseReading,
  createEmptyMergeState,
  holdKey,
  mergePackage,
  parsePackage,
  signKey,
  type Direction,
  type ImportReport,
  type MeasurePackage,
  type MergeState,
} from '../domain/merge'
import { demoPackageBench1, demoPackageBench2, demoLatePackage, DEMO_INSTRUMENT_ID, DEMO_INSTRUMENT_NAME } from '../domain/demoPackages'
import { clearMergeState, readMergeState, writeMergeState } from './mergeStorage'
import { roles } from './workspace'
import type { Role } from './types'

export interface ImportOutcome {
  error?: string
  report?: ImportReport
}

export type DemoKind = 'b1' | 'b2' | 'late'

function actorOf(role: Role): string {
  return roles.find(item => item.value === role)?.label ?? '访客'
}

function roleDenied(role: Role, needReviewer: boolean): string {
  if (needReviewer) {
    return role === 'reviewer' ? '' : '核对读数、采用和签发需要复核员（师傅）身份，请在右上角把演示身份切换为「复核员」。'
  }
  return role === 'reader' ? '访客身份仅可查看合并册，请切换到录入员或复核员后导入测频包。' : ''
}

/** 首次打开时把两台演示台的离线包合并成样例合并册 */
function createDemoMergeState(): MergeState {
  const seed = createEmptyMergeState(DEMO_INSTRUMENT_ID, DEMO_INSTRUMENT_NAME, '2026-12-05T15:42:30+08:00')
  const first = mergePackage(seed, demoPackageBench1(), { now: '2026-12-05T15:40:00+08:00' })
  const second = mergePackage(first.state, demoPackageBench2(), { now: '2026-12-05T15:42:00+08:00' })
  return second.state
}

export function createMergeHub() {
  let current: MergeState = readMergeState() ?? createDemoMergeState()
  const observers = new Set<() => void>()

  function commit(next: MergeState): string {
    const error = writeMergeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  function ingest(pkg: MeasurePackage, role: Role): ImportOutcome {
    const denied = roleDenied(role, false)
    if (denied) return { error: denied }
    const result = mergePackage(current, pkg, { now: new Date().toISOString(), actor: actorOf(role) })
    if (!result.report.ok) return { error: result.report.error ?? '测频包合并失败。', report: result.report }
    const storageError = commit(result.state)
    if (storageError) return { error: storageError, report: result.report }
    return { report: result.report }
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    importText(text: string, role: Role): ImportOutcome {
      const parsed = parsePackage(text)
      if (parsed.error || !parsed.pkg) return { error: parsed.error ?? '测频包解析失败。' }
      return ingest(parsed.pkg, role)
    },
    importPackage(pkg: MeasurePackage, role: Role): ImportOutcome {
      return ingest(pkg, role)
    },
    importDemo(kind: DemoKind, role: Role): ImportOutcome {
      const pkg = kind === 'b1' ? demoPackageBench1() : kind === 'b2' ? demoPackageBench2() : demoLatePackage()
      return ingest(pkg, role)
    },
    choose(slotKey: string, readingId: string, role: Role): string {
      const denied = roleDenied(role, true)
      if (denied) return denied
      return commit(chooseReading(current, slotKey, readingId, actorOf(role)))
    },
    adopt(key: string, direction: Direction, roundId: string, role: Role): string {
      const denied = roleDenied(role, true)
      if (denied) return denied
      const result = adoptRoundPair(current, key, direction, roundId, actorOf(role))
      if (result.error || !result.state) return result.error ?? '成套采用失败。'
      return commit(result.state)
    },
    hold(key: string, reason: string, role: Role): string {
      const denied = roleDenied(role, true)
      if (denied) return denied
      return commit(holdKey(current, key, reason, actorOf(role)))
    },
    sign(key: string, note: string, role: Role): string {
      const denied = roleDenied(role, true)
      if (denied) return denied
      const result = signKey(current, key, note, actorOf(role))
      if (result.error || !result.state) return result.error ?? '签发失败。'
      return commit(result.state)
    },
    resetDemo(role: Role): string {
      const denied = roleDenied(role, false)
      if (denied) return denied
      clearMergeState()
      return commit(createDemoMergeState())
    },
    clearAll(role: Role): string {
      const denied = roleDenied(role, false)
      if (denied) return denied
      clearMergeState()
      return commit(createEmptyMergeState(DEMO_INSTRUMENT_ID, DEMO_INSTRUMENT_NAME))
    },
  }
}

export const mergeHub = createMergeHub()
