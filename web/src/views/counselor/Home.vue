<template>
  <div class="counselor-home page-stack">
    <section class="insight-banner">
      <div class="insight-icon">
        <el-icon :size="26"><DataAnalysis /></el-icon>
      </div>
      <div class="insight-text">
        <h2>考勤数据总览</h2>
        <p>支持按学生、班级、专业与年级多维查询，也可进行跨专业对比分析。</p>
      </div>
      <div class="insight-tags">
        <span>学生考勤</span>
        <span>班级汇总</span>
        <span>专业对比</span>
      </div>
    </section>

    <section class="page-card">
      <el-tabs v-model="activeTab" class="counselor-tabs">
        <el-tab-pane label="按学生查看" name="student">
          <el-form :inline="true" class="search-form">
            <el-form-item label="学号">
              <el-input v-model="studentQuery.student_no" placeholder="输入学号" clearable />
            </el-form-item>
            <el-form-item label="日期范围">
              <el-date-picker v-model="studentQuery.dateRange" type="daterange" range-separator="至" start-placeholder="开始日期" end-placeholder="结束日期" value-format="YYYY-MM-DD" />
            </el-form-item>
            <el-form-item>
              <el-button type="primary" round @click="searchByStudent">
                <el-icon style="margin-right: 4px"><Search /></el-icon>查询
              </el-button>
            </el-form-item>
          </el-form>
          <el-table :data="studentStats" v-if="studentStats.length" style="width: 100%">
            <el-table-column prop="student_no" label="学号" />
            <el-table-column prop="name" label="姓名" />
            <el-table-column prop="class_name" label="班级" />
            <el-table-column prop="present_count" label="出勤次数" />
            <el-table-column prop="late_count" label="迟到次数">
              <template #default="{ row }">
                <span :class="{ 'text-warning': row.late_count > 0 }">{{ row.late_count }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="absent_count" label="旷课次数">
              <template #default="{ row }">
                <span :class="{ 'text-danger': row.absent_count > 0 }">{{ row.absent_count }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="leave_count" label="请假次数" />
          </el-table>
          <div v-else class="soft-empty">
            <el-icon :size="50"><Search /></el-icon>
            <div>输入学号或选择日期后查询学生考勤</div>
          </div>
        </el-tab-pane>

        <el-tab-pane label="按班级查看" name="class">
          <el-form :inline="true" class="search-form">
            <el-form-item label="查询方式">
              <el-radio-group v-model="classQuery.type">
                <el-radio value="day">按天</el-radio>
                <el-radio value="week">按周</el-radio>
              </el-radio-group>
            </el-form-item>
            <el-form-item v-if="classQuery.type === 'day'" label="日期">
              <el-date-picker v-model="classQuery.date" type="date" value-format="YYYY-MM-DD" />
            </el-form-item>
            <el-form-item v-else label="周范围">
              <el-date-picker v-model="classQuery.dateRange" type="daterange" range-separator="至" start-placeholder="开始" end-placeholder="结束" value-format="YYYY-MM-DD" />
            </el-form-item>
            <el-form-item>
              <el-button type="primary" round @click="searchByClass">
                <el-icon style="margin-right: 4px"><Search /></el-icon>查询
              </el-button>
            </el-form-item>
          </el-form>
          <el-table :data="classStats" style="width: 100%">
            <el-table-column prop="class_name" label="班级" />
            <el-table-column prop="late_students" label="迟到人数" />
            <el-table-column label="迟到学生">
              <template #default="{ row }">
                <el-tag v-for="name in row.late_names" :key="name" type="warning" size="small" round style="margin: 2px">{{ name }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="absent_students" label="旷课人数" />
            <el-table-column label="旷课学生">
              <template #default="{ row }">
                <el-tag v-for="name in row.absent_names" :key="name" type="danger" size="small" round style="margin: 2px">{{ name }}</el-tag>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <el-tab-pane label="按专业查看" name="major">
          <el-form :inline="true" class="search-form">
            <el-form-item label="日期范围">
              <el-date-picker v-model="majorQuery.dateRange" type="daterange" range-separator="至" start-placeholder="开始" end-placeholder="结束" value-format="YYYY-MM-DD" />
            </el-form-item>
            <el-form-item>
              <el-button type="primary" round @click="searchByMajor">
                <el-icon style="margin-right: 4px"><Search /></el-icon>查询
              </el-button>
            </el-form-item>
          </el-form>
          <el-table :data="majorStats" style="width: 100%">
            <el-table-column prop="major_name" label="专业" />
            <el-table-column prop="late_students" label="迟到人数" />
            <el-table-column prop="absent_students" label="旷课人数" />
          </el-table>
        </el-tab-pane>

        <el-tab-pane label="按年级查看" name="grade">
          <el-form :inline="true" class="search-form">
            <el-form-item label="日期范围">
              <el-date-picker v-model="gradeQuery.dateRange" type="daterange" range-separator="至" start-placeholder="开始" end-placeholder="结束" value-format="YYYY-MM-DD" />
            </el-form-item>
            <el-form-item>
              <el-button type="primary" round @click="searchByGrade">
                <el-icon style="margin-right: 4px"><Search /></el-icon>查询
              </el-button>
            </el-form-item>
          </el-form>
          <el-table :data="gradeStats" style="width: 100%">
            <el-table-column prop="grade_year" label="年级" />
            <el-table-column prop="major_name" label="专业" />
            <el-table-column prop="late_students" label="迟到人数" />
            <el-table-column prop="absent_students" label="旷课人数" />
          </el-table>
        </el-tab-pane>

        <el-tab-pane label="跨专业对比" name="compare">
          <el-form :inline="true" class="search-form">
            <el-form-item label="日期">
              <el-date-picker v-model="compareQuery.date" type="date" value-format="YYYY-MM-DD" />
            </el-form-item>
            <el-form-item>
              <el-button type="primary" round @click="searchCompare">
                <el-icon style="margin-right: 4px"><DataAnalysis /></el-icon>对比查询
              </el-button>
            </el-form-item>
          </el-form>
          <div v-if="compareStats.length" class="compare-grid">
            <article v-for="item in compareStats" :key="item.major_id" class="compare-card">
              <div class="compare-head">
                <span class="soft-icon green"><el-icon><School /></el-icon></span>
                <strong>{{ item.major_name }}</strong>
              </div>
              <div class="compare-values">
                <div>
                  <span>迟到</span>
                  <strong class="orange-text">{{ item.late_count }}</strong>
                </div>
                <div>
                  <span>旷课</span>
                  <strong class="red-text">{{ item.absent_count }}</strong>
                </div>
                <div>
                  <span>总人数</span>
                  <strong>{{ item.total_students }}</strong>
                </div>
              </div>
            </article>
          </div>
          <div v-else class="soft-empty">
            <el-icon :size="50"><DataAnalysis /></el-icon>
            <div>选择日期后查看跨专业考勤对比</div>
          </div>
        </el-tab-pane>
      </el-tabs>
    </section>
  </div>
</template>

<script setup>
import { ref, reactive } from 'vue'
import api from '@/api'

const activeTab = ref('student')

const studentQuery = reactive({ student_no: '', dateRange: null })
const studentStats = ref([])

const classQuery = reactive({ type: 'day', date: '', dateRange: null })
const classStats = ref([])

const majorQuery = reactive({ dateRange: null })
const majorStats = ref([])

const gradeQuery = reactive({ dateRange: null })
const gradeStats = ref([])

const compareQuery = reactive({ date: '' })
const compareStats = ref([])

async function searchByStudent() {
  const params = { student_no: studentQuery.student_no }
  if (studentQuery.dateRange) {
    params.start_date = studentQuery.dateRange[0]
    params.end_date = studentQuery.dateRange[1]
  }
  const res = await api.get('/stats/by-student', { params })
  studentStats.value = res.data
}

async function searchByClass() {
  const params = {}
  if (classQuery.type === 'day' && classQuery.date) {
    params.date = classQuery.date
  } else if (classQuery.dateRange) {
    params.start_date = classQuery.dateRange[0]
    params.end_date = classQuery.dateRange[1]
  }
  const res = await api.get('/stats/by-class', { params })
  classStats.value = res.data
}

async function searchByMajor() {
  const params = {}
  if (majorQuery.dateRange) {
    params.start_date = majorQuery.dateRange[0]
    params.end_date = majorQuery.dateRange[1]
  }
  const res = await api.get('/stats/by-major', { params })
  majorStats.value = res.data
}

async function searchByGrade() {
  const params = {}
  if (gradeQuery.dateRange) {
    params.start_date = gradeQuery.dateRange[0]
    params.end_date = gradeQuery.dateRange[1]
  }
  const res = await api.get('/stats/by-grade', { params })
  gradeStats.value = res.data
}

async function searchCompare() {
  const params = {
    major_ids: JSON.stringify([1, 2, 3, 4]),
    date: compareQuery.date
  }
  const res = await api.get('/stats/compare-majors', { params })
  compareStats.value = res.data
}
</script>

<style scoped>
.insight-banner {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 24px 26px;
  border-radius: 16px;
  color: #fff;
  background:
    radial-gradient(circle at 90% 12%, rgba(255, 255, 255, 0.16), transparent 34%),
    linear-gradient(135deg, #46d489 0%, #25b96b 55%, #1b9f5c 100%);
  box-shadow: 0 14px 32px rgba(27, 159, 92, 0.2);
}

.insight-icon {
  width: 56px;
  height: 56px;
  flex-shrink: 0;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.24);
  display: flex;
  align-items: center;
  justify-content: center;
}

.insight-text {
  flex: 1;
  min-width: 0;
}

.insight-text h2 {
  margin: 0 0 5px;
  font-size: 19px;
  font-weight: 600;
}

.insight-text p {
  margin: 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.82);
}

.insight-tags {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.insight-tags span {
  padding: 6px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.22);
  font-size: 11px;
}

.counselor-tabs :deep(.el-tabs__header) {
  margin-bottom: 20px;
}

.counselor-tabs :deep(.el-tabs__item) {
  height: 42px;
  font-size: 14px;
}

.search-form {
  padding: 16px 18px 0;
  margin-bottom: 16px;
  border-radius: 13px;
  background: #f8fbfd;
  border: 1px solid var(--line);
}

.compare-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 16px;
}

.compare-card {
  padding: 18px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: #fff;
  transition: all 0.2s ease;
}

.compare-card:hover {
  border-color: #d8f0e4;
  box-shadow: var(--card-shadow);
}

.compare-head {
  display: flex;
  align-items: center;
  gap: 11px;
  margin-bottom: 16px;
}

.compare-head strong {
  font-size: 15px;
  color: var(--ink-900);
}

.compare-values {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  padding-top: 14px;
  border-top: 1px dashed var(--line);
}

.compare-values div {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.compare-values span {
  font-size: 11px;
  color: var(--ink-400);
}

.compare-values strong {
  font-size: 19px;
  color: var(--ink-900);
}

.orange-text {
  color: #e08a1e !important;
}

.red-text {
  color: #e05a5a !important;
}

@media (max-width: 900px) {
  .insight-banner {
    flex-wrap: wrap;
  }
}
</style>
