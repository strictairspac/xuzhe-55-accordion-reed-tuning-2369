import type { Field, Scenario } from '../core/types'

export const controls: Field[] = [
  { key: 'a', label: 'A4 定音参考', type: 'number', min: 415, max: 466, unit: 'Hz', step: 0.1 },
  { key: 'toneTolerance', label: '主簧音分允差', type: 'number', min: 0, max: 30, unit: '音分', step: 0.1 },
  { key: 'lowBeat', label: 'C4 目标拍频', type: 'number', min: 0, max: 12, unit: 'Hz', step: 0.1 },
  { key: 'highBeat', label: 'C5 目标拍频', type: 'number', min: 0, max: 12, unit: 'Hz', step: 0.1 },
  { key: 'beatTolerance', label: '拍频允差', type: 'number', min: 0, max: 5, unit: 'Hz', step: 0.1 },
]

export const scenarios: Scenario[] = [
  { name: '常用双簧档', description: '保留偏置列的原有轻抖音。', values: { a: 440, toneTolerance: 3, lowBeat: 2, highBeat: 3.7, beatTolerance: 0.35 } },
  { name: '室内合奏窄拍', description: '合奏采用较慢的摇曳效果，收紧拍频允差。', values: { a: 440, toneTolerance: 3, lowBeat: 1.1, highBeat: 2.2, beatTolerance: 0.28 } },
  { name: '模拟 442 Hz 同台', description: '标准音稍高，保留常用拍动曲线。', values: { a: 442, toneTolerance: 4, lowBeat: 2, highBeat: 3.7, beatTolerance: 0.35 } },
]
