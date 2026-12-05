<script setup lang="ts">
import { computed, ref } from 'vue'
import SectionHead from '../components/SectionHead.vue'
import MergeKeyCard from '../components/MergeKeyCard.vue'
import MetricsStrip from '../components/MetricsStrip.vue'
import { useMerge, useWorkspace, workspace } from '../store'
import { mergeHub, type DemoKind } from '../core/mergeHub'
import { downloadJson, stamp } from '../core/mergeExport'
import {
  DIRECTION_LABEL,
  REED_LABEL,
  buildMergePackage,
  evaluateAll,
  type ImportReport,
  type KeyEvaluation,
} from '../domain/merge'
import { rowTime } from '../core/workspace'
import type { Item, Metric } from '../core/types'

type FilterKey = 'all' | 'conflict' | 'retest' | 'ready' | 'signed'

const merge = useMerge()
const app = useWorkspace()
const role = computed(() => app.state.role)

const evals = computed<KeyEvaluation[]>(() => evaluateAll(merge.state))
const queue = computed(() => evals.value.filter(item => !item.signoff))

const conflictSlotCount = computed(() => evals.value.reduce((sum, item) => sum + item.conflictSlots.length, 0))
const versionCount = computed(() => Object.values(merge.state.slots).reduce((sum, slot) => sum + slot.versions.length, 0))

const metrics = computed<Metric[]>(() => [
  { label: '同架琴键位', value: `${evals.value.length}`, detail: merge.state.instrumentName ?? merge.state.instrumentId },
  { label: '接入测频台', value: `${Object.keys(merge.state.benches).length}`, detail: '两台台架的离线包来源' },
  { label: '读数版本', value: `${versionCount.value}`, detail: '分歧两份与晚到旧记录均留档' },
  { label: '分歧待核对', value: `${conflictSlotCount.value} 片`, detail: '同簧两台读数不一致，需师傅采用' },
  { label: '未办完键', value: `${queue.value.length}`, detail: '未签发键位，重开仍在队列' },
  { label: '已签发键', value: `${merge.state.signoffs.length}`, detail: '逐键交接凭证已留存' },
])

const filter = ref<FilterKey>('all')
const filters: { key: FilterKey; label: string }[] = [
  { key: 'all', label: '全部键位' },
  { key: 'conflict', label: '分歧待核对' },
  { key: 'retest', label: '待复测' },
  { key: 'ready', label: '可签发' },
  { key: 'signed', label: '已签发' },
]

function matchFilter(item: KeyEvaluation, key: FilterKey): boolean {
  const hasConflict = item.blockers.some(blocker => blocker.code === 'conflict')
  switch (key) {
    case 'conflict': return hasConflict
    case 'retest': return !hasConflict && item.blockers.length > 0
    case 'ready': return item.ready && !item.signoff
    case 'signed': return !!item.signoff
    default: return true
  }
}

const filterCounts = computed<Record<FilterKey, number>>(() => ({
  all: evals.value.length,
  conflict: evals.value.filter(e => matchFilter(e, 'conflict')).length,
  retest: evals.value.filter(e => matchFilter(e, 'retest')).length,
  ready: evals.value.filter(e => matchFilter(e, 'ready')).length,
  signed: evals.value.filter(e => matchFilter(e, 'signed')).length,
}))

const filtered = computed(() => evals.value.filter(item => matchFilter(item, filter.value)))

function queueReason(item: KeyEvaluation): string {
  if (item.hold) return '已挂起'
  const codes = new Set(item.blockers.map(b => b.code))
  if (codes.has('conflict')) return '两台分歧待采用'
  if (codes.has('duplicate')) return '重复条目待选定'
  if (codes.has('pair-missing')) return '未同轮测齐/缺片'
  return item.signoff ? '已签发' : '可签发待确认'
}

/* ---------------- 导入 / 导出 ---------------- */

const fileInput = ref<HTMLInputElement | null>(null)
const dragOver = ref(false)
const importError = ref('')
const report = ref<ImportReport | null>(null)
const syncMessage = ref('')

function openFilePicker() {
  fileInput.value?.click()
}

async function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) await readPackageFile(file)
}

function onDrop(event: DragEvent) {
  dragOver.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file) void readPackageFile(file)
}

