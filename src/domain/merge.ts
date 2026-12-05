/**
 * 两台测频台离线测频包的互换、合并与逐键签发领域逻辑。
 *
 * 关键业务规则（与需求一一对应）：
 * 1. 同一键位、同一推拉方向的两片簧（主簧 / 偏置簧）必须在同一轮测齐，才计算拍频；
 *    跨轮或缺片的组合只列待复测，不生成拍频结论。
 * 2. 两台测频台对同一片簧各留下一份不同读数时，两份读数都进入合并册并保留，
 *    由师傅（复核员）核对采用；未采用前该键的签发被暂停，其他键不受影响。
 * 3. 师傅一旦选定某份读数，选择即锁定：晚到的旧记录只会归档留痕，
 *    绝不会把已选定的读数改回去。
 * 4. 合并册与签发记录持久化在浏览器存储中，重开工作台后未决键仍在待办队列。
 *
 * 本模块不依赖 Vue / DOM / localStorage，可直接用 node:test 验证。
 */

export const MERGE_SCHEMA = 'huangge-reed-merge-ledger/v1'
export const PACKAGE_FORMAT = 'huangge-reed-measure-package/v1'

/** 推拉方向：push=推，pull=拉 */
export type Direction = 'push' | 'pull'
/** 簧列：main=固定主簧（参考簧），bias=产生拍动的偏置簧 */
export type ReedRole = 'main' | 'bias'

export const DIRECTION_LABEL: Record<Direction, string> = { push: '推', pull: '拉' }
export const REED_LABEL: Record<ReedRole, string> = { main: '主簧', bias: '偏置簧' }

/** 键位相对 A4 的十二平均律半音数（与既有演算保持同一音高表） */
export const PITCH_SEMITONE: Record<string, number> = {
  C4: -9, D4: -7, E4: -5, F4: -4, G4: -2, A4: 0, B4: 2, C5: 3,
}
export const PITCH_ORDER = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5']

/** 工坊常用双簧档标定参数（与 domain/controls 的「常用双簧档」一致） */
export const DEFAULT_TUNING = {
  a4: 440,
  toneToleranceCents: 3,
  lowBeatHz: 2,
  highBeatHz: 3.7,
  beatToleranceHz: 0.35,
} as const

/** 频率一致判定容差（读数保留两位小数，0.005Hz 以内视为同值） */
const FREQ_EPS = 1e-6

export type Tone = 'good' | 'warn' | 'neutral'

/** 单条簧片实测读数（测频台上的一条记录版本） */
export interface ReedReading {
  /** 读数实例 id；同一 id 重复导入视为同一条，不重复入账 */
  id: string
  instrumentId: string
  key: string
  direction: Direction
  reed: ReedRole
  frequencyHz: number
  /** 测量轮次 id：同 key+direction 下主簧与偏置簧 roundId 相同才算同轮测齐 */
  roundId: string
  roundLabel?: string
  measuredAt: string
  /** 在台架上最后一次修改时间，用于新旧版本比较 */
  revisedAt: string
  /** 台架本地修订号，每次修改 +1 */
  rev: number
  benchId: string
  benchName?: string
  operator?: string
  note?: string
}

/** 一台测频台导出的离线测频包 */
export interface MeasurePackage {
  format: string
  packageId: string
  instrumentId: string
  instrumentName?: string
  benchId: string
  benchName: string
  exportedAt: string
  rounds?: { id: string; label?: string; at?: string }[]
  readings: ReedReading[]
}

export interface BenchInfo {
  benchId: string
  benchName: string
  operator?: string
  lastPackageId?: string
  lastImportedAt?: string
  packageCount: number
  readingCount: number
}

/** 同一片物理簧在合并册中的槽位：累积所有来源版本与师傅的选定 */
export interface ReedSlot {
  slotKey: string
  instrumentId: string
  key: string
  direction: Direction
  reed: ReedRole
  /** 按修订新旧升序保存的全部读数版本（两份分歧读数都在其中） */
  versions: ReedReading[]
  /** 师傅显式选定的读数 id；一旦设置，任何导入都不能改它 */
  selectedReadingId: string | null
  selectedAt?: string
  selectedBy?: string
}

export interface MergeLogEntry {
  id: string
  at: string
  kind: 'import' | 'conflict' | 'stale' | 'select' | 'adopt' | 'hold' | 'sign' | 'system'
  text: string
  tone?: Tone
}

export interface ImportConflict {
  slotKey: string
  key: string
  direction: Direction
  reed: ReedRole
  benchA: string
  benchB: string
  readingA: ReedReading
  readingB: ReedReading
}

export interface StaleEvent {
  slotKey: string
  key: string
  direction: Direction
  reed: ReedRole
  selectedReadingId: string
  selectedFrequencyHz: number
  selectedBasisAt: string
  incomingId: string
  incomingFrequencyHz: number
  incomingBasisAt: string
  message: string
}

export interface ImportReport {
  ok: boolean
  error?: string
  packageId: string
  benchId: string
  benchName: string
  receivedAt: string
  /** 同一个 packageId 重复导入 */
  skippedDuplicatePackage?: boolean
  readingsInPackage: number
  addedVersions: number
  duplicateReadings: number
  touchedSlots: number
  conflicts: ImportConflict[]
  staleProtected: StaleEvent[]
  notes: string[]
}

