<template>
  <div class="app-layout">
    <aside class="sidebar">
      <div class="brand" @click="router.push(homePath)">
        <div class="brand-mark">
          <el-icon :size="20"><Reading /></el-icon>
        </div>
        <div class="brand-text">
          <strong>教育管理系统</strong>
          <span>课堂教学管理平台</span>
        </div>
      </div>

      <div class="menu-caption">功能菜单</div>
      <nav class="menu">
        <button
          v-for="item in menus"
          :key="item.path"
          class="menu-item"
          :class="{ active: isActive(item) }"
          @click="router.push(item.path)"
        >
          <el-icon :size="18"><component :is="item.icon" /></el-icon>
          <span class="menu-label">{{ item.label }}</span>
          <span v-if="showBadge(item.path) && pendingLeave > 0" class="menu-badge">
            {{ pendingLeave }}
          </span>
        </button>
      </nav>

      <div class="sidebar-footer">
        <button class="logout-item" @click="handleLogout">
          <el-icon :size="17"><SwitchButton /></el-icon>
          <span class="menu-label">退出登录</span>
        </button>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <div class="topbar-left">
          <div class="page-icon">
            <el-icon :size="19"><component :is="pageIcon" /></el-icon>
          </div>
          <div class="page-heading">
            <h1>{{ pageTitle }}</h1>
            <p>{{ pageSubtitle }}</p>
          </div>
        </div>
        <div class="topbar-right">
          <span class="today">{{ todayText }}</span>
          <span class="top-divider"></span>
          <div class="avatar">{{ avatarText }}</div>
          <div class="user-meta">
            <strong>{{ userStore.name }}</strong>
            <span>{{ roleText }}</span>
          </div>
          <el-button class="top-logout" circle plain title="退出登录" @click="handleLogout">
            <el-icon><SwitchButton /></el-icon>
          </el-button>
        </div>
      </header>

      <main class="content">
        <router-view />
      </main>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUserStore } from '@/store/user'
import api from '@/api'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()
const pendingLeave = ref(0)

const menuMap = {
  student: [
    { path: '/student', label: '首页', icon: 'HomeFilled', title: '学习首页', subtitle: '课堂概览、签到与请假入口' },
    { path: '/student/attendance', label: '我的考勤', icon: 'AlarmClock', title: '我的考勤', subtitle: '上课时间、迟到旷课判定与个人考勤可视化' },
    { path: '/student/leave', label: '请假申请', icon: 'EditPen', title: '请假申请', subtitle: '选择工作日提交请假，自动跳过节假日' },
    { path: '/student/leave-records', label: '请假记录', icon: 'Document', title: '我的请假记录', subtitle: '查看历史申请与各层级审批结果' }
  ],
  teacher: [
    { path: '/teacher', label: '首页', icon: 'HomeFilled', title: '教学首页', subtitle: '课程安排与课堂演示入口' },
    { path: '/teacher/attendance', label: '考勤看板', icon: 'AlarmClock', title: '考勤看板', subtitle: '自动考勤任务、课程时间与数据可视化' },
    { path: '/teacher/leave-approve', label: '请假审批', icon: 'Stamp', title: '请假审批', subtitle: '处理学生请假申请并填写审批意见' }
  ],
  counselor: [
    { path: '/counselor', label: '考勤统计', icon: 'DataAnalysis', title: '考勤统计', subtitle: '按学生、班级、专业和年级查看出勤情况' },
    { path: '/counselor/attendance', label: '考勤可视化', icon: 'AlarmClock', title: '考勤可视化', subtitle: '自动考勤任务、课程时间与数据可视化' },
    { path: '/counselor/leave-approve', label: '请假审批', icon: 'Stamp', title: '请假审批', subtitle: '审批三天及以上的学生请假申请' }
  ],
  admin: [
    { path: '/admin', label: '审批中心', icon: 'Stamp', title: '领导审批', subtitle: '分院长与院长审批入口' }
  ]
}

const role = computed(() => userStore.role || 'student')
const menus = computed(() => menuMap[role.value] || menuMap.student)
const homePath = computed(() => `/${role.value}`)

const roleText = computed(() => {
  if (role.value === 'student') return '学生'
  if (role.value === 'teacher') return '教师'
  if (role.value === 'counselor') return '辅导员'
  const account = userStore.userInfo?.account || ''
  return account.startsWith('P') ? '院长' : '分院长'
})

const currentMenu = computed(() => {
  return menus.value.find((item) => route.path === item.path) || menus.value[0]
})

const pageTitle = computed(() => route.meta.title || currentMenu.value?.title || '首页')
const pageSubtitle = computed(() => route.meta.subtitle || currentMenu.value?.subtitle || '')
const pageIcon = computed(() => route.meta.icon || currentMenu.value?.icon || 'HomeFilled')
const avatarText = computed(() => (userStore.name || 'U').slice(0, 1))