function readPackageFile(file: File) {
  if (!/\.json$/i.test(file.name) && file.type !== 'application/json') {
    importError.value = '请选择测频台导出的 .json 离线测频包文件。'
    return
  }
  const reader = new FileReader()
  reader.onload = () => doImportText(String(reader.result ?? ''))
  reader.onerror = () => { importError.value = '文件读取失败，请重新选择测频包。' }
  reader.readAsText(file)
}

function doImportText(text: string) {
  importError.value = ''
  syncMessage.value = ''
  const outcome = mergeHub.importText(text, role.value)
  if (outcome.error) importError.value = outcome.error
  report.value = outcome.report ?? null
}

function loadDemo(kind: DemoKind) {
  importError.value = ''
  syncMessage.value = ''
  const outcome = mergeHub.importDemo(kind, role.value)
  if (outcome.error) importError.value = outcome.error
  report.value = outcome.report ?? null
}

function exportPackage() {
  downloadJson(`xuzhe-55-merge-package-${stamp()}.json`, buildMergePackage(merge.state))
}

function resetDemo() {
  const error = mergeHub.resetDemo(role.value)
  if (error) importError.value = error
  report.value = null
}

function clearAll() {
  if (!window.confirm('确定清空当前合并册吗？建议先导出合并测频包或已签发的键凭证。')) return
  const error = mergeHub.clearAll(role.value)
  if (error) importError.value = error
  report.value = null
}

function switchReviewer() {
  workspace.role('reviewer')
}

/** 把当前选定（或自动生效）的读数同步为双簧测频册记录，便于接着用既有演算调琴 */
function syncToRecords() {
  syncMessage.value = ''
  if (role.value !== 'operator') {
    syncMessage.value = '同步到双簧测频册是录入员操作，请切换到「录入员」后再同步；复核员可直接在本页核对签发。'
    return
  }
  let firstError = ''
  let count = 0
  for (const slot of Object.values(merge.state.slots)) {
    const active = slot.selectedReadingId
      ? slot.versions.find(v => v.id === slot.selectedReadingId)
      : [...slot.versions].sort((a, b) => (Date.parse(b.revisedAt) - Date.parse(a.revisedAt)) || b.rev - a.rev)[0]
    if (!active) continue
    const item: Item = {
      id: `MRG-${slot.slotKey.replace(/[^a-zA-Z0-9]+/g, '-')}`,
      name: `${slot.key} ${DIRECTION_LABEL[slot.direction]}·${REED_LABEL[slot.reed]}（合并）`,
      group: `离线合并·${merge.state.instrumentName ?? merge.state.instrumentId}`,
      values: {
        pitch: slot.key,
        bellows: DIRECTION_LABEL[slot.direction],
        rank: REED_LABEL[slot.reed],
        frequency: active.frequencyHz,
      },
      note: `来自 ${active.benchName ?? active.benchId} · ${active.roundLabel ?? active.roundId} · ${rowTime(active.revisedAt)}${slot.selectedReadingId ? ' · 师傅已选定' : ''}`,
    }
    const error = workspace.save(item)
    if (error) {
      firstError = error
      break
    }
    count += 1
  }
  syncMessage.value = firstError || `已把 ${count} 片当前生效读数同步到「双簧测频册」，可到「音分与拍速」继续演算调琴。`
}

const latestReport = computed<ImportReport | null>(() => report.value ?? merge.state.reports[0] ?? null)
</script>

