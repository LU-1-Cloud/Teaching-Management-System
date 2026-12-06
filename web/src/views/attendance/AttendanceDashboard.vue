<template>
  <div class="attendance-dashboard page-stack">
    <section class="rule-banner">
      <div class="rule-main">
        <div class="rule-icon"><el-icon :size="24"><AlarmClock /></el-icon></div>
        <div class="rule-text">
          <h2>自动考勤定时任务</h2>
          <p>node-schedule 按数据库课表执行：周一至周五 08:10 开课判定，18:00 全天结算</p>
        </div>
      </div>
      <div class="rule-chips">
        <span class="chip green">{{ rules.late_after_minutes }} 分钟内报到 · 出勤</span>
        <span class="chip orange">超过 {{ rules.late_after_minutes }} 分钟 · 迟到</span>
        <span class="chip red">超过 {{ rules.absent_after_minutes }} 分钟 · 旷课</span>
      </div>
      <div class="rule-actions">
        <span class="now-time">服务器时间 {{ nowText }}</span>
        <el-button round plain :loading="loading" @click="loadAll">
          <el-icon style="margin-right: 5px"><Refresh /></el-icon>刷新
        </el-button>
      </div>
    </section>

    <div class="stat-grid">
      <div class="stat-card green">
        <div class="stat-card-head">
          <span class="stat-card-label">今日课次</span>
          <span class="stat-card-icon"><el-icon><Calendar /></el-icon></span>
        </div>
        <div class="stat-card-value">{{ today.classes?.length || 0 }}</div>
        <div class="stat-card-trend">{{ today.is_workday ? '今日为工作日，自动考勤已启用' : '今日非工作日，任务自动跳过' }}</div>
      </div>

      <div class="stat-card sky">
        <div class="stat-card-head">
          <span class="stat-card-label">今日已报到</span>
          <span class="stat-card-icon"><el-icon><UserFilled /></el-icon></span>
        </div>
        <div class="stat-card-value">{{ todayTotals.checked }}</div>
        <div class="stat-card-trend">应到 {{ todayTotals.total }} 人次</div>
      </div>

      <div class="stat-card orange">
        <div class="stat-card-head">
          <span class="stat-card-label">今日迟到</span>
          <span class="stat-card-icon"><el-icon><Clock /></el-icon></span>
        </div>
        <div class="stat-card-value">{{ todayTotals.late }}</div>
        <div class="stat-card-trend">超过 {{ rules.late_after_minutes }} 分钟未报到</div>
      </div>

      <div class="stat-card coral">
        <div class="stat-card-head">
          <span class="stat-card-label">今日旷课</span>
          <span class="stat-card-icon"><el-icon><CircleClose /></el-icon></span>
        </div>
        <div class="stat-card-value">{{ todayTotals.absent }}</div>
        <div class="stat-card-trend">超过 {{ rules.absent_after_minutes }} 分钟自动判定</div>
      </div>

      <div class="stat-card violet">
        <div class="stat-card-head">
          <span class="stat-card-label">区间到课率</span>
          <span class="stat-card-icon"><el-icon><TrendCharts /></el-icon></span>
        </div>
        <div class="stat-card-value">{{ stats.summary?.check_rate ?? 0 }}%</div>
        <div class="stat-card-trend">准时率 {{ stats.summary?.punctual_rate ?? 0 }}% · 共 {{ stats.summary?.total ?? 0 }} 条记录</div>
      </div>
    </div>

    <section class="page-card">
      <div class="page-toolbar no-margin">
        <div>
          <div class="card-title title-mark">定时任务状态</div>
          <div class="card-subtitle">node-schedule 已注册任务与下次触发时间，可手动执行验证</div>
        </div>
        <el-radio-group v-model="jobFilter" size="small">
          <el-radio-button value="cron">周期任务</el-radio-button>
          <el-radio-button value="course">逐节判定</el-radio-button>
        </el-radio-group>
      </div>

      <div class="job-grid">
        <article v-for="job in visibleJobs" :key="job.name" class="job-card" :class="job.type">
          <div class="job-head">
            <span class="soft-icon" :class="job.type === 'cron' ? 'green' : 'sky'">
              <el-icon><Timer /></el-icon>
            </span>
            <div class="job-title">
              <strong>{{ job.label }}</strong>
              <em>{{ job.rule || '按课程时间单次触发' }}</em>
            </div>
            <span class="pill" :class="job.active ? 'green' : 'gray'">
              <span class="status-dot" :class="job.active ? 'green' : 'gray'"></span>
              {{ job.active ? '已注册' : '未启用' }}
            </span>
          </div>
          <div class="job-body">
            <div>
              <span>下次执行</span>
              <strong>{{ formatTime(job.next_run) }}</strong>
            </div>
            <div>
              <span>倒计时</span>
              <strong class="countdown">{{ countdown(job.next_run) }}</strong>
            </div>
            <el-button
              v-if="job.type === 'cron'"
              size="small"
              round
              :loading="running === job.name"
              @click="runJob(job)"
            >
              立即执行
            </el-button>
            <el-button
              v-else
              size="small"
              round
              plain
              :loading="running === job.name"
              @click="evaluateNow(job.schedule_id)"
            >
              立即判定
            </el-button>
          </div>
        </article>
        <div v-if="!visibleJobs.length" class="soft-empty">
          <el-icon :size="42"><Timer /></el-icon>
          <div>{{ jobFilter === 'cron' ? '暂无周期任务' : '今日课程判定时间已过或没有课次' }}</div>
        </div>
      </div>
    </section>

    <section class="page-card">
      <div class="page-toolbar no-margin">
        <div>
          <div class="card-title title-mark">今日课程时间与考勤进度</div>
          <div class="card-subtitle">上课起止时间、迟到/旷课判定点与自动考勤结果实时展示</div>
        </div>
        <span class="date-chip">{{ today.date }} {{ weekLabel }}</span>
      </div>

      <div v-if="today.classes?.length" class="class-list">
        <article v-for="item in today.classes" :key="item.schedule_id" class="class-row" :class="item.state">
          <div class="class-time">
            <strong>{{ item.class_time }}</strong>
            <span>{{ item.week_name }} · {{ item.period_text }}</span>
            <span class="judge">迟到判定 {{ item.late_check_at.slice(0, 5) }} · 旷课判定 {{ item.absent_check_at.slice(0, 5) }}</span>
          </div>

          <div class="class-info">
            <div class="class-course">
              {{ item.course_name }}
              <span class="pill" :class="stateClass(item.state)">{{ stateText(item.state) }}</span>
            </div>
            <div class="class-meta">
              <span>{{ item.class_name }}</span>
              <span>{{ item.teacher_name }}</span>
              <span>{{ item.classroom || '未设置教室' }}</span>
            </div>
          </div>

          <div class="class-progress">
            <el-progress
              :percentage="progressOf(item)"
              :stroke-width="10"
              :color="progressColor(item)"
              :show-text="false"
            />
            <div class="progress-tags">
              <span class="tag green">出勤 {{ item.present_count }}</span>
              <span class="tag orange">迟到 {{ item.late_count }}</span>
              <span class="tag red">旷课 {{ item.absent_count }}</span>
              <span class="tag blue">请假 {{ item.leave_count }}</span>
              <span class="tag gray">应到 {{ item.total_students }}</span>
            </div>
          </div>
        </article>
      </div>
      <div v-else class="soft-empty">
        <el-icon :size="42"><Calendar /></el-icon>
        <div>{{ today.is_workday ? '今日暂无课程安排' : '今日非工作日，无课程安排' }}</div>
      </div>
    </section>

    <section class="page-card">
      <div class="page-toolbar no-margin">
        <div>
          <div class="card-title title-mark">考勤数据可视化</div>
          <div class="card-subtitle">趋势、状态占比、班级/课程/上课时间多维度分析</div>
        </div>
        <div class="range-picker">
          <el-date-picker
            v-model="range"
            type="daterange"
            range-separator="至"
            start-placeholder="开始日期"
            end-placeholder="结束日期"
            value-format="YYYY-MM-DD"
            @change="loadStats"
          />
          <el-button round plain @click="setRange(13)">近两周</el-button>
          <el-button round plain @click="setRange(29)">近一月</el-button>
        </div>
      </div>

      <div class="chart-grid">
        <div class="chart-card wide">
          <div class="chart-head">
            <strong>出勤趋势与到课率</strong>
            <span>{{ rangeText }}</span>
          </div>
          <EChart :option="trendOption" height="300px" />
        </div>

        <div class="chart-card">
          <div class="chart-head">
            <strong>考勤状态占比</strong>
            <span>共 {{ stats.summary?.total ?? 0 }} 条</span>
          </div>
          <EChart :option="pieOption" height="280px" />
        </div>

        <div class="chart-card">
          <div class="chart-head">
            <strong>上课时间段迟到/旷课</strong>
            <span>按课表起止时间</span>
          </div>
          <EChart :option="classTimeOption" height="280px" />
        </div>

        <div class="chart-card">
          <div class="chart-head">
            <strong>班级考勤对比</strong>
            <span>出勤 / 迟到 / 旷课 / 请假</span>
          </div>
          <EChart :option="classOption" height="280px" />
        </div>

        <div class="chart-card">
          <div class="chart-head">
            <strong>课程维度问题率</strong>
            <span>迟到率与旷课率</span>
          </div>
          <EChart :option="courseOption" height="280px" />
        </div>
      </div>
    </section>

    <section class="page-card">
      <div class="page-toolbar no-margin">
        <div>
          <div class="card-title title-mark">自动考勤执行日志</div>
          <div class="card-subtitle">定时任务与逐节判定的执行结果</div>
        </div>
        <el-select v-model="phaseFilter" size="small" style="width: 150px" clearable placeholder="全部类型">
          <el-option v-for="(text, key) in PHASE_TEXT" :key="key" :label="text" :value="key" />
        </el-select>
      </div>

      <el-table :data="filteredRuns" size="small" max-height="320">
        <el-table-column prop="created_at" label="执行时间" width="170" />
        <el-table-column label="类型" width="120">
          <template #default="{ row }">
            <el-tag size="small" round :type="phaseTagType(row.phase)">{{ PHASE_TEXT[row.phase] || row.phase }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="date" label="考勤日期" width="110" />
        <el-table-column label="结果" width="110">
          <template #default="{ row }">
            <span :class="row.status === 'error' ? 'text-danger' : 'text-muted'">{{ STATUS_TEXT[row.status] || row.status }}</span>
          </template>
        </el-table-column>
        <el-table-column label="出勤/迟到/旷课/请假" min-width="170">
          <template #default="{ row }">
            <span class="run-counts">
              {{ row.present }} / {{ row.late }} / {{ row.absent }} / {{ row.leave }}
            </span>
          </template>
        </el-table-column>
        <el-table-column prop="message" label="说明" min-width="240" show-overflow-tooltip />
      </el-table>
    </section>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { io } from 'socket.io-client'
import api from '@/api'
import EChart from '@/components/EChart.vue'

const PHASE_TEXT = {
  prepare: '课表准备',
  'late-check': '迟到判定',
  'absent-check': '旷课判定',
  settle: '全天结算',
  'manual-evaluate': '手动判定',
  'demo-seed': '演示数据'
}
const STATUS_TEXT = { success: '成功', skipped: '已跳过', error: '失败' }
const COLORS = { present: '#25b96b', late: '#f0a020', absent: '#e05a5a', leave: '#4d9ff0' }

const loading = ref(false)
const running = ref('')
const rules = ref({ late_after_minutes: 10, absent_after_minutes: 40 })
const today = ref({ classes: [], date: '', is_workday: true })
const jobs = ref([])
const runs = ref([])
const stats = ref({})
const jobFilter = ref('cron')
const phaseFilter = ref('')
const range = ref([])
const now = ref(new Date())

let socket = null
let clock = null

const visibleJobs = computed(() => jobs.value.filter((job) => job.type === jobFilter.value))

const filteredRuns = computed(() => runs.value.filter((row) => !phaseFilter.value || row.phase === phaseFilter.value))

const todayTotals = computed(() => {
  const totals = { total: 0, checked: 0, late: 0, absent: 0 };
  (today.value.classes || []).forEach((item) => {
    totals.total += item.total_students || 0;
    totals.checked += item.checked_in_count || 0;
    totals.late += item.late_count || 0;
    totals.absent += item.absent_count || 0;
  })
  return totals
})

const weekLabel = computed(() => {
  if (!today.value.date) return ''
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(`${today.value.date}T00:00:00`).getDay()]
})

