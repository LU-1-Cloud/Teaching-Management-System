const sessions = new Map()

function startDemoSession({ classId, scheduleId, teacherId }) {
  sessions.set(classId, { scheduleId, teacherId, startedAt: new Date().toISOString() })
}

function stopDemoSession(classId, scheduleId) {
  const current = sessions.get(classId)
  if (!current) return
  if (scheduleId && current.scheduleId !== scheduleId) return
  sessions.delete(classId)
}

function getDemoSessionByClass(classId) {
  return sessions.get(classId) || null
}

function getDemoSessionBySchedule(scheduleId) {
  for (const [classId, session] of sessions.entries()) {
    if (session.scheduleId === scheduleId) return { classId, ...session }
  }
  return null
}

module.exports = {
  startDemoSession,
  stopDemoSession,
  getDemoSessionByClass,
  getDemoSessionBySchedule
}
