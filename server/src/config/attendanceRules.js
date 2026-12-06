const LATE_AFTER_MINUTES = Number(process.env.ATTENDANCE_LATE_MINUTES) || 10;
const ABSENT_AFTER_MINUTES = Number(process.env.ATTENDANCE_ABSENT_MINUTES) || 40;

// 周一至周五 08:10 开课准备，18:00 全天结算
const PREPARE_CRON = process.env.ATTENDANCE_PREPARE_CRON || '10 8 * * 1-5';
const SETTLE_CRON = process.env.ATTENDANCE_SETTLE_CRON || '0 18 * * 1-5';

const WEEK_NAMES = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];

function weekName(dayOfWeek) {
  return WEEK_NAMES[dayOfWeek] || `星期${dayOfWeek}`;
}

function minutesBetween(dateStr, timeStr, now = new Date()) {
  const start = new Date(`${dateStr}T${normalizeTime(timeStr)}`);
  return (now - start) / 60000;
}

function normalizeTime(time) {
  // schedules.start_time 形如 08:30:00，兼容 8:30
  const [h, m] = String(time).split(':');
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
}

function addMinutes(time, minutes) {
  const [h, m, s] = normalizeTime(time).split(':').map(Number);
  const total = ((h * 60 + m) * 60 + (s || 0)) + minutes * 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(Math.floor(total / 3600) % 24)}:${pad(Math.floor(total / 60) % 60)}:00`;
}

// 准时或 10 分钟内 = 出勤；超过 10 分钟 = 迟到；超过 40 分钟 = 旷课
function resolveStatus(diffMinutes) {
  if (diffMinutes > ABSENT_AFTER_MINUTES) return 'absent';
  if (diffMinutes > LATE_AFTER_MINUTES) return 'late';
  return 'present';
}

function localDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function dayOfWeekOf(dateStr) {
  return new Date(`${dateStr}T00:00:00`).getDay() || 7;
}

module.exports = {
  LATE_AFTER_MINUTES,
  ABSENT_AFTER_MINUTES,
  PREPARE_CRON,
  SETTLE_CRON,
  resolveStatus,
  minutesBetween,
  normalizeTime,
  addMinutes,
  localDateStr,
  dayOfWeekOf,
  weekName
};
