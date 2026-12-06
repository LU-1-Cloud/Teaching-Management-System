<template>
  <div class="leave-approve">
    <section class="page-card">
      <div class="page-toolbar no-margin">
        <div>
          <div class="card-title title-mark">辅导员待审批</div>
          <div class="card-subtitle">教师通过后，请假三天及以上的申请将转交辅导员审批</div>
        </div>
        <div class="toolbar-actions">
          <div class="summary-chip">
            <span class="status-dot green"></span>
            共 {{ requests.length }} 条
          </div>
          <el-button round plain :loading="loading" @click="loadRequests">
            <el-icon style="margin-right: 5px"><Refresh /></el-icon>刷新
          </el-button>
        </div>
      </div>

      <div class="summary-row">
        <div class="summary-item">
          <span class="summary-label">三天至四天</span>
          <strong>{{ rangeCount(0) }}</strong>
        </div>
        <div class="summary-item">
          <span class="summary-label">五天及以上</span>
          <strong>{{ rangeCount(1) }}</strong>
        </div>
        <div class="summary-item">
          <span class="summary-label">休学申请</span>
          <strong>{{ typeCount('one_semester') }}</strong>
        </div>
        <div class="summary-item">
          <span class="summary-label">教师已通过</span>
          <strong>{{ requests.length }}</strong>
        </div>
      </div>

      <el-table :data="requests" style="width: 100%" v-loading="loading">
        <el-table-column prop="student_name" label="学生姓名" width="110">
          <template #default="{ row }">
            <div class="student-cell">
              <span class="student-avatar">{{ row.student_name?.slice(0, 1) }}</span>
              <span>{{ row.student_name }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="student_no" label="学号" width="100" />
        <el-table-column prop="class_name" label="班级" width="120" />
        <el-table-column prop="leave_type" label="类型" width="110">
          <template #default="{ row }">
            <span class="pill gray">{{ getTypeText(row.leave_type) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="start_date" label="开始日期" width="120" />
        <el-table-column prop="duration_days" label="天数" width="90">
          <template #default="{ row }">{{ leaveDaysText(row) }}</template>
        </el-table-column>
        <el-table-column prop="reason" label="理由" show-overflow-tooltip />
        <el-table-column prop="teacher_comment" label="教师意见" width="150" show-overflow-tooltip>
          <template #default="{ row }">{{ row.teacher_comment || '-' }}</template>
        </el-table-column>
        <el-table-column prop="created_at" label="申请时间" width="170">
          <template #default="{ row }">{{ formatTime(row.created_at) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="120" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" size="small" round @click="openDetail(row)">审批</el-button>
          </template>
        </el-table-column>
      </el-table>

      <div v-if="!loading && requests.length === 0" class="soft-empty">
        <el-icon :size="54"><CircleCheck /></el-icon>
        <div>暂无待审批申请</div>
      </div>
    </section>

    <el-dialog v-model="dialogVisible" title="辅导员审批" width="560px">
      <div v-if="currentRequest" class="detail-info">
        <div class="detail-grid">
          <div class="detail-row"><span>学生</span><strong>{{ currentRequest.student_name }}（{{ currentRequest.student_no }}）</strong></div>
          <div class="detail-row"><span>班级</span><strong>{{ currentRequest.class_name }}</strong></div>
          <div class="detail-row"><span>类型</span><strong>{{ getTypeText(currentRequest.leave_type) }}</strong></div>
          <div class="detail-row"><span>请假天数</span><strong>{{ leaveDaysText(currentRequest) }}</strong></div>
          <div class="detail-row"><span>开始日期</span><strong>{{ currentRequest.start_date }}</strong></div>
          <div class="detail-row full"><span>理由</span><strong>{{ currentRequest.reason }}</strong></div>
        </div>

        <LeaveAttachments :value="currentRequest.attachments" />

        <div v-if="currentRequest.teacher_comment" class="history-box">
          <span>教师意见</span>
          <p>{{ currentRequest.teacher_comment }}</p>
        </div>

        <div class="flow-hint">
          <el-icon><InfoFilled /></el-icon>
          {{ nextStepText }}
        </div>

        <el-form label-position="top" style="margin-top: 16px">
          <el-form-item label="审批意见">
            <el-input v-model="comment" type="textarea" :rows="3" placeholder="请输入审批意见" />
          </el-form-item>
        </el-form>
      </div>
      <template #footer>
        <el-button round @click="dialogVisible = false">取消</el-button>
        <el-button type="danger" round plain @click="handleApprove(false)" :loading="submitting">拒绝</el-button>
        <el-button type="success" round @click="handleApprove(true)" :loading="submitting">通过</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useUserStore } from '@/store/user'
import { ElMessage } from 'element-plus'
import { io } from 'socket.io-client'
import api from '@/api'
import LeaveAttachments from '@/components/LeaveAttachments.vue'

const userStore = useUserStore()
const requests = ref([])
const loading = ref(false)
const dialogVisible = ref(false)
const currentRequest = ref(null)
const comment = ref('')
const submitting = ref(false)
let socket = null

const nextStepText = computed(() => {
  if (!currentRequest.value) return ''
  return needsLeader(currentRequest.value)
    ? '通过后将转交分院长审批，休学申请还需院长最终审批'
    : '通过后完成审批，并同步课堂考勤'
})

onMounted(() => {
  loadRequests()
  socket = io()
  socket.on('connect', () => {
    socket.emit('join', { userId: userStore.userId, role: 'counselor' })
  })
  socket.on('new_leave_request', (data) => {
    ElMessage.info(`${data.studentName || '学生'} 的请假申请待您审批`)
    loadRequests()
  })
})

onUnmounted(() => {
  if (socket) socket.disconnect()
})

function daysOf(row) {
  if (!row) return 0
  if (row.leave_type === 'one_semester') return 120
  if (row.leave_type === 'two_days') return 2
  if (row.leave_type === 'more_days') return row.duration_days || 3
  return 1
}

function needsLeader(row) {
  return daysOf(row) >= 5
}

function leaveDaysText(row) {
  const days = daysOf(row)
  return row.leave_type === 'one_semester' ? '约 120 天' : `${days} 天`
}

function rangeCount(kind) {
  if (kind === 0) {
    return requests.value.filter((item) => daysOf(item) >= 3 && daysOf(item) < 5).length
  }
  return requests.value.filter((item) => daysOf(item) >= 5 && item.leave_type !== 'one_semester').length
}

function typeCount(type) {
  return requests.value.filter((item) => item.leave_type === type).length
}

async function loadRequests() {
  loading.value = true
  try {
    const res = await api.get('/leave/counselor/pending')
    requests.value = res.data
  } catch (err) {
    // handled by interceptor
  } finally {
    loading.value = false
  }
}

function openDetail(row) {
  currentRequest.value = row
  comment.value = ''
  dialogVisible.value = true
}

async function handleApprove(approved) {
  submitting.value = true
  try {
    await api.put('/leave/counselor/approve', {
      request_id: currentRequest.value.id,
      approved,
      comment: comment.value
    })
    ElMessage.success(approved ? '已通过' : '已拒绝')
    dialogVisible.value = false
    await loadRequests()
  } catch (err) {
    // handled by interceptor
  } finally {
    submitting.value = false
  }
}

function getTypeText(type) {
  const map = { one_day: '一天内', two_days: '两天内', more_days: '三天及以上', one_semester: '休学' }
  return map[type] || type
}

function formatTime(t) { return new Date(t).toLocaleString() }
</script>

<style scoped>
.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.summary-chip {
  display: inline-flex;
  align-items: center;
  padding: 7px 13px;
  border-radius: 999px;
  background: var(--brand-50);
  color: var(--brand-600);
  font-size: 12px;
  font-weight: 500;
}

.summary-row {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin: 18px 0;
  padding: 16px 18px;
  border-radius: 13px;
  background: #f8fbfd;
  border: 1px solid var(--line);
}

.summary-item {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  padding: 0 12px;
  border-left: 1px solid var(--line);
}

.summary-item:first-child {
  border-left: none;
  padding-left: 0;
}

.summary-label {
  font-size: 12px;
  color: var(--ink-400);
}

.summary-item strong {
  font-size: 20px;
  color: var(--ink-900);
}

.student-cell {
  display: flex;
  align-items: center;
  gap: 9px;
}

.student-avatar {
  width: 30px;
  height: 30px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--brand-50);
  color: var(--brand-600);
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.pill {
  padding: 4px 9px;
  border-radius: 999px;
  font-size: 11px;
}

.pill.gray {
  background: #f3f6f9;
  color: var(--ink-500);
}

.detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 16px;
  padding: 16px;
  border-radius: 12px;
  background: #f8fbfd;
  border: 1px solid var(--line);
}

.detail-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
}

.detail-row.full {
  grid-column: 1 / -1;
}

.detail-row span {
  color: var(--ink-400);
}

.detail-row strong {
  font-weight: 500;
  color: var(--ink-900);
  line-height: 1.5;
}

.history-box {
  margin-top: 12px;
  padding: 12px 14px;
  border-radius: 10px;
  background: #fff8ec;
  border: 1px solid #ffe6bd;
}

.history-box span {
  font-size: 12px;
  color: #b7791f;
}

.history-box p {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--ink-700);
}

.flow-hint {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-top: 12px;
  padding: 10px 13px;
  border-radius: 10px;
  background: var(--brand-50);
  color: var(--brand-700);
  font-size: 12px;
}

@media (max-width: 760px) {
  .summary-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .summary-item {
    border-left: none;
    padding: 0;
  }
}
</style>
