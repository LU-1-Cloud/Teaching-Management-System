<template>
  <div class="teacher-home page-stack">
    <div class="stat-grid">
      <div class="stat-card green">
        <div class="stat-card-head">
          <span class="stat-card-label">我的课程</span>
          <span class="stat-card-icon"><el-icon><Notebook /></el-icon></span>
        </div>
        <div>
          <div class="stat-card-value">{{ stats.total }}</div>
          <div class="stat-card-trend">全部学期课程安排</div>
        </div>
      </div>

      <div class="stat-card violet">
        <div class="stat-card-head">
          <span class="stat-card-label">今日课程</span>
          <span class="stat-card-icon"><el-icon><Calendar /></el-icon></span>
        </div>
        <div>
          <div class="stat-card-value">{{ stats.today }}</div>
          <div class="stat-card-trend">按当前星期统计</div>
        </div>
      </div>

      <div class="stat-card orange">
        <div class="stat-card-head">
          <span class="stat-card-label">待审批请假</span>
          <span class="stat-card-icon"><el-icon><Tickets /></el-icon></span>
        </div>
        <div>
          <div class="stat-card-value">{{ stats.pending }}</div>
          <div class="stat-card-trend">学生提交的待处理申请</div>
        </div>
      </div>

      <div class="stat-card coral">
        <div class="stat-card-head">
          <span class="stat-card-label">演示课堂</span>
          <span class="stat-card-icon"><el-icon><VideoPlay /></el-icon></span>
        </div>
        <div>
          <div class="stat-card-value">{{ stats.demo }}</div>
          <div class="stat-card-trend">正在进行的课堂演示</div>
        </div>
      </div>
    </div>

    <div class="dashboard-grid">
      <section class="page-card courses-panel">
        <div class="page-toolbar no-margin">
          <div>
            <div class="card-title title-mark">我的课程表</div>
            <div class="card-subtitle">选择课次进入课室后，学生即可看到课堂并参与互动</div>
          </div>
          <el-button round plain :loading="loading" @click="loadSchedules">
            <el-icon style="margin-right: 5px"><Refresh /></el-icon>刷新课表
          </el-button>
        </div>

        <div v-if="schedules.length" class="course-grid">
          <article v-for="item in schedules" :key="item.schedule_id" class="course-card">
            <div class="course-top">
              <div class="course-icon">
                <el-icon :size="22"><Reading /></el-icon>
              </div>
              <div class="course-tags">
                <span v-if="item.is_demo" class="pill green">演示中</span>
                <span v-else-if="item.is_today" class="pill orange">今天</span>
                <span v-else class="pill gray">周{{ weekText(item.day_of_week) }}</span>
              </div>
            </div>

            <h3>{{ item.course_name }}</h3>
            <p class="course-class">{{ item.class_name }}</p>

            <div class="course-meta">
              <span><el-icon><Calendar /></el-icon>周{{ weekText(item.day_of_week) }} · 第{{ item.period_start }}-{{ item.period_end }}节</span>
              <span><el-icon><Clock /></el-icon>{{ item.start_time.slice(0, 5) }} - {{ item.end_time.slice(0, 5) }}</span>
              <span><el-icon><Location /></el-icon>{{ item.classroom || '未设置教室' }}</span>
            </div>

            <el-button class="enter-btn" round @click="enterClassroom(item)">
              <el-icon style="margin-right: 6px"><VideoPlay /></el-icon>
              进入课室（开始演示）
            </el-button>
          </article>
        </div>

        <div v-else-if="!loading" class="soft-empty">
          <el-icon :size="54"><Notebook /></el-icon>
          <div>暂无课程安排</div>
        </div>
      </section>

      <aside class="side-stack">
        <section class="page-card week-panel">
          <div class="week-head">
            <div>
              <div class="card-title">本周课程分布</div>
              <div class="card-subtitle">按星期统计课程节次</div>
            </div>
            <div class="week-total">
              <strong>{{ stats.total }}</strong>
              <span>门课程</span>
            </div>
          </div>

          <div class="week-chart">
            <div v-for="bar in weekBars" :key="bar.label" class="bar-col">
              <span class="bar-count">{{ bar.count || '' }}</span>
              <div class="bar-track">
                <div class="bar-fill" :class="{ today: bar.isToday }" :style="{ height: bar.height + '%' }"></div>
              </div>
              <span class="bar-label" :class="{ today: bar.isToday }">周{{ bar.label }}</span>
            </div>
          </div>
        </section>

        <section class="page-card pending-panel">
          <div class="pending-head">
            <div>
              <div class="card-title">待审批请假</div>
              <div class="card-subtitle">最新提交的申请</div>
            </div>
            <el-button link type="primary" @click="$router.push('/teacher/leave-approve')">全部审批</el-button>
          </div>

          <div v-if="pendingLeaves.length" class="pending-list">
            <div v-for="item in pendingLeaves.slice(0, 3)" :key="item.id" class="pending-item">
              <div class="pending-avatar">{{ item.student_name?.slice(0, 1) }}</div>
              <div class="pending-info">
                <div class="pending-name">
                  {{ item.student_name }}
                  <span>{{ getTypeText(item.leave_type) }}</span>
                </div>
                <div class="pending-meta">{{ item.class_name }} · {{ item.start_date }}</div>
              </div>
              <span class="status-dot orange"></span>
            </div>
          </div>
          <div v-else class="pending-empty">
            <el-icon :size="34"><CircleCheck /></el-icon>
            <span>暂无待审批申请</span>
          </div>
        </section>
      </aside>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import api from '@/api'

