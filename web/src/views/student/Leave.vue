<template>
  <div class="leave-page">
    <div class="leave-grid">
      <aside class="leave-aside">
        <div class="aside-icon">
          <el-icon :size="24"><EditPen /></el-icon>
        </div>
        <h2>请假申请</h2>
        <p class="aside-desc">选择开始日期与请假类型，提交后由教师、辅导员和领导逐级审批。</p>

        <ul class="rule-list">
          <li><el-icon><CircleCheck /></el-icon>周末和法定节假日不需要请假</li>
          <li><el-icon><CircleCheck /></el-icon>调休补班日按正常工作日处理</li>
          <li><el-icon><CircleCheck /></el-icon>请假三天及以上需辅导员审批</li>
          <li><el-icon><CircleCheck /></el-icon>请假五天及以上需分院长审批</li>
          <li><el-icon><CircleCheck /></el-icon>休学申请需院长最终审批</li>
        </ul>

        <div class="aside-note">
          <el-icon><Bell /></el-icon>
          审批结果会实时推送到学生端
        </div>

        <div class="aside-art">
          <div class="orb orb-one"></div>
          <div class="orb orb-two"></div>
        </div>
      </aside>

      <section class="page-card leave-form-card">
        <el-form :model="form" label-position="top" @submit.prevent="submitLeave">
          <el-form-item label="请假日期（可多选）">
            <el-date-picker
              v-model="form.leave_dates"
              type="dates"
              placeholder="选择一个或多个日期"
              value-format="YYYY-MM-DD"
              style="width: 100%"
              :disabled-date="isDisabledDate"
              @change="onDatesChange"
            />
            <div v-if="form.leave_dates && form.leave_dates.length > 0" class="selected-dates-summary">
              已选 <strong>{{ form.leave_dates.length }}</strong> 天：
              <el-tag v-for="d in form.leave_dates" :key="d" closable @close="removeDate(d)" size="small" style="margin: 2px;">
                {{ formatDate(d) }} {{ getDayName(d) }}
              </el-tag>
            </div>
          </el-form-item>

          <el-form-item label="请假类型">
            <div class="type-auto-display">
              <el-tag v-if="form.leave_type !== 'one_semester'" type="success" size="large" round>
                {{ getTypeText(form.leave_type) }}
              </el-tag>
              <el-tag v-else type="danger" size="large" round>休学</el-tag>
              <span class="type-hint">根据选择天数自动匹配</span>
            </div>
            <div class="special-type-row">
              <el-checkbox 
                :model-value="form.leave_type === 'one_semester'" 
                @change="toggleSemesterLeave"
                label="休学（一个学期）" 
              />
              <span class="semester-hint">休学需院长审批</span>
            </div>
          </el-form-item>

          <el-form-item v-if="dynamicPeriods.length > 0" label="请假课次">
            <el-checkbox-group v-model="form.selected_periods" class="period-group">
              <el-checkbox v-for="p in dynamicPeriods" :key="p.key" :value="p.key" :label="p.label" />
            </el-checkbox-group>
          </el-form-item>

          <el-form-item v-else-if="form.leave_dates && form.leave_dates.length > 0 && form.leave_type !== 'one_semester'" label="请假课次">
            <div class="no-class-hint">
              <el-icon><CircleCheck /></el-icon>
              所选日期无课程安排，无需选择课次
            </div>
          </el-form-item>

          <el-form-item label="请假理由">
            <el-input v-model="form.reason" type="textarea" :rows="4" placeholder="请简要说明请假原因" />
          </el-form-item>

          <el-form-item label="附件图片（可选）">
            <el-upload
              v-model:file-list="form.fileList"
              list-type="picture-card"
              accept="image/*"
              :limit="3"
              :http-request="uploadImage"
            >
              <el-icon><Plus /></el-icon>
            </el-upload>
          </el-form-item>

          <div class="form-actions">
            <el-button class="submit-btn" round size="large" :loading="submitting" @click="submitLeave">
              提交申请
            </el-button>
            <el-button round size="large" @click="$router.push('/student/leave-records')">查看申请记录</el-button>
          </div>
        </el-form>
      </section>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import api from '@/api'

const router = useRouter()
const submitting = ref(false)
const holidays = ref([])
const dynamicPeriods = ref([])

