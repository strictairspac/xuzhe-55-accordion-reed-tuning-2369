import { meta } from './workspace'
import { MERGE_SCHEMA, type MergeState } from '../domain/merge'

const key = meta.slug + ':merge:v1'

/** 读取合并册；形状不符或存储不可用时返回 undefined（由调用方装载演示数据） */
export function readMergeState(): MergeState | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null') as MergeState | null
    if (!data || data.schema !== MERGE_SCHEMA) return undefined
    if (!data.slots || typeof data.slots !== 'object' || !data.benches || typeof data.benches !== 'object') return undefined
    if (!Array.isArray(data.signoffs) || !Array.isArray(data.reports) || !Array.isArray(data.log)) return undefined
    return data
  } catch {
    return undefined
  }
}

export function writeMergeState(state: MergeState): string {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存合并册，请先导出测频包或键凭证，再释放存储空间。'
  }
}

export function clearMergeState(): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // 存储不可用时忽略，内存中的合并册仍可继续操作
  }
}