const router = useRouter()
const schedules = ref([])
const pendingLeaves = ref([])
const loading = ref(false)

const weekNames = ['一', '二', '三', '四', '五', '六', '日']

const stats = computed(() => ({
  total: schedules.value.length,
  today: schedules.value.filter((item) => item.is_today).length,
  demo: schedules.value.filter((item) => item.is_demo).length,
  pending: pendingLeaves.value.length
}))

const weekBars = computed(() => {
  const counts = [0, 0, 0, 0, 0, 0, 0]
  schedules.value.forEach((item) => {
    if (item.day_of_week >= 1 && item.day_of_week <= 7) counts[item.day_of_week - 1]++
  })
  const max = Math.max(...counts, 1)
  const todayIndex = (new Date().getDay() || 7) - 1
  return counts.map((count, index) => ({
    label: weekNames[index],
    count,
    height: count ? Math.max(20, Math.round((count / max) * 100)) : 4,
    isToday: index === todayIndex
  }))
})

onMounted(() => {
  loadSchedules()
  loadPendingLeaves()
})

async function loadSchedules() {
  loading.value = true
  try {
    const res = await api.get('/classroom/teacher-schedules')
    schedules.value = res.data || []
  } catch (err) {
    // handled by interceptor
  } finally {
    loading.value = false
  }
}

async function loadPendingLeaves() {
  try {
    const res = await api.get('/leave/teacher/pending')
    pendingLeaves.value = res.data || []
  } catch (err) {
    // handled by interceptor
  }
}

function weekText(day) {
  return weekNames[(day || 1) - 1]
}

function getTypeText(type) {
  const map = { one_day: '一天内', two_days: '两天内', more_days: '三天及以上', one_semester: '休学' }
  return map[type] || type
}

function enterClassroom(schedule) {
  router.push(`/teacher/classroom/${schedule.schedule_id}`)
}
</script>

<style scoped>
.dashboard-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 330px;
  gap: 20px;
  align-items: start;
}

.courses-panel {
  min-width: 0;
}

.course-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
  gap: 16px;
  margin-top: 20px;
}

.course-card {
  display: flex;
  flex-direction: column;
  padding: 18px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: #fff;
  transition: all 0.22s ease;
}

