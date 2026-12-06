<template>
  <div class="cw-panel">
    <div class="cw-head">
      <div class="cw-title">
        <el-icon><FolderOpened /></el-icon>
        <span>课堂课件</span>
        <em>{{ items.length }} 个</em>
      </div>
      <el-button v-if="isTeacher" size="small" plain @click="openForm()">
        <el-icon class="cw-btn-icon"><Upload /></el-icon>
        上传课件
      </el-button>
    </div>

    <div v-if="isTeacher && formVisible" class="cw-form">
      <el-input v-model="form.title" maxlength="100" placeholder="课件名称，如：第三章 异常处理" />
      <el-input v-model="form.remark" maxlength="200" placeholder="备注（可选）" />
      <div class="cw-file-row">
        <input ref="fileRef" type="file" :accept="ACCEPT" @change="pickFile" />
        <span v-if="!form.remark" class="cw-tip">支持 pdf / ppt / doc / xls / txt / zip，单个不超过 20MB</span>
      </div>
      <div class="cw-form-btns">
        <el-button size="small" @click="closeForm">取消</el-button>
        <el-button size="small" type="primary" :loading="saving" @click="submitForm">
          {{ editing ? '保存修改' : '上传到数据库' }}
        </el-button>
      </div>
    </div>

    <div v-if="loading" class="cw-empty">课件加载中…</div>
    <div v-else-if="!items.length" class="cw-empty">
      {{ isTeacher ? '还没有课件，点击「上传课件」保存第一份' : '老师还没有上传课件' }}
    </div>
    <ul v-else class="cw-list">
      <li v-for="item in items" :key="item.id" class="cw-item">
        <div class="cw-info">
          <strong :title="item.title">{{ item.title }}</strong>
          <span>
            {{ item.file_name }} · {{ humanSize(item.file_size) }}
            <em v-if="item.remark">· {{ item.remark }}</em>
          </span>
          <span class="cw-meta">{{ item.teacher_name }} · {{ item.updated_at || item.created_at }}</span>
        </div>
        <div class="cw-ops">
          <el-button size="small" type="primary" link :loading="downloading === item.id" @click="download(item)">
            <el-icon class="cw-btn-icon"><Download /></el-icon>
            下载
          </el-button>
          <template v-if="isTeacher">
            <el-button size="small" link @click="openForm(item)">修改</el-button>
            <el-button size="small" type="danger" link :loading="removing === item.id" @click="remove(item)">
              删除
            </el-button>
          </template>
        </div>
      </li>
    </ul>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '@/api'

const props = defineProps({
  scheduleId: { type: [Number, String], default: null },
  role: { type: String, default: 'student' }
})

const ACCEPT = '.pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.txt,.zip'
const MAX_SIZE = 20 * 1024 * 1024

const items = ref([])
const loading = ref(false)
const saving = ref(false)
const removing = ref(null)
const downloading = ref(null)
const formVisible = ref(false)
const fileRef = ref(null)
const editing = ref(null)
const form = ref({ title: '', remark: '', file: null })

const isTeacher = computed(() => props.role === 'teacher')

onMounted(load)
watch(() => props.scheduleId, load)

async function load() {
  if (!props.scheduleId) return
  loading.value = true
  try {
    const res = await api.get('/courseware/list', { params: { schedule_id: props.scheduleId } })
    items.value = res.data || []
  } catch (err) {
    // handled by interceptor
  } finally {
    loading.value = false
  }
}

function openForm(item = null) {
  editing.value = item
  form.value = { title: item?.title || '', remark: item?.remark || '', file: null }
  formVisible.value = true
  if (fileRef.value) fileRef.value.value = ''
}

function closeForm() {
  formVisible.value = false
  editing.value = null
  form.value = { title: '', remark: '', file: null }
  if (fileRef.value) fileRef.value.value = ''
}

function pickFile(e) {
  const file = e.target.files?.[0]
  if (!file) {
    form.value.file = null
    return
  }
  if (file.size > MAX_SIZE) {
    ElMessage.error('课件不能超过 20MB')
    e.target.value = ''
    form.value.file = null
    return
  }
  form.value.file = file
  if (!form.value.title) {
    form.value.title = file.name.replace(/\.[^.]+$/, '').slice(0, 100)
  }
}

async function submitForm() {
  const title = form.value.title.trim()
  if (!title) return ElMessage.warning('请填写课件名称')
  // 修改已有课件允许只改名称备注；新上传必须带文件
  if (!editing.value && !form.value.file) return ElMessage.warning('请选择课件文件')

  const body = new FormData()
  body.append('schedule_id', String(props.scheduleId))
  body.append('title', title)
  if (form.value.remark.trim()) body.append('remark', form.value.remark.trim())
  if (form.value.file) body.append('file', form.value.file)

  saving.value = true
  try {
    if (editing.value) {
      await api.put(`/courseware/${editing.value.id}`, body)
      ElMessage.success('课件已更新')
    } else {
      await api.post('/courseware', body)
      ElMessage.success('课件已保存到数据库')
    }
    closeForm()
    await load()
  } catch (err) {
    // handled by interceptor
  } finally {
    saving.value = false
  }
}

async function remove(item) {
  try {
    await ElMessageBox.confirm(`删除后学生将无法再下载「${item.title}」，课件文件同时从数据库移除。`, '确认删除', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
  } catch (err) {
    return
  }

  removing.value = item.id
  try {
    await api.delete(`/courseware/${item.id}`)
    ElMessage.success('课件已删除')
    await load()
  } catch (err) {
    // handled by interceptor
  } finally {
    removing.value = null
  }
}

async function download(item) {
  downloading.value = item.id
  try {
    // 下载地址需要 Bearer 头，不能直接用 a href，取回 Blob 后再触发保存
    const blob = await api.get(`/courseware/${item.id}/download`, { responseType: 'blob' })
    const url = URL.createObjectURL(blob instanceof Blob ? blob : new Blob([blob]))
    const a = document.createElement('a')
    a.href = url
    a.download = item.file_name
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    ElMessage.success('课件已开始下载')
  } catch (err) {
    // handled by interceptor
  } finally {
    downloading.value = null
  }
}

function humanSize(size) {
  const n = Number(size) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}
</script>

<style scoped>
.cw-panel {
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: #fff;
}

.cw-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.cw-title {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 14px;
  font-weight: 600;
  color: var(--ink-900);
}

.cw-title em {
  font-style: normal;
  font-weight: 400;
  font-size: 12px;
  color: var(--ink-400);
}

.cw-btn-icon {
  margin-right: 3px;
}

.cw-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 12px;
  padding: 12px;
  border: 1px dashed var(--line);
  border-radius: 10px;
  background: #f8fbf9;
}

.cw-file-row {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--ink-500);
}

.cw-tip {
  color: var(--ink-400);
}

.cw-form-btns {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.cw-empty {
  padding: 18px 0 4px;
  text-align: center;
  font-size: 12px;
  color: var(--ink-400);
}

.cw-list {
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cw-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: #fbfdff;
}

.cw-info {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.cw-info strong {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-900);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cw-info span {
  font-size: 11px;
  color: var(--ink-500);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cw-info em {
  font-style: normal;
  color: var(--ink-400);
}

.cw-meta {
  color: var(--ink-400) !important;
}

.cw-ops {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}
</style>