export interface PairMetric {
  direction: Direction
  roundId: string
  roundLabel: string
  main: ReedReading
  bias: ReedReading
  beatHz: number
  /** 主簧相对十二平均律目标音高的音分偏差 */
  mainCents: number
  /** 偏置簧相对主簧的音分偏移（正值表示偏置簧偏高，即产生拍动的方向） */
  biasOffsetCents: number
  targetBeatHz: number
  beatDeltaHz: number
  toneDeltaCents: number
  toneOk: boolean
  beatOk: boolean
  /** 偏置簧频率是否高于主簧（偏置方向正确） */
  directionOk: boolean
  /** 同一轮同一簧列存在多条记录（重复条目，需师傅选定或单列复测） */
  duplicate: boolean
}

export interface Blocker {
  code: 'conflict' | 'pair-missing' | 'duplicate'
  text: string
}

export interface DirectionEvaluation {
  direction: Direction
  label: string
  /** 所有「同轮测齐」的簧对（含重复轮），最新轮在前 */
  pairs: PairMetric[]
  /** 只有单片 / 跨轮等未配齐的轮次说明 */
  issues: string[]
  crossRoundHint?: string
  conflictSlots: ReedSlot[]
  workingPair?: PairMetric
}

export interface KeySignoff {
  voucherId: string
  keyKey: string
  instrumentId: string
  key: string
  direction: Direction
  roundId: string
  at: string
  by: string
  note: string
  readingIds: [string, string]
  snapshot: {
    beatHz: number
    mainCents: number
    biasOffsetCents: number
    targetBeatHz: number
    directionOk: boolean
    mainFrequencyHz: number
    biasFrequencyHz: number
    roundLabel: string
  }
}

export interface KeyHold {
  at: string
  by: string
  reason: string
}

export interface MergeState {
  schema: typeof MERGE_SCHEMA
  instrumentId: string
  instrumentName?: string
  createdAt: string
  updatedAt: string
  benches: Record<string, BenchInfo>
  slots: Record<string, ReedSlot>
  /** 最新签发在前；每个键可因复核后重发而保留多份凭证 */
  signoffs: KeySignoff[]
  holds: Record<string, KeyHold>
  /** 最近导入报告，最新在前 */
  reports: ImportReport[]
  /** 合并台账日志，最新在前 */
  log: MergeLogEntry[]
}

/* ------------------------------------------------------------------ */
/* 基础工具                                                            */
/* ------------------------------------------------------------------ */

export function uid(prefix = 'id'): string {
  const rand = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().replaceAll('-', '').slice(0, 12)
    : Math.random().toString(36).slice(2, 14)
  return `${prefix}-${Date.now().toString(36)}-${rand}`
}

function makeLogEntry(kind: MergeLogEntry['kind'], text: string, at: string, tone?: Tone): MergeLogEntry {
  return { id: uid('log'), at, kind, text, tone }
}

export function slotKeyOf(r: Pick<ReedReading, 'instrumentId' | 'key' | 'direction' | 'reed'>): string {
  return `${r.instrumentId}::${r.key}::${r.direction}::${r.reed}`
}

export function keyKeyOf(instrumentId: string, key: string): string {
  return `${instrumentId}::${key}`
}

export function pitchOrderIndex(key: string): number {
  const idx = PITCH_ORDER.indexOf(key)
  return idx === -1 ? 99 : idx
}

export function formatHz(value: number): string {
  return Number(value).toFixed(2)
}

