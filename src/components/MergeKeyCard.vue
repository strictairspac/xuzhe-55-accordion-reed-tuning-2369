<script setup lang="ts">
import { ref } from 'vue'
import {
  DIRECTION_LABEL,
  REED_LABEL,
  compareRevision,
  formatCents,
  formatHz,
  slotStatus,
  type KeyEvaluation,
  type KeySignoff,
  type PairMetric,
  type ReedSlot,
  type Direction,
} from '../domain/merge'
import { mergeHub } from '../core/mergeHub'
import { buildKeyVoucher } from '../domain/merge'
import { downloadJson, keyVoucherFilename } from '../core/mergeExport'
import { rowTime } from '../core/workspace'
import type { Role } from '../core/types'

const props = defineProps<{ ev: KeyEvaluation; role: Role }>()
const emit = defineEmits<{ (e: 'switch-reviewer'): void }>()

const note = ref('')
const error = ref('')
const holdOpen = ref(false)
const holdReason = ref('')

function candidatesOf(slot: ReedSlot) {
  const status = slotStatus(slot)
  return status.kind === 'conflict' ? status.candidates : []
}

function versionsNewestFirst(slot: ReedSlot) {
  return [...slot.versions].sort((a, b) => compareRevision(b, a))
}

function isWorking(pair: PairMetric) {
  const wp = props.ev.workingPair
  return !!wp && wp.direction === pair.direction && wp.roundId === pair.roundId && wp.main.id === pair.main.id
}

function metricTone(pair: PairMetric): 'good' | 'warn' {
  return pair.directionOk && pair.toneOk && pair.beatOk ? 'good' : 'warn'
}

function statusText(): string {
  if (props.ev.signoff) return props.ev.signoffChanged ? '已签发·资料有更新' : '已签发交接'
  if (props.ev.hold) return '已暂停签发'
  if (props.ev.blockers.some(b => b.code === 'conflict')) return '两台读数分歧'
  if (props.ev.blockers.length) return '待复测'
  return '可签发'
}

function statusTone(): 'good' | 'warn' | 'neutral' {
  if (props.ev.signoff && !props.ev.signoffChanged) return 'good'
  if (props.ev.blockers.length || props.ev.hold || props.ev.signoffChanged) return 'warn'
  return 'neutral'
}

function choose(slotKey: string, readingId: string) {
  error.value = mergeHub.choose(slotKey, readingId, props.role)
  if (!error.value) holdOpen.value = false
}

function adopt(direction: Direction, roundId: string) {
  error.value = mergeHub.adopt(props.ev.key, direction, roundId, props.role)
}

function doHold() {
  error.value = mergeHub.hold(props.ev.key, holdReason.value, props.role)
  if (!error.value) {
    holdOpen.value = false
    holdReason.value = ''
  }
}

function doSign() {
  error.value = mergeHub.sign(props.ev.key, note.value, props.role)
  if (!error.value) note.value = ''
}

function exportVoucher(signoff: KeySignoff) {
  downloadJson(keyVoucherFilename(signoff), buildKeyVoucher(mergeHub.state(), signoff))
}
</script>

