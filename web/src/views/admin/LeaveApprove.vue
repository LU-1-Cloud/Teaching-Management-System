<template>
  <div class="admin-approve">
    <section class="page-card">
      <div class="page-toolbar no-margin">
        <div>
          <div class="card-title title-mark">{{ roleLabel }}审批</div>
          <div class="card-subtitle">五天及以上的请假经辅导员审批后转交分院长，休学申请最终由院长审批</div>
        </div>
        <div class="toolbar-actions">
          <div class="summary-chip">
            <span class="status-dot green"></span>
            待审批 {{ requests.length }} 条
          </div>
          <el-button round plain :loading="loading" @click="loadRequests">
            <el-icon style="margin-right: 5px"><Refresh /></el-icon>刷新
          </el-button>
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
        <el-table-column prop="duration_days" label="天数" width="80">
          <template #default="{ row }">{{ row.duration_days || '-' }}</template>
        </el-table-column>
        <el-table-column prop="reason" label="理由" show-overflow-tooltip />
        <el-table-column prop="status" label="当前状态" width="130">
          <template #default="{ row }">
            <el-tag :type="getStatusType(row.status)" round>{{ getStatusText(row.status) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="teacher_comment" label="教师意见" width="150" show-overflow-tooltip />
        <el-table-column prop="counselor_comment" label="辅导员意见" width="150" show-overflow-tooltip>
          <template #default="{ row }">{{ row.counselor_comment || '-' }}</template>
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

    <el-dialog v-model="dialogVisible" title="审批请假申请" width="560px">
      <div v-if="currentRequest" class="detail-info">
        <el-descriptions :column="2" border>
          <el-descriptions-item label="学生">{{ currentRequest.student_name }}</el-descriptions-item>
          <el-descriptions-item label="学号">{{ currentRequest.student_no }}</el-descriptions-item>
          <el-descriptions-item label="班级">{{ currentRequest.class_name }}</el-descriptions-item>
          <el-descriptions-item label="类型">{{ getTypeText(currentRequest.leave_type) }}</el-descriptions-item>
          <el-descriptions-item label="开始日期">{{ currentRequest.start_date }}</el-descriptions-item>
          <el-descriptions-item v-if="currentRequest.duration_days" label="天数">{{ currentRequest.duration_days }}天</el-descriptions-item>
          <el-descriptions-item label="理由" :span="2">{{ currentRequest.reason }}</el-descriptions-item>
        </el-descriptions>

        <LeaveAttachments :value="currentRequest.attachments" />

        <div v-if="currentRequest.teacher_comment" class="approval-history">
          <p><strong>教师意见</strong>{{ currentRequest.teacher_comment }}</p>
        </div>
        <div v-if="currentRequest.counselor_comment" class="approval-history">
          <p><strong>辅导员意见</strong>{{ currentRequest.counselor_comment }}</p>
        </div>
        <div v-if="currentRequest.dean_comment" class="approval-history">
          <p><strong>分院长意见</strong>{{ currentRequest.dean_comment }}</p>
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
import { computed, ref, onMounted, onUnmounted } from 'vue'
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
const adminRole = ref('dean')
let socket = null

const roleLabel = computed(() => (adminRole.value === 'president' ? '院长' : '分院长'))

onMounted(async () => {
  const account = userStore.userInfo?.account || ''
  adminRole.value = account.startsWith('P') ? 'president' : 'dean'
  await loadRequests()
  socket = io()
  socket.on('connect', () => {
    socket.emit('join', { userId: userStore.userId, role: 'admin' })
  })
  socket.on('new_leave_request', (data) => {
    ElMessage.info(`${data.studentName || '学生'} 的请假申请待审批`)
    loadRequests()
  })
})

onUnmounted(() => {
  if (socket) socket.disconnect()
})

async function loadRequests() {
  loading.value = true
  try {
    const url = adminRole.value === 'president' ? '/leave/president/pending' : '/leave/dean/pending'
    const res = await api.get(url)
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
    const url = adminRole.value === 'president' ? '/leave/president/approve' : '/leave/dean/approve'
    await api.put(url, {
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

function getStatusType(status) {
  const map = { pending: 'warning', teacher_approved: 'success', counselor_approved: 'success', dean_approved: 'success', approved: 'success', rejected: 'danger' }
  return map[status] || 'info'
}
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

.approval-history {
  margin-top: 12px;
  padding: 12px 14px;
  border-radius: 11px;
  background: #f8fbfd;
  border: 1px solid var(--line);
}

.approval-history p {
  margin: 0;
  display: flex;
  gap: 10px;
  font-size: 12px;
  color: var(--ink-500);
  line-height: 1.7;
}

.approval-history strong {
  flex-shrink: 0;
  color: var(--ink-700);
  font-weight: 500;
}
</style>
