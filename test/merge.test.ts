import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PACKAGE_FORMAT,
  createEmptyMergeState,
  evaluateAll,
  evaluateKey,
  mergePackage,
  parsePackage,
  chooseReading,
  adoptRoundPair,
  signKey,
  holdKey,
  slotKeyOf,
  keyKeyOf,
  type MeasurePackage,
  type ReedReading,
  type Direction,
  type ReedRole,
} from '../src/domain/merge.ts'

const INSTRUMENT = 'Q-TEST'

function reading(over: Partial<ReedReading> & {
  key: string
  direction: Direction
  reed: ReedRole
  frequencyHz: number
  roundId: string
}): ReedReading {
  return {
    id: over.id ?? `r-${over.key}-${over.direction}-${over.reed}-${over.roundId}-${over.frequencyHz}`,
    instrumentId: INSTRUMENT,
    measuredAt: '2026-12-05T10:00:00+08:00',
    revisedAt: '2026-12-05T10:01:00+08:00',
    rev: 1,
    benchId: 'B1',
    benchName: '一号台',
    ...over,
  }
}

function packageOf(benchId: string, benchName: string, readings: ReedReading[], packageId = `PKG-${benchId}-${readings.length}`): MeasurePackage {
  return {
    format: PACKAGE_FORMAT,
    packageId,
    instrumentId: INSTRUMENT,
    instrumentName: '测试琴',
    benchId,
    benchName,
    exportedAt: '2026-12-05T10:10:00+08:00',
    readings,
  }
}

function merge(pkg: MeasurePackage, state = createEmptyMergeState(INSTRUMENT, '测试琴', '2026-12-05T09:00:00+08:00')) {
  return mergePackage(state, pkg, { now: '2026-12-05T10:11:00+08:00' })
}

test('解析器接受中文方向/簧列与数字字符串，并拒绝坏包', () => {
  const text = JSON.stringify({
    packageId: 'p1', instrumentId: INSTRUMENT, benchId: 'B9', benchName: '九号台',
    exportedAt: '2026-12-05T10:00:00+08:00',
    readings: [{ key: 'A4', direction: '推', reed: '参考簧', frequency: '440.2', roundId: 'R1' }],
  })
  const parsed = parsePackage(text)
  assert.ok(parsed.pkg, parsed.error)
  assert.equal(parsed.pkg!.readings[0].direction, 'push')
  assert.equal(parsed.pkg!.readings[0].reed, 'main')
  assert.equal(parsed.pkg!.readings[0].frequencyHz, 440.2)

  assert.ok(parsePackage('not json').error)
  const bad = parsePackage(JSON.stringify({ packageId: 'x', instrumentId: INSTRUMENT, benchId: 'B', readings: [] }))
  assert.ok(bad.error)
  const badRow = parsePackage(JSON.stringify({
    packageId: 'x', instrumentId: INSTRUMENT, benchId: 'B', exportedAt: '2026-12-05T10:00:00+08:00',
    readings: [{ key: 'A4', direction: '左', reed: '主簧', frequency: 440, roundId: 'R1' }],
  }))
  assert.ok(badRow.error)
})

test('同键同方向同轮两片簧才算拍频，音分与目标拍速按曲线计算', () => {
  const pkg = packageOf('B1', '一号台', [
    reading({ key: 'C4', direction: 'push', reed: 'main', frequencyHz: 261.86, roundId: 'R1', roundLabel: '第一轮' }),
    reading({ key: 'C4', direction: 'push', reed: 'bias', frequencyHz: 263.83, roundId: 'R1', roundLabel: '第一轮' }),
  ])
  const { state } = merge(pkg)
  const ev = evaluateKey(state, 'C4')
  assert.equal(ev.ready, true, JSON.stringify(ev.blockers))
  assert.ok(ev.workingPair)
  assert.ok(Math.abs(ev.workingPair!.beatHz - 1.97) < 1e-9)
  assert.ok(Math.abs(ev.workingPair!.targetBeatHz - 2) < 1e-9) // C4 为低音端点
  assert.ok(ev.workingPair!.mainCents > 1 && ev.workingPair!.mainCents < 2)
  assert.equal(ev.workingPair!.directionOk, true)
})