const nowText = computed(() => formatTime(now.value.toISOString(), true))

const rangeText = computed(() => (range.value ? `${range.value[0]} ~ ${range.value[1]}` : ''))

const trendOption = computed(() => {
  const trend = stats.value.trend || []
  return {
    tooltip: { trigger: 'axis' },
    legend: { data: ['出勤', '迟到', '旷课', '请假', '到课率'], top: 0 },
    grid: { left: 40, right: 46, top: 40, bottom: 30 },
    xAxis: { type: 'category', data: trend.map((item) => item.date.slice(5)) },
    yAxis: [
      { type: 'value', name: '人次', splitLine: { lineStyle: { color: '#eef2f6' } } },
      { type: 'value', name: '到课率', max: 100, axisLabel: { formatter: '{value}%' }, splitLine: { show: false } }
    ],
    series: [
      { name: '出勤', type: 'bar', stack: 'status', data: trend.map((i) => i.present), itemStyle: { color: COLORS.present } },
      { name: '迟到', type: 'bar', stack: 'status', data: trend.map((i) => i.late), itemStyle: { color: COLORS.late } },
      { name: '旷课', type: 'bar', stack: 'status', data: trend.map((i) => i.absent), itemStyle: { color: COLORS.absent } },
      { name: '请假', type: 'bar', stack: 'status', data: trend.map((i) => i.leave), itemStyle: { color: COLORS.leave } },
      {
        name: '到课率',
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        data: trend.map((i) => i.check_rate),
        itemStyle: { color: '#1ea35e' },
        lineStyle: { width: 3 }
      }
    ]
  }
})