const form = reactive({
  leave_dates: [],
  leave_type: 'one_day',
  duration_days: 3,
  selected_periods: [],
  reason: '',
  fileList: []
})

const dayNames = ['日', '一', '二', '三', '四', '五', '六']

function formatDate(dateStr) {
  const d = new Date(dateStr)
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

function getDayName(dateStr) {
  const d = new Date(dateStr)
  return `周${dayNames[d.getDay()]}`
}

function removeDate(date) {
  const idx = form.leave_dates.indexOf(date)
  if (idx >= 0) {
    form.leave_dates.splice(idx, 1)
    onDatesChange(form.leave_dates)
  }
}

function getTypeText(type) {
  const map = { one_day: '一天之内', two_days: '两天之内', more_days: '三天及以上' }
  return map[type] || type
}

function toggleSemesterLeave(checked) {
  if (checked) {
    form.leave_type = 'one_semester'
  } else {
    // Revert to auto-matched type based on dates count
    const count = form.leave_dates?.length || 0
    if (count === 1) form.leave_type = 'one_day'
    else if (count === 2) form.leave_type = 'two_days'
    else if (count >= 3) form.leave_type = 'more_days'
    else form.leave_type = 'one_day'
  }
}

function isWorkday(dateStr) {
  const d = new Date(dateStr)
  const day = d.getDay()
  const isWeekend = day === 0 || day === 6
  const isHoliday = holidays.value.some(h => h.date === dateStr && h.type === 'holiday')
  const isWorkdayOverride = holidays.value.some(h => h.date === dateStr && h.type === 'workday')
  if (isWorkdayOverride) return true
  if (isHoliday) return false
  return !isWeekend
}

onMounted(async () => {
  try {
    const res = await api.get('/holidays')
    holidays.value = res.data
  } catch (err) {
    console.error(err)
  }
})

function formatLocalDate(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function isDisabledDate(date) {
  const dateStr = formatLocalDate(date)
  const day = date.getDay()
  const isWeekend = day === 0 || day === 6
  const isHoliday = holidays.value.some(h => h.date === dateStr && h.type === 'holiday')
  const isWorkdayOverride = holidays.value.some(h => h.date === dateStr && h.type === 'workday')
  if (isWorkdayOverride) return false
  return isWeekend || isHoliday
}

async function onDatesChange(dates) {
  form.selected_periods = []
  dynamicPeriods.value = []
  if (!dates || dates.length === 0) {
    form.leave_type = 'one_day'
    return
  }
  // Auto-match leave type based on number of days selected
  const daysCount = dates.length
  if (daysCount === 1) {
    form.leave_type = 'one_day'
  } else if (daysCount === 2) {
    form.leave_type = 'two_days'
  } else {
    form.leave_type = 'more_days'
    form.duration_days = daysCount
  }
  const firstDate = dates[0]
  try {
    const res = await api.get('/classroom/student-schedules', { params: { date: firstDate } })
    const schedules = res.data || []
    dynamicPeriods.value = schedules.map((s, idx) => ({
      key: String(idx + 1),
      label: `第${s.period_start}-${s.period_end}节 ${s.course_name} (${s.start_time.slice(0, 5)}-${s.end_time.slice(0, 5)})`
    }))
  } catch (err) {
    console.error(err)
  }
}

// 上传成功后服务器返回可访问路径，写入 file.response 供提交时取用
async function uploadImage(options) {
  const data = new FormData()
  data.append('file', options.file)
  const res = await api.post('/upload/leave', data)
  options.onSuccess(res)
  return res
}

async function submitLeave() {
  if (!form.leave_dates || form.leave_dates.length === 0) { ElMessage.warning('请选择请假日期'); return }
  for (const date of form.leave_dates) {
    if (isDisabledDate(new Date(date))) {
      ElMessage.warning(`${date} 是周末或节假日，不需要请假`); return
    }
  }
  if (!form.reason) { ElMessage.warning('请输入请假理由'); return }
  if (form.leave_type !== 'one_semester' && form.selected_periods.length === 0 && dynamicPeriods.value.length > 0) {
    ElMessage.warning('请选择请假课次'); return
  }

  const attachments = form.fileList.map(f => f.response?.data?.url || (typeof f.url === 'string' && f.url.startsWith('/uploads/') ? f.url : ''))
  if (attachments.some(url => !url)) {
    ElMessage.warning('附件图片尚未上传完成，请删除失败的图片后重试')
    return
  }

  submitting.value = true
  try {
    await api.post('/leave/apply', {
      leave_type: form.leave_type,
      leave_dates: form.leave_dates,
      duration_days: form.leave_type === 'more_days' ? form.leave_dates.length : null,
      leave_periods: form.selected_periods,
      reason: form.reason,
      attachments
    })
    ElMessage.success('请假申请已提交')
    router.push('/student/leave-records')
  } catch (err) {
    // handled by interceptor
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.leave-grid {
  display: grid;
  grid-template-columns: 320px minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}

.leave-aside {
  position: sticky;
  top: 100px;
  overflow: hidden;
  padding: 28px 26px;
  border-radius: 16px;
  color: #fff;
  background:
    radial-gradient(circle at 92% 8%, rgba(255, 255, 255, 0.16), transparent 32%),
    linear-gradient(150deg, #46d489 0%, #25b96b 52%, #1b9f5c 100%);
  box-shadow: 0 14px 32px rgba(27, 159, 92, 0.22);
}

.aside-icon {
  width: 50px;
  height: 50px;
  border-radius: 15px;
  background: rgba(255, 255, 255, 0.18);
  border: 1px solid rgba(255, 255, 255, 0.26);
  display: flex;
  align-items: center;
  justify-content: center;
}

.leave-aside h2 {
  margin: 18px 0 8px;
  font-size: 21px;
  font-weight: 600;
}

.aside-desc {
  margin: 0;
  font-size: 12px;
  line-height: 1.8;
  color: rgba(255, 255, 255, 0.82);
}

.rule-list {
  position: relative;
  z-index: 1;
  margin: 22px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.rule-list li {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.9);
}

.rule-list .el-icon {
  font-size: 14px;
  color: #e4fff1;
}

.aside-note {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 24px;
  padding: 12px 14px;
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.2);
  font-size: 11px;
  color: rgba(255, 255, 255, 0.92);
}

.aside-art .orb {
  position: absolute;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.08);
}

.orb-one {
  width: 170px;
  height: 170px;
  right: -70px;
  bottom: -60px;
}

.orb-two {
  width: 70px;
  height: 70px;
  right: 40px;
  bottom: 70px;
  background: rgba(255, 255, 255, 0.1);
}

.leave-form-card {
  max-width: 100%;
}

.leave-form-card :deep(.el-form-item) {
  margin-bottom: 20px;
}

.leave-form-card :deep(.el-form-item__label) {
  font-weight: 500;
  color: var(--ink-700);
}

.date-info {
  margin-top: 8px;
}

.selected-dates-summary {
  margin-top: 12px;
  padding: 12px 14px;
  border-radius: 10px;
  background: rgba(37, 185, 107, 0.06);
  border: 1px solid rgba(37, 185, 107, 0.18);
  font-size: 13px;
  color: var(--ink-600);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.selected-dates-summary strong {
  font-size: 16px;
  color: var(--brand-600, #25b96b);
}

.selected-dates-summary .el-tag {
  margin: 2px;
}

.type-auto-display {
  display: flex;
  align-items: center;
  gap: 12px;
}

.type-hint {
  font-size: 12px;
  color: var(--ink-400);
}

.special-type-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
  padding: 10px 14px;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.02);
  border: 1px solid var(--ink-100, #eee);
}

.semester-hint {
  font-size: 12px;
  color: var(--ink-400);
}

.duration-hint {
  margin-left: 12px;
  font-size: 12px;
  color: var(--ink-400);
}

.period-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.no-class-hint {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--brand-600);
}

.form-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-top: 6px;
}

.submit-btn {
  min-width: 140px;
  border: none;
  color: #fff;
  background: linear-gradient(135deg, #3ed07f, #22b26a);
  box-shadow: 0 10px 22px rgba(37, 185, 107, 0.24);
}

.submit-btn:hover {
  color: #fff;
  background: linear-gradient(135deg, #38c877, #1ea55e);
}

@media (max-width: 1020px) {
  .leave-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .leave-aside {
    position: static;
  }
}
</style>