test('两片簧跨轮或缺少一片时不产生拍频结论，键被阻塞待复测', () => {
  const pkg = packageOf('B1', '一号台', [
    reading({ id: 'E4-M', key: 'E4', direction: 'pull', reed: 'main', frequencyHz: 329.9, roundId: 'R1' }),
    reading({ id: 'E4-B', key: 'E4', direction: 'pull', reed: 'bias', frequencyHz: 332.44, roundId: 'R2' }),
    reading({ id: 'D4-M', key: 'D4', direction: 'push', reed: 'main', frequencyHz: 293.66, roundId: 'R1' }),
  ])
  const { state } = merge(pkg)
  const e4 = evaluateKey(state, 'E4')
  assert.equal(e4.ready, false)
  assert.ok(e4.blockers.some(b => b.code === 'pair-missing' && b.text.includes('未在同一轮测齐')))
  assert.equal(e4.workingPair, undefined)
  const d4 = evaluateKey(state, 'D4')
  assert.equal(d4.ready, false)
  assert.ok(d4.blockers.some(b => b.code === 'pair-missing' && b.text.includes('偏置簧')))
  assert.match(signKey(state, 'E4', '交接', '复核员').error ?? '', /不能签发/)
})

test('同轮重复条目在师傅成套采用前阻塞，采用后可签发且快照取最新版本', () => {
  const pkg = packageOf('B1', '一号台', [
    reading({ id: 'C4-M', key: 'C4', direction: 'push', reed: 'main', frequencyHz: 261.86, roundId: 'R1' }),
    reading({ id: 'C4-B-OLD', key: 'C4', direction: 'push', reed: 'bias', frequencyHz: 263.83, roundId: 'R1', revisedAt: '2026-12-05T10:02:00+08:00', rev: 1 }),
    reading({ id: 'C4-B-NEW', key: 'C4', direction: 'push', reed: 'bias', frequencyHz: 263.85, roundId: 'R1', revisedAt: '2026-12-05T10:06:00+08:00', rev: 2 }),
  ])
  const { state: merged } = merge(pkg)
  assert.equal(evaluateKey(merged, 'C4').ready, false)
  assert.ok(evaluateKey(merged, 'C4').blockers.some(b => b.code === 'duplicate'))

  const adopted = adoptRoundPair(merged, 'C4', 'push', 'R1', '复核员', '2026-12-05T10:20:00+08:00')
  assert.ok(adopted.state)
  const ev = evaluateKey(adopted.state!, 'C4')
  assert.equal(ev.ready, true, JSON.stringify(ev.blockers))
  assert.equal(ev.workingPair!.bias.id, 'C4-B-NEW')
  assert.ok(Math.abs(ev.workingPair!.beatHz - 1.99) < 1e-9)

  const signed = signKey(adopted.state!, 'C4', '按 10:06 偏置读数交接', '复核员', '2026-12-05T10:21:00+08:00')
  assert.ok(signed.signoff, signed.error)
  assert.equal(signed.signoff!.snapshot.biasFrequencyHz, 263.85)
  assert.equal(adopted.state!.signoffs.length, 0) // 纯函数：原状态未被改写
  assert.equal(signed.state!.signoffs.length, 1)
})

