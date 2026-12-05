import type { Item, Parameters, Result } from '../core/types'

const semitones = new Map([['C4', -9], ['D4', -7], ['E4', -5], ['F4', -4], ['G4', -2], ['A4', 0], ['B4', 2], ['C5', 3]])
const show = (value: number) => Number(value.toFixed(2))

export function evaluate(items: Item[], parameters: Parameters): Result {
  const [reference, toneTolerance, lowBeat, highBeat, beatTolerance] = ['a', 'toneTolerance', 'lowBeat', 'highBeat', 'beatTolerance']
    .map(key => Number(parameters[key]))
  const valid = [reference, toneTolerance, lowBeat, highBeat, beatTolerance].every(value => Number.isFinite(value) && value >= 0) && reference > 0
  const byKey = new Map<string, Item[]>()
  for (const item of items) {
    const key = `${item.values.pitch} · ${item.values.bellows}`
    const entry = byKey.get(key) ?? []
    entry.push(item)
    byKey.set(key, entry)
  }
  const findings: Result['findings'] = []
  const marks: Result['plot']['marks'] = []
  let adjusted = 0
  let waiting = 0
  let peak = 0
  const keys = [...byKey].sort(([, a], [, b]) => (semitones.get(String(a[0].values.pitch)) ?? 99) - (semitones.get(String(b[0].values.pitch)) ?? 99))
  for (const [key, pair] of valid ? keys : []) {
    const tone = semitones.get(String(pair[0].values.pitch))
    const primary = pair.filter(item => item.values.rank === '主簧')
    const detuned = pair.filter(item => item.values.rank === '偏置簧')
    const mainHz = Number(primary[0]?.values.frequency)
    const driftHz = Number(detuned[0]?.values.frequency)
    const directions = pair.every(item => item.values.bellows === '推' || item.values.bellows === '拉')
    if (tone === undefined || !directions || pair.length !== 2 || primary.length !== 1 || detuned.length !== 1 ||
      ![mainHz, driftHz].every(value => Number.isFinite(value) && value > 0)) {
      waiting++
      findings.push({ id: pair[0].id, title: key, detail: '同一推拉方向须各有一片主簧和偏置簧的有效频率。', value: '待补测', tone: 'warn' })
      continue
    }
    const standard = reference * 2 ** (tone / 12)
    const pitchDelta = 1200 * Math.log2(mainHz / standard)
    const offset = 1200 * Math.log2(driftHz / mainHz)
    const beat = Math.abs(driftHz - mainHz)
    const desired = lowBeat + (tone + 9) / 12 * (highBeat - lowBeat)
    const pitchWarn = Math.abs(pitchDelta) > toneTolerance + 1e-8
    const beatWarn = Math.abs(beat - desired) > beatTolerance + 1e-8 || driftHz < mainHz
    const warn = pitchWarn || beatWarn
    if (warn) adjusted++
    peak = Math.max(peak, Math.abs(pitchDelta))
    const flagged = [pitchWarn ? '主簧音高超差' : '', driftHz < mainHz ? '偏置方向相反' : beatWarn ? '拍速超差' : ''].filter(Boolean).join('、')
    findings.push({
      id: pair[0].id, title: key,
      detail: `主簧偏差 ${show(pitchDelta)} 音分 · 偏置 ${show(offset)} 音分 · 目标拍频 ${show(desired)} Hz${flagged ? ` · ${flagged}` : ''}`,
      value: `${show(beat)} Hz 拍频`, tone: warn ? 'warn' : 'good',
    })
    marks.push({ label: key, value: show(beat), limit: show(desired), group: warn ? '需复调' : '达标' })
  }
  return {
    headline: !items.length ? '待登记簧片实测' : !valid ? '待核对音高档位' : adjusted ? `${adjusted} 个键位需复调` : waiting ? `${waiting} 个键位待补测` : '已测键位均已对准',
    summary: valid ? `A4 = ${reference} Hz。偏置簧应比同方向主簧偏高，比较实测拍频与逐键曲线。` : '请核对定音参考和拍频允差。',
    metrics: [
      { label: '对准键位', value: `${valid ? byKey.size - adjusted - waiting : 0} / ${byKey.size}`, detail: '主簧音偏与拍频均达到当前工单' },
      { label: '最大主簧偏差', value: marks.length ? `${show(peak)} 音分` : '—', detail: '从各完整簧对的主簧取绝对最大值' },
      { label: '待补测', value: `${waiting} 个键位`, detail: '两簧记录缺失、重复或无效' },
    ],
    findings,
    plot: { title: '逐键实测拍频与目标拍速', unit: 'Hz', variant: 'line', marks },
  }
}
