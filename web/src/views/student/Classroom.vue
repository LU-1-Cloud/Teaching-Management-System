<template>
  <div class="student-classroom">
    <div v-if="!checkedIn" class="checkin-shell">
      <section class="checkin-card">
        <div class="checkin-icon">
          <el-icon :size="30"><CircleCheck /></el-icon>
        </div>
        <h2>请先报到</h2>
        <p>{{ schedule?.course_name || '课程' }}</p>
        <ClassTimer class="card-timer" :schedule="schedule" :late-after="rules.late_after_minutes"
          :absent-after="rules.absent_after_minutes" />
        <div class="checkin-rule" :class="ruleState.tone">
          <span>{{ ruleState.label }}</span>
          <strong>{{ ruleState.text }}</strong>
          <em>上课 {{ rules.late_after_minutes }} 分钟内报到记为出勤，超过 {{ rules.late_after_minutes }} 分钟记迟到，超过 {{ rules.absent_after_minutes }} 分钟记旷课</em>
        </div>
        <el-button class="checkin-btn" round size="large" :loading="checkingIn" @click="handleCheckin">
          报 到
        </el-button>
        <span class="checkin-hint">报到后自动入座，可在右侧更换座位</span>
      </section>
    </div>

    <div v-else class="classroom-grid">
      <ClassChat class="chat-card" :schedule-id="scheduleId" role="student" />

      <aside class="side-stack">
        <ClassTimer class="card-timer" :schedule="schedule" :late-after="rules.late_after_minutes"
          :absent-after="rules.absent_after_minutes" />
        <section class="page-card action-card">
          <div class="card-title" style="margin-bottom: 16px">课堂操作</div>

          <button class="hand-btn" :class="{ raised: handRaised }" @click="toggleHand">
            <span class="hand-icon"><el-icon :size="25"><Pointer /></el-icon></span>
            <span class="hand-text">
              <strong>{{ handRaised ? '放下手' : '举手' }}</strong>
              <em>{{ handRaised ? '老师已收到你的举手' : '遇到问题及时向老师示意' }}</em>
            </span>
          </button>

          <div class="info-list">
            <div><span>状态</span><strong :class="statusTone">{{ myStatusText }}</strong></div>
            <div><span>课程</span><strong>{{ schedule?.course_name }}</strong></div>
            <div><span>上课时间</span><strong>{{ classTimeText }}</strong></div>
            <div><span>教师</span><strong>{{ schedule?.teacher_name }}</strong></div>
            <div v-if="mySeat"><span>座位</span><strong>第{{ mySeat.row }}排 第{{ mySeat.col }}列</strong></div>
            <div v-else><span>座位</span><strong class="orange-text">未选座</strong></div>
          </div>
        </section>

        <section class="page-card seat-picker-card">
          <div class="card-title" style="margin-bottom: 12px">
            {{ mySeat ? '更换座位' : '选择座位' }}
            <span v-if="mySeat" class="current-seat-hint">当前: 第{{ mySeat.row }}排 第{{ mySeat.col }}列</span>
          </div>

          <div class="seat-legend">
            <span><i class="dot available"></i>可选</span>
            <span><i class="dot taken"></i>已占</span>
            <span><i class="dot mine"></i>我的</span>
            <span><i class="dot pillar-dot"></i>柱子</span>
          </div>

          <div class="podium-mini">讲台</div>

          <div class="seats-container">
            <div v-for="row in rows" :key="row" class="seat-row">
              <template v-for="col in cols" :key="`${row}-${col}`">
                <div v-if="isAisle(col)" class="aisle"></div>
                <div
                  v-else-if="isPillar(row, col)"
                  class="seat-cell pillar"
                  title="柱子"
                >
                  <span>柱</span>
                </div>
                <div
                  v-else
                  class="seat-cell"
                  :class="[getSeatCellClass(row, col), { 'just-selected': justSelectedSeat === `${row}-${col}` }]"
                  @click="chooseSeat(row, col)"
                >
                  <span v-if="isMySeat(row, col)" class="seat-label">我</span>
                  <span v-else-if="isTaken(row, col)" class="seat-label taken-label">占</span>
                </div>
              </template>
            </div>
          </div>
        </section>

        <CoursewarePanel class="card-courseware" :schedule-id="scheduleId" role="student" />
      </aside>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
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
const checkedIn = ref(false)
const checkingIn = ref(false)
const currentTime = ref(new Date().toLocaleTimeString())
const nowTick = ref(Date.now())
const rules = ref({ late_after_minutes: 10, absent_after_minutes: 40 })
const myStatus = ref('')
const handRaised = ref(false)

