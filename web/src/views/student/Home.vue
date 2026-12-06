<template>
  <div class="student-home page-stack">
    <div class="stat-grid">
      <div class="stat-card green">
        <div class="stat-card-head">
          <span class="stat-card-label">累计出勤</span>
          <span class="stat-card-icon"><el-icon><CircleCheck /></el-icon></span>
        </div>
        <div>
          <div class="stat-card-value">{{ stats.present }}</div>
          <div class="stat-card-trend">已成功报到的课次</div>
        </div>
      </div>

      <div class="stat-card orange">
        <div class="stat-card-head">
          <span class="stat-card-label">迟到次数</span>
          <span class="stat-card-icon"><el-icon><Timer /></el-icon></span>
        </div>
        <div>
          <div class="stat-card-value">{{ stats.late }}</div>
          <div class="stat-card-trend">超过报到时间记录</div>
        </div>
      </div>

      <div class="stat-card violet">
        <div class="stat-card-head">
          <span class="stat-card-label">请假次数</span>
          <span class="stat-card-icon"><el-icon><Document /></el-icon></span>
        </div>
        <div>
          <div class="stat-card-value">{{ stats.leaveTotal }}</div>
          <div class="stat-card-trend">历史请假申请总数</div>
        </div>
      </div>

      <div class="stat-card coral">
        <div class="stat-card-head">
          <span class="stat-card-label">待审批</span>
          <span class="stat-card-icon"><el-icon><Tickets /></el-icon></span>
        </div>
        <div>
          <div class="stat-card-value">{{ stats.pending }}</div>
          <div class="stat-card-trend">审批中的请假申请</div>
        </div>
      </div>
    </div>

    <section class="current-card" :class="{ active: currentSchedule }">
      <template v-if="currentSchedule">
        <div class="current-main">
          <div class="current-icon">
            <el-icon :size="26"><VideoPlay /></el-icon>
          </div>
          <div class="current-info">
            <div class="current-head">
              <h3>{{ currentSchedule.course_name }}</h3>
              <span v-if="currentSchedule.is_upcoming" class="pill orange">
                <span class="status-dot orange"></span>
                即将开始
              </span>
              <span v-else class="pill green">
                <span class="status-dot green"></span>
                {{ currentSchedule.is_demo ? '演示课堂进行中' : '正在上课' }}
              </span>
            </div>
            <div class="current-meta">
              <span><el-icon><User /></el-icon>{{ currentSchedule.teacher_name }}</span>
              <span><el-icon><School /></el-icon>{{ currentSchedule.class_name }}</span>
              <span><el-icon><Location /></el-icon>{{ currentSchedule.classroom || '未设置教室' }}</span>
              <span><el-icon><Clock /></el-icon>{{ currentSchedule.start_time?.slice(0, 5) }} - {{ currentSchedule.end_time?.slice(0, 5) }}</span>
            </div>
          </div>
          <el-button class="enter-btn" round @click="enterClassroom">
            进入课室
            <el-icon style="margin-left: 6px"><ArrowRight /></el-icon>
          </el-button>
        </div>
      </template>

      <template v-else>
        <div class="waiting">
          <div class="waiting-icon">
            <el-icon :size="26"><Clock /></el-icon>
          </div>
          <div class="waiting-text">
            <strong>老师尚未开始上课</strong>
            <span>课堂开启后会自动出现在这里，也可以手动刷新</span>
          </div>
          <el-button round plain @click="refreshAll">
            <el-icon style="margin-right: 5px"><Refresh /></el-icon>刷新课堂
          </el-button>
        </div>
      </template>
    </section>

    <div class="lower-grid">
      <section class="page-card">
        <div class="page-toolbar no-margin">
          <div>
            <div class="card-title title-mark">快捷操作</div>
            <div class="card-subtitle">常用功能快速入口</div>
          </div>
        </div>

        <div class="quick-grid">
          <button class="quick-item" @click="$router.push('/student/leave')">
            <span class="soft-icon green"><el-icon><EditPen /></el-icon></span>
            <span class="quick-text">
              <strong>请假申请</strong>
              <em>选择工作日提交申请</em>
            </span>
            <el-icon class="quick-arrow"><ArrowRight /></el-icon>
          </button>

          <button class="quick-item" @click="$router.push('/student/leave-records')">
            <span class="soft-icon violet"><el-icon><Document /></el-icon></span>
            <span class="quick-text">
              <strong>我的请假记录</strong>
              <em>查看审批进度与结果</em>
            </span>
            <el-icon class="quick-arrow"><ArrowRight /></el-icon>
          </button>

          <button class="quick-item" @click="refreshAll">
            <span class="soft-icon sky"><el-icon><Refresh /></el-icon></span>
            <span class="quick-text">
              <strong>刷新课堂</strong>
              <em>同步最新课堂与考勤</em>
            </span>
            <el-icon class="quick-arrow"><ArrowRight /></el-icon>
          </button>
        </div>
      </section>

      <section class="page-card">
        <div class="page-toolbar no-margin">
          <div>
            <div class="card-title title-mark">最近请假</div>
            <div class="card-subtitle">最新提交的申请记录</div>
          </div>
          <el-button link type="primary" @click="$router.push('/student/leave-records')">查看全部</el-button>
        </div>

        <div v-if="recentLeaves.length" class="recent-list">
          <div v-for="item in recentLeaves" :key="item.id" class="recent-item">
            <div class="recent-date">
              <strong>{{ item.start_date?.slice(5) }}</strong>
              <span>{{ item.start_date?.slice(0, 4) }}</span>
            </div>
            <div class="recent-info">
              <strong>{{ getTypeText(item.leave_type) }}</strong>
              <span>{{ item.reason }}</span>
            </div>
            <el-tag :type="getStatusType(item.status)" size="small" round>
              {{ getRowStatusText(item) }}
            </el-tag>
          </div>
        </div>
        <div v-else class="soft-empty small">
          <el-icon :size="42"><Document /></el-icon>
          <div>暂无请假记录</div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useUserStore } from '@/store/user'
