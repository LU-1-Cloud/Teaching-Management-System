<template>
  <div class="student-attendance page-stack">
    <section class="me-banner">
      <div class="me-main">
        <div class="me-avatar">{{ nameInitial }}</div>
        <div>
          <h2>{{ stats.summary?.total ?? 0 }} 条考勤记录 · 到课率 {{ stats.summary?.check_rate ?? 0 }}%</h2>
          <p>{{ rangeText }} · 准时率 {{ stats.summary?.punctual_rate ?? 0 }}%，旷课率 {{ stats.summary?.absent_rate ?? 0 }}%</p>
        </div>
      </div>
      <div class="rule-chips">
        <span class="chip green">{{ rules.late_after_minutes }} 分钟内报到 · 出勤</span>
        <span class="chip orange">上课 {{ rules.late_after_minutes }} 分钟后报到 · 迟到</span>
        <span class="chip red">超过 {{ rules.absent_after_minutes }} 分钟 · 旷课</span>
      </div>
    </section>

    <div class="stat-grid">
      <div v-for="card in cards" :key="card.label" class="stat-card" :class="card.tone">
        <div class="stat-card-head">
          <span class="stat-card-label">{{ card.label }}</span>
          <span class="stat-card-icon"><el-icon><component :is="card.icon" /></el-icon></span>
        </div>
        <div class="stat-card-value">{{ card.value }}</div>
        <div class="stat-card-trend">{{ card.hint }}</div>
      </div>
    </div>

    <section class="page-card">
      <div class="page-toolbar no-margin">
        <div>
          <div class="card-title title-mark">今日课程时间</div>
          <div class="card-subtitle">显示上课起止时间、自动判定节点与我的考勤状态</div>
        </div>
        <span class="date-chip">{{ today.date }} {{ weekLabel }}</span>
      </div>

      <div v-if="today.classes?.length" class="today-list">
        <article v-for="item in today.classes" :key="item.schedule_id" class="today-row" :class="item.state">
          <div class="today-time">
            <strong>{{ item.class_time }}</strong>
            <span>{{ item.period_text }} · {{ item.classroom || '未设置教室' }}</span>
          </div>
          <div class="today-info">
            <div class="today-course">{{ item.course_name }}<span class="teacher">{{ item.teacher_name }}</span></div>
            <div class="today-judge">
              迟到判定 {{ item.late_check_at.slice(0, 5) }} · 旷课判定 {{ item.absent_check_at.slice(0, 5) }}
            </div>
          </div>
          <div class="today-state">
            <span class="pill" :class="statusClass(item.my_status)">{{ statusText(item.my_status) }}</span>
            <el-button size="small" round type="primary" @click="enterClassroom(item)">进入课室</el-button>
          </div>
        </article>
      </div>
      <div v-else class="soft-empty">
        <el-icon :size="42"><Calendar /></el-icon>
        <div>{{ today.is_workday ? '今日没有课程安排' : '今日非工作日，好好休息' }}</div>
      </div>
    </section>

    <section class="page-card">
      <div class="page-toolbar no-margin">
        <div>
          <div class="card-title title-mark">我的考勤可视化</div>
          <div class="card-subtitle">近两周每日出勤、状态占比与上课时间段分布</div>
        </div>
        <el-button round plain :loading="loading" @click="loadAll">
          <el-icon style="margin-right: 5px"><Refresh /></el-icon>刷新
        </el-button>
      </div>

      <div class="chart-grid">
        <div class="chart-card wide">
          <div class="chart-head"><strong>每日出勤情况</strong><span>{{ rangeText }}</span></div>
          <EChart :option="trendOption" height="270px" />
        </div>
        <div class="chart-card">
          <div class="chart-head"><strong>状态占比</strong><span>共 {{ stats.summary?.total ?? 0 }} 次</span></div>
          <EChart :option="pieOption" height="260px" />
        </div>
        <div class="chart-card">
          <div class="chart-head"><strong>上课时间段表现</strong><span>按课程起止时间</span></div>
          <EChart :option="classTimeOption" height="260px" />
        </div>
      </div>
    </section>

    <section class="page-card">
      <div class="page-toolbar no-margin">
        <div>
          <div class="card-title title-mark">最近考勤明细</div>
          <div class="card-subtitle">签到时间与自动判定结果</div>
        </div>
      </div>
      <el-table :data="records.slice(0, 12)" size="small" max-height="320">
        <el-table-column prop="date" label="日期" width="110" />
        <el-table-column prop="course_name" label="课程" min-width="130" />
        <el-table-column label="上课时间" width="130">
          <template #default="{ row }">{{ row.start_time?.slice(0, 5) }} - {{ row.end_time?.slice(0, 5) }}</template>
        </el-table-column>
        <el-table-column label="签到时间" width="110">
          <template #default="{ row }">{{ row.check_in_time?.slice(0, 5) || '未签到' }}</template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag size="small" round :type="tagType(row.status)">{{ statusText(row.status) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="判定依据" min-width="180">
          <template #default="{ row }">{{ explain(row) }}</template>
        </el-table-column>
      </el-table>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import api from '@/api'