const todayText = computed(() => {
  const now = new Date()
  const week = ['日', '一', '二', '三', '四', '五', '六'][now.getDay()]
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} 周${week}`
})

onMounted(async () => {
  let url = ''
  if (role.value === 'teacher') url = '/leave/teacher/pending'
  else if (role.value === 'counselor') url = '/leave/counselor/pending'
  else if (role.value === 'admin') {
    const account = userStore.userInfo?.account || ''
    url = account.startsWith('P') ? '/leave/president/pending' : '/leave/dean/pending'
  } else {
    return
  }
  try {
    const res = await api.get(url)
    pendingLeave.value = (res.data || []).length
  } catch (err) {
    // handled by interceptor
  }
})

function showBadge(path) {
  return path === '/teacher/leave-approve' || path === '/counselor/leave-approve' || path === '/admin'
}

function isActive(item) {
  if (item.path === `/${role.value}`) {
    return route.path === item.path || route.path.startsWith(`${item.path}/classroom`)
  }
  return route.path === item.path
}

function handleLogout() {
  userStore.logout()
  router.push('/login')
}
</script>

<style scoped>
.app-layout {
  display: flex;
  min-height: 100vh;
  background: var(--page-bg);
}

.sidebar {
  width: 232px;
  flex-shrink: 0;
  background: #fff;
  border-right: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  padding: 22px 16px 18px;
  position: sticky;
  top: 0;
  height: 100vh;
}

.brand {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 4px 8px 22px;
  cursor: pointer;
}

.brand-mark {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: var(--brand-gradient);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8px 18px rgba(37, 185, 107, 0.28);
}

.brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.3;
}

.brand-text strong {
  font-size: 16px;
  color: var(--ink-900);
  letter-spacing: 0.4px;
}

.brand-text span {
  font-size: 11px;
  color: var(--ink-400);
}

.menu-caption {
  padding: 0 12px 10px;
  font-size: 11px;
  letter-spacing: 1.5px;
  color: #a8b4c0;
}

.menu {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.menu-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  padding: 12px 14px;
  border: none;
  border-radius: 11px;
  background: transparent;
  color: var(--ink-500);
  font-size: 14px;
  font-family: inherit;
  cursor: pointer;
  text-align: left;
  transition: all 0.2s ease;
}

.menu-item:hover {
  background: #f4faf7;
  color: var(--brand-600);
}

.menu-item.active {
  background: var(--brand-50);
  color: var(--brand-600);
  font-weight: 600;
}

.menu-item.active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 3px;
  height: 18px;
  border-radius: 0 3px 3px 0;
  background: var(--brand-500);
}

.menu-badge {
  margin-left: auto;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: #fff0ed;
  color: #f46565;
  font-size: 11px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.sidebar-footer {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.mini-card {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 14px;
  border-radius: 14px;
  background: linear-gradient(140deg, #f1fbf6, #e7f8ef);
  border: 1px solid #dff4e9;
}

.mini-icon {
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  border-radius: 10px;
  background: #fff;
  color: var(--brand-500);
  display: flex;
  align-items: center;
  justify-content: center;
}

.mini-text {
  display: flex;
  flex-direction: column;
  line-height: 1.35;
  min-width: 0;
}

.mini-text strong {
  font-size: 12px;
  color: var(--ink-700);
}

.mini-text span {
  font-size: 10px;
  color: var(--ink-400);
  white-space: nowrap;
}

.logout-item {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 11px 14px;
  border: none;
  border-radius: 11px;
  background: transparent;
  color: var(--ink-400);
  font-size: 14px;
  font-family: inherit;
  cursor: pointer;
  transition: all 0.2s ease;
}

.logout-item:hover {
  background: #fff2f2;
  color: #f46565;
}

.main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.topbar {
  height: 76px;
  flex-shrink: 0;
  padding: 0 26px;
  background: rgba(255, 255, 255, 0.92);
  border-bottom: 1px solid var(--line);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  position: sticky;
  top: 0;
  z-index: 20;
}

.topbar-left {
  display: flex;
  align-items: center;
  gap: 13px;
  min-width: 0;
}

.page-icon {
  width: 42px;
  height: 42px;
  flex-shrink: 0;
  border-radius: 12px;
  background: var(--brand-50);
  color: var(--brand-500);
  display: flex;
  align-items: center;
  justify-content: center;
}

.page-heading {
  min-width: 0;
}

.page-heading h1 {
  margin: 0;
  font-size: 19px;
  font-weight: 600;
  color: var(--ink-900);
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.page-heading p {
  margin: 3px 0 0;
  font-size: 12px;
  color: var(--ink-400);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.topbar-right {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

.today {
  font-size: 12px;
  color: var(--ink-400);
}

.top-divider {
  width: 1px;
  height: 26px;
  background: var(--line);
}

.avatar {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--brand-gradient);
  color: #fff;
  font-size: 15px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 6px 16px rgba(37, 185, 107, 0.26);
}

.user-meta {
  display: flex;
  flex-direction: column;
  line-height: 1.35;
}

.user-meta strong {
  font-size: 13px;
  color: var(--ink-900);
}

.user-meta span {
  font-size: 11px;
  color: var(--ink-400);
}

.top-logout {
  color: var(--ink-400);
  border-color: var(--line);
}

.top-logout:hover {
  color: #f46565;
  border-color: #ffd4d4;
  background: #fff5f5;
}

.content {
  flex: 1;
  padding: 24px 26px 30px;
  min-width: 0;
}

@media (max-width: 900px) {
  .sidebar {
    width: 78px;
    padding: 20px 10px 16px;
    align-items: center;
  }

  .brand {
    padding: 0 0 20px;
  }

  .brand-text,
  .menu-caption,
  .menu-label,
  .mini-card,
  .menu-badge {
    display: none;
  }

  .menu-item,
  .logout-item {
    justify-content: center;
    padding: 12px 0;
  }

  .sidebar-footer {
    width: 100%;
  }

  .content {
    padding: 18px;
  }

  .today,
  .user-meta {
    display: none;
  }
}

@media (max-width: 640px) {
  .sidebar {
    width: 68px;
    padding: 16px 8px 12px;
  }

  .topbar {
    height: 64px;
    padding: 0 14px;
    gap: 10px;
  }

  .page-icon {
    width: 36px;
    height: 36px;
  }

  .page-heading h1 {
    font-size: 16px;
  }

  .page-heading p {
    display: none;
  }

  .top-divider {
    display: none;
  }

  .avatar {
    width: 34px;
    height: 34px;
    font-size: 13px;
  }

  .content {
    padding: 14px 12px 22px;
  }
}
</style>
