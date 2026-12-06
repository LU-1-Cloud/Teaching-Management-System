<template>
  <div class="classroom">
    <section class="classroom-bar">
      <div class="bar-left">
        <div class="class-icon">
          <el-icon :size="22"><Monitor /></el-icon>
        </div>
        <div class="bar-text">
          <div class="bar-title">
            {{ schedule?.course_name || '课程' }}
            <span v-if="isDemo" class="live-pill">
              <span class="live-dot"></span>演示课堂进行中
            </span>
          </div>
          <div class="bar-sub">
            {{ schedule?.class_name || '-' }} · {{ schedule?.classroom || '未设置教室' }}
            · 自动考勤：超 {{ rules.late_after_minutes }} 分钟迟到 / 超 {{ rules.absent_after_minutes }} 分钟旷课
          </div>
        </div>
      </div>
      <div class="bar-actions">
        <el-button v-if="isDemo" type="warning" round plain @click="stopDemo">结束演示</el-button>
        <el-button :type="adjustMode ? 'primary' : ''" round plain @click="toggleAdjustMode">
          <el-icon style="margin-right: 4px"><Edit /></el-icon>
          {{ adjustMode ? '调座中' : '调座模式' }}
        </el-button>
        <el-button round plain @click="showDeadlineDialog = true">
          <el-icon style="margin-right: 4px"><Timer /></el-icon>
          选座截止
        </el-button>
        <el-button type="success" round plain @click="autoAssignSeats">
          <el-icon style="margin-right: 4px"><UserFilled /></el-icon>
          自动分配
        </el-button>
        <el-button round @click="goBack">返回</el-button>
      </div>
    </section>

    <ClassTimer :schedule="schedule" :late-after="rules.late_after_minutes" :absent-after="rules.absent_after_minutes" />

    <div class="interact-grid">
      <section class="page-card seat-panel">
        <div class="classroom-info">
          <div class="info-chip green">已到 {{ seatData.presentCount || 0 }} 人</div>
          <div class="info-chip red">缺席 {{ seatData.absentNames?.length || 0 }} 人</div>
          <span v-if="seatData.absentNames?.length" class="absent-names">
            {{ seatData.absentNames.join(', ') }}
          </span>
          <span class="hint">右键座位可修改考勤、评分或单独回复</span>
          <div class="legend">
            <span><i class="dot present"></i>已到</span>
            <span><i class="dot late"></i>迟到</span>
            <span><i class="dot absent"></i>旷课</span>
            <span><i class="dot leave"></i>请假</span>
            <span><i class="dot pillar-dot"></i>柱子</span>
          </div>
          <el-button size="small" round plain @click="loadSeats">
            <el-icon style="margin-right: 4px"><Refresh /></el-icon>刷新
          </el-button>
        </div>

        <!-- 讲台 -->
        <div class="podium" @contextmenu.prevent="showTeacherMenu($event)">
          <el-icon :size="26"><Monitor /></el-icon>
          <span>讲台</span>
        </div>

        <!-- 座位表 -->
        <div class="seats-container">
          <div v-for="row in rows" :key="row" class="seat-row">
            <template v-for="col in cols" :key="`${row}-${col}`">
              <div v-if="isAisle(col)" class="aisle"></div>
              <div
                v-else-if="isPillar(row, col)"
                class="seat pillar"
                title="柱子"
              >
                <div class="pillar-icon">
                  <el-icon :size="20"><OfficeBuilding /></el-icon>
                  <span>柱</span>
                </div>
              </div>
              <div
                v-else
                class="seat"
                :class="[getSeatClass(row, col), { 'adjust-target': adjustMode && adjustSelectedStudent && !getStudent(row, col) }]"
                @click="handleSeatClick(row, col)"
                @contextmenu.prevent="showSeatMenu($event, row, col)"
              >
                <div v-if="getStudent(row, col)" class="student-seat">
                  <el-icon v-if="hasHandRaised(row, col)" class="hand-icon" color="#e6a23c"><Handbag /></el-icon>
                  <el-badge v-if="hasNewMessage(row, col)" :value="1" class="msg-badge" />
                  <span class="student-name">{{ getStudent(row, col)?.student_name }}</span>
                  <el-tag :type="getStatusType(row, col)" size="small" round>
                    {{ getStatusText(row, col) }}
                  </el-tag>
                </div>
                <div v-else class="empty-seat">
                  <span>-</span>
                </div>
              </div>
            </template>
          </div>
        </div>
      </section>

      <ClassChat ref="chatRef" class="chat-side" :schedule-id="scheduleId" role="teacher" />
    </div>

    <CoursewarePanel class="courseware-side" :schedule-id="scheduleId" role="teacher" />

    <!-- 选座截止时间对话框 -->
    <el-dialog v-model="showDeadlineDialog" title="设置选座截止时间" width="400px">
      <el-form>
        <el-form-item label="截止时间">
          <el-time-picker
            v-model="deadlineTime"
            format="HH:mm"
            value-format="HH:mm"
            placeholder="选择时间"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item>
          <el-button @click="clearDeadline">清除截止时间</el-button>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showDeadlineDialog = false">取消</el-button>
        <el-button type="primary" @click="setDeadline">确定</el-button>
      </template>
    </el-dialog>

    <!-- 右键菜单 -->
    <div v-if="contextMenu.visible" class="context-menu" :style="{ left: contextMenu.x + 'px', top: contextMenu.y + 'px' }">
      <div class="menu-item" @click="handleModifyAttendance">修改考勤</div>
      <div class="menu-item" @click="handleScore">评分与评价</div>
      <div class="menu-item" @click="handleSendMessage">{{ contextMenu.isTeacher ? '全班发言' : '单独回复' }}</div>
    </div>

    <!-- 修改考勤对话框 -->
    <el-dialog v-model="attendanceDialog.visible" title="修改考勤" width="400px">
      <el-form :model="attendanceDialog.form">
        <el-form-item label="学生">{{ attendanceDialog.studentName }}</el-form-item>
        <el-form-item label="状态">
          <el-select v-model="attendanceDialog.form.status">
            <el-option label="出勤" value="present" />
            <el-option label="迟到" value="late" />
            <el-option label="旷课" value="absent" />
            <el-option label="请假" value="leave" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="attendanceDialog.visible = false">取消</el-button>
        <el-button type="primary" @click="submitAttendance">确定</el-button>
      </template>
    </el-dialog>

    <!-- 评分对话框 -->
    <el-dialog v-model="scoreDialog.visible" title="评分与评价" width="400px">
      <el-form :model="scoreDialog.form">
        <el-form-item label="学生">{{ scoreDialog.studentName }}</el-form-item>
        <el-form-item label="评分">
          <el-rate v-model="scoreDialog.form.score" />
        </el-form-item>
        <el-form-item label="评价">
          <el-input v-model="scoreDialog.form.comment" type="textarea" rows="3" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="scoreDialog.visible = false">取消</el-button>
        <el-button type="primary" @click="submitScore">确定</el-button>
      </template>
    </el-dialog>

  </div>