const pieOption = computed(() => ({
  tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' },
  legend: { bottom: 0 },
  series: [
    {
      type: 'pie',
      radius: ['45%', '70%'],
      avoidLabelOverlap: true,
      label: { formatter: '{b}\n{d}%' },
      data: (stats.value.status_pie || []).map((item) => ({
        name: item.name,
        value: item.value,
        itemStyle: { color: COLORS[item.key] }
      }))
    }
  ]
}))

const classTimeOption = computed(() => {
  const rows = stats.value.by_class_time || []
  return {
    tooltip: { trigger: 'axis' },
    legend: { data: ['迟到', '旷课'], top: 0 },
    grid: { left: 40, right: 20, top: 40, bottom: 60 },
    xAxis: {
      type: 'category',
      data: rows.map((item) => item.class_time),
      axisLabel: { rotate: 30, fontSize: 11 }
    },
    yAxis: { type: 'value', splitLine: { lineStyle: { color: '#eef2f6' } } },
    series: [
      { name: '迟到', type: 'bar', data: rows.map((i) => i.late), itemStyle: { color: COLORS.late, borderRadius: [4, 4, 0, 0] } },
      { name: '旷课', type: 'bar', data: rows.map((i) => i.absent), itemStyle: { color: COLORS.absent, borderRadius: [4, 4, 0, 0] } }
    ]
  }
})

