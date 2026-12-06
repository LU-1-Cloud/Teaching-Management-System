<template>
  <div class="class-timer" :class="state">
    <div class="timer-face">
      <span class="timer-state">
        <i class="state-dot"></i>
        {{ stateText }}
      </span>
      <strong class="timer-clock">{{ clockText }}</strong>
      <span class="timer-range">{{ rangeText }}</span>
    </div>

    <div class="timer-body">
      <div class="timer-count">
        <span>{{ mainLabel }}</span>
        <strong>{{ mainText }}</strong>
        <em v-if="subText">{{ subText }}</em>
        <em v-if="offDay" class="off-day">今日非课表日</em>
      </div>

      <div class="timer-track">
        <i class="fill" :style="{ width: progress }"></i>
        <i class="tick late" :style="{ left: latePos }" :title="`迟到判定 ${lateTimeText}`"></i>
        <i class="tick absent" :style="{ left: absentPos }" :title="`旷课判定 ${absentTimeText}`"></i>
      </div>

      <div class="timer-marks">
        <span>迟到判定 {{ lateTimeText }}</span>
        <span>旷课判定 {{ absentTimeText }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'

const props = defineProps({
  schedule: { type: Object, default: null },
  lateAfter: { type: Number, default: 10 },
  absentAfter: { type: Number, default: 40 }
})

const WEEK_NAMES = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日']
const now = ref(Date.now())
let clock = null

onMounted(() => {
  clock = setInterval(() => {
    now.value = Date.now()
  }, 1000)
})

onUnmounted(() => {
  if (clock) clearInterval(clock)
})

function pad(n) {
  return String(n).padStart(2, '0')
}

function toDate(time) {
  if (!time) return null
  const d = new Date()
  const [h, m, s] = String(time).split(':')
  d.setHours(Number(h) || 0, Number(m) || 0, Number(s) || 0, 0)
  return d
}

// 计时以今天的课表起止时间为基准，时长缺失时按 90 分钟兜底
const startAt = computed(() => toDate(props.schedule?.start_time))
const endAt = computed(() => toDate(props.schedule?.end_time))
const durationMs = computed(() => {
  if (!startAt.value || !endAt.value) return 0
  return Math.max(60000, endAt.value - startAt.value)
})

const state = computed(() => {
  if (!startAt.value || !endAt.value) return 'unknown'
  if (now.value < startAt.value.getTime()) return 'pending'
  if (now.value >= endAt.value.getTime()) return 'finished'
  return 'in_class'
})

const stateText = computed(
  () =>
    ({
      pending: '未开始',
      in_class: '上课中',
      finished: '已下课',
      unknown: '未排课'
    })[state.value]
)

const clockText = computed(() => {
  const d = new Date(now.value)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
})

const todayWeek = computed(() => new Date(now.value).getDay() || 7)
const weekName = computed(() => WEEK_NAMES[props.schedule?.day_of_week] || '')
const offDay = computed(
  () => !!props.schedule?.day_of_week && props.schedule.day_of_week !== todayWeek.value
)

const rangeText = computed(() => {
  if (!props.schedule?.start_time) return '未设置上课时间'
  const text = `${String(props.schedule.start_time).slice(0, 5)} - ${String(props.schedule.end_time).slice(0, 5)}`
  return weekName.value ? `${text} · ${weekName.value}` : text
})

const mainLabel = computed(
  () =>
    ({
      pending: '距上课还剩',
      in_class: '已上课',
      finished: '下课已过',
      unknown: '计时'
    })[state.value]
)

const mainText = computed(() => {
  if (!startAt.value) return '--'
  if (state.value === 'pending') return formatSpan(startAt.value.getTime() - now.value)
  if (state.value === 'in_class') return formatSpan(now.value - startAt.value.getTime())
  if (state.value === 'finished') return formatSpan(now.value - endAt.value.getTime())
  return '--'
})

const subText = computed(() => {
  if (state.value !== 'in_class') return ''
  return `剩余 ${formatSpan(endAt.value.getTime() - now.value)}`
})

const progress = computed(() => {
  if (!durationMs.value) return '0%'
  if (state.value === 'pending') return '0%'
  if (state.value === 'finished') return '100%'
  const ratio = (now.value - startAt.value.getTime()) / durationMs.value
  return `${Math.min(100, Math.max(0, ratio * 100)).toFixed(2)}%`
})

function markPos(minutes) {
  if (!durationMs.value) return '0%'
  const ratio = (minutes * 60000) / durationMs.value
  return `${Math.min(100, Math.max(0, ratio * 100)).toFixed(2)}%`
}

// 规则为"超过 N 分钟"，故判定时刻取开课后第 N+1 分钟，与后端 late_check_at 一致
const lateCheckMin = computed(() => props.lateAfter + 1)
const absentCheckMin = computed(() => props.absentAfter + 1)

const latePos = computed(() => markPos(lateCheckMin.value))
const absentPos = computed(() => markPos(absentCheckMin.value))

function addMinutesToTime(time, minutes) {
  const base = toDate(time)
  if (!base) return '--'
  base.setTime(base.getTime() + minutes * 60000)
  return `${pad(base.getHours())}:${pad(base.getMinutes())}`
}

const lateTimeText = computed(() => addMinutesToTime(props.schedule?.start_time, lateCheckMin.value))
const absentTimeText = computed(() =>
  addMinutesToTime(props.schedule?.start_time, absentCheckMin.value)
)

function formatSpan(ms) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}
</script>