test('两台改过同一片簧：两份读数双留，该键暂停签发，其他键照常签发', () => {
  const p1 = packageOf('bench-1', '一号台', [
    reading({ id: 'A4-M1', benchId: 'bench-1', benchName: '一号台', key: 'A4', direction: 'push', reed: 'main', frequencyHz: 440.27, roundId: 'R1', revisedAt: '2026-12-05T15:18:00+08:00', rev: 3 }),
    reading({ id: 'A4-B1', benchId: 'bench-1', benchName: '一号台', key: 'A4', direction: 'push', reed: 'bias', frequencyHz: 443.42, roundId: 'R1' }),
    reading({ id: 'C5-M', benchId: 'bench-1', benchName: '一号台', key: 'C5', direction: 'pull', reed: 'main', frequencyHz: 523.04, roundId: 'R1' }),
    reading({ id: 'C5-B', benchId: 'bench-1', benchName: '一号台', key: 'C5', direction: 'pull', reed: 'bias', frequencyHz: 526.79, roundId: 'R1' }),
  ], 'PKG-B1')
  const p2 = packageOf('bench-2', '二号台', [
    reading({ id: 'A4-M2', benchId: 'bench-2', benchName: '二号台', key: 'A4', direction: 'push', reed: 'main', frequencyHz: 440.35, roundId: 'R2', revisedAt: '2026-12-05T15:36:00+08:00', rev: 1 }),
    reading({ id: 'A4-B2', benchId: 'bench-2', benchName: '二号台', key: 'A4', direction: 'push', reed: 'bias', frequencyHz: 443.42, roundId: 'R2' }),
  ], 'PKG-B2')

  let state = merge(p1).state
  state = merge(p2, state).state

  const a4 = evaluateKey(state, 'A4')
  assert.equal(a4.conflictSlots.length, 1)
  assert.equal(a4.conflictSlots[0].versions.length, 2) // 两份读数都保留
  assert.ok(a4.blockers.some(b => b.code === 'conflict' && b.text.includes('440.27') && b.text.includes('440.35')))
  assert.equal(a4.ready, false)
  assert.match(signKey(state, 'A4', 'x', '复核员').error ?? '', /不能签发/)

  const c5 = evaluateKey(state, 'C5')
  assert.equal(c5.ready, true, JSON.stringify(c5.blockers))
  const c5Signed = signKey(state, 'C5', 'C5 同轮配齐，照常交接', '复核员')
  assert.ok(c5Signed.signoff, c5Signed.error)
  assert.equal(c5Signed.state!.signoffs[0].key, 'C5')
  assert.equal(evaluateKey(c5Signed.state!, 'A4').ready, false) // A4 仍未决

  // 师傅挂起 A4：原因持久化在状态里，重开后仍能在队列看到
  const held = holdKey(state, 'A4', '两份 A4 主簧相差 0.08Hz，需听拍核对', '复核员')
  assert.ok(held.holds[keyKeyOf(INSTRUMENT, 'A4')])
  const all = evaluateAll(held)
  assert.ok(all.some(e => e.key === 'A4' && e.hold?.reason.includes('0.08')))
})