import { useUserStore } from '@/store/user'
import EChart from '@/components/EChart.vue'

const COLORS = { present: '#25b96b', late: '#f0a020', absent: '#e05a5a', leave: '#4d9ff0' }
const TEXT = { present: '出勤', late: '迟到', absent: '旷课', leave: '请假' }

const router = useRouter()
const userStore = useUserStore()
const loading = ref(false)
const rules = ref({ late_after_minutes: 10, absent_after_minutes: 40 })
const today = ref({ classes: [], date: '', is_workday: true })
const stats = ref({})
const records = ref([])

const nameInitial = computed(() => (userStore.name || 'U').slice(0, 1))
const rangeText = computed(() => {
  const range = stats.value.range
  return range ? `${range.start_date} ~ ${range.end_date}` : ''
})
const weekLabel = computed(() => {
  if (!today.value.date) return ''
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(`${today.value.date}T00:00:00`).getDay()]
})

const cards = computed(() => {
  const summary = stats.value.summary || {}
  return [
    { label: '出勤', value: summary.present || 0, tone: 'green', icon: 'CircleCheck', hint: '按时报到次数' },
    { label: '迟到', value: summary.late || 0, tone: 'orange', icon: 'Clock', hint: `超过 ${rules.value.late_after_minutes} 分钟报到` },
    { label: '旷课', value: summary.absent || 0, tone: 'coral', icon: 'CircleClose', hint: `超过 ${rules.value.absent_after_minutes} 分钟` },
    { label: '请假', value: summary.leave || 0, tone: 'sky', icon: 'Tickets', hint: '已审批通过的请假' }
  ]
})

const trendOption = computed(() => {
  const trend = stats.value.trend || []
  return {
    tooltip: { trigger: 'axis' },
    legend: { data: ['出勤', '迟到', '旷课', '请假'], top: 0 },
    grid: { left: 34, right: 20, top: 40, bottom: 30 },
    xAxis: { type: 'category', data: trend.map((item) => item.date.slice(5)) },
    yAxis: { type: 'value', minInterval: 1, splitLine: { lineStyle: { color: '#eef2f6' } } },
    series: ['present', 'late', 'absent', 'leave'].map((key) => ({
      name: TEXT[key],
      type: 'bar',
      stack: 'total',
      data: trend.map((item) => item[key] || 0),
      itemStyle: { color: COLORS[key] }
    }))
  }
})

const pieOption = computed(() => {
  const summary = stats.value.summary || {}
  return {
    tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' },
    legend: { bottom: 0 },
    series: [
      {
        type: 'pie',
        radius: ['44%', '68%'],
        label: { formatter: '{b}\n{c}次' },
        data: ['present', 'late', 'absent', 'leave'].map((key) => ({
          name: TEXT[key],
          value: summary[key] || 0,
          itemStyle: { color: COLORS[key] }
        }))
      }
    ]
  }
})

const classTimeOption = computed(() => {
  const rows = stats.value.by_class_time || []
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { data: ['出勤', '迟到', '旷课', '请假'], top: 0 },
    grid: { left: 34, right: 20, top: 40, bottom: 56 },
    xAxis: { type: 'category', data: rows.map((item) => item.class_time), axisLabel: { rotate: 28, fontSize: 11 } },
    yAxis: { type: 'value', minInterval: 1, splitLine: { lineStyle: { color: '#eef2f6' } } },
    series: ['present', 'late', 'absent', 'leave'].map((key) => ({
      name: TEXT[key],
      type: 'bar',
      stack: 'total',
      data: rows.map((item) => item[key] || 0),
      itemStyle: { color: COLORS[key] }
    }))
  }
})