<style scoped>
.class-timer {
  display: flex;
  align-items: center;
  gap: 18px;
  flex-wrap: wrap;
  padding: 12px 16px;
  border-radius: 14px;
  border: 1px solid var(--line);
  background: #fff;
}

.timer-face {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 132px;
}

.timer-state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--ink-500);
}

.state-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--ink-400);
}

.in_class .state-dot {
  background: var(--brand-500);
  box-shadow: 0 0 0 4px rgba(37, 185, 107, 0.16);
  animation: timer-pulse 1.6s ease-in-out infinite;
}

.pending .state-dot {
  background: #f0a742;
}

.finished .state-dot {
  background: var(--ink-400);
}

@keyframes timer-pulse {
  50% {
    box-shadow: 0 0 0 7px rgba(37, 185, 107, 0.06);
  }
}

.timer-clock {
  font-size: 26px;
  line-height: 1.15;
  font-weight: 700;
  letter-spacing: 1px;
  color: var(--ink-900);
  font-variant-numeric: tabular-nums;
}

.timer-range {
  font-size: 12px;
  color: var(--ink-400);
}

.timer-body {
  flex: 1;
  min-width: 220px;
}

.timer-count {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12px;
  color: var(--ink-500);
}

.timer-count strong {
  font-size: 17px;
  color: var(--ink-900);
  font-variant-numeric: tabular-nums;
}

.timer-count em {
  font-style: normal;
  color: var(--brand-600);
}

.timer-count .off-day {
  color: #e0a03c;
}

.timer-track {
  position: relative;
  height: 8px;
  margin: 8px 0 6px;
  border-radius: 999px;
  background: #eef3f8;
  overflow: visible;
}

.timer-track .fill {
  position: absolute;
  inset: 0 auto 0 0;
  width: 0;
  border-radius: 999px;
  background: var(--brand-gradient);
  transition: width 0.9s linear;
}

.timer-track .tick {
  position: absolute;
  top: -3px;
  width: 2px;
  height: 14px;
  border-radius: 2px;
  transform: translateX(-1px);
}

.timer-track .tick.late {
  background: #f0a742;
}

.timer-track .tick.absent {
  background: #e26d6d;
}

.timer-marks {
  display: flex;
  gap: 14px;
  font-size: 12px;
  color: var(--ink-400);
}
</style>