export function formatCents(value: number): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(1)}`
}

/** 读数的修订时间基准（优先最后修改时间） */
export function readingBasisTime(r: ReedReading): number {
  for (const raw of [r.revisedAt, r.measuredAt]) {
    const t = Date.parse(raw)
    if (Number.isFinite(t)) return t
  }
  return 0
}

/** 版本新旧比较：先比修订时间，再比修订号；返回负值表示 a 更旧 */
export function compareRevision(a: ReedReading, b: ReedReading): number {
  const ta = readingBasisTime(a)
  const tb = readingBasisTime(b)
  if (ta !== tb) return ta - tb
  return (a.rev || 0) - (b.rev || 0)
}

export function normalizeDirection(value: unknown): Direction | null {
  const s = String(value ?? '').trim().toLowerCase()
  if (s === 'push' || s === '推' || s === 'p' || s === 'push方向') return 'push'
  if (s === 'pull' || s === '拉' || s === 'l' || s === 'pull方向') return 'pull'
  return null
}

export function normalizeReed(value: unknown): ReedRole | null {
  const s = String(value ?? '').trim().toLowerCase()
  if (s === 'main' || s === 'main reed' || s === '主簧' || s === '主' || s === '参考簧' || s === 'reference') return 'main'
  if (s === 'bias' || s === 'bias reed' || s === '偏置簧' || s === '偏置' || s === '偏' || s === 'detune') return 'bias'
  return null
}

export function pitchTargetHz(key: string, a4 = DEFAULT_TUNING.a4): number {
  const tone = PITCH_SEMITONE[key]
  return a4 * 2 ** ((tone ?? 0) / 12)
}

export function centsDeviation(frequencyHz: number, targetHz: number): number {
  return 1200 * Math.log2(frequencyHz / targetHz)
}

/** 目标拍速在 C4 低音端点与 C5 高音端点之间按半音线性插值 */
export function targetBeatHzForKey(key: string, tuning: typeof DEFAULT_TUNING = DEFAULT_TUNING): number {
  const tone = PITCH_SEMITONE[key] ?? 0
  return tuning.lowBeatHz + ((tone + 9) / 12) * (tuning.highBeatHz - tuning.lowBeatHz)
}

/* ------------------------------------------------------------------ */
/* 离线包解析与校验                                                    */
/* ------------------------------------------------------------------ */

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value)
    return Number.isFinite(n) ? n : null
  }
  return null
}

function asNonEmptyString(value: unknown): string {
  return String(value ?? '').trim()
}

/**
 * 解析并归一化离线测频包文本。
 * 对中文方向/簧列别名、数字字符串频率保持宽容；结构或字段不合法时返回中文错误。
 */
export function parsePackage(text: string): { pkg?: MeasurePackage; error?: string } {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { error: '文件不是合法的 JSON 测频包，请选择两台测频台导出的 .json 包。' }
  }
  if (!raw || typeof raw !== 'object') return { error: '测频包内容应为 JSON 对象。' }
  const data = raw as Record<string, unknown>
  const readingsRaw = data.readings
  if (!Array.isArray(readingsRaw) || readingsRaw.length === 0) {
    return { error: '测频包缺少 readings 读数列表（至少一条测频记录）。' }
  }
  const packageId = asNonEmptyString(data.packageId) || uid('pkg')
  const instrumentId = asNonEmptyString(data.instrumentId)
  const benchId = asNonEmptyString(data.benchId)
  const benchName = asNonEmptyString(data.benchName) || benchId || '未知测频台'
  const exportedAt = asNonEmptyString(data.exportedAt) || new Date().toISOString()
  if (!instrumentId) return { error: '测频包缺少 instrumentId（琴台编号），无法确认是同一架琴。' }
  if (!benchId) return { error: '测频包缺少 benchId（测频台编号），无法区分两台台架。' }
  if (!Number.isFinite(Date.parse(exportedAt))) return { error: '测频包 exportedAt 时间格式无效。' }

  const rounds = Array.isArray(data.rounds)
    ? data.rounds
        .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
        .map(r => ({ id: asNonEmptyString(r.id), label: asNonEmptyString(r.label) || undefined, at: asNonEmptyString(r.at) || undefined }))
        .filter(r => r.id)
    : undefined
  const roundLabels = new Map((rounds ?? []).map(r => [r.id, r.label]))

  const readings: ReedReading[] = []
  const errors: string[] = []
  readingsRaw.forEach((row, index) => {
    if (!row || typeof row !== 'object') {
      errors.push(`第 ${index + 1} 条不是有效记录。`)
      return
    }
    const r = row as Record<string, unknown>
    const key = asNonEmptyString(r.key ?? r.pitch)
    const direction = normalizeDirection(r.direction ?? r.bellows)
    const reed = normalizeReed(r.reed ?? r.rank ?? r.kind)
    const frequencyHz = asFiniteNumber(r.frequencyHz ?? r.frequency)
    const roundId = asNonEmptyString(r.roundId ?? r.round) || `round-${index + 1}`
    const measuredAt = asNonEmptyString(r.measuredAt ?? r.measuredAtText) || exportedAt
    const revisedAt = asNonEmptyString(r.revisedAt ?? r.updatedAt) || measuredAt
    const rev = asFiniteNumber(r.rev ?? r.revision) ?? 1

    const problems: string[] = []
    if (!key) problems.push('缺少键位')
    if (!direction) problems.push('推拉方向只能是「推/拉」')
    if (!reed) problems.push('簧列只能是「主簧/偏置簧」')
    if (frequencyHz === null || frequencyHz <= 0 || frequencyHz > 5000) problems.push('实测频率需为 0–5000 Hz 的数值')
    if (!Number.isFinite(Date.parse(measuredAt)) || !Number.isFinite(Date.parse(revisedAt))) problems.push('测量/修改时间无效')
    if (problems.length) {
      errors.push(`第 ${index + 1} 条（${key || '未知键位'}）：${problems.join('、')}。`)
      return
    }
    const explicitId = asNonEmptyString(r.id ?? r.readingId)
    readings.push({
      id: explicitId || `${benchId}-${instrumentId}-${key}-${direction}-${reed}-${roundId}-${index + 1}`,
      instrumentId: asNonEmptyString(r.instrumentId) || instrumentId,
      key,
      direction: direction as Direction,
      reed: reed as ReedRole,
      frequencyHz: frequencyHz as number,
      roundId,
      roundLabel: asNonEmptyString(r.roundLabel) || roundLabels.get(roundId),
      measuredAt,
      revisedAt,
      rev: Math.max(1, Math.trunc(rev as number)),
      benchId: asNonEmptyString(r.benchId) || benchId,
      benchName: asNonEmptyString(r.benchName) || benchName,
      operator: asNonEmptyString(r.operator) || undefined,
      note: asNonEmptyString(r.note) || undefined,
    })
  })

  if (errors.length) return { error: `测频包校验未通过：${errors.slice(0, 4).join(' ')}${errors.length > 4 ? ` 等 ${errors.length} 处问题。` : ''}` }

  return {
    pkg: {
      format: asNonEmptyString(data.format) || PACKAGE_FORMAT,
      packageId,
      instrumentId,
      instrumentName: asNonEmptyString(data.instrumentName) || undefined,
      benchId,
      benchName,
      exportedAt,
      rounds,
      readings,
    },
  }
}

/* ------------------------------------------------------------------ */
/* 合并册状态                                                          */
/* ------------------------------------------------------------------ */

export function createEmptyMergeState(
  instrumentId = 'QIN-055',
  instrumentName = '街坊琴社·双中音手风琴（No.55）',
  now = new Date().toISOString(),
): MergeState {
  return {
    schema: MERGE_SCHEMA,
    instrumentId,
    instrumentName,
    createdAt: now,
    updatedAt: now,
    benches: {},
    slots: {},
    signoffs: [],
    holds: {},
    reports: [],
    log: [{
      id: uid('log'),
      at: now,
      kind: 'system',
      text: '合并工作台已建立：等待两台测频台导入离线测频包。',
      tone: 'neutral',
    }],
  }
}

function readingFingerprint(r: ReedReading): string {
  return [r.benchId, r.key, r.direction, r.reed, r.roundId, r.frequencyHz, r.measuredAt, r.revisedAt, r.rev].join('|')
}

/** 槽位当前状态：已选定 / 两台分歧 / 一致或单台 */
export type SlotStatus =
  | { kind: 'selected'; active: ReedReading }
  | { kind: 'conflict'; candidates: ReedReading[] }
  | { kind: 'aligned'; active: ReedReading; benchCount: number }
  | { kind: 'empty' }

/** 每个测频台在该槽位的最新版本（按修订时间/修订号），最新在前 */
export function latestByBench(slot: ReedSlot): ReedReading[] {
  const map = new Map<string, ReedReading>()
  for (const version of slot.versions) {
    const current = map.get(version.benchId)
    if (!current || compareRevision(version, current) > 0) map.set(version.benchId, version)
  }
  return [...map.values()].sort((a, b) => compareRevision(b, a))
}

export function slotStatus(slot: ReedSlot): SlotStatus {
  if (slot.selectedReadingId) {
    const active = slot.versions.find(v => v.id === slot.selectedReadingId)
    if (active) return { kind: 'selected', active }
  }
  const candidates = latestByBench(slot)
  if (candidates.length === 0) return { kind: 'empty' }
  if (candidates.length >= 2 && Math.abs(candidates[0].frequencyHz - candidates[1].frequencyHz) > FREQ_EPS) {
    return { kind: 'conflict', candidates: candidates.slice(0, 2) }
  }
  return { kind: 'aligned', active: candidates[0], benchCount: candidates.length }
}

export function slotActiveReading(slot: ReedSlot): ReedReading | undefined {
  const status = slotStatus(slot)
  if (status.kind === 'selected' || status.kind === 'aligned') return status.active
  if (status.kind === 'conflict') return status.candidates[0]
  return slot.versions[slot.versions.length - 1]
}

export interface MergeOptions {
  now?: string
  actor?: string
}

/**
 * 把一个离线测频包合并进合并册。纯函数：返回新状态与本次报告，不触碰入参状态。
 * 合并规则：
 * - packageId 重复 → 幂等跳过；
 * - 琴台编号不一致 → 拒绝（不是同一架琴）；
 * - 读数按 id / 内容指纹去重；
 * - 同片簧的多台最新值不同 → 形成分歧，两份都保留；
 * - 槽位已有师傅选定读数时，导入永不改写选择；更旧的记录额外登记为「晚到旧记录已拦截」。
 */
export function mergePackage(state: MergeState, pkg: MeasurePackage, options: MergeOptions = {}): { state: MergeState; report: ImportReport } {
  const now = options.now ?? new Date().toISOString()
  const report: ImportReport = {
    ok: true,
    packageId: pkg.packageId,
    benchId: pkg.benchId,
    benchName: pkg.benchName,
    receivedAt: now,
    readingsInPackage: pkg.readings.length,
    addedVersions: 0,
    duplicateReadings: 0,
    touchedSlots: 0,
    conflicts: [],
    staleProtected: [],
    notes: [],
  }

  if (state.reports.some(r => r.packageId === pkg.packageId && !r.skippedDuplicatePackage)) {
    report.skippedDuplicatePackage = true
    report.notes.push('这份测频包的 packageId 已合并过，重复导入未重复入账。')
    return { state, report }
  }

  if (state.instrumentId && pkg.instrumentId && pkg.instrumentId !== state.instrumentId) {
    report.ok = false
    report.error = `测频包属于琴台「${pkg.instrumentId}」，当前合并册是「${state.instrumentId}」，不是同一架琴，已拒绝合并。`
    return { state, report }
  }

  const next: MergeState = structuredClone(state)
  next.instrumentId = pkg.instrumentId || next.instrumentId
  if (pkg.instrumentName) next.instrumentName = pkg.instrumentName

  const bench: BenchInfo = next.benches[pkg.benchId] ?? {
    benchId: pkg.benchId,
    benchName: pkg.benchName,
    packageCount: 0,
    readingCount: 0,
  }
  bench.benchName = pkg.benchName || bench.benchName
  if (pkg.readings.some(r => r.operator)) bench.operator = pkg.readings.find(r => r.operator)?.operator ?? bench.operator
  bench.lastPackageId = pkg.packageId
  bench.lastImportedAt = now
  bench.packageCount += 1
  next.benches[pkg.benchId] = bench

  const touched = new Set<string>()
  const fingerprints = new Set<string>()
  for (const slot of Object.values(next.slots)) {
    for (const v of slot.versions) fingerprints.add(readingFingerprint(v))
  }

  for (const reading of pkg.readings) {
    const sk = slotKeyOf(reading)
    let slot = next.slots[sk]
    if (!slot) {
      slot = {
        slotKey: sk,
        instrumentId: reading.instrumentId,
        key: reading.key,
        direction: reading.direction,
        reed: reading.reed,
        versions: [],
        selectedReadingId: null,
      }
      next.slots[sk] = slot
    }

    const sameId = slot.versions.some(v => v.id === reading.id)
    const fingerprint = readingFingerprint(reading)
    const sameContent = fingerprints.has(fingerprint)
    if (sameId || sameContent) {
      report.duplicateReadings += 1
      continue
    }

    const selectedBefore = slot.selectedReadingId
      ? slot.versions.find(v => v.id === slot.selectedReadingId)
      : undefined
    if (selectedBefore && compareRevision(reading, selectedBefore) < 0) {
      report.staleProtected.push({
        slotKey: sk,
        key: reading.key,
        direction: reading.direction,
        reed: reading.reed,
        selectedReadingId: selectedBefore.id,
        selectedFrequencyHz: selectedBefore.frequencyHz,
        selectedBasisAt: selectedBefore.revisedAt,
        incomingId: reading.id,
        incomingFrequencyHz: reading.frequencyHz,
        incomingBasisAt: reading.revisedAt,
        message: `${reading.key} ${DIRECTION_LABEL[reading.direction]}·${REED_LABEL[reading.reed]}：晚到旧记录 ${formatHz(reading.frequencyHz)} Hz（${reading.revisedAt}）早于已选定的 ${formatHz(selectedBefore.frequencyHz)} Hz（${selectedBefore.revisedAt}），选定读数保持不变。`,
      })
    }

    slot.versions.push(reading)
    slot.versions.sort(compareRevision)
    fingerprints.add(fingerprint)
    report.addedVersions += 1
    if (!touched.has(sk)) {
      touched.add(sk)
      report.touchedSlots += 1
    }
    bench.readingCount += 1
  }

  // 汇总本次触及槽位上的新分歧
  for (const sk of touched) {
    const slot = next.slots[sk]
    const status = slotStatus(slot)
    if (status.kind === 'conflict') {
      const [a, b] = status.candidates
      report.conflicts.push({
        slotKey: sk,
        key: slot.key,
        direction: slot.direction,
        reed: slot.reed,
        benchA: a.benchName || a.benchId,
        benchB: b.benchName || b.benchId,
        readingA: a,
        readingB: b,
      })
    }
  }

  const logEntries: MergeLogEntry[] = [
    makeLogEntry('import', `合并「${pkg.benchName}」离线包 ${pkg.packageId.slice(0, 10)}：新增 ${report.addedVersions} 条读数版本，去重 ${report.duplicateReadings} 条，触及 ${report.touchedSlots} 个簧槽。`, now, 'neutral'),
  ]
  for (const conflict of report.conflicts) {
    logEntries.unshift(makeLogEntry('conflict', `${conflict.key} ${DIRECTION_LABEL[conflict.direction]}·${REED_LABEL[conflict.reed]} 两台读数不一致：${conflict.benchA} ${formatHz(conflict.readingA.frequencyHz)} Hz 对 ${conflict.benchB} ${formatHz(conflict.readingB.frequencyHz)} Hz，两份均保留，待师傅核对。`, now, 'warn'))
  }
  for (const stale of report.staleProtected) {
    logEntries.unshift(makeLogEntry('stale', `晚到旧记录未回退选定值：${stale.message}`, now, 'warn'))
  }

  next.log = [...logEntries, ...next.log].slice(0, 80)
  next.reports = [report, ...next.reports].slice(0, 30)
  next.updatedAt = now
  return { state: next, report }
}

/* ------------------------------------------------------------------ */
/* 逐键演算：同轮簧对、拍频、音分、签发条件                            */
/* ------------------------------------------------------------------ */

function pairFromReadings(
  key: string,
  direction: Direction,
  roundId: string,
  main: ReedReading,
  bias: ReedReading,
  duplicate: boolean,
): PairMetric {
  const target = targetBeatHzForKey(key)
  const standard = pitchTargetHz(key)
  const mainCents = centsDeviation(main.frequencyHz, standard)
  const biasOffsetCents = centsDeviation(bias.frequencyHz, main.frequencyHz)
  const beatHz = Math.abs(bias.frequencyHz - main.frequencyHz)
  const roundLabel = main.roundLabel ?? bias.roundLabel ?? roundId
  return {
    direction,
    roundId,
    roundLabel,
    main,
    bias,
    beatHz,
    mainCents,
    biasOffsetCents,
    targetBeatHz: target,
    beatDeltaHz: beatHz - target,
    toneDeltaCents: mainCents,
    toneOk: Math.abs(mainCents) <= DEFAULT_TUNING.toneToleranceCents + 1e-8,
    beatOk: Math.abs(beatHz - target) <= DEFAULT_TUNING.beatToleranceHz + 1e-8,
    directionOk: bias.frequencyHz > main.frequencyHz,
    duplicate,
  }
}

function buildPair(
  key: string,
  direction: Direction,
  roundId: string,
  mainVersions: ReedReading[],
  biasVersions: ReedReading[],
): PairMetric {
  const main = [...mainVersions].sort(compareRevision).at(-1) as ReedReading
  const bias = [...biasVersions].sort(compareRevision).at(-1) as ReedReading
  return pairFromReadings(key, direction, roundId, main, bias, mainVersions.length > 1 || biasVersions.length > 1)
}

/** 槽位当前生效读数：师傅选定优先；其次多台一致/单台最新；分歧未决时为 undefined */
function effectiveReading(slot: ReedSlot | undefined): ReedReading | undefined {
  if (!slot) return undefined
  const status = slotStatus(slot)
  if (status.kind === 'selected' || status.kind === 'aligned') return status.active
  if (status.kind === 'conflict') return undefined
  return [...slot.versions].sort(compareRevision).at(-1)
}

function evaluateDirection(state: MergeState, key: string, direction: Direction): DirectionEvaluation {
  const mainSlot = Object.values(state.slots).find(s => s.key === key && s.direction === direction && s.reed === 'main')
  const biasSlot = Object.values(state.slots).find(s => s.key === key && s.direction === direction && s.reed === 'bias')
  // 该键此方向完全没有测频数据：不生成任何待办/阻塞（键的方向覆盖由实际数据决定）
  if (!mainSlot && !biasSlot) {
    return { direction, label: DIRECTION_LABEL[direction], pairs: [], issues: [], conflictSlots: [] }
  }
  const conflictSlots = [mainSlot, biasSlot].filter((s): s is ReedSlot => !!s && slotStatus(s).kind === 'conflict')

  const rounds = new Set<string>()
  for (const slot of [mainSlot, biasSlot]) for (const v of slot?.versions ?? []) rounds.add(v.roundId)

  const pairs: PairMetric[] = []
  const issues: string[] = []
  for (const roundId of rounds) {
    const mains = (mainSlot?.versions ?? []).filter(v => v.roundId === roundId)
    const biases = (biasSlot?.versions ?? []).filter(v => v.roundId === roundId)
    const label = mains[0]?.roundLabel ?? biases[0]?.roundLabel ?? roundId
    if (mains.length && biases.length) {
      pairs.push(buildPair(key, direction, roundId, mains, biases))
    } else if (mains.length) {
      issues.push(`「${label}」同轮只有主簧 ${mains.length} 条记录，缺偏置簧，不能算拍频，列入待复测。`)
    } else if (biases.length) {
      issues.push(`「${label}」同轮只有偏置簧 ${biases.length} 条记录，缺主簧，不能算拍频，列入待复测。`)
    }
  }
  pairs.sort((a, b) => compareRevision(b.bias, a.bias) || compareRevision(b.main, a.main))

  let crossRoundHint: string | undefined
  if (pairs.length === 0) {
    const newestMain = mainSlot ? latestByBench(mainSlot)[0] ?? [...mainSlot.versions].sort(compareRevision).at(-1) : undefined
    const newestBias = biasSlot ? latestByBench(biasSlot)[0] ?? [...biasSlot.versions].sort(compareRevision).at(-1) : undefined
    if (newestMain && newestBias && newestMain.roundId !== newestBias.roundId) {
      crossRoundHint = `主簧最新记录在「${newestMain.roundLabel ?? newestMain.roundId}」，偏置簧最新记录在「${newestBias.roundLabel ?? newestBias.roundId}」，两片未在同一轮测齐，不算拍频，请同轮补测。`
    } else if (!mainSlot) {
      crossRoundHint = `该${DIRECTION_LABEL[direction]}方向还没有主簧（参考簧）记录。`
    } else if (!biasSlot) {
      crossRoundHint = `该${DIRECTION_LABEL[direction]}方向还没有偏置簧记录。`
    } else {
      crossRoundHint = `该${DIRECTION_LABEL[direction]}方向的两片簧没有同轮记录，请在同一轮测齐。`
    }
  }

  // 权威工作簧对：取两个槽位的当前生效读数（师傅选定优先）。
  // 只有两片生效读数属于同一轮时才成立——这是「同轮测齐才算拍频」的硬约束，
  // 也防止只选定分歧一侧后与另一侧的其他轮读数拼成跨轮拍频。
  const effectiveMain = effectiveReading(mainSlot)
  const effectiveBias = effectiveReading(biasSlot)
  let workingPair: PairMetric | undefined
  if (effectiveMain && effectiveBias && effectiveMain.roundId === effectiveBias.roundId) {
    const roundId = effectiveMain.roundId
    const rawMains = (mainSlot?.versions ?? []).filter(v => v.roundId === roundId)
    const rawBiases = (biasSlot?.versions ?? []).filter(v => v.roundId === roundId)
    const duplicate = rawMains.length > 1 || rawBiases.length > 1
    workingPair = pairFromReadings(key, direction, roundId, effectiveMain, effectiveBias, duplicate)
  }

  return { direction, label: DIRECTION_LABEL[direction], pairs, issues, crossRoundHint, conflictSlots, workingPair }
}

export interface KeyEvaluation {
  instrumentId: string
  key: string
  keyKey: string
  order: number
  directions: DirectionEvaluation[]
  conflictSlots: ReedSlot[]
  blockers: Blocker[]
  ready: boolean
  workingPair?: PairMetric
  signoff?: KeySignoff
  hold?: KeyHold
  signoffChanged: boolean
}

export function evaluateKey(state: MergeState, key: string): KeyEvaluation {
  const instrumentId = state.instrumentId
  const kKey = keyKeyOf(instrumentId, key)
  const directions: DirectionEvaluation[] = (['push', 'pull'] as Direction[])
    .map(d => evaluateDirection(state, key, d))
    .filter(d => d.pairs.length > 0 || d.conflictSlots.length > 0 || d.issues.length > 0 || d.crossRoundHint)

  const conflictSlots = directions.flatMap(d => d.conflictSlots)
  const blockers: Blocker[] = []
  /** 每个方向是否存在阻塞，用于挑选签发快照所用的工作簧对 */
  const directionBlocked = new Map<Direction, boolean>()

  for (const slot of conflictSlots) {
    const status = slotStatus(slot)
    if (status.kind !== 'conflict') continue
    const [a, b] = status.candidates
    blockers.push({
      code: 'conflict',
      text: `${key} ${DIRECTION_LABEL[slot.direction]}·${REED_LABEL[slot.reed]}：两台各自改过同一片簧，${a.benchName || a.benchId} ${formatHz(a.frequencyHz)} Hz 与 ${b.benchName || b.benchId} ${formatHz(b.frequencyHz)} Hz 两份读数并存，需师傅核对采用一份。`,
    })
    directionBlocked.set(slot.direction, true)
  }

  for (const d of directions) {
    if (directionBlocked.get(d.direction)) continue
    const mainSlot = Object.values(state.slots).find(s => s.key === key && s.direction === d.direction && s.reed === 'main')
    const biasSlot = Object.values(state.slots).find(s => s.key === key && s.direction === d.direction && s.reed === 'bias')
    const mainEff = effectiveReading(mainSlot)
    const biasEff = effectiveReading(biasSlot)

    if (!mainEff || !biasEff) {
      blockers.push({ code: 'pair-missing', text: d.crossRoundHint ?? `${key} ${d.label}方向缺少主簧或偏置簧记录，待复测。` })
      directionBlocked.set(d.direction, true)
      continue
    }
    if (mainEff.roundId !== biasEff.roundId) {
      blockers.push({
        code: 'pair-missing',
        text: `${key} ${d.label}方向当前生效的主簧在「${mainEff.roundLabel ?? mainEff.roundId}」、偏置簧在「${biasEff.roundLabel ?? biasEff.roundId}」，两片未在同一轮测齐，不算拍频；请成套采用同一轮读数或同轮补测。`,
      })
      directionBlocked.set(d.direction, true)
      continue
    }
    if (d.workingPair?.duplicate && !(mainSlot?.selectedReadingId && biasSlot?.selectedReadingId)) {
      blockers.push({
        code: 'duplicate',
        text: `${key} ${d.label}方向「${d.workingPair.roundLabel}」同轮存在重复读数条目，请师傅采用其中一份（可成套采用该轮）后再签发。`,
      })
      directionBlocked.set(d.direction, true)
    }
  }

  const workingPair = directions.find(d => d.workingPair && !directionBlocked.get(d.direction))?.workingPair
    ?? directions.find(d => d.workingPair)?.workingPair

  const signoff = state.signoffs.find(s => s.keyKey === kKey)
  const hold = state.holds[kKey]
  let signoffChanged = false
  if (signoff) {
    const current = workingPair
    signoffChanged = !!current && (current.main.id !== signoff.readingIds[0] || current.bias.id !== signoff.readingIds[1] || blockers.length > 0)
  }

  return {
    instrumentId,
    key,
    keyKey: kKey,
    order: pitchOrderIndex(key),
    directions,
    conflictSlots,
    blockers,
    ready: blockers.length === 0,
    workingPair,
    signoff,
    hold,
    signoffChanged,
  }
}

export function evaluateAll(state: MergeState): KeyEvaluation[] {
  const keys = new Set<string>()
  for (const slot of Object.values(state.slots)) keys.add(slot.key)
  for (const signoff of state.signoffs) keys.add(signoff.key)
  for (const kKey of Object.keys(state.holds)) keys.add(kKey.split('::').at(-1) ?? '')
  return [...keys]
    .filter(Boolean)
    .map(key => evaluateKey(state, key))
    .sort((a, b) => a.order - b.order || a.key.localeCompare(b.key, 'zh-CN'))
}

/* ------------------------------------------------------------------ */
/* 师傅核对动作与逐键签发                                              */
/* ------------------------------------------------------------------ */

function nowIso(now?: string): string {
  return now ?? new Date().toISOString()
}

/** 师傅在某个簧槽上采用某一份读数（选择锁定，后续导入不可改） */
export function chooseReading(state: MergeState, slotKey: string, readingId: string, actor: string, now?: string): MergeState {
  const slot = state.slots[slotKey]
  const reading = slot?.versions.find(v => v.id === readingId)
  if (!slot || !reading) return state
  const at = nowIso(now)
  const next = structuredClone(state)
  const target = next.slots[slotKey]
  target.selectedReadingId = readingId
  target.selectedAt = at
  target.selectedBy = actor
  next.log = [makeLogEntry('select', `师傅（${actor}）采用 ${reading.key} ${DIRECTION_LABEL[reading.direction]}·${REED_LABEL[reading.reed]} 的 ${formatHz(reading.frequencyHz)} Hz 读数（来源：${reading.benchName || reading.benchId}，轮次 ${reading.roundLabel ?? reading.roundId}）；该选择已锁定，晚到旧记录不能改回。`, at, 'good'), ...next.log].slice(0, 80)
  next.updatedAt = at
  return next
}

/** 成套采用某键某方向某一轮的主簧+偏置簧读数（同轮配齐后一次选定） */
export function adoptRoundPair(
  state: MergeState,
  key: string,
  direction: Direction,
  roundId: string,
  actor: string,
  now?: string,
): { state: MergeState; error?: string } {
  const at = nowIso(now)
  const mainSlot = Object.values(state.slots).find(s => s.key === key && s.direction === direction && s.reed === 'main')
  const biasSlot = Object.values(state.slots).find(s => s.key === key && s.direction === direction && s.reed === 'bias')
  const mains = (mainSlot?.versions ?? []).filter(v => v.roundId === roundId).sort(compareRevision)
  const biases = (biasSlot?.versions ?? []).filter(v => v.roundId === roundId).sort(compareRevision)
  const main = mains.at(-1)
  const bias = biases.at(-1)
  if (!mainSlot || !biasSlot || !main || !bias) {
    return { state, error: '这一轮的主簧或偏置簧记录不完整，无法成套采用。' }
  }
  let next = chooseReading(state, mainSlot.slotKey, main.id, actor, at)
  next = chooseReading(next, biasSlot.slotKey, bias.id, actor, at)
  next.log = [makeLogEntry('adopt', `师傅（${actor}）成套采用 ${key} ${DIRECTION_LABEL[direction]}方向「${main.roundLabel ?? roundId}」同轮簧对：主簧 ${formatHz(main.frequencyHz)} Hz + 偏置簧 ${formatHz(bias.frequencyHz)} Hz，拍频 ${formatHz(Math.abs(bias.frequencyHz - main.frequencyHz))} Hz。`, at, 'good'), ...next.log].slice(0, 80)
  next.updatedAt = at
  return { state: next }
}

/** 师傅暂无法判定：显式挂起该键（暂停签发），原因保留并进入重开后的待办 */
export function holdKey(state: MergeState, key: string, reason: string, actor: string, now?: string): MergeState {
  const at = nowIso(now)
  const kKey = keyKeyOf(state.instrumentId, key)
  const next = structuredClone(state)
  next.holds[kKey] = {
    at,
    by: actor,
    reason: reason.trim() || '两台读数无法判定取舍，师傅暂停签发该键，留待继续核对。',
  }
  next.log = [makeLogEntry('hold', `键位 ${key} 被师傅（${actor}）暂停签发：${next.holds[kKey].reason} 其他键照常交接。`, at, 'warn'), ...next.log].slice(0, 80)
  next.updatedAt = at
  return next
}

export interface SignResult {
  state?: MergeState
  signoff?: KeySignoff
  error?: string
}

/** 逐键签发：只有无阻塞（分歧已采用、同轮簧对齐备、重复已选定）的键可签发 */
export function signKey(state: MergeState, key: string, note: string, actor: string, now?: string): SignResult {
  const at = nowIso(now)
  const evaluation = evaluateKey(state, key)
  if (evaluation.blockers.length > 0) {
    return { error: `「${key}」尚不能签发：${evaluation.blockers.map(b => b.text).join('；')}` }
  }
  if (!note.trim()) return { error: '请填写签发说明（交接给整琴检验员的备注）。' }
  const pair = evaluation.workingPair
  if (!pair) return { error: `「${key}」没有可签发的同轮拍频簧对。` }

  const voucherId = `KV-${at.replace(/[-:T.Z]/g, '').slice(0, 14)}-${uid('v').slice(-6)}`
  const signoff: KeySignoff = {
    voucherId,
    keyKey: evaluation.keyKey,
    instrumentId: state.instrumentId,
    key,
    direction: pair.direction,
    roundId: pair.roundId,
    at,
    by: actor,
    note: note.trim(),
    readingIds: [pair.main.id, pair.bias.id],
    snapshot: {
      beatHz: pair.beatHz,
      mainCents: pair.mainCents,
      biasOffsetCents: pair.biasOffsetCents,
      targetBeatHz: pair.targetBeatHz,
      directionOk: pair.directionOk,
      mainFrequencyHz: pair.main.frequencyHz,
      biasFrequencyHz: pair.bias.frequencyHz,
      roundLabel: pair.roundLabel,
    },
  }

  const next = structuredClone(state)
  next.signoffs = [signoff, ...next.signoffs]
  delete next.holds[evaluation.keyKey]
  next.log = [makeLogEntry('sign', `键位 ${key}（${DIRECTION_LABEL[pair.direction]}·${pair.roundLabel}）由 ${actor} 签发，凭证 ${voucherId}，拍频 ${formatHz(pair.beatHz)} Hz。`, at, 'good'), ...next.log].slice(0, 80)
  next.updatedAt = at
  return { state: next, signoff }
}

/** 把合并册当前有效读数导出为可回传台架/互换的离线测频包 */
export function buildMergePackage(state: MergeState, now?: string): MeasurePackage {
  const at = nowIso(now)
  const readings: ReedReading[] = []
  for (const slot of Object.values(state.slots)) {
    const active = slotActiveReading(slot)
    if (active) readings.push({ ...active, benchId: 'workbench', benchName: '簧格工坊·合并工作台' })
  }
  return {
    format: PACKAGE_FORMAT,
    packageId: `WB-PKG-${at.replace(/[-:T.Z]/g, '').slice(0, 14)}-${uid('p').slice(-6)}`,
    instrumentId: state.instrumentId,
    instrumentName: state.instrumentName,
    benchId: 'workbench',
    benchName: '簧格工坊·合并工作台',
    exportedAt: at,
    readings,
  }
}

/** 键交接凭证的导出对象 */
export function buildKeyVoucher(state: MergeState, signoff: KeySignoff): Record<string, unknown> {
  const evaluation = evaluateKey(state, signoff.key)
  return {
    kind: 'huangge-key-handoff-voucher/v1',
    workspace: '簧格工坊·手风琴簧片调音',
    exportedAt: new Date().toISOString(),
    instrumentId: signoff.instrumentId,
    key: signoff.key,
    signoff,
    currentEvaluation: {
      ready: evaluation.ready,
      blockers: evaluation.blockers,
    },
  }
}