import { ElMessage } from 'element-plus'
import { io } from 'socket.io-client'
import api from '@/api'

const router = useRouter()
const userStore = useUserStore()
const currentSchedule = ref(null)
const leaveRequests = ref([])
const attendance = ref([])
let pollTimer = null
let socket = null

const stats = computed(() => ({
  present: attendance.value.filter((item) => item.status === 'present').length,
  late: attendance.value.filter((item) => item.status === 'late').length,
  leaveTotal: leaveRequests.value.length,
  pending: leaveRequests.value.filter((item) =>
    item.status === 'pending' ||
    item.status === 'counselor_approved' ||
    item.status === 'dean_approved' ||
    (item.status === 'teacher_approved' && daysOf(item) >= 3)
  ).length
}))

const recentLeaves = computed(() => leaveRequests.value.slice(0, 4))

onMounted(() => {
  refreshAll()
  pollTimer = setInterval(loadCurrentSchedule, 5000)

  socket = io()
  socket.on('connect', () => {
    socket.emit('join', { userId: userStore.userId, role: 'student' })
  })
  socket.on('demo_started', () => loadCurrentSchedule())
  socket.on('demo_stopped', () => loadCurrentSchedule())
  socket.on('leave_status_update', (data) => {
    const map = {
      teacher_approved: '教师已通过',
      counselor_approved: '辅导员已通过',
      dean_approved: '分院长已通过',
      approved: '已通过',
      rejected: '已拒绝'
    }
    ElMessage.info(`请假申请状态更新: ${map[data.status] || data.status}`)
    loadOverview()
  })
})

onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer)
  if (socket) socket.disconnect()
})

function refreshAll() {
  loadCurrentSchedule()
  loadOverview()
}

async function loadCurrentSchedule() {
  try {
    const res = await api.get('/classroom/current-schedule')
    currentSchedule.value = res.data
  } catch (err) {
    // handled by interceptor
  }
}

async function loadOverview() {
  try {
    const [attendanceRes, leaveRes] = await Promise.all([
      api.get('/attendance/records'),
      api.get('/leave/my-requests')
    ])
    attendance.value = attendanceRes.data || []
    leaveRequests.value = leaveRes.data || []
  } catch (err) {
    // handled by interceptor
  }
}

function enterClassroom() {
  router.push(`/student/classroom/${currentSchedule.value.id}`)
}

function getTypeText(type) {
  const map = { one_day: '一天内', two_days: '两天内', more_days: '三天及以上', one_semester: '休学' }
  return map[type] || type
}

function daysOf(row) {
  if (row.leave_type === 'one_semester') return 120
  if (row.leave_type === 'two_days') return 2
  if (row.leave_type === 'more_days') return row.duration_days || 3
  return 1
}

function getStatusText(status) {
  const map = {
    pending: '审核中',
    teacher_approved: '教师已通过',
    counselor_approved: '辅导员已通过',
    dean_approved: '分院长已通过',
    approved: '已通过',
    rejected: '已拒绝'
  }
  return map[status] || status
}