const classOption = computed(() => {
  const rows = stats.value.by_class || []
  const axis = { type: 'category', data: rows.map((item) => item.class_name), axisLabel: { fontSize: 11 } }
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { data: ['出勤', '迟到', '旷课', '请假'], top: 0 },
    grid: { left: 40, right: 20, top: 40, bottom: 50 },
    xAxis: axis,
    yAxis: { type: 'value', splitLine: { lineStyle: { color: '#eef2f6' } } },
    series: ['present', 'late', 'absent', 'leave'].map((key) => ({
      name: { present: '出勤', late: '迟到', absent: '旷课', leave: '请假' }[key],
      type: 'bar',
      stack: 'total',
      data: rows.map((item) => item[key]),
      itemStyle: { color: COLORS[key] }
    }))
  }
})

const courseOption = computed(() => {
  const rows = [...(stats.value.by_course || [])].reverse()
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v) => `${v}%` },
    legend: { data: ['迟到率', '旷课率'], top: 0 },
    grid: { left: 80, right: 30, top: 40, bottom: 30 },
    xAxis: { type: 'value', axisLabel: { formatter: '{value}%' }, splitLine: { lineStyle: { color: '#eef2f6' } } },
    yAxis: { type: 'category', data: rows.map((item) => item.course_name), axisLabel: { fontSize: 11 } },
    series: [
      {
        name: '迟到率',
        type: 'bar',
        data: rows.map((i) => (i.total ? Math.round((i.late / i.total) * 1000) / 10 : 0)),
        itemStyle: { color: COLORS.late, borderRadius: [0, 4, 4, 0] }
      },
      {
        name: '旷课率',
        type: 'bar',
        data: rows.map((i) => i.absent_rate),
        itemStyle: { color: COLORS.absent, borderRadius: [0, 4, 4, 0] }
      }
    ]
  }
})