</template>

<script setup>
import { ref, reactive, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUserStore } from '@/store/user'
import { getSocket, releaseSocket } from '@/utils/socket'
import api from '@/api'
import ClassTimer from '@/components/ClassTimer.vue'
import ClassChat from '@/components/ClassChat.vue'
import CoursewarePanel from '@/components/CoursewarePanel.vue'
import { ElMessage } from 'element-plus'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()
const scheduleId = route.params.scheduleId
const today = localDateStr()

const schedule = ref(null)
const rules = ref({ late_after_minutes: 10, absent_after_minutes: 40 })
const isDemo = ref(false)
const seatData = ref({ seats: [], config: { rows_count: 8, cols_count: 10 }, absentNames: [] })
const rows = ref(8)
const cols = ref(10)
const aislePositions = ref([4, 5])
const pillarPositions = ref([])
const handRaisedStudents = ref(new Set())
const messageStudents = ref(new Set())
const adjustMode = ref(false)
const adjustSelectedStudent = ref(null)
const showDeadlineDialog = ref(false)
const deadlineTime = ref('')
let socket = null

function localDateStr() {
  const d = new Date()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

const contextMenu = reactive({ visible: false, x: 0, y: 0, student: null, isTeacher: false })
const attendanceDialog = reactive({ visible: false, studentId: null, studentName: '', form: { status: 'present' } })
const scoreDialog = reactive({ visible: false, studentId: null, studentName: '', form: { score: 0, comment: '' } })
const chatRef = ref(null)

onMounted(async () => {
  api.get('/attendance/rules').then((res) => { rules.value = res.data })
  await loadSchedule()
  await startDemo()
  await loadSeats()
  initSocket()
  document.addEventListener('click', hideContextMenu)
})

onUnmounted(() => {
  releaseSocket()
  document.removeEventListener('click', hideContextMenu)
  api.post('/classroom/demo/stop', { schedule_id: scheduleId }).catch(() => {})
})

async function loadSchedule() {
  try {
    const res = await api.get(`/classroom/schedule/${scheduleId}`)
    schedule.value = res.data
  } catch (err) {
    // handled by interceptor
  }
}

async function startDemo() {
  try {
    await api.post('/classroom/demo/start', { schedule_id: scheduleId })
    isDemo.value = true
  } catch (err) {
    // handled by interceptor
  }
}

async function stopDemo() {
  try {
    await api.post('/classroom/demo/stop', { schedule_id: scheduleId })
    isDemo.value = false
    ElMessage.success('演示课堂已结束')
  } catch (err) {
    // handled by interceptor
  }
}

function goBack() {
  if (window.history.state?.back) router.back()
  else router.push('/teacher')
}

async function loadSeats() {
  const res = await api.get('/classroom/seats', { params: { schedule_id: scheduleId, date: today } })
  seatData.value = res.data
  rows.value = res.data.config?.rows_count || 8
  cols.value = res.data.config?.cols_count || 10
  if (res.data.config?.aisle_positions) {
    aislePositions.value = JSON.parse(res.data.config.aisle_positions)
  }
  if (res.data.config?.pillar_positions) {
    pillarPositions.value = JSON.parse(res.data.config.pillar_positions)
  } else {
    pillarPositions.value = []
  }
}

function initSocket() {
  socket = getSocket()
  const join = () => socket.emit('join', { userId: userStore.userId, role: 'teacher', scheduleId })
  // 互动面板可能已经建立连接，此时不会再触发 connect 事件
  if (socket.connected) join()
  else socket.on('connect', join)

  socket.on('hand_raised', (data) => {
    handRaisedStudents.value.add(data.studentId)
    handRaisedStudents.value = new Set(handRaisedStudents.value)
  })
  socket.on('hand_down', (data) => {
    handRaisedStudents.value.delete(data.studentId)
    handRaisedStudents.value = new Set(handRaisedStudents.value)
  })
  socket.on('new_student_message', (data) => {
    messageStudents.value.add(data.studentId)
    messageStudents.value = new Set(messageStudents.value)
  })
  socket.on('attendance_updated', () => {
    loadSeats()
  })
  socket.on('seat_adjusted', () => {
    loadSeats()
  })
  socket.on('seat_deadline_updated', (data) => {
    if (data.scheduleId === scheduleId) {
      ElMessage.info(data.deadline ? `选座截止时间已更新为 ${data.deadline}` : '选座截止时间已清除')
    }
  })
  socket.on('seats_auto_assigned', (data) => {
    if (data.scheduleId === scheduleId) {
      ElMessage.success(`已自动分配 ${data.count} 个座位`)
      loadSeats()
    }
  })
}

function isAisle(col) { return aislePositions.value.includes(col) }
function isPillar(row, col) { return pillarPositions.value.some(p => p[0] === row && p[1] === col) }
function getStudent(row, col) { return seatData.value.seats?.find(s => s.row_num === row && s.col_num === col) }
function getSeatClass(row, col) {
  const student = getStudent(row, col)
  if (!student) return 'empty'
  const baseClass = `occupied ${student.attendance_status || 'unmarked'}`
  if (adjustMode.value && adjustSelectedStudent.value && adjustSelectedStudent.value.student_id === student.student_id) {
    return `${baseClass} selected-student`
  }
  return baseClass
}
function hasHandRaised(row, col) {
  const student = getStudent(row, col)
  return student && handRaisedStudents.value.has(student.student_id)
}
function hasNewMessage(row, col) {
  const student = getStudent(row, col)
  return student && messageStudents.value.has(student.student_id)
}
function getStatusType(row, col) {
  const student = getStudent(row, col)
  const map = { present: 'success', late: 'warning', absent: 'danger', leave: 'info' }
  return map[student?.attendance_status] || ''
}
function getStatusText(row, col) {
  const student = getStudent(row, col)
  const map = { present: '已到', late: '迟到', absent: '旷课', leave: '请假' }
  return map[student?.attendance_status] || '未报到'
}

function toggleAdjustMode() {
  adjustMode.value = !adjustMode.value
  adjustSelectedStudent.value = null
  if (!adjustMode.value) {
    ElMessage.info('已退出调座模式')
  } else {
    ElMessage.info('调座模式：点击学生座位选中，再点击空座位移动')
  }
}

async function handleSeatClick(row, col) {
  if (!adjustMode.value) return

  const student = getStudent(row, col)

  if (adjustSelectedStudent.value) {
    if (student) {
      ElMessage.warning('目标座位已有学生，请选择空座位')
      return
    }
    try {
      await api.post('/classroom/adjust-seat', {
        schedule_id: scheduleId,
        student_id: adjustSelectedStudent.value.student_id,
        row,
        col
      })
      ElMessage.success(`已将 ${adjustSelectedStudent.value.student_name} 调至第${row}排第${col}列`)
      adjustSelectedStudent.value = null
      await loadSeats()
    } catch (err) {
      // handled by interceptor
    }
  } else if (student) {
    adjustSelectedStudent.value = student
    ElMessage.info(`已选中 ${student.student_name}，请点击目标空座位`)
  }
}

async function setDeadline() {
  if (!deadlineTime.value) {
    ElMessage.warning('请选择截止时间')
    return
  }
  try {
    await api.post('/classroom/set-seat-deadline', {
      schedule_id: scheduleId,
      deadline: deadlineTime.value
    })
    ElMessage.success(`选座截止时间已设置为 ${deadlineTime.value}`)
    showDeadlineDialog.value = false
  } catch (err) {
    // handled by interceptor
  }
}

async function clearDeadline() {
  try {
    await api.post('/classroom/set-seat-deadline', {
      schedule_id: scheduleId,
      deadline: null
    })
    ElMessage.success('选座截止时间已清除')
    deadlineTime.value = ''
    showDeadlineDialog.value = false
  } catch (err) {
    // handled by interceptor
  }
}

async function autoAssignSeats() {
  try {
    const res = await api.post('/classroom/auto-assign-seats', { schedule_id: scheduleId })
    ElMessage.success(res.message)
    await loadSeats()
  } catch (err) {
    // handled by interceptor
  }
}

function hideContextMenu() { contextMenu.visible = false }

function showSeatMenu(e, row, col) {
  const student = getStudent(row, col)
  if (!student) return
  contextMenu.x = e.clientX
  contextMenu.y = e.clientY
  contextMenu.student = student
  contextMenu.isTeacher = false
  contextMenu.visible = true
}

function showTeacherMenu(e) {
  contextMenu.x = e.clientX
  contextMenu.y = e.clientY
  contextMenu.isTeacher = true
  contextMenu.visible = true
}

function handleModifyAttendance() {
  contextMenu.visible = false
  if (contextMenu.isTeacher) return
  attendanceDialog.studentId = contextMenu.student.student_id
  attendanceDialog.studentName = contextMenu.student.student_name
  attendanceDialog.form.status = contextMenu.student.attendance_status || 'present'
  attendanceDialog.visible = true
}

function handleScore() {
  contextMenu.visible = false
  if (contextMenu.isTeacher) return
  scoreDialog.studentId = contextMenu.student.student_id
  scoreDialog.studentName = contextMenu.student.student_name
  scoreDialog.visible = true
}

function handleSendMessage() {
  contextMenu.visible = false
  if (contextMenu.isTeacher) {
    chatRef.value?.setReply(null)
    ElMessage.info('已在右侧互动面板切换为全班发言')
  } else {
    chatRef.value?.setReply({ id: contextMenu.student.student_id, name: contextMenu.student.student_name })
    messageStudents.value.delete(contextMenu.student.student_id)
    messageStudents.value = new Set(messageStudents.value)
  }
}

async function submitAttendance() {
  await api.put('/attendance/update', {
    student_id: attendanceDialog.studentId,
    schedule_id: scheduleId,
    date: today,
    status: attendanceDialog.form.status
  })
  ElMessage.success('考勤已修改')
  attendanceDialog.visible = false
  await loadSeats()
}

async function submitScore() {
  await api.post('/attendance/score', {
    student_id: scoreDialog.studentId,
    schedule_id: scheduleId,
    date: today,
    score: scoreDialog.form.score,
    comment: scoreDialog.form.comment
  })
  ElMessage.success('评分成功')
  scoreDialog.visible = false
}
</script>

<style scoped>
.classroom {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

/* ---------- 顶部课程条 ---------- */
.classroom-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 16px;
  padding: 18px 22px;
  box-shadow: var(--card-shadow);
}

.bar-left {
  display: flex;
  align-items: center;
  gap: 14px;
}

.class-icon {
  width: 48px;
  height: 48px;
  border-radius: 14px;
  background: var(--brand-gradient);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8px 18px rgba(37, 185, 107, 0.28);
  flex-shrink: 0;
}

.bar-title {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 19px;
  font-weight: 700;
  color: var(--ink-900);
}

.bar-sub {
  margin-top: 4px;
  font-size: 13px;
  color: var(--ink-400);
}

.live-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--brand-50);
  color: var(--brand-600);
  font-size: 12px;
  font-weight: 600;
}