function getRowStatusText(row) {
  if (row.status === 'teacher_approved' && daysOf(row) >= 3) return '待辅导员审批'
  if (row.status === 'counselor_approved') return '待分院长审批'
  return getStatusText(row.status)
}

function getStatusType(status) {
  const map = { pending: 'warning', teacher_approved: 'success', counselor_approved: 'warning', dean_approved: 'success', approved: 'success', rejected: 'danger' }
  return map[status] || 'info'
}
</script>

<style scoped>
.current-card {
  border-radius: 16px;
  border: 1px dashed #d7e3ec;
  background: #fbfdfe;
  padding: 22px 24px;
}

.current-card.active {
  border: 1px solid #d8f0e4;
  background:
    radial-gradient(circle at 88% 10%, rgba(62, 208, 127, 0.14), transparent 34%),
    linear-gradient(135deg, #f7fdfa 0%, #eefaf3 100%);
  box-shadow: var(--card-shadow);
}

.current-main {
  display: flex;
  align-items: center;
  gap: 18px;
}

.current-icon {
  width: 56px;
  height: 56px;
  flex-shrink: 0;
  border-radius: 16px;
  background: var(--brand-gradient);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 10px 22px rgba(37, 185, 107, 0.25);
}

.current-info {
  flex: 1;
  min-width: 0;
}

.current-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.current-head h3 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--ink-900);
}

.pill {
  display: inline-flex;
  align-items: center;
  padding: 5px 11px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
}

.pill.green {
  background: #fff;
  color: var(--brand-600);
  border: 1px solid #d8f0e4;
}

.pill.orange {
  background: #fff;
  color: #f5a623;
  border: 1px solid #ffe3bd;
}

.status-dot.orange {
  background: #f5a623;
}

.current-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  margin-top: 10px;
  font-size: 12px;
  color: var(--ink-500);
}

.current-meta span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.current-meta .el-icon {
  color: #9fb0bf;
}

.enter-btn {
  height: 44px;
  padding: 0 26px;
  border: none;
  color: #fff;
  background: linear-gradient(135deg, #3ed07f, #22b26a);
  box-shadow: 0 10px 22px rgba(37, 185, 107, 0.25);
}

.enter-btn:hover {
  color: #fff;
  background: linear-gradient(135deg, #38c877, #1ea55e);
}

.waiting {
  display: flex;
  align-items: center;
  gap: 16px;
}

.waiting-icon {
  width: 56px;
  height: 56px;
  flex-shrink: 0;
  border-radius: 16px;
  background: #f1f7fb;
  color: #7d93a7;
  display: flex;
  align-items: center;
  justify-content: center;
}

.waiting-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.waiting-text strong {
  font-size: 15px;
  color: var(--ink-900);
}

.waiting-text span {
  font-size: 12px;
  color: var(--ink-400);
}

.lower-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 20px;
}

.quick-grid {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 18px;
}

.quick-item {
  display: flex;
  align-items: center;
  gap: 13px;
  width: 100%;
  padding: 13px 14px;
  border: 1px solid var(--line);
  border-radius: 13px;
  background: #fff;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: all 0.2s ease;
}

.quick-item:hover {
  border-color: #d8f0e4;
  background: #fbfefc;
  transform: translateX(2px);
}

.quick-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.quick-text strong {
  font-size: 13px;
  color: var(--ink-900);
}

.quick-text em {
  font-style: normal;
  font-size: 11px;
  color: var(--ink-400);
}

.quick-arrow {
  color: #c3ced9;
}

.recent-list {
  display: flex;
  flex-direction: column;
  margin-top: 12px;
}

.recent-item {
  display: flex;
  align-items: center;
  gap: 13px;
  padding: 12px 0;
  border-bottom: 1px dashed var(--line);
}

.recent-item:last-child {
  border-bottom: none;
}

.recent-date {
  width: 52px;
  flex-shrink: 0;
  padding: 7px 0;
  border-radius: 10px;
  background: #f5f9fc;
  text-align: center;
  display: flex;
  flex-direction: column;
  line-height: 1.2;
}

.recent-date strong {
  font-size: 13px;
  color: var(--ink-700);
}

.recent-date span {
  font-size: 9px;
  color: var(--ink-400);
}

.recent-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.recent-info strong {
  font-size: 13px;
  color: var(--ink-900);
}

.recent-info span {
  font-size: 11px;
  color: var(--ink-400);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.soft-empty.small {
  padding: 30px 10px 16px;
  font-size: 12px;
}

@media (max-width: 1080px) {
  .lower-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 760px) {
  .current-main,
  .waiting {
    flex-wrap: wrap;
  }

  .enter-btn {
    width: 100%;
  }
}
</style>