const rows = ref(8)
const cols = ref(10)
const aislePositions = ref([4, 5])
const pillarPositions = ref([])
const takenSeats = ref(new Map())
const mySeat = ref(null)
const justSelectedSeat = ref(null)
let socket = null
let timeInterval = null

function localDateStr() {
  const d = new Date()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

const classTimeText = computed(() => {
  if (!schedule.value?.start_time) return currentTime.value
  return `${schedule.value.start_time.slice(0, 5)} - ${schedule.value.end_time.slice(0, 5)}`
})

const minutesFromStart = computed(() => {
  if (!schedule.value?.start_time) return 0
  const [h, m, s] = schedule.value.start_time.split(':').map(Number)
  const start = new Date()
  start.setHours(h, m, s || 0, 0)
  return (nowTick.value - start.getTime()) / 60000
})

const ruleState = computed(() => {
  const late = rules.value.late_after_minutes
  const absent = rules.value.absent_after_minutes
  const diff = minutesFromStart.value
  if (diff <= 0) return { tone: 'green', label: '尚未上课', text: `上课后有 ${late} 分钟宽限，提前报到记为出勤` }
  if (diff <= late) return { tone: 'green', label: '宽限时间内', text: `再 ${formatCountdown(late - diff)} 报到仍记为出勤` }
  if (diff <= absent) return { tone: 'orange', label: '现在报到记为迟到', text: `距旷课判定还剩 ${formatCountdown(absent - diff)}` }
  return { tone: 'red', label: '已超过旷课判定', text: '现在报到记为旷课，请联系老师补录' }
})

const myStatusText = computed(() => {
  return { present: '已报到（出勤）', late: '已报到（迟到）', absent: '已报到（旷课）', leave: '请假中' }[myStatus.value] || '已报到'
})

const statusTone = computed(() => {
  if (myStatus.value === 'late') return 'orange-text'
  if (myStatus.value === 'absent') return 'red-text'
  return 'green-text'
})

function formatCountdown(minutes) {
  const total = Math.max(0, Math.ceil(minutes * 60))
  const m = Math.floor(total / 60)
  const s = total % 60
  return m ? `${m} 分 ${s} 秒` : `${s} 秒`
}

onMounted(async () => {
  const res = await api.get('/classroom/current-schedule')
  schedule.value = res.data

  timeInterval = setInterval(() => {
    currentTime.value = new Date().toLocaleTimeString()
    nowTick.value = Date.now()
  }, 1000)

  initSocket()

  const ruleRes = await api.get('/attendance/rules')
  rules.value = ruleRes.data

  const attRes = await api.get('/attendance/records', { params: { schedule_id: scheduleId, date: today } })
  if (attRes.data && attRes.data.length > 0) {
    checkedIn.value = true
    myStatus.value = attRes.data[0].status
    await loadSeatMap()
    await autoSeat()
  }
})

onUnmounted(() => {
  releaseSocket()
  if (timeInterval) clearInterval(timeInterval)
})

function initSocket() {
  socket = getSocket()
  const join = () => socket.emit('join', { userId: userStore.userId, role: 'student', scheduleId })
  // 互动面板可能已经建立连接，此时不会再触发 connect 事件
  if (socket.connected) join()
  else socket.on('connect', join)

  socket.on('seat_chosen', (data) => {
    if (data.studentId === userStore.userId) {
      mySeat.value = { row: data.rowNum, col: data.colNum }
    }
    if (data.previousRow && data.previousCol) {
      takenSeats.value.delete(`${data.previousRow}-${data.previousCol}`)
    }
    takenSeats.value.set(`${data.rowNum}-${data.colNum}`, data.studentName)
  })

  socket.on('leave_status_update', (data) => {
    ElMessage.info(`请假申请状态更新: ${data.status}`)
  })

  socket.on('demo_stopped', (data) => {
    if (String(data.scheduleId) === String(schedule.value?.id)) {
      ElMessage.warning('老师已结束课堂')
      router.push('/student')
    }
  })
}

async function handleCheckin() {
  checkingIn.value = true
  try {
    const res = await api.post('/attendance/checkin')
    checkedIn.value = true
    myStatus.value = res.data.status
    const statusText = { present: '出勤', late: '迟到', absent: '旷课' }[res.data.status]
    const diff = res.data.minutes_from_start
    const detail = diff > 0 ? `上课后 ${diff} 分钟报到` : '提前报到'
    ElMessage({
      type: res.data.status === 'present' ? 'success' : res.data.status === 'late' ? 'warning' : 'error',
      message: `报到成功！上课时间 ${res.data.class_time}，${detail}，记为${statusText}`
    })
    await loadSeatMap()
    await autoSeat()
  } catch (err) {
    // handled by interceptor
  } finally {
    checkingIn.value = false
  }
}

async function loadSeatMap() {
  try {
    const res = await api.get('/classroom/seats', { params: { schedule_id: scheduleId, date: today } })
    const config = res.data.config
    rows.value = config?.rows_count || 8
    cols.value = config?.cols_count || 10
    if (config?.aisle_positions) aislePositions.value = JSON.parse(config.aisle_positions)
    if (config?.pillar_positions) pillarPositions.value = JSON.parse(config.pillar_positions)
    else pillarPositions.value = []

    takenSeats.value = new Map()
    mySeat.value = null
    for (const seat of res.data.seats) {
      takenSeats.value.set(`${seat.row_num}-${seat.col_num}`, seat.student_name)
      if (seat.student_id === userStore.userId) {
        mySeat.value = { row: seat.row_num, col: seat.col_num }
      }
    }
  } catch (err) {
    // handled by interceptor
  }
}

// 进入教室自动入座：已报到且尚无座位时，由后端分配最靠前的可用座位
async function autoSeat() {
  if (mySeat.value) return
  if (!['present', 'late'].includes(myStatus.value)) return
  try {
    const res = await api.post('/classroom/auto-seat', { schedule_id: scheduleId })
    const key = `${res.data.row}-${res.data.col}`
    mySeat.value = { row: res.data.row, col: res.data.col }
    takenSeats.value.set(key, userStore.name)
    if (!res.data.assigned) return
    justSelectedSeat.value = key
    ElMessage.success(`已进入教室，自动入座第${res.data.row}排第${res.data.col}列`)
    setTimeout(() => { justSelectedSeat.value = null }, 1500)
  } catch (err) {
    // handled by interceptor
  }
}

async function chooseSeat(row, col) {
  if (isPillar(row, col) || isAisle(col)) return
  if (takenSeats.value.has(`${row}-${col}`) && !isMySeat(row, col)) {
    ElMessage.warning('该座位已被选择')
    return
  }

  if (isMySeat(row, col)) {
    ElMessage.info('你已在这个座位')
    return
  }

  const confirmed = window.confirm(`确认选择第${row}排第${col}列的座位吗？`)
  if (!confirmed) return

  try {
    await api.post('/classroom/choose-seat', { schedule_id: scheduleId, row, col })
    mySeat.value = { row, col }
    takenSeats.value.set(`${row}-${col}`, userStore.name)
    justSelectedSeat.value = `${row}-${col}`
    ElMessage.success(`已选择第${row}排第${col}列`)
    setTimeout(() => { justSelectedSeat.value = null }, 1500)
  } catch (err) {
    // handled by interceptor
  }
}

function isAisle(col) { return aislePositions.value.includes(col) }
function isPillar(row, col) { return pillarPositions.value.some(p => p[0] === row && p[1] === col) }
function isMySeat(row, col) { return mySeat.value && mySeat.value.row === row && mySeat.value.col === col }
function isTaken(row, col) { return takenSeats.value.has(`${row}-${col}`) }

function getSeatCellClass(row, col) {
  if (isMySeat(row, col)) return 'mine'
  if (isTaken(row, col)) return 'taken'
  return 'available'
}

function toggleHand() {
  handRaised.value = !handRaised.value
  if (handRaised.value) {
    socket.emit('hand_raise', {
      studentId: userStore.userId,
      studentName: userStore.name,
      scheduleId
    })
  } else {
    socket.emit('hand_down', { studentId: userStore.userId, scheduleId })
  }
}
</script>

<style scoped>
.checkin-shell {
  min-height: calc(100vh - 170px);
  display: flex;
  align-items: center;
  justify-content: center;
}

.checkin-card {
  width: 100%;
  max-width: 420px;
  padding: 42px 36px;
  border-radius: 18px;
  background:
    radial-gradient(circle at 88% 8%, rgba(62, 208, 127, 0.16), transparent 38%),
    #fff;
  border: 1px solid var(--line);
  box-shadow: var(--card-shadow);
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.card-timer {
  width: 100%;
  margin-bottom: 16px;
}

.checkin-rule {
  width: 100%;
  margin: 4px 0 18px;
  padding: 13px 16px;
  border-radius: 13px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  text-align: left;
  background: #f4f8fc;
  border: 1px solid var(--line);
}

.checkin-rule span {
  font-size: 12px;
  color: var(--ink-500);
}

.checkin-rule strong {
  font-size: 15px;
  color: var(--ink-900);
}

.checkin-rule em {
  font-style: normal;
  font-size: 11px;
  line-height: 1.5;
  color: var(--ink-400);
}

.checkin-rule.green {
  background: #f2fbf6;
  border-color: #d8f0e4;
}

.checkin-rule.orange {
  background: #fdf7ec;
  border-color: #f7e2bd;
}

.checkin-rule.orange strong {
  color: #b26a12;
}

.checkin-rule.red {
  background: #fdf1f1;
  border-color: #f6d2d2;
}

.checkin-rule.red strong {
  color: #c44545;
}

.checkin-icon {
  width: 66px;
  height: 66px;
  border-radius: 20px;
  background: var(--brand-gradient);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 12px 26px rgba(37, 185, 107, 0.28);
}

.checkin-card h2 {
  margin: 20px 0 8px;
  font-size: 21px;
  color: var(--ink-900);
}

.checkin-card p {
  margin: 0 0 24px;
  font-size: 13px;
  color: var(--ink-400);
}

.checkin-btn {
  width: 220px;
  height: 46px;
  border: none;
  color: #fff;
  font-size: 15px;
  letter-spacing: 4px;
  background: linear-gradient(135deg, #3ed07f, #22b26a);
  box-shadow: 0 12px 24px rgba(37, 185, 107, 0.26);
}

.checkin-btn:hover {
  color: #fff;
  background: linear-gradient(135deg, #38c877, #1ea55e);
}

.checkin-hint {
  margin-top: 16px;
  font-size: 11px;
  color: var(--ink-400);
}

.classroom-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 360px;
  gap: 20px;
  align-items: start;
}

.chat-card {
  min-width: 0;
}

.action-card {
  position: sticky;
  top: 100px;
}

.side-stack {
  min-width: 0;
  max-width: 360px;
}

.hand-btn {
  display: flex;
  align-items: center;
  gap: 13px;
  width: 100%;
  padding: 15px;
  border: 1px solid #ffe3bd;
  border-radius: 14px;
  background: #fffaf2;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: all 0.2s ease;
}

.hand-btn:hover {
  transform: translateY(-1px);
  box-shadow: 0 8px 20px rgba(245, 154, 60, 0.16);
}

.hand-btn.raised {
  border-color: #ffd08a;
  background: linear-gradient(135deg, #fff3df, #ffe8c7);
}

.hand-icon {
  width: 48px;
  height: 48px;
  flex-shrink: 0;
  border-radius: 14px;
  background: linear-gradient(135deg, #ffc46f, #ff8e3c);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8px 18px rgba(245, 154, 60, 0.24);
}

.hand-text {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.hand-text strong {
  font-size: 15px;
  color: var(--ink-900);
}

.hand-text em {
  font-style: normal;
  font-size: 11px;
  color: var(--ink-400);
}

.info-list {
  margin-top: 18px;
  padding-top: 6px;
  border-top: 1px dashed var(--line);
}

.info-list div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  font-size: 12px;
}

.info-list span {
  color: var(--ink-400);
}

.info-list strong {
  font-weight: 500;
  color: var(--ink-700);
  text-align: right;
}

.green-text {
  color: var(--brand-600) !important;
}

.orange-text {
  color: #f5a623 !important;
}

.red-text {
  color: #e05a5a !important;
}

/* ---------- 座位选择器 ---------- */
.seat-picker-card {
  margin-top: 20px;
  max-width: 100%;
  overflow: hidden;
}

.card-courseware {
  margin-top: 20px;
}

.current-seat-hint {
  font-size: 11px;
  color: var(--brand-600);
  font-weight: 400;
  margin-left: 8px;
}

.seat-legend {
  display: flex;
  gap: 10px;
  font-size: 11px;
  color: var(--ink-500);
  margin-bottom: 10px;
  flex-wrap: wrap;
}

.seat-legend span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.dot {
  width: 10px;
  height: 10px;
  border-radius: 3px;
  display: inline-block;
}

.dot.available { background: #e8f8f0; border: 1px solid #b5ecd1; }
.dot.taken { background: #ffeded; border: 1px solid #ffc9c9; }
.dot.mine { background: var(--brand-500); }
.dot.pillar-dot {
  background: repeating-linear-gradient(45deg, #e8e8e8, #e8e8e8 2px, #d0d0d0 2px, #d0d0d0 4px);
  border: 1px solid #b0b0b0;
}

.podium-mini {
  text-align: center;
  padding: 6px;
  margin-bottom: 10px;
  border-radius: 8px;
  background: var(--brand-gradient);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 2px;
}

.seats-container {
  overflow-x: auto;
  padding-bottom: 4px;
  max-width: 100%;
}

.seat-row {
  display: flex;
  gap: 4px;
  margin-bottom: 4px;
  justify-content: center;
}

.aisle { width: 12px; flex-shrink: 0; }

.seat-cell {
  width: 32px;
  height: 28px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  cursor: pointer;
  transition: all 0.15s ease;
  font-size: 11px;
  font-weight: 600;
}

.seat-cell.available {
  background: #e8f8f0;
  border: 1px solid #b5ecd1;
  color: var(--brand-600);
}

.seat-cell.available:hover {
  background: var(--brand-500);
  color: #fff;
  transform: scale(1.1);
  box-shadow: 0 2px 8px rgba(37, 185, 107, 0.3);
}

.seat-cell.taken {
  background: #ffeded;
  border: 1px solid #ffc9c9;
  color: #f46565;
  cursor: not-allowed;
}

.seat-cell.mine {
  background: var(--brand-500);
  border: 2px solid var(--brand-600);
  color: #fff;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(37, 185, 107, 0.3);
}

.seat-cell.just-selected {
  animation: seatSelected 1.5s ease-out;
}

@keyframes seatSelected {
  0% {
    transform: scale(1);
    box-shadow: 0 0 0 0 rgba(37, 185, 107, 0.7);
  }
  50% {
    transform: scale(1.3);
    box-shadow: 0 0 0 10px rgba(37, 185, 107, 0);
  }
  100% {
    transform: scale(1);
    box-shadow: 0 2px 8px rgba(37, 185, 107, 0.3);
  }
}

.seat-cell.pillar {
  background: repeating-linear-gradient(45deg, #e8e8e8, #e8e8e8 3px, #d0d0d0 3px, #d0d0d0 6px);
  border: 1px solid #b0b0b0;
  color: #888;
  cursor: not-allowed;
  font-size: 10px;
}

.seat-label {
  font-size: 12px;
  font-weight: 700;
}

.taken-label {
  font-size: 10px;
}

@media (max-width: 1020px) {
  .classroom-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .action-card {
    position: static;
  }

  .seat-picker-card {
    margin-top: 16px;
  }

  .seat-cell {
    width: 44px;
    height: 38px;
    font-size: 12px;
  }

  .aisle {
    width: 12px;
  }

  .seat-row {
    gap: 3px;
    margin-bottom: 3px;
  }
}

@media (max-width: 480px) {
  .seat-cell {
    width: 38px;
    height: 34px;
    font-size: 11px;
  }

  .seat-legend {
    font-size: 10px;
    gap: 6px;
  }

  .dot {
    width: 8px;
    height: 8px;
  }
}
</style>