onMounted(() => {
  setRange(13)
  loadAll()
  clock = setInterval(() => {
    now.value = new Date()
  }, 1000)

  socket = io()
  socket.on('attendance_job_finished', () => loadAll())
  socket.on('attendance_settled', () => loadAll())
})

onBeforeUnmount(() => {
  clearInterval(clock)
  socket?.close()
})

function setRange(days) {
  const end = new Date()
  const start = new Date(end.getTime() - days * 86400000)
  range.value = [toLocalDate(start), toLocalDate(end)]
}

function toLocalDate(date) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

async function loadAll() {
  loading.value = true
  try {
    await Promise.all([loadRules(), loadToday(), loadScheduler(), loadStats()])
  } finally {
    loading.value = false
  }
}

async function loadRules() {
  const res = await api.get('/attendance/rules')
  rules.value = res.data
}

async function loadToday() {
  const res = await api.get('/attendance/today')
  today.value = res.data
}

async function loadScheduler() {
  const res = await api.get('/attendance/scheduler')
  jobs.value = res.data.jobs || []
  runs.value = res.data.runs || []
}

async function loadStats() {
  const params = range.value?.length ? { start_date: range.value[0], end_date: range.value[1] } : {}
  const res = await api.get('/stats/dashboard', { params })
  stats.value = res.data
}

async function runJob(job) {
  const phase = job.name.includes('settle') ? 'settle' : 'prepare'
  running.value = job.name
  try {
    await api.post('/attendance/scheduler/run', { phase })
    ElMessage.success(phase === 'prepare' ? '课表准备任务已执行' : '全天结算任务已执行')
    await loadAll()
  } catch (err) {
    // handled by interceptor
  } finally {
    running.value = ''
  }
}

async function evaluateNow(scheduleId) {
  running.value = `course-${scheduleId}`
  try {
    const res = await api.post('/attendance/scheduler/run', { phase: 'evaluate', schedule_id: scheduleId })
    ElMessage.success(`已判定 ${res.data?.changed || 0} 条考勤`)
    await loadAll()
  } catch (err) {
    // handled by interceptor
  } finally {
    running.value = ''
  }
}