<template>
  <main class="merge-page">
    <SectionHead title="离线测频包合并" hint="两台测频台分开测同一架琴：互换离线包后在此合并。同一键位同一推拉方向的两片簧须在同一轮测齐才算拍频；同簧分歧的两份读数双留师傅核对，未决键暂停签发、其他键照常交接；晚到旧记录不会改回已选定读数，重开工作台可继续处理。">
      <RouterLink class="app-link" to="/records">查看双簧测频册</RouterLink>
    </SectionHead>

    <!-- 重开后接着处理的待办队列 -->
    <section v-if="queue.length" class="resume-banner panel" aria-label="上次未办完的键">
      <div class="resume-copy">
        <span class="resume-kicker">重开工作台 · 接着处理</span>
        <h2>还有 {{ queue.length }} 个键没走完合并签发</h2>
        <p>合并册、师傅选定的读数和挂起原因都保存在本浏览器（{{ rowTime(merge.state.updatedAt) }} 更新）。刷新或重新打开页面后，下面的键仍在待办队列。</p>
      </div>
      <ul class="queue-chips">
        <li v-for="item in queue" :key="item.keyKey">
          <a :href="`#key-${item.key}`" class="queue-chip" :class="`queue-${queueReason(item) === '两台分歧待采用' ? 'conflict' : item.blockers.length ? 'retest' : 'ready'}`">
            <strong>{{ item.key }}</strong><span>{{ queueReason(item) }}</span>
          </a>
        </li>
      </ul>
    </section>
    <section v-else class="panel resume-done">
      <StatusPill tone="good">全部键位均已签发交接</StatusPill>
      <p>合并册中没有未办完的键。可导出合并测频包回传台架，或在「整琴复测单」查看凭证。</p>
      <RouterLink class="app-link" to="/handoff">前往整琴复测单 →</RouterLink>
    </section>

    <MetricsStrip :metrics="metrics" />

    <!-- 流程 -->
    <ol class="flow-steps" aria-label="合并流程">
      <li><b>1 互换包</b><span>两台测频台各自导出离线 JSON 测频包</span></li>
      <li><b>2 导入合并</b><span>同一架琴的包并入同一合并册，版本留痕</span></li>
      <li><b>3 同轮核对</b><span>同键同方向两片簧同轮配齐才算拍频；分歧双留、师傅采用</span></li>
      <li><b>4 逐键签发</b><span>未决键暂停，其余键独立签发并导出凭证</span></li>
    </ol>

    <!-- 导入 / 导出 -->
    <section class="panel merge-io">
      <div class="io-col">
        <h2>导入离线测频包</h2>
        <p class="io-hint">选择台架导出的 <code>.json</code> 包，或把文件拖到此处。也可以先用两台演示包走一遍流程。</p>
        <div
          class="dropzone"
          :class="{ 'is-over': dragOver }"
          role="button"
          tabindex="0"
          @click="openFilePicker"
          @keydown.enter="openFilePicker"
          @dragover.prevent="dragOver = true"
          @dragleave.prevent="dragOver = false"
          @drop.prevent="onDrop"
        >
          <input ref="fileInput" type="file" accept=".json,application/json" hidden @change="onFileChange" />
          <span class="dropzone-icon" aria-hidden="true">⇪</span>
          <strong>点击选择或拖入测频包 JSON</strong>
          <small>支持本工作台导出的合并包，以及含键位 / 推拉方向 / 主偏置簧 / 轮次 / 频率的台架包</small>
        </div>
        <div class="actions demo-actions">
          <AppButton secondary :disabled="role === 'reader'" @click="loadDemo('b1')">载入一号台演示包</AppButton>
          <AppButton secondary :disabled="role === 'reader'" @click="loadDemo('b2')">载入二号台演示包</AppButton>
          <AppButton secondary :disabled="role === 'reader'" @click="loadDemo('late')">载入晚到旧包（A4 旧值）</AppButton>
        </div>
        <p v-if="role === 'reader'" class="feedback" role="alert">访客身份不能导入，请在右上角切换录入员或复核员。</p>
        <p v-if="importError" class="feedback" role="alert">{{ importError }}</p>
      </div>
      <div class="io-col io-export">
        <h2>互换与交接</h2>
        <p class="io-hint">把合并后的当前生效读数导出为离线测频包，回传给另一台测频台继续调；每个已签发键可在卡片内单独导出凭证。</p>
        <div class="actions action-row">
          <AppButton primary :disabled="role === 'reader'" @click="exportPackage">导出合并测频包（JSON）</AppButton>
          <AppButton secondary :disabled="role === 'reader'" @click="syncToRecords">同步当前读数到双簧测频册</AppButton>
        </div>
        <p v-if="syncMessage" :class="syncMessage.startsWith('已把') ? 'sync-ok' : 'feedback'" role="status">{{ syncMessage }}</p>
        <div class="actions action-row danger-row">
          <AppButton secondary :disabled="role === 'reader'" @click="resetDemo">恢复两台演示数据</AppButton>
          <AppButton secondary :disabled="role === 'reader'" @click="clearAll">清空合并册</AppButton>
          <button v-if="role !== 'reviewer'" type="button" class="app-link" @click="switchReviewer">切换为复核员（师傅）→</button>
        </div>
        <p class="bench-line">
          <span v-for="bench in Object.values(merge.state.benches)" :key="bench.benchId" class="bench-chip">
            {{ bench.benchName }}<small>· {{ bench.packageCount }} 包 · {{ bench.readingCount }} 条 · 最近 {{ rowTime(bench.lastImportedAt ?? merge.state.updatedAt) }}</small>
          </span>
          <span v-if="!Object.keys(merge.state.benches).length" class="muted">尚未接入任何测频台。</span>
        </p>
      </div>
    </section>

    <!-- 最近合并报告 -->
    <section v-if="latestReport" class="panel report-card" :class="{ 'report-error': !latestReport.ok }" aria-live="polite">
      <div class="report-head">
        <h2>最近合并报告 · {{ latestReport.benchName }}</h2>
        <StatusPill :tone="latestReport.ok ? 'good' : 'warn'">{{ latestReport.ok ? '已合并' : '已拒绝' }}</StatusPill>
        <small>{{ rowTime(latestReport.receivedAt) }} · {{ latestReport.packageId }}</small>
      </div>
      <p v-if="latestReport.error" class="feedback">{{ latestReport.error }}</p>
      <p v-if="latestReport.skippedDuplicatePackage" class="report-note warn-text">该包已合并过（packageId 重复），未重复入账。</p>
      <div v-if="latestReport.ok" class="report-counts">
        <span><b>{{ latestReport.readingsInPackage }}</b> 包内读数</span>
        <span><b>{{ latestReport.addedVersions }}</b> 新增版本</span>
        <span><b>{{ latestReport.duplicateReadings }}</b> 去重条目</span>
        <span><b>{{ latestReport.touchedSlots }}</b> 触及簧槽</span>
        <span><b>{{ latestReport.conflicts.length }}</b> 新分歧</span>
        <span><b>{{ latestReport.staleProtected.length }}</b> 旧记录拦截</span>
      </div>
      <ul v-if="latestReport.conflicts.length" class="report-list conflict-report">
        <li v-for="conflict in latestReport.conflicts" :key="conflict.slotKey">
          <strong>{{ conflict.key }} {{ DIRECTION_LABEL[conflict.direction] }}·{{ REED_LABEL[conflict.reed] }}</strong>
          两份读数均已保留：{{ conflict.benchA }} <code>{{ conflict.readingA.frequencyHz.toFixed(2) }} Hz</code>
          对 {{ conflict.benchB }} <code>{{ conflict.readingB.frequencyHz.toFixed(2) }} Hz</code>
          —— 请在下方键卡中由师傅核对采用，该键签发已暂停。
        </li>
      </ul>
      <ul v-if="latestReport.staleProtected.length" class="report-list stale-report">
        <li v-for="stale in latestReport.staleProtected" :key="stale.incomingId">
          <StatusPill tone="good">已锁定选定值</StatusPill>{{ stale.message }}
        </li>
      </ul>
      <p v-for="(note, index) in latestReport.notes" :key="index" class="report-note">{{ note }}</p>
    </section>

    <!-- 过滤与键卡 -->
    <div class="filter-tabs" role="tablist" aria-label="按键状态筛选">
      <button
        v-for="tab in filters"
        :key="tab.key"
        type="button"
        role="tab"
        :aria-selected="filter === tab.key"
        class="filter-tab"
        :class="{ active: filter === tab.key }"
        @click="filter = tab.key"
      >
        {{ tab.label }}<span class="tab-count">{{ filterCounts[tab.key] }}</span>
      </button>
    </div>

    <div class="key-grid">
      <MergeKeyCard v-for="item in filtered" :key="item.keyKey" :ev="item" :role="role" @switch-reviewer="switchReviewer" />
      <section v-if="!filtered.length" class="panel empty">当前筛选下没有键位。可切换筛选或导入新的测频包。</section>
    </div>

    <!-- 审计日志 -->
    <details class="panel log-panel">
      <summary>合并台账日志与留痕（{{ merge.state.log.length }} 条）</summary>
      <ol class="log-list">
        <li v-for="entry in merge.state.log" :key="entry.id" :class="`log-${entry.tone ?? 'neutral'}`">
          <time>{{ rowTime(entry.at) }}</time><span>{{ entry.text }}</span>
        </li>
      </ol>
    </details>
  </main>
</template>
