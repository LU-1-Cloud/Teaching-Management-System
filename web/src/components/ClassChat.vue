<template>
  <section class="page-card class-chat">
    <div class="chat-head">
      <div>
        <div class="card-title title-mark">课堂互动</div>
        <div class="card-subtitle">{{ hintText }}</div>
      </div>
      <span class="pill green">
        <span class="status-dot green"></span>
        {{ messages.length }} 条
      </span>
    </div>

    <div ref="bodyRef" class="chat-body" v-loading="loading">
      <div v-if="!loading && messages.length === 0" class="chat-empty">
        <el-icon :size="40"><ChatDotRound /></el-icon>
        <div>{{ emptyText }}</div>
      </div>

      <div v-for="msg in messages" :key="msg.id" class="chat-row" :class="{ 'is-self': isSelf(msg) }">
        <div class="chat-bubble" :class="bubbleClass(msg)">
          <div class="bubble-head">
            <span class="bubble-name">{{ isSelf(msg) ? '我' : msg.senderName }}</span>
            <span v-if="msg.receiverType === 'student'" class="tag private">私聊</span>
            <span v-else-if="msg.senderType === 'teacher'" class="tag broadcast">全体</span>
            <span class="bubble-time">{{ formatTime(msg.createdAt) }}</span>
          </div>
          <div class="bubble-text">{{ msg.content }}</div>
        </div>
        <button v-if="canReplyTo(msg)" class="reply-btn" type="button"
          @click="setReply({ id: msg.senderId, name: msg.senderName })">
          <el-icon><Promotion /></el-icon>
          回复
        </button>
      </div>
    </div>

    <div class="chat-foot">
      <div v-if="replyTo" class="reply-hint">
        <el-icon><Pointer /></el-icon>
        本条仅 {{ replyTo.name }} 可见
        <button class="reply-cancel" type="button" @click="replyTo = null">取消私聊</button>
      </div>
      <div class="chat-input">
        <el-input
          v-model="input"
          :placeholder="placeholder"
          :maxlength="500"
          @keyup.enter="send"
        />
        <el-button type="primary" round :loading="sending" @click="send">发送</el-button>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import api from '@/api'
import { getSocket } from '@/utils/socket'
import { useUserStore } from '@/store/user'

const props = defineProps({
  scheduleId: { type: [String, Number], required: true },
  role: { type: String, required: true }
})

const userStore = useUserStore()
const messages = ref([])
const input = ref('')
const replyTo = ref(null)
const loading = ref(false)
const sending = ref(false)
const bodyRef = ref(null)

let socket = null

const isTeacher = computed(() => props.role === 'teacher')
const hintText = computed(() =>
  isTeacher.value ? '发言同步给全班，也可单独回复某个学生' : '提问会同时送达老师和全班同学'
)
const emptyText = computed(() =>
  isTeacher.value ? '还没有互动消息，可以先抛出一个问题' : '还没有消息，有问题可以随时提问'
)
const placeholder = computed(() => {
  if (replyTo.value) return `私聊 ${replyTo.value.name}...`
  return isTeacher.value ? '向全班发言...' : '提问或参与讨论...'
})

function formatTime(value) {
  return typeof value === 'string' ? value.slice(11, 16) : ''
}

// 教师与学生的 id 会重复，必须同时比对角色
function isSelf(msg) {
  return msg.senderType === props.role && String(msg.senderId) === String(userStore.userId)
}

function bubbleClass(msg) {
  if (isSelf(msg)) return 'self'
  if (msg.receiverType === 'student') return 'private'
  return msg.senderType === 'teacher' ? 'teacher' : 'peer'
}

function canReplyTo(msg) {
  return isTeacher.value && msg.senderType === 'student' && msg.receiverType !== 'student'
}

function push(msg) {
  if (!msg || messages.value.some(item => item.id === msg.id)) return
  messages.value.push(msg)
  scrollToBottom()
}

