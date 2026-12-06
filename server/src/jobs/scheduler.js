const schedule = require('node-schedule');
const db = require('../config/db');
const { isWorkday } = require('../routes/holidays');
const rules = require('../config/attendanceRules');
const auto = require('./autoAttendance');

const { PREPARE_CRON, SETTLE_CRON, LATE_AFTER_MINUTES, ABSENT_AFTER_MINUTES, localDateStr, normalizeTime } = rules;

const JOB = {
  prepare: 'auto-attendance-prepare',
  settle: 'auto-attendance-settle'
};

const jobsMeta = new Map();
let io = null;

function register(name, rule, handler, meta) {
  const existing = schedule.scheduledJobs[name];
  if (existing) existing.cancel();
  const job = schedule.scheduleJob(name, rule, handler);
  jobsMeta.set(name, meta);
  return job;
}

function runGuarded(phase, handler, meta = {}) {
  const now = new Date();
  const date = meta.date || localDateStr(now);
  try {
    const result = handler(now);
    return result;
  } catch (err) {
    auto.recordRun({
      date,
      phase,
      scheduleId: meta.scheduleId || null,
      status: 'error',
      message: `${meta.label} 执行失败：${err.message}`
    });
    console.error(`[auto-attendance] ${meta.label || phase} 执行失败`, err);
    return { error: err.message };
  } finally {
    io?.emit('attendance_job_finished', { phase, date, at: now.toISOString() });
  }
}

// 按数据库课程时间安排逐节判定任务：开始后 11 分钟判迟到，41 分钟判旷课
function scheduleCourseJobs(dateStr = localDateStr()) {
  const previous = [...jobsMeta.keys()].filter((name) => name.startsWith('course-'));
  previous.forEach((name) => {
    schedule.cancelJob(name);
    jobsMeta.delete(name);
  });

  if (!isWorkday(dateStr)) return [];

  const created = [];
  const now = new Date();
  for (const item of auto.getSchedulesForDate(dateStr)) {
    const start = new Date(`${dateStr}T${normalizeTime(item.start_time)}`);
    const points = [
      { offset: LATE_AFTER_MINUTES + 1, phase: 'late-check', label: '迟到判定' },
      { offset: ABSENT_AFTER_MINUTES + 1, phase: 'absent-check', label: '旷课判定' }
    ];
    for (const point of points) {
      const fireAt = new Date(start.getTime() + point.offset * 60000);
      if (fireAt <= now) continue;
      const name = `course-${item.id}-${point.phase}-${dateStr}`;
      const meta = {
        label: `${item.class_name}·${item.course_name} ${normalizeTime(item.start_time).slice(0, 5)} ${point.label}`,
        type: 'course',
        date: dateStr,
        scheduleId: item.id
      };
      register(name, fireAt, () => {
        runGuarded(point.phase, () => auto.evaluateSchedule(item, dateStr, new Date(), point.phase), { ...meta, silent: true });
      }, meta);
      created.push(name);
    }
  }
  return created;
}

function prepareToday() {
  const result = runGuarded('prepare', (now) => auto.prepareDay(now), { label: '08:10 考勤准备' });
  if (!result?.skipped) scheduleCourseJobs(result?.date);
  return result;
}

function settleToday() {
  return runGuarded('settle', (now) => auto.settleDay(now), { label: '18:00 全天结算' });
}

function initScheduler(instance) {
  io = instance;
  auto.setIO(instance);

  register(JOB.prepare, PREPARE_CRON, prepareToday, {
    label: `周一至周五 08:10 按课表准备自动考勤`,
    type: 'cron',
    cron: PREPARE_CRON
  });
  register(JOB.settle, SETTLE_CRON, settleToday, {
    label: `周一至周五 18:00 全天考勤结算`,
    type: 'cron',
    cron: SETTLE_CRON
  });

  const today = localDateStr();
  if (isWorkday(today)) {
    const now = new Date();
    if (now.getHours() * 60 + now.getMinutes() >= 8 * 60 + 10) prepareToday();
    if (now.getHours() >= 18) settleToday();
    else scheduleCourseJobs(today);
  }

  console.log(`[auto-attendance] 定时任务已注册：${PREPARE_CRON} / ${SETTLE_CRON}，迟到>${LATE_AFTER_MINUTES}分钟，旷课>${ABSENT_AFTER_MINUTES}分钟`);
  return { prepare: JOB.prepare, settle: JOB.settle };
}

function jobInfo(name) {
  const job = schedule.scheduledJobs[name];
  const meta = jobsMeta.get(name) || {};
  const next = job?.nextInvocation?.();
  const nextDate = next ? (typeof next.toDate === 'function' ? next.toDate() : new Date(String(next))) : null;
  return {
    name,
    label: meta.label || name,
    type: meta.type || 'cron',
    rule: meta.cron || (job?.rule ? String(job.rule) : null),
    schedule_id: meta.scheduleId || null,
    next_run: nextDate ? nextDate.toISOString() : null,
    active: !!job
  };
}

function listJobs() {
  return Object.keys(schedule.scheduledJobs)
    .map(jobInfo)
    .sort((a, b) => (a.next_run || '9').localeCompare(b.next_run || '9'));
}

function recentRuns(limit = 30) {
  return db.prepare('SELECT * FROM attendance_runs ORDER BY id DESC LIMIT ?').all(limit);
}

// 供页面/演示手动触发：prepare、settle 或单节课 evaluate
function runNow(phase, { date, schedule_id } = {}) {
  const dateStr = date || localDateStr();
  if (phase === 'prepare') return prepareToday();
  if (phase === 'settle') {
    const result = auto.settleDay(new Date(), dateStr);
    io?.emit('attendance_job_finished', { phase: 'settle', date: dateStr, at: new Date().toISOString() });
    return result;
  }
  if (phase === 'evaluate') {
    if (!schedule_id) return { error: '缺少 schedule_id' };
    const item = db.prepare('SELECT * FROM schedules WHERE id = ?').get(schedule_id);
    if (!item) return { error: '课次不存在' };
    return auto.evaluateSchedule(item, dateStr, new Date(), 'manual-evaluate');
  }
  return { error: '未知任务类型' };
}

module.exports = {
  JOB,
  initScheduler,
  prepareToday,
  settleToday,
  scheduleCourseJobs,
  listJobs,
  recentRuns,
  runNow
};