<template>
  <article :id="`key-${ev.key}`" class="key-card" :class="{ 'is-blocked': ev.blockers.length > 0 && !ev.signoff, 'is-signed': !!ev.signoff && !ev.signoffChanged }">
    <header class="key-head">
      <div class="key-title">
        <h3>{{ ev.key }}<span class="key-unit">键位</span></h3>
        <StatusPill :tone="statusTone()">{{ statusText() }}</StatusPill>
        <StatusPill v-if="ev.hold && !ev.signoff" tone="warn">挂起待师傅核对</StatusPill>
      </div>
      <div class="key-beat">
        <template v-if="ev.workingPair">
          <strong>{{ formatHz(ev.workingPair.beatHz) }}<small> Hz 拍频</small></strong>
          <span>{{ DIRECTION_LABEL[ev.workingPair.direction] }} · {{ ev.workingPair.roundLabel }} · 目标 {{ ev.workingPair.targetBeatHz.toFixed(2) }} Hz</span>
        </template>
        <span v-else class="muted">暂无同轮拍频</span>
      </div>
    </header>

    <ul v-if="ev.blockers.length" class="blocker-list" aria-label="签发阻塞项">
      <li v-for="blocker in ev.blockers" :key="blocker.code + blocker.text">
        <span class="blocker-dot" aria-hidden="true">!</span>{{ blocker.text }}
      </li>
    </ul>
    <p v-if="ev.signoffChanged" class="stale-signoff-note" role="alert">
      该键签发后合并册又有导入或核对变化，请按最新读数重新核对并重新签发；旧凭证仍保留在签发记录中。
    </p>

    <section v-for="direction in ev.directions" :key="direction.direction" class="dir-block">
      <h4 class="dir-title">
        <span class="dir-badge" :class="direction.direction">{{ direction.label }}</span>
        {{ direction.label }}方向簧对
        <small v-if="direction.pairs.length">· {{ direction.pairs.length }} 组同轮记录</small>
      </h4>

      <!-- 同片簧两台分歧：两份读数并排保留，供师傅核对采用 -->
      <div v-for="slot in direction.conflictSlots" :key="slot.slotKey" class="conflict-box">
        <div class="conflict-head">
          <strong>{{ ev.key }} {{ direction.label }} · {{ REED_LABEL[slot.reed] }}（同一片簧）</strong>
          <span class="conflict-flag">两台各自改过，两份读数都保留</span>
        </div>
        <div class="candidate-grid">
          <button
            v-for="candidate in candidatesOf(slot)"
            :key="candidate.id"
            type="button"
            class="candidate"
            :class="{ 'is-selected': slot.selectedReadingId === candidate.id }"
            :disabled="role !== 'reviewer'"
            :aria-pressed="slot.selectedReadingId === candidate.id"
            @click="choose(slot.slotKey, candidate.id)"
          >
            <span class="candidate-freq">{{ formatHz(candidate.frequencyHz) }} <small>Hz</small></span>
            <span class="candidate-bench">{{ candidate.benchName || candidate.benchId }}</span>
            <span class="candidate-meta">{{ rowTime(candidate.revisedAt) }} · {{ candidate.roundLabel ?? candidate.roundId }} · 修订 {{ candidate.rev }}</span>
            <span class="candidate-note" v-if="candidate.note">{{ candidate.note }}</span>
            <span class="candidate-action">{{ slot.selectedReadingId === candidate.id ? '✓ 已采用（锁定）' : '师傅采用这份读数' }}</span>
          </button>
        </div>
        <details class="version-history">
          <summary>全部读数版本（{{ slot.versions.length }} 份，含晚到旧记录）</summary>
          <div class="table-scroll">
            <table>
              <thead><tr><th>来源台架</th><th>频率 Hz</th><th>轮次</th><th>修改时间</th><th>修订</th><th></th></tr></thead>
              <tbody>
                <tr v-for="version in versionsNewestFirst(slot)" :key="version.id" :class="{ 'row-selected': slot.selectedReadingId === version.id }">
                  <td>{{ version.benchName || version.benchId }}</td>
                  <td>{{ formatHz(version.frequencyHz) }}</td>
                  <td>{{ version.roundLabel ?? version.roundId }}</td>
                  <td>{{ rowTime(version.revisedAt) }}</td>
                  <td>{{ version.rev }}</td>
                  <td>
                    <AppButton v-if="role === 'reviewer'" class="small-button" :primary="slot.selectedReadingId === version.id" @click="choose(slot.slotKey, version.id)">
                      {{ slot.selectedReadingId === version.id ? '已选定' : '采用' }}
                    </AppButton>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </details>
      </div>

      <!-- 同轮簧对与拍频 -->
      <div class="pair-list">
        <article
          v-for="pair in direction.pairs"
          :key="pair.roundId + pair.main.id"
          class="pair-row"
          :class="{ 'is-working': isWorking(pair), 'is-duplicate': pair.duplicate }"
        >
          <div class="pair-info">
            <div class="pair-round">
              {{ pair.roundLabel }}
              <small>{{ pair.roundId }}</small>
              <StatusPill v-if="isWorking(pair)" tone="good">当前工作簧对</StatusPill>
              <StatusPill v-if="pair.duplicate" tone="warn">同轮重复条目</StatusPill>
            </div>
            <div class="pair-readings">
              <span>主簧 <b>{{ formatHz(pair.main.frequencyHz) }}</b> Hz · {{ pair.main.benchName || pair.main.benchId }}</span>
              <span>偏置 <b>{{ formatHz(pair.bias.frequencyHz) }}</b> Hz · {{ pair.bias.benchName || pair.bias.benchId }}</span>
            </div>
            <div class="pair-notes" v-if="pair.main.note || pair.bias.note">
              <span v-if="pair.main.note">主簧备注：{{ pair.main.note }}</span>
              <span v-if="pair.bias.note">偏置备注：{{ pair.bias.note }}</span>
            </div>
          </div>
          <div class="pair-metrics">
            <strong class="beat-value">{{ formatHz(pair.beatHz) }}<small> Hz 拍频</small></strong>
            <span class="metric-line">主簧音分 {{ formatCents(pair.mainCents) }} · 偏置偏移 {{ formatCents(pair.biasOffsetCents) }}</span>
            <span class="metric-line">目标拍速 {{ pair.targetBeatHz.toFixed(2) }} Hz · 差值 {{ pair.beatDeltaHz >= 0 ? '+' : '' }}{{ pair.beatDeltaHz.toFixed(2) }}</span>
            <div class="pill-row">
              <StatusPill :tone="metricTone(pair)">{{ pair.directionOk ? (pair.toneOk && pair.beatOk ? '音分/拍速达标' : '需收敛复调') : '偏置方向相反' }}</StatusPill>
            </div>
          </div>
          <div class="pair-actions">
            <AppButton v-if="role === 'reviewer'" secondary :disabled="false" @click="adopt(direction.direction, pair.roundId)">采用这一轮成套</AppButton>
            <span v-else class="muted role-hint">复核员可成套采用</span>
          </div>
        </article>
      </div>

      <p v-for="(issue, index) in direction.issues" :key="index" class="dir-issue">{{ issue }}</p>
      <p v-if="!direction.pairs.length && direction.crossRoundHint" class="dir-empty">{{ direction.crossRoundHint }}</p>
    </section>

    <!-- 签发区：逐键签发，其他键互不影响 -->
    <footer class="key-sign">
      <div v-if="ev.signoff" class="signoff-banner">
        <StatusPill tone="good">凭证 {{ ev.signoff.voucherId }}</StatusPill>
        <span>{{ ev.signoff.by }} · {{ rowTime(ev.signoff.at) }} · 拍频 {{ formatHz(ev.signoff.snapshot.beatHz) }} Hz</span>
        <p>{{ ev.signoff.note }}</p>
        <div class="actions">
          <AppButton secondary :disabled="role === 'reader'" @click="exportVoucher(ev.signoff)">导出此键交接凭证</AppButton>
        </div>
      </div>

      <label class="field sign-note-field">
        <span>签发说明（交给整琴检验员的复测交接）</span>
        <textarea v-model="note" rows="2" :disabled="role !== 'reviewer'" :placeholder="ev.ready ? '例如：A4 已按 15:30 轮成套读数核对，拍频 3.07 Hz，转整琴组。' : '该键尚有分歧或未同轮测齐，处理完阻塞项后才可签发。'"></textarea>
      </label>
      <p v-if="ev.hold && !ev.signoff" class="hold-note">
        此键已暂停签发：{{ ev.hold.reason }}（{{ ev.hold.by }} · {{ rowTime(ev.hold.at) }}）。重开工作台后仍会出现在待办队列。
      </p>
      <p v-if="error" class="feedback" role="alert">{{ error }}</p>
      <div class="actions sign-actions">
        <AppButton primary :disabled="role !== 'reviewer' || !ev.ready" @click="doSign">
          {{ ev.signoff ? '按最新核对重新签发此键' : '签发此键' }}
        </AppButton>
        <AppButton v-if="role === 'reviewer' && !ev.signoff" secondary @click="holdOpen = !holdOpen">
          {{ ev.hold ? '修改挂起原因' : '分不出？暂停签发此键' }}
        </AppButton>
        <button v-if="role !== 'reviewer'" type="button" class="app-link switch-role-link" @click="emit('switch-reviewer')">切换为复核员（师傅）核对签发 →</button>
      </div>
      <div v-if="holdOpen && role === 'reviewer'" class="hold-box">
        <label class="field"><span>挂起原因（会保留到下次打开工作台）</span>
          <textarea v-model="holdReason" rows="2" placeholder="例如：两份 A4 主簧读数相差 0.08 Hz，需师傅听拍或复测后再定。"></textarea>
        </label>
        <div class="actions"><AppButton primary @click="doHold">确认暂停签发</AppButton></div>
      </div>
    </footer>
  </article>
</template>
