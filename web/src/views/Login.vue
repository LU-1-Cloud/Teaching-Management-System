<template>
  <div class="login-page">
    <div class="login-shell">
      <section class="login-brand">
        <div class="brand-top">
          <div class="brand-mark">
            <el-icon :size="22"><Reading /></el-icon>
          </div>
          <span>教育管理系统</span>
        </div>

        <div class="brand-copy">
          <h1>欢迎回来</h1>
          <p>这里是课堂教学管理系统<br />一款让更多人受益的教育管理平台</p>
        </div>

        <div class="brand-art">
          <div class="art-card">
            <div class="art-head">
              <span class="art-dot"></span>
              今日课堂已开启
            </div>
            <div class="art-progress"><i></i></div>
            <div class="art-meta">
              <span>课堂出勤率</span>
              <strong>92%</strong>
            </div>
          </div>
          <div class="art-chip chip-one">实时互动</div>
          <div class="art-chip chip-two">智能考勤</div>
          <div class="orb orb-one"></div>
          <div class="orb orb-two"></div>
          <div class="orb orb-three"></div>
        </div>

        <!-- <div class="brand-footer">© 2026 教育管理系统 · 课堂教学管理平台</div> -->
      </section>

      <section class="login-panel">
        <div class="login-form">
          <h2>登录</h2>
          <p class="login-sub">请选择身份并输入账号信息</p>

          <div class="role-switch">
            <button
              v-for="item in roles"
              :key="item.value"
              type="button"
              :class="{ active: form.role === item.value }"
              @click="form.role = item.value"
            >
              <el-icon :size="16"><component :is="item.icon" /></el-icon>
              {{ item.label }}
            </button>
          </div>

          <el-form ref="formRef" :model="form" :rules="rules" @submit.prevent="handleLogin">
            <el-form-item prop="account">
              <el-input
                v-model="form.account"
                size="large"
                placeholder="请输入账号"
                :prefix-icon="User"
                clearable
              />
            </el-form-item>
            <el-form-item prop="password">
              <el-input
                v-model="form.password"
                size="large"
                type="password"
                show-password
                placeholder="请输入密码"
                :prefix-icon="Lock"
                @keyup.enter="handleLogin"
              />
            </el-form-item>
            <el-button class="login-btn" size="large" round :loading="loading" @click="handleLogin">
              现在登录
            </el-button>
          </el-form>

          <div class="demo-box">
            <div class="demo-title">
              <span>演示账号一键填入</span>
              <em>密码均为 123456</em>
            </div>
            <div class="demo-list">
              <button
                v-for="item in demoAccounts"
                :key="item.account"
                type="button"
                @click="fillDemo(item)"
              >
                <strong>{{ item.label }}</strong>
                <span>{{ item.account }}</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUserStore } from '@/store/user'
import { ElMessage } from 'element-plus'
import { User, Lock, Reading } from '@element-plus/icons-vue'
import api from '@/api'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()
const formRef = ref(null)
const loading = ref(false)

const roles = [
  { value: 'student', label: '学生', icon: 'User' },
  { value: 'teacher', label: '教师', icon: 'Reading' },
  { value: 'counselor', label: '辅导员', icon: 'Avatar' },
  { value: 'admin', label: '领导', icon: 'OfficeBuilding' }
]

const demoAccounts = [
  { label: '学生', account: '2018001', role: 'student' },
  { label: '教师', account: 'T001', role: 'teacher' },
  { label: '辅导员', account: 'C001', role: 'counselor' },
  { label: '分院长', account: 'D001', role: 'admin' },
  { label: '院长', account: 'P001', role: 'admin' }
]

const form = reactive({
  role: 'student',
  account: '',
  password: ''
})

const rules = {
  account: [{ required: true, message: '请输入账号', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }]
}

function fillDemo(item) {
  form.role = item.role
  form.account = item.account
  form.password = '123456'
  formRef.value?.clearValidate()
}

// 多端口同屏演示时，dev-roles.mjs 会以 /login?as=<账号> 打开每个端口，这里直接填好对应角色
const preset = demoAccounts.find((item) => item.account === route.query.as)
if (preset) fillDemo(preset)

async function handleLogin() {
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return

  loading.value = true
  try {
    const res = await api.post('/auth/login', form)
    userStore.setLogin(res.data)
    ElMessage.success('登录成功')
    router.push(`/${res.data.user.role}`)
  } catch (err) {
    // handled by interceptor
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.login-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32px 20px;
  background:
    radial-gradient(circle at 12% 18%, rgba(62, 208, 127, 0.16), transparent 34%),
    radial-gradient(circle at 88% 82%, rgba(108, 198, 255, 0.2), transparent 38%),
    linear-gradient(160deg, #eef7f2 0%, #eaf3fa 52%, #e6f0f7 100%);
}

.login-shell {
  width: min(980px, 100%);
  min-height: 588px;
  display: grid;
  grid-template-columns: 43% 57%;
  background: #fff;
  border-radius: 20px;
  overflow: hidden;
  box-shadow: 0 30px 80px rgba(31, 64, 55, 0.16);
}

.login-brand {
  position: relative;
  padding: 40px 42px 30px;
  background: linear-gradient(150deg, #48d68a 0%, #25b96b 48%, #1a9d5b 100%);
  color: #fff;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.brand-top {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 11px;
  font-size: 17px;
  font-weight: 600;
  letter-spacing: 0.5px;
}

.brand-mark {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.18);
  border: 1px solid rgba(255, 255, 255, 0.3);
  display: flex;
  align-items: center;
  justify-content: center;
}

.brand-copy {
  position: relative;
  z-index: 2;
  margin-top: 66px;
}

.brand-copy h1 {
  margin: 0 0 16px;
  font-size: 34px;
  font-weight: 600;
  letter-spacing: 1px;
}

.brand-copy p {
  margin: 0;
  font-size: 13px;
  line-height: 1.9;
  color: rgba(255, 255, 255, 0.82);
}

.brand-art {
  position: relative;
  z-index: 2;
  flex: 1;
  margin-top: 32px;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.art-card {
  position: relative;
  z-index: 3;
  width: 100%;
  max-width: 268px;
  padding: 18px 20px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.26);
  backdrop-filter: blur(8px);
  box-shadow: 0 18px 40px rgba(11, 80, 45, 0.18);
}

.art-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.92);
}