.live-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--brand-500);
  box-shadow: 0 0 0 4px rgba(37, 185, 107, 0.16);
  animation: livePulse 1.6s ease-in-out infinite;
}

@keyframes livePulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.55; transform: scale(0.82); }
}

.bar-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

/* ---------- 座位面板 ---------- */
.seat-panel {
  padding: 20px 24px 26px;
}

.classroom-info {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding-bottom: 16px;
  border-bottom: 1px dashed var(--line);
}

.info-chip {
  padding: 6px 14px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
}

.info-chip.green {
  background: var(--brand-50);
  color: var(--brand-600);
}

.info-chip.red {
  background: #ffeded;
  color: #f46565;
}

.absent-names {
  font-size: 13px;
  color: #f46565;
  max-width: 260px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hint {
  font-size: 13px;
  color: var(--ink-400);
  margin-left: auto;
}

.legend {
  display: flex;
  align-items: center;
  gap: 14px;
  font-size: 12px;
  color: var(--ink-500);
}

.legend span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.dot {
  width: 9px;
  height: 9px;
  border-radius: 3px;
  display: inline-block;
}

.dot.present { background: var(--brand-500); }
.dot.late { background: #f5a623; }
.dot.absent { background: #f46565; }
.dot.leave { background: #3b8ff0; }
.dot.pillar-dot {
  background: repeating-linear-gradient(45deg, #e8e8e8, #e8e8e8 2px, #d0d0d0 2px, #d0d0d0 4px);
  border: 1px solid #b0b0b0;
}

/* ---------- 讲台 ---------- */
.podium {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 220px;
  margin: 22px auto;
  padding: 13px;
  border-radius: 14px;
  background: var(--brand-gradient);
  color: #fff;
  font-weight: 600;
  letter-spacing: 2px;
  cursor: context-menu;
  box-shadow: 0 10px 20px rgba(37, 185, 107, 0.24);
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}

.podium:hover {
  transform: translateY(-2px);
  box-shadow: 0 14px 26px rgba(37, 185, 107, 0.3);
}

/* ---------- 座位表 ---------- */
.seats-container {
  margin-top: 4px;
  overflow-x: auto;
  padding-bottom: 6px;
}

.seat-row {
  display: flex;
  gap: 8px;
  margin-bottom: 8px;
  justify-content: center;
  min-width: max-content;
}

.aisle { width: 40px; flex-shrink: 0; }

.seat {
  width: 84px;
  height: 64px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: context-menu;
  transition: transform 0.18s ease, box-shadow 0.18s ease;
  position: relative;
  flex-shrink: 0;
}

.seat:hover {
  transform: translateY(-2px);
  box-shadow: var(--card-shadow-hover);
}

.seat.empty {
  background: #f7fafc;
  border: 1px dashed #dce5ee;
  color: #c3ced9;
  cursor: default;
}

.seat.empty:hover {
  transform: none;
  box-shadow: none;
}

.seat.adjust-target {
  background: #e8f4ff;
  border: 2px dashed #3b8ff0;
  cursor: pointer;
  animation: pulse-border 1.5s ease-in-out infinite;
}

@keyframes pulse-border {
  0%, 100% { border-color: #3b8ff0; }
  50% { border-color: #a0cfff; }
}

.seat.selected-student {
  border: 2px solid #f5a623;
  box-shadow: 0 0 0 3px rgba(245, 166, 35, 0.3);
}

.seat.pillar {
  background: repeating-linear-gradient(
    45deg,
    #e8e8e8,
    #e8e8e8 4px,
    #d0d0d0 4px,
    #d0d0d0 8px
  );
  border: 2px solid #b0b0b0;
  cursor: not-allowed;
  color: #888;
}

.seat.pillar:hover {
  transform: none;
  box-shadow: none;
}

.pillar-icon {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  font-size: 11px;
  font-weight: 700;
  color: #777;
}

.seat.occupied,
.seat.unmarked {
  background: var(--brand-50);
  border: 1px solid #b5ecd1;
}

.seat.late {
  background: #fff5e8;
  border: 1px solid #ffd9a8;
}

.seat.absent {
  background: #ffeded;
  border: 1px solid #ffc9c9;
}

.seat.leave {
  background: #eaf4ff;
  border: 1px solid #c3e0ff;
}

.student-seat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  font-size: 12px;
}

.student-name {
  display: block;
  font-weight: 600;
  font-size: 13px;
  color: var(--ink-900);
  max-width: 76px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hand-icon {
  position: absolute;
  top: -9px;
  right: -7px;
  background: #fff;
  border-radius: 50%;
  padding: 2px;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12);
}

.msg-badge {
  position: absolute;
  top: -6px;
  left: -6px;
}

/* ---------- 右键菜单 ---------- */
.context-menu {
  position: fixed;
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 12px;
  box-shadow: 0 12px 30px rgba(31, 45, 61, 0.16);
  z-index: 9999;
  overflow: hidden;
  min-width: 148px;
  padding: 6px;
}

.menu-item {
  padding: 10px 16px;
  border-radius: 8px;
  font-size: 13px;
  cursor: pointer;
  transition: background 0.18s ease, color 0.18s ease;
}

.menu-item:hover {
  background: var(--brand-50);
  color: var(--brand-600);
}

/* ---------- 座位表与互动侧栏 ---------- */
.interact-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 350px;
  gap: 20px;
  align-items: start;
}

.chat-side {
  position: sticky;
  top: 20px;
}

.courseware-side {
  margin-top: 18px;
}

@media (max-width: 1200px) {
  .interact-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .chat-side {
    position: static;
  }
}

@media (max-width: 900px) {
  .hint {
    margin-left: 0;
  }

  .bar-actions {
    flex-wrap: wrap;
    gap: 8px;
  }

  .bar-actions .el-button {
    font-size: 12px;
    padding: 8px 12px;
  }

  .seat {
    width: 70px;
    height: 54px;
  }

  .student-name {
    font-size: 11px;
    max-width: 64px;
  }

  .aisle {
    width: 24px;
  }
}

@media (max-width: 480px) {
  .seat {
    width: 60px;
    height: 48px;
  }

  .student-name {
    font-size: 10px;
    max-width: 54px;
  }

  .el-tag {
    font-size: 10px;
    padding: 0 6px;
  }
}
</style>
