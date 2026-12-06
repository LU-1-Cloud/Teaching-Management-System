import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

export const useUserStore = defineStore('user', () => {
  const token = ref(localStorage.getItem('token') || '')
  const userInfo = ref(JSON.parse(localStorage.getItem('userInfo') || '{}'))

  const role = computed(() => userInfo.value.role || '')
  const name = computed(() => userInfo.value.name || '')
  const userId = computed(() => userInfo.value.id || null)
  const classId = computed(() => userInfo.value.class_id || null)

  function setLogin(data) {
    token.value = data.token
    userInfo.value = data.user
    localStorage.setItem('token', data.token)
    localStorage.setItem('userInfo', JSON.stringify(data.user))
  }

  function logout() {
    token.value = ''
    userInfo.value = {}
    localStorage.removeItem('token')
    localStorage.removeItem('userInfo')
  }

  return { token, userInfo, role, name, userId, classId, setLogin, logout }
})
