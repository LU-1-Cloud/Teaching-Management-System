<template>
  <div v-if="urls.length" class="leave-attachments">
    <div class="attach-head">
      <el-icon><Picture /></el-icon>
      附件图片 {{ urls.length }} 张
    </div>
    <div class="attach-list">
      <el-image
        v-for="(url, index) in urls"
        :key="url"
        :src="url"
        :preview-src-list="urls"
        :initial-index="index"
        preview-teleported
        fit="cover"
        class="attach-img"
        :alt="`请假附件 ${index + 1}`"
      >
        <template #error>
          <div class="attach-broken">
            <el-icon><PictureFilled /></el-icon>
            <span>图片无法访问</span>
          </div>
        </template>
      </el-image>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  // leave_requests.attachments 以 JSON 文本存储，旧数据可能是空数组或其他字符串
  value: { type: [String, Array, Object], default: '' }
})

const urls = computed(() => {
  const raw = props.value
  if (Array.isArray(raw)) return raw.filter(isImageUrl)
  if (typeof raw !== 'string' || !raw.trim()) return []
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch (e) {
    return []
  }
  return Array.isArray(parsed) ? parsed.filter(isImageUrl) : []
})

function isImageUrl(url) {
  return typeof url === 'string' && url.startsWith('/uploads/')
}
</script>

<style scoped>
.leave-attachments {
  margin-top: 14px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: #f8fbfd;
}

.attach-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
  font-size: 13px;
  color: var(--ink-500);
}

.attach-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.attach-img {
  width: 88px;
  height: 88px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: #fff;
  cursor: zoom-in;
}

.attach-broken {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 100%;
  height: 100%;
  font-size: 11px;
  color: var(--ink-400);
  background: #f2f5f8;
}
</style>
