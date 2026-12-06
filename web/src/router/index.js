import { createRouter, createWebHistory } from 'vue-router'
import { useUserStore } from '@/store/user'
import AppLayout from '@/components/AppLayout.vue'

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/Login.vue')
  },
  {
    path: '/',
    component: AppLayout,
    children: [
      { path: '', redirect: '/login' },
      {
        path: '/teacher',
        name: 'TeacherHome',
        component: () => import('@/views/teacher/Home.vue'),
        meta: { role: 'teacher', title: '教学首页', subtitle: '课程安排与课堂演示入口', icon: 'HomeFilled' }
      },
      {
        path: '/teacher/classroom/:scheduleId',
        name: 'TeacherClassroom',
        component: () => import('@/views/teacher/Classroom.vue'),
        meta: { role: 'teacher', title: '课堂互动', subtitle: '座位考勤、举手提问与课堂消息', icon: 'Monitor' }
      },
      {
        path: '/teacher/attendance',
        name: 'TeacherAttendance',
        component: () => import('@/views/attendance/AttendanceDashboard.vue'),
        meta: { role: 'teacher', title: '考勤看板', subtitle: '自动考勤任务、课程时间与数据可视化', icon: 'AlarmClock' }
      },
      {
        path: '/teacher/leave-approve',
        name: 'TeacherLeaveApprove',
        component: () => import('@/views/teacher/LeaveApprove.vue'),
        meta: { role: 'teacher', title: '请假审批', subtitle: '处理学生请假申请并填写审批意见', icon: 'Stamp' }
      },
      {
        path: '/student',
        name: 'StudentHome',
        component: () => import('@/views/student/Home.vue'),
        meta: { role: 'student', title: '学习首页', subtitle: '课堂概览、签到与请假入口', icon: 'HomeFilled' }
      },
      {
        path: '/student/classroom/:scheduleId',
        name: 'StudentClassroom',
        component: () => import('@/views/student/Classroom.vue'),
        meta: { role: 'student', title: '课堂互动', subtitle: '报到、举手提问与课堂消息', icon: 'Monitor' }
      },
      {
        path: '/student/attendance',
        name: 'StudentAttendance',
        component: () => import('@/views/student/AttendanceBoard.vue'),
        meta: { role: 'student', title: '我的考勤', subtitle: '上课时间、迟到旷课判定与个人考勤可视化', icon: 'AlarmClock' }
      },
      {
        path: '/student/leave',
        name: 'StudentLeave',
        component: () => import('@/views/student/Leave.vue'),
        meta: { role: 'student', title: '请假申请', subtitle: '选择工作日提交请假，自动跳过节假日', icon: 'EditPen' }
      },
      {
        path: '/student/leave-records',
        name: 'StudentLeaveRecords',
        component: () => import('@/views/student/LeaveRecords.vue'),
        meta: { role: 'student', title: '我的请假记录', subtitle: '查看历史申请与各层级审批结果', icon: 'Document' }
      },
      {
        path: '/counselor',
        name: 'CounselorHome',
        component: () => import('@/views/counselor/Home.vue'),
        meta: { role: 'counselor', title: '考勤统计', subtitle: '按学生、班级、专业和年级查看出勤情况', icon: 'DataAnalysis' }
      },
      {
        path: '/counselor/attendance',
        name: 'CounselorAttendance',
        component: () => import('@/views/attendance/AttendanceDashboard.vue'),
        meta: { role: 'counselor', title: '考勤可视化', subtitle: '自动考勤任务、课程时间与数据可视化', icon: 'AlarmClock' }
      },
      {
        path: '/counselor/leave-approve',
        name: 'CounselorLeaveApprove',
        component: () => import('@/views/counselor/LeaveApprove.vue'),
        meta: { role: 'counselor', title: '请假审批', subtitle: '审批三天及以上的学生请假申请', icon: 'Stamp' }
      },
      {
        path: '/admin',
        name: 'AdminHome',
        component: () => import('@/views/admin/LeaveApprove.vue'),
        meta: { role: 'admin', title: '领导审批', subtitle: '分院长与院长审批入口', icon: 'Stamp' }
      }
    ]
  }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

router.beforeEach((to, from, next) => {
  const userStore = useUserStore()
  if (to.path !== '/login' && !userStore.token) {
    next('/login')
  } else if (to.meta.role && userStore.role !== to.meta.role) {
    next(`/${userStore.role}`)
  } else {
    next()
  }
})

export default router
