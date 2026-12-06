<template>
  <div class="leave-records">
    <section class="page-card">
      <div class="page-toolbar no-margin">
        <div>
          <div class="card-title title-mark">申请记录</div>
          <div class="card-subtitle">审批状态变更会实时同步到当前页面</div>
        </div>
        <div class="toolbar-actions">
          <div class="summary-chips">
            <span class="summary-pill orange">审批中 {{ counts.pending }}</span>
            <span class="summary-pill green">已通过 {{ counts.approved }}</span>
            <span class="summary-pill red">已拒绝 {{ counts.rejected }}</span>
          </div>
          <el-button round plain :loading="loading" @click="loadRequests">
            <el-icon style="margin-right: 5px"><Refresh /></el-icon>刷新
          </el-button>
          <el-button type="primary" round @click="$router.push('/student/leave')">新建申请</el-button>
        </div>
      </div>

      <el-table :data="requests" style="width: 100%" v-loading="loading">
        <el-table-column prop="leave_type" label="请假类型" width="120">
          <template #default="{ row }">
            <span class="type-pill">{{ getTypeText(row.leave_type) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="请假日期" min-width="180">
          <template #default="{ row }">
            <div v-if="row.leave_dates" class="dates-cell">
              <el-tag v-for="d in parseLeaveDates(row.leave_dates)" :key="d" size="small" style="margin: 2px;">
                {{ formatDate(d) }}
              </el-tag>
            </div>
            <span v-else>{{ row.start_date }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="duration_days" label="天数" width="80">
          <template #default="{ row }">{{ row.duration_days || '-' }}</template>
        </el-table-column>
        <el-table-column prop="reason" label="理由" show-overflow-tooltip />
        <el-table-column prop="status" label="状态" width="140">
          <template #default="{ row }">
            <el-tag :type="getRowStatusType(row)" round>{{ getRowStatusText(row) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="created_at" label="提交时间" width="170">
          <template #default="{ row }">{{ formatTime(row.created_at) }}</template>
        </el-table-column>
        <el-table-column label="审批意见" min-width="200">
          <template #default="{ row }">
            <div v-if="row.teacher_comment" class="approval-line">教师：{{ row.teacher_comment }}</div>
            <div v-if="row.counselor_comment" class="approval-line">辅导员：{{ row.counselor_comment }}</div>
            <div v-if="row.dean_comment" class="approval-line">分院长：{{ row.dean_comment }}</div>
            <div v-if="row.president_comment" class="approval-line">院长：{{ row.president_comment }}</div>
            <span v-if="!row.teacher_comment && !row.counselor_comment && !row.dean_comment && !row.president_comment" class="text-muted">-</span>
          </template>
        </el-table-column>
      </el-table>

      <div v-if="!loading && requests.length === 0" class="soft-empty">
        <el-icon :size="54"><Document /></el-icon>
        <div>暂无请假记录</div>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { useUserStore } from '@/store/user'
import { ElMessage } from 'element-plus'
import { io } from 'socket.io-client'
import api from '@/api'

const userStore = useUserStore()
const requests = ref([])
const loading = ref(false)
let socket = null

const counts = computed(() => ({
  pending: requests.value.filter((item) =>
    item.status === 'pending' ||
    item.status === 'counselor_approved' ||
    item.status === 'dean_approved' ||
    (item.status === 'teacher_approved' && daysOf(item) >= 3)
  ).length,
  approved: requests.value.filter((item) =>
    item.status === 'approved' ||
    (item.status === 'teacher_approved' && daysOf(item) < 3)
  ).length,
  rejected: requests.value.filter((item) => item.status === 'rejected').length
}))

onMounted(() => {
  loadRequests()
  socket = io()
  socket.on('connect', () => {
    socket.emit('join', { userId: userStore.userId, role: 'student' })
  })
  socket.on('leave_status_update', (data) => {
    ElMessage.info(`请假申请状态更新: ${getStatusText(data.status)}`)
    loadRequests()
  })
})

onUnmounted(() => {
  if (socket) socket.disconnect()
})

async function loadRequests() {
  loading.value = true
  try {
    const res = await api.get('/leave/my-requests')
    requests.value = res.data
  } catch (err) {
    // handled by interceptor
  } finally {
    loading.value = false
  }
}

function getTypeText(type) {
  const map = { one_day: '一天内', two_days: '两天内', more_days: '三天及以上', one_semester: '休学' }
  return map[type] || type
}

function parseLeaveDates(dates) {
  if (!dates) return []
  if (Array.isArray(dates)) return dates
  try {
    const parsed = JSON.parse(dates)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function formatDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  const dayNames = ['日', '一', '二', '三', '四', '五', '六']
  return `${d.getMonth() + 1}/${d.getDate()} 周${dayNames[d.getDay()]}`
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

function getRowStatusType(row) {
  if (row.status === 'teacher_approved' && daysOf(row) >= 3) return 'warning'
  if (row.status === 'counselor_approved') return 'warning'
  return getStatusType(row.status)
}

function formatTime(t) { return new Date(t).toLocaleString() }
</script>

<style scoped>
.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.summary-chips {
  display: flex;
  align-items: center;
  gap: 6px;
}

.summary-pill {
  padding: 6px 11px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
}

.summary-pill.orange {
  background: #fff5e8;
  color: #d98a1f;
}

.summary-pill.green {
  background: var(--brand-50);
  color: var(--brand-600);
}

.summary-pill.red {
  background: #ffeded;
  color: #e05a5a;
}

.type-pill {
  display: inline-block;
  padding: 4px 10px;
  border-radius: 999px;
  background: #f3f6f9;
  color: var(--ink-500);
  font-size: 11px;
}

.dates-cell {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
}

.approval-line {
  font-size: 12px;
  color: var(--ink-500);
  line-height: 1.7;
}
</style>