function formatTime(value, withYear = false) {
  if (!value) return '--'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  const pad = (n) => String(n).padStart(2, '0')
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  return withYear ? `${toLocalDate(date)} ${time}` : `${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function countdown(value) {
  if (!value) return '未安排'
  const diff = new Date(value) - now.value
  if (diff <= 0) return '触发中'
  const minutes = Math.floor(diff / 60000)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  if (days) return `${days} 天 ${hours % 24} 小时`
  if (hours) return `${hours} 小时 ${minutes % 60} 分`
  return `${minutes} 分 ${Math.floor((diff % 60000) / 1000)} 秒`
}

function stateText(state) {
  return { upcoming: '未开始', in_class: '考勤中', finished: '已下课' }[state] || state
}

function stateClass(state) {
  return { upcoming: 'gray', in_class: 'green', finished: 'orange' }[state] || 'gray'
}

function progressOf(item) {
  if (!item.total_students) return 0
  return Math.round(((item.present_count + item.late_count) / item.total_students) * 100)
}

function progressColor(item) {
  const rate = progressOf(item)
  if (rate >= 90) return COLORS.present
  if (rate >= 70) return COLORS.late
  return COLORS.absent
}

function phaseTagType(phase) {
  if (phase === 'settle') return 'danger'
  if (phase === 'prepare') return 'success'
  if (phase === 'demo-seed') return 'info'
  return 'warning'
}
</script>

<style scoped>
.rule-banner {
  display: flex;
  align-items: center;
  gap: 20px;
  flex-wrap: wrap;
  padding: 22px 26px;
  border-radius: 16px;
  color: #fff;
  background:
    radial-gradient(circle at 88% 10%, rgba(255, 255, 255, 0.18), transparent 36%),
    linear-gradient(135deg, #3ec7e1 0%, #2f8fd8 55%, #2b6fc4 100%);
  box-shadow: 0 14px 32px rgba(43, 111, 196, 0.22);
}

.rule-main {
  display: flex;
  align-items: center;
  gap: 14px;
  flex: 1;
  min-width: 260px;
}

.rule-icon {
  width: 52px;
  height: 52px;
  border-radius: 15px;
  background: rgba(255, 255, 255, 0.18);
  border: 1px solid rgba(255, 255, 255, 0.26);
  display: flex;
  align-items: center;
  justify-content: center;
}

.rule-text h2 {
  margin: 0 0 4px;
  font-size: 19px;
  font-weight: 600;
}

.rule-text p {
  margin: 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.85);
}

.rule-chips {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.chip {
  padding: 7px 13px;
  border-radius: 999px;
  font-size: 12px;
  background: rgba(255, 255, 255, 0.18);
  border: 1px solid rgba(255, 255, 255, 0.24);
}

.rule-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.now-time {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.86);
}

.rule-actions .el-button {
  color: #fff;
  border-color: rgba(255, 255, 255, 0.5);
  background: rgba(255, 255, 255, 0.12);
}

.job-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 14px;
}

.job-card {
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: #fbfdff;
}

.job-card.cron {
  border-color: #d8f0e4;
  background: linear-gradient(180deg, #f6fdf9, #fff);
}

.job-head {
  display: flex;
  align-items: center;
  gap: 11px;
  margin-bottom: 14px;
}

.job-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.job-title strong {
  font-size: 14px;
  color: var(--ink-900);
}

.job-title em {
  font-style: normal;
  font-size: 11px;
  color: var(--ink-400);
  margin-top: 2px;
}

.job-body {
  display: flex;
  align-items: flex-end;
  gap: 18px;
  padding-top: 12px;
  border-top: 1px dashed var(--line);
}

.job-body div {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.job-body span {
  font-size: 11px;
  color: var(--ink-400);
}

.job-body strong {
  font-size: 14px;
  color: var(--ink-900);
}

.countdown {
  color: var(--brand-600) !important;
}

.date-chip {
  padding: 7px 14px;
  border-radius: 999px;
  background: #f1f6fb;
  font-size: 12px;
  color: var(--ink-700);
}

.class-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.class-row {
  display: grid;
  grid-template-columns: 230px 1fr 300px;
  gap: 16px;
  align-items: center;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-left: 4px solid #cfd8e3;
  border-radius: 12px;
  background: #fbfcfe;
}

.class-row.in_class {
  border-left-color: var(--brand-500);
  background: #f7fdf9;
}

.class-row.finished {
  border-left-color: #f0a020;
}

.class-row.upcoming {
  border-left-color: #4d9ff0;
}

.class-time {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.class-time strong {
  font-size: 17px;
  color: var(--ink-900);
  letter-spacing: 0.5px;
}

.class-time span {
  font-size: 11px;
  color: var(--ink-500);
}

.class-time .judge {
  color: #b26a12;
}

.class-course {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 15px;
  font-weight: 600;
  color: var(--ink-900);
  margin-bottom: 5px;
}

.class-meta {
  display: flex;
  gap: 14px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--ink-500);
}

.class-progress {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.progress-tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.tag {
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 11px;
  background: #f2f5f9;
  color: var(--ink-700);
}

.tag.green { background: #e9f9f0; color: #17854c; }
.tag.orange { background: #fdf3e2; color: #b26a12; }
.tag.red { background: #fdecec; color: #c44545; }
.tag.blue { background: #eaf3fd; color: #2f6fb5; }

.pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  background: #f1f5fa;
  color: var(--ink-500);
}

.pill.green { background: #e7f8ef; color: #17854c; }
.pill.orange { background: #fdf3e2; color: #b26a12; }
.pill.gray { background: #f1f5fa; color: var(--ink-500); }

.range-picker {
  display: flex;
  align-items: center;
  gap: 9px;
}

.chart-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 16px;
}

.chart-card {
  padding: 16px 18px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: #fff;
}

.chart-card.wide {
  grid-column: 1 / -1;
}

.chart-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 8px;
}

.chart-head strong {
  font-size: 14px;
  color: var(--ink-900);
}

.chart-head span {
  font-size: 11px;
  color: var(--ink-400);
}

.run-counts {
  font-variant-numeric: tabular-nums;
  color: var(--ink-700);
}

.soft-empty {
  grid-column: 1 / -1;
}

@media (max-width: 1180px) {
  .chart-grid {
    grid-template-columns: 1fr;
  }

  .class-row {
    grid-template-columns: 1fr;
  }
}
</style>