.art-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 0 4px rgba(255, 255, 255, 0.22);
}

.art-progress {
  margin: 16px 0 12px;
  height: 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.22);
  overflow: hidden;
}

.art-progress i {
  display: block;
  width: 92%;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #ffffff, #d9ffe9);
}

.art-meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.8);
}

.art-meta strong {
  font-size: 20px;
  color: #fff;
}

.art-chip {
  position: absolute;
  z-index: 3;
  padding: 7px 14px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.18);
  border: 1px solid rgba(255, 255, 255, 0.28);
  font-size: 11px;
  color: rgba(255, 255, 255, 0.95);
  backdrop-filter: blur(6px);
}

.chip-one {
  top: 6%;
  right: 2%;
}

.chip-two {
  bottom: 10%;
  right: 10%;
}

.orb {
  position: absolute;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.08);
}

.orb-one {
  width: 190px;
  height: 190px;
  right: -60px;
  top: -40px;
}

.orb-two {
  width: 120px;
  height: 120px;
  left: -46px;
  bottom: 90px;
  background: rgba(255, 255, 255, 0.07);
}

.orb-three {
  width: 62px;
  height: 62px;
  right: 44px;
  bottom: 44px;
  background: rgba(255, 255, 255, 0.1);
}

.brand-footer {
  position: relative;
  z-index: 2;
  font-size: 10px;
  color: rgba(255, 255, 255, 0.55);
  letter-spacing: 0.4px;
}

.login-panel {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 46px 58px;
  background: #fff;
}

.login-form {
  width: 100%;
  max-width: 372px;
}

.login-form h2 {
  margin: 0;
  text-align: center;
  font-size: 27px;
  font-weight: 600;
  color: #1f9e5c;
  letter-spacing: 2px;
}

.login-sub {
  margin: 9px 0 26px;
  text-align: center;
  font-size: 12px;
  color: var(--ink-400);
}

.role-switch {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px;
  padding: 4px;
  margin-bottom: 22px;
  border-radius: 12px;
  background: #f4f8fb;
}

.role-switch button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 9px 4px;
  border: none;
  border-radius: 9px;
  background: transparent;
  color: var(--ink-500);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  transition: all 0.2s ease;
}

.role-switch button.active {
  background: #fff;
  color: var(--brand-600);
  font-weight: 600;
  box-shadow: 0 4px 12px rgba(31, 45, 61, 0.09);
}

.login-form :deep(.el-form-item) {
  margin-bottom: 18px;
}

.login-form :deep(.el-input__wrapper) {
  padding: 4px 16px;
  border-radius: 999px;
  background: #f4f8fb;
  box-shadow: none;
  border: 1px solid transparent;
  transition: all 0.2s ease;
}

.login-form :deep(.el-input__wrapper:hover) {
  border-color: #d7e5ee;
}

.login-form :deep(.el-input__wrapper.is-focus) {
  background: #fff;
  border-color: var(--brand-500);
  box-shadow: 0 0 0 3px rgba(37, 185, 107, 0.12);
}

.login-form :deep(.el-input__inner) {
  height: 38px;
  font-size: 14px;
}

.login-btn {
  width: 100%;
  height: 48px;
  margin-top: 4px;
  border: none;
  font-size: 15px;
  letter-spacing: 2px;
  color: #fff;
  background: linear-gradient(135deg, #3ed07f, #22b26a);
  box-shadow: 0 12px 26px rgba(37, 185, 107, 0.3);
}

.login-btn:hover,
.login-btn:focus {
  color: #fff;
  background: linear-gradient(135deg, #38c877, #1ea55e);
}

.demo-box {
  margin-top: 26px;
  padding-top: 20px;
  border-top: 1px dashed var(--line);
}

.demo-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
  font-size: 12px;
  color: var(--ink-500);
}

.demo-title em {
  font-style: normal;
  color: var(--ink-400);
  font-size: 11px;
}

.demo-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.demo-list button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 11px;
  border: 1px solid #e5eef5;
  border-radius: 999px;
  background: #fafcfe;
  font-family: inherit;
  font-size: 11px;
  color: var(--ink-500);
  cursor: pointer;
  transition: all 0.2s ease;
}

.demo-list button:hover {
  border-color: var(--brand-200);
  background: var(--brand-50);
  color: var(--brand-600);
}

.demo-list strong {
  font-weight: 600;
}

.demo-list span {
  color: var(--ink-400);
}

@media (max-width: 860px) {
  .login-shell {
    grid-template-columns: 1fr;
    min-height: auto;
  }

  .login-brand {
    display: none;
  }

  .login-panel {
    padding: 44px 28px;
  }
}
</style>