onMounted(loadAll)

async function loadAll() {
  loading.value = true
  try {
    const [ruleRes, todayRes, statsRes, recordsRes] = await Promise.all([
      api.get('/attendance/rules'),
      api.get('/attendance/today'),
      api.get('/stats/my-dashboard'),
      api.get('/attendance/records')
    ])
    rules.value = ruleRes.data
    today.value = todayRes.data
    stats.value = statsRes.data
    records.value = recordsRes.data || []
  } finally {
    loading.value = false
  }
}

function enterClassroom(item) {
  router.push(`/student/classroom/${item.schedule_id}`)
}

function statusText(status) {
  return TEXT[status] || '未记录'
}

function statusClass(status) {
  if (status === 'present') return 'green'
  if (status === 'late') return 'orange'
  if (status === 'absent') return 'red'
  if (status === 'leave') return 'blue'
  return 'gray'
}

function tagType(status) {
  return { present: 'success', late: 'warning', absent: 'danger', leave: 'info' }[status] || 'info'
}

function explain(row) {
  if (row.status === 'leave') return '请假已审批'
  if (!row.check_in_time) return `超过 ${rules.value.absent_after_minutes} 分钟未报到`
  const diff = minutesDiff(row.start_time, row.check_in_time)
  if (diff <= 0) return '提前报到'
  if (diff <= rules.value.late_after_minutes) return `按时报到（+${diff} 分钟）`
  return `上课后 ${diff} 分钟报到`
}

function minutesDiff(start, checkIn) {
  const [sh, sm] = start.split(':').map(Number)
  const [ch, cm] = checkIn.split(':').map(Number)
  return Math.round((ch * 60 + cm - (sh * 60 + sm)) * 10) / 10
}
</script>

<style scoped>
.me-banner {
  display: flex;
  align-items: center;
  gap: 20px;
  flex-wrap: wrap;
  padding: 22px 26px;
  border-radius: 16px;
  color: #fff;
  background:
    radial-gradient(circle at 88% 12%, rgba(255, 255, 255, 0.18), transparent 34%),
    linear-gradient(135deg, #49c6f5 0%, #2f8fd8 60%, #2b6fc4 100%);
  box-shadow: 0 14px 32px rgba(43, 111, 196, 0.2);
}

.me-main {
  display: flex;
  align-items: center;
  gap: 14px;
  flex: 1;
  min-width: 260px;
}

.me-avatar {
  width: 50px;
  height: 50px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.28);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  font-weight: 600;
}

.me-banner h2 {
  margin: 0 0 4px;
  font-size: 18px;
  font-weight: 600;
}

.me-banner p {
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

.date-chip {
  padding: 7px 14px;
  border-radius: 999px;
  background: #f1f6fb;
  font-size: 12px;
  color: var(--ink-700);
}

.today-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.today-row {
  display: grid;
  grid-template-columns: 190px 1fr 220px;
  gap: 16px;
  align-items: center;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-left: 4px solid #cfd8e3;
  border-radius: 12px;
  background: #fbfcfe;
}

.today-row.in_class {
  border-left-color: var(--brand-500);
  background: #f7fdf9;
}

.today-row.finished {
  border-left-color: #f0a020;
}

.today-row.upcoming {
  border-left-color: #4d9ff0;
}

.today-time {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.today-time strong {
  font-size: 17px;
  color: var(--ink-900);
}

.today-time span {
  font-size: 11px;
  color: var(--ink-500);
}

.today-course {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 15px;
  font-weight: 600;
  color: var(--ink-900);
  margin-bottom: 4px;
}

.teacher {
  font-size: 12px;
  font-weight: 400;
  color: var(--ink-500);
}

.today-judge {
  font-size: 11px;
  color: #b26a12;
}

.today-state {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
}

.pill {
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  background: #f1f5fa;
  color: var(--ink-500);
}

.pill.green { background: #e7f8ef; color: #17854c; }
.pill.orange { background: #fdf3e2; color: #b26a12; }
.pill.red { background: #fdecec; color: #c44545; }
.pill.blue { background: #eaf3fd; color: #2f6fb5; }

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

@media (max-width: 1100px) {
  .chart-grid {
    grid-template-columns: 1fr;
  }

  .today-row {
    grid-template-columns: 1fr;
  }
}
</style>