test('师傅选定后，晚到的旧记录只归档留痕，绝不改回已选定读数', () => {
  const b1Readings = [
    reading({ id: 'A4-M1', benchId: 'bench-1', benchName: '一号台', key: 'A4', direction: 'push', reed: 'main', frequencyHz: 440.27, roundId: 'R1500', roundLabel: '15:00 复点轮', revisedAt: '2026-12-05T15:18:00+08:00', rev: 3 }),
    reading({ id: 'A4-B1', benchId: 'bench-1', benchName: '一号台', key: 'A4', direction: 'push', reed: 'bias', frequencyHz: 443.42, roundId: 'R1500', roundLabel: '15:00 复点轮' }),
  ]
  const b2Readings = [
    reading({ id: 'A4-M2', benchId: 'bench-2', benchName: '二号台', key: 'A4', direction: 'push', reed: 'main', frequencyHz: 440.35, roundId: 'R1530', roundLabel: '15:30 双簧档轮', revisedAt: '2026-12-05T15:36:00+08:00', rev: 1 }),
    reading({ id: 'A4-B2', benchId: 'bench-2', benchName: '二号台', key: 'A4', direction: 'push', reed: 'bias', frequencyHz: 443.42, roundId: 'R1530', roundLabel: '15:30 双簧档轮' }),
  ]
  let state = createEmptyMergeState(INSTRUMENT, '测试琴')
  state = merge(packageOf('bench-1', '一号台', b1Readings, 'PKG-B1'), state).state
  state = merge(packageOf('bench-2', '二号台', b2Readings, 'PKG-B2'), state).state

  const mainSlotKey = slotKeyOf({ instrumentId: INSTRUMENT, key: 'A4', direction: 'push', reed: 'main' })
  assert.equal(evaluateKey(state, 'A4').conflictSlots.length, 1)

  // 师傅成套采用一号台 15:00 轮
  const adopted = adoptRoundPair(state, 'A4', 'push', 'R1500', '复核员')
  assert.ok(adopted.state, adopted.error)
  state = adopted.state!
  const slotAfterChoose = state.slots[mainSlotKey]
  assert.equal(slotAfterChoose.selectedReadingId, 'A4-M1')
  assert.equal(slotAfterChoose.versions.find(v => v.id === 'A4-M1')!.frequencyHz, 440.27)

  // 晚到的旧包：同一槽位的更早修订值 440.11
  const late = packageOf('bench-1', '一号台', [
    reading({ id: 'A4-M-OLD', benchId: 'bench-1', benchName: '一号台', key: 'A4', direction: 'push', reed: 'main', frequencyHz: 440.11, roundId: 'R1450', roundLabel: '14:50 初测轮', measuredAt: '2026-12-05T14:56:00+08:00', revisedAt: '2026-12-05T14:57:00+08:00', rev: 1 }),
  ], 'PKG-LATE-OLD')
  const result = mergePackage(state, late, { now: '2026-12-05T16:05:00+08:00' })
  state = result.state

  const slot = state.slots[mainSlotKey]
  assert.equal(slot.selectedReadingId, 'A4-M1', '选定 id 必须保持不变')
  assert.equal(slot.versions.find(v => v.id === slot.selectedReadingId)!.frequencyHz, 440.27, '选定频率不得被旧记录改回')
  assert.ok(slot.versions.some(v => v.id === 'A4-M-OLD' && v.frequencyHz === 440.11), '旧记录仍须留档')
  assert.equal(result.report.staleProtected.length, 1)
  assert.ok(result.report.staleProtected[0].message.includes('440.11') && result.report.staleProtected[0].message.includes('440.27'))
  assert.equal(evaluateKey(state, 'A4').ready, true, '锁定选择且同轮成套后 A4 应可签发')

  // 再导一次同一个晚到包：按 packageId 幂等跳过
  const again = mergePackage(state, late)
  assert.equal(again.report.skippedDuplicatePackage, true)
  assert.equal(again.state, state)
})

test('重复导入同一测频包幂等；不同琴台编号拒绝合并', () => {
  const pkg = packageOf('B1', '一号台', [
    reading({ key: 'A4', direction: 'push', reed: 'main', frequencyHz: 440, roundId: 'R1' }),
    reading({ key: 'A4', direction: 'push', reed: 'bias', frequencyHz: 443, roundId: 'R1' }),
  ], 'PKG-DUP')
  const first = merge(pkg)
  const second = mergePackage(first.state, pkg)
  assert.equal(second.report.skippedDuplicatePackage, true)
  assert.equal(second.state, first.state)

  const otherInstrument = { ...pkg, packageId: 'PKG-OTHER', instrumentId: 'Q-OTHER' }
  const rejected = mergePackage(first.state, otherInstrument)
  assert.equal(rejected.report.ok, false)
  assert.match(rejected.report.error ?? '', /不是同一架琴/)
  assert.equal(rejected.state, first.state)
})

test('访客/未复核身份由调用方之外的纯函数不拦截，但签发快照包含拍频与音分', () => {
  const pkg = packageOf('B1', '一号台', [
    reading({ id: 'A4-M', key: 'A4', direction: 'push', reed: 'main', frequencyHz: 440.27, roundId: 'R1' }),
    reading({ id: 'A4-B', key: 'A4', direction: 'push', reed: 'bias', frequencyHz: 443.42, roundId: 'R1' }),
  ])
  const state = merge(pkg).state
  const signed = signKey(state, 'A4', '核对无误', '复核员')
  assert.ok(signed.signoff)
  assert.ok(signed.signoff!.voucherId.startsWith('KV-'))
  assert.ok(Math.abs(signed.signoff!.snapshot.beatHz - 3.15) < 1e-9)
  assert.equal(signed.signoff!.snapshot.directionOk, true)
})