function scrollToBottom() {
  nextTick(() => {
    if (bodyRef.value) bodyRef.value.scrollTop = bodyRef.value.scrollHeight
  })
}

function setReply(target) {
  replyTo.value = target
}

async function loadHistory() {
  loading.value = true
  try {
    const res = await api.get('/classroom/chat/history', { params: { schedule_id: props.scheduleId } })
    messages.value = res.data || []
    scrollToBottom()
  } finally {
    loading.value = false
  }
}

async function send() {
  const content = input.value.trim()
  if (!content) {
    ElMessage.warning('请输入消息内容')
    return
  }
  sending.value = true
  try {
    const res = await api.post('/classroom/chat', {
      schedule_id: props.scheduleId,
      content,
      receiver_id: replyTo.value?.id || undefined
    })
    push(res.data)
    input.value = ''
    replyTo.value = null
  } finally {
    sending.value = false
  }
}

function onChatMessage(msg) {
  push(msg)
}

onMounted(async () => {
  await loadHistory()
  socket = getSocket()
  socket.on('chat_message', onChatMessage)
  socket.emit('join', { userId: userStore.userId, role: props.role, scheduleId: props.scheduleId })
})

onUnmounted(() => {
  if (socket) socket.off('chat_message', onChatMessage)
})

// 教师端座位表右键“回复某位学生”时需要复用同一个输入焦点与定向目标
defineExpose({ setReply })
</script>

<style scoped>
.class-chat {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.chat-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.chat-body {
  flex: 1;
  min-height: 260px;
  max-height: 46vh;
  overflow-y: auto;
  padding: 14px;
  background: #f8fbfd;
  border: 1px solid var(--line);
  border-radius: 13px;
}

.chat-empty {
  height: 100%;
  min-height: 220px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  font-size: 12px;
  color: var(--ink-400);
}

.chat-empty .el-icon {
  color: #c3ced9;
}

.chat-row {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  margin-bottom: 12px;
}

.chat-row.is-self {
  flex-direction: row-reverse;
}

.chat-bubble {
  max-width: 78%;
  padding: 9px 12px;
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 12px 12px 12px 4px;
  box-shadow: 0 3px 10px rgba(31, 45, 61, 0.03);
}

.chat-bubble.self {
  background: var(--brand-50);
  border-color: #d3e8e2;
  border-radius: 12px 12px 4px 12px;
}

.chat-bubble.teacher {
  background: #eafaf1;
  border-color: #d4f2e2;
}

.chat-bubble.private {
  background: #fff8e8;
  border-color: #f3e2bd;
}

.bubble-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
}

.bubble-name {
  font-size: 11px;
  font-weight: 600;
  color: var(--ink-500);
}

.bubble-time {
  margin-left: auto;
  font-size: 11px;
  color: var(--ink-400);
}

.bubble-text {
  font-size: 13px;
  line-height: 1.6;
  color: var(--ink-700);
  word-break: break-word;
  white-space: pre-wrap;
}

.tag {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 500;
}

.tag.broadcast {
  background: var(--brand-50);
  color: var(--brand-600);
}

.tag.private {
  background: #fdf0d5;
  color: #a8710f;
}

.reply-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 4px 9px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: #fff;
  font-size: 11px;
  color: var(--ink-500);
  cursor: pointer;
}

.reply-btn:hover {
  border-color: var(--brand-500);
  color: var(--brand-600);
}

.chat-foot {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.reply-hint {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 9px;
  background: #fff8e8;
  font-size: 11px;
  color: #a8710f;
}

.reply-cancel {
  margin-left: auto;
  border: none;
  background: none;
  font-size: 11px;
  color: var(--brand-600);
  cursor: pointer;
}

.chat-input {
  display: flex;
  gap: 8px;
}

.pill {
  display: inline-flex;
  align-items: center;
  padding: 6px 11px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  white-space: nowrap;
}

.pill.green {
  background: var(--brand-50);
  color: var(--brand-600);
}
</style>