.course-card:hover {
  transform: translateY(-3px);
  box-shadow: var(--card-shadow-hover);
  border-color: #d9f0e5;
}

.course-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}

.course-icon {
  width: 44px;
  height: 44px;
  border-radius: 13px;
  background: var(--brand-50);
  color: var(--brand-500);
  display: flex;
  align-items: center;
  justify-content: center;
}

.course-tags {
  display: flex;
  gap: 6px;
}

.pill {
  padding: 4px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
}

.pill.green {
  background: var(--brand-50);
  color: var(--brand-600);
}

.pill.orange {
  background: #fff5e8;
  color: #e08a1e;
}

.pill.gray {
  background: #f3f6f9;
  color: var(--ink-500);
}

.course-card h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--ink-900);
}

.course-class {
  margin: 5px 0 14px;
  font-size: 12px;
  color: var(--ink-400);
}

.course-meta {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding-top: 13px;
  border-top: 1px dashed var(--line);
  font-size: 12px;
  color: var(--ink-500);
}

.course-meta span {
  display: flex;
  align-items: center;
  gap: 7px;
}

.course-meta .el-icon {
  color: #a9b6c3;
}

.enter-btn {
  margin-top: 16px;
  width: 100%;
  height: 38px;
  border: none;
  color: #fff;
  background: linear-gradient(135deg, #3ed07f, #22b26a);
  box-shadow: 0 8px 18px rgba(37, 185, 107, 0.22);
}

.enter-btn:hover {
  color: #fff;
  background: linear-gradient(135deg, #38c877, #1ea55e);
}

.side-stack {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.week-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}

.week-total {
  text-align: right;
}

.week-total strong {
  display: block;
  font-size: 26px;
  color: var(--brand-500);
  line-height: 1;
}

.week-total span {
  font-size: 11px;
  color: var(--ink-400);
}

.week-chart {
  margin-top: 22px;
  height: 150px;
  display: flex;
  align-items: flex-end;
  gap: 9px;
}

.bar-col {
  flex: 1;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
}

.bar-count {
  height: 14px;
  font-size: 10px;
  color: var(--ink-400);
}

.bar-track {
  flex: 1;
  width: 100%;
  max-width: 22px;
  display: flex;
  align-items: flex-end;
  border-radius: 7px;
  background: #f4f8fb;
  overflow: hidden;
}

.bar-fill {
  width: 100%;
  border-radius: 7px;
  background: linear-gradient(180deg, #c9f2de, #e4f8ee);
  transition: height 0.4s ease;
}

.bar-fill.today {
  background: linear-gradient(180deg, #3ed07f, #22b26a);
}

.bar-label {
  font-size: 10px;
  color: var(--ink-400);
}

.bar-label.today {
  color: var(--brand-600);
  font-weight: 600;
}

.pending-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 16px;
}

.pending-list {
  display: flex;
  flex-direction: column;
}

.pending-item {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 11px 0;
  border-bottom: 1px dashed var(--line);
}

.pending-item:last-child {
  border-bottom: none;
}

.pending-avatar {
  width: 38px;
  height: 38px;
  flex-shrink: 0;
  border-radius: 50%;
  background: #f1f7fb;
  color: #6d8298;
  font-size: 14px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
}

.pending-info {
  flex: 1;
  min-width: 0;
}

.pending-name {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  font-weight: 500;
  color: var(--ink-900);
}

.pending-name span {
  padding: 2px 7px;
  border-radius: 999px;
  background: #f3f7fa;
  font-size: 10px;
  font-weight: 400;
  color: var(--ink-500);
}

.pending-meta {
  margin-top: 3px;
  font-size: 11px;
  color: var(--ink-400);
}

.pending-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 9px;
  padding: 28px 0 18px;
  color: var(--ink-400);
  font-size: 12px;
}

.pending-empty .el-icon {
  color: var(--brand-500);
}

@media (max-width: 1180px) {
  .dashboard-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .side-stack {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .side-stack {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
