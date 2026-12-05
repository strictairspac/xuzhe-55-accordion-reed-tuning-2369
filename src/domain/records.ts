import type { Field, Item } from '../core/types'

export const fields: Field[] = [
  { key: 'pitch', label: '键位', type: 'select', options: ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'] },
  { key: 'bellows', label: '风箱方向', type: 'select', options: ['推', '拉'] },
  { key: 'rank', label: '簧列', type: 'select', options: ['主簧', '偏置簧'] },
  { key: 'frequency', label: '实测频率', type: 'number', min: 100, max: 1000, unit: 'Hz', step: 0.01 },
]

export const seedRecords: Item[] = [
  { id: 'RC-01', name: 'C4 推·主簧', group: '低音架', values: { pitch: 'C4', bellows: '推', rank: '主簧', frequency: 261.86 }, note: '上推平均三次档位读数。' },
  { id: 'RC-02', name: 'C4 推·偏置', group: '低音架', values: { pitch: 'C4', bellows: '推', rank: '偏置簧', frequency: 263.83 }, note: '先对准主簧，再测偏置列。' },
  { id: 'RC-11', name: 'E4 拉·主簧', group: '中音架', values: { pitch: 'E4', bellows: '拉', rank: '主簧', frequency: 329.9 }, note: '同一麦克风距，风箱向外。' },
  { id: 'RC-12', name: 'E4 拉·偏置', group: '中音架', values: { pitch: 'E4', bellows: '拉', rank: '偏置簧', frequency: 332.44 }, note: '切换偏置列后读数稳定。' },
  { id: 'RC-21', name: 'A4 推·主簧', group: '中音架', values: { pitch: 'A4', bellows: '推', rank: '主簧', frequency: 440.27 }, note: '经过短暖机后的读数。' },
  { id: 'RC-22', name: 'A4 推·偏置', group: '中音架', values: { pitch: 'A4', bellows: '推', rank: '偏置簧', frequency: 443.42 }, note: '同时试听了两列拍频。' },
  { id: 'RC-31', name: 'C5 拉·主簧', group: '高音架', values: { pitch: 'C5', bellows: '拉', rank: '主簧', frequency: 523.04 }, note: '拉箱中段读数，避免起音瞬态。' },
  { id: 'RC-32', name: 'C5 拉·偏置', group: '高音架', values: { pitch: 'C5', bellows: '拉', rank: '偏置簧', frequency: 526.79 }, note: '高端目标比低端稍快。' },
]
