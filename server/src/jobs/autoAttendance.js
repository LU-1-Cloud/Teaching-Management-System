const db = require('../config/db');
const { isWorkday } = require('../routes/holidays');
const {
  LATE_AFTER_MINUTES,
  ABSENT_AFTER_MINUTES,
  resolveStatus,
  minutesBetween,
  normalizeTime,
  localDateStr,
  dayOfWeekOf,
  weekName
} = require('../config/attendanceRules');

let io = null;

function setIO(instance) {
  io = instance;
}

function localDateTimeStr(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function getSchedulesForDate(dateStr) {
  return db.prepare(`
    SELECT s.id as schedule_id, s.*, c.name as course_name,
           cl.name as class_name, cl.id as class_id_ref, t.name as teacher_name
    FROM schedules s
    JOIN courses c ON s.course_id = c.id
    JOIN classes cl ON s.class_id = cl.id
    JOIN teachers t ON s.teacher_id = t.id
    WHERE s.day_of_week = ?
    ORDER BY s.start_time, cl.name
  `).all(dayOfWeekOf(dateStr));
}

// 已审批请假的学生当天记为 leave，不参与迟到/旷课判定
function getLeaveStudentIds(dateStr) {
  const rows = db.prepare(`
    SELECT student_id, leave_dates
    FROM leave_requests
    WHERE status IN ('teacher_approved', 'counselor_approved', 'dean_approved', 'approved')
      AND (leave_dates LIKE ? OR (leave_dates IS NULL AND ? BETWEEN start_date AND COALESCE(end_date, start_date)))
  `).all(`%${dateStr}%`, dateStr);

  const ids = new Set();
  for (const row of rows) {
    let dates = [];
    try {
      dates = row.leave_dates ? JSON.parse(row.leave_dates) : [];
    } catch (err) {
      dates = [];
    }
    if (!dates.length || dates.includes(dateStr)) ids.add(row.student_id);
  }
  return ids;
}

function recordRun({ date, phase, scheduleId = null, status, counts = {}, message = '' }) {
  db.prepare(`
    INSERT INTO attendance_runs (date, phase, schedule_id, status, total, present, late, absent, leave, message, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    date, phase, scheduleId, status,
    counts.total || 0, counts.present || 0, counts.late || 0,
    counts.absent || 0, counts.leave || 0, message, localDateTimeStr()
  );
}

// 按课程时间重算单个课次的考勤：已签到按签到时间判，未签到按当前时刻推
function evaluateSchedule(schedule, dateStr, now = new Date(), phase = 'evaluate') {
  const students = db.prepare('SELECT id FROM students WHERE class_id = ?').all(schedule.class_id);
  const onLeave = getLeaveStudentIds(dateStr);
  const diffFromStart = minutesBetween(dateStr, schedule.start_time, now);

  const counts = { total: students.length, present: 0, late: 0, absent: 0, leave: 0, changed: 0 };
  const changed = [];

  const upsert = db.prepare(`
    INSERT INTO attendance (student_id, schedule_id, date, status)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(student_id, schedule_id, date)
    DO UPDATE SET status = excluded.status, updated_at = datetime('now')
  `);

  const transaction = db.transaction(() => {
    for (const student of students) {
      const existing = db.prepare(
        'SELECT id, status, check_in_time, manual_set FROM attendance WHERE student_id = ? AND schedule_id = ? AND date = ?'
      ).get(student.id, schedule.id, dateStr);

      if (existing && existing.manual_set) {
        counts[existing.status] = (counts[existing.status] || 0) + 1;
        continue;
      }
      if (existing && existing.status === 'leave') {
        counts.leave++;
        continue;
      }

      let status;
      if (onLeave.has(student.id)) {
        status = 'leave';
      } else if (existing && existing.check_in_time) {
        status = resolveStatus(minutesBetween(dateStr, existing.check_in_time, now));
      } else if (diffFromStart <= LATE_AFTER_MINUTES) {
        continue; // 仍在宽限时间内，不提前写记录
      } else if (diffFromStart <= ABSENT_AFTER_MINUTES) {
        status = 'late';
      } else {
        status = 'absent';
      }

      upsert.run(student.id, schedule.id, dateStr, status);
      counts[status]++;
      if (!existing || existing.status !== status) {
        counts.changed++;
        changed.push({ studentId: student.id, status, checkInTime: existing?.check_in_time || null });
      }
    }
  });
  transaction();

  if (changed.length) {
    for (const item of changed) {
      io?.to(`classroom_${schedule.id}`).emit('attendance_updated', {
        studentId: item.studentId,
        status: item.status,
        date: dateStr,
        scheduleId: schedule.id,
        auto: true
      });
    }
    io?.to(`classroom_${schedule.id}`).emit('attendance_auto_evaluated', {
      scheduleId: schedule.id,
      date: dateStr,
      phase,
      counts
    });
  }

  recordRun({
    date: dateStr,
    phase,
    scheduleId: schedule.id,
    status: 'success',
    counts,
    message: `${schedule.course_name}·${schedule.class_name} ${normalizeTime(schedule.start_time).slice(0, 5)} 自动判定 ${counts.changed} 条`
  });

  return counts;
}

// 08:10：读取当天课表，按课程时间安排每节课的自动判定任务
function prepareDay(now = new Date(), dateStr = localDateStr(now)) {
  if (!isWorkday(dateStr)) {
    recordRun({ date: dateStr, phase: 'prepare', status: 'skipped', message: '非工作日，跳过自动考勤' });
    return { date: dateStr, skipped: true, classes: [] };
  }

  const schedules = getSchedulesForDate(dateStr);
  const classes = schedules.map((item) => ({
    schedule_id: item.id,
    course_name: item.course_name,
    class_name: item.class_name,
    teacher_name: item.teacher_name,
    classroom: item.classroom,
    day_of_week: item.day_of_week,
    week_name: weekName(item.day_of_week),
    period: `${item.period_start}-${item.period_end}`,
    start_time: normalizeTime(item.start_time),
    end_time: normalizeTime(item.end_time)
  }));

  recordRun({
    date: dateStr,
    phase: 'prepare',
    status: 'success',
    counts: { total: schedules.length },
    message: `已按课表准备 ${classes.length} 节课的自动考勤`
  });

  return { date: dateStr, skipped: false, classes };
}

// 18:00：结算当天所有课次，未签到者按课程时间落库为迟到/旷课
function settleDay(now = new Date(), dateStr = localDateStr(now)) {
  if (!isWorkday(dateStr)) {
    recordRun({ date: dateStr, phase: 'settle', status: 'skipped', message: '非工作日，无需结算' });
    return { date: dateStr, skipped: true, classes: [], totals: {} };
  }

  const schedules = getSchedulesForDate(dateStr);
  const totals = { total: 0, present: 0, late: 0, absent: 0, leave: 0, changed: 0 };
  const classes = [];

  for (const schedule of schedules) {
    const counts = evaluateSchedule(schedule, dateStr, now, 'settle');
    for (const key of Object.keys(totals)) totals[key] += counts[key] || 0;
    classes.push({
      schedule_id: schedule.id,
      course_name: schedule.course_name,
      class_name: schedule.class_name,
      start_time: normalizeTime(schedule.start_time),
      end_time: normalizeTime(schedule.end_time),
      counts
    });
  }

  recordRun({
    date: dateStr,
    phase: 'settle',
    status: 'success',
    counts: totals,
    message: `全天结算完成：${schedules.length} 节课，新增/变更 ${totals.changed} 条考勤`
  });

  io?.emit('attendance_settled', { date: dateStr, totals, classes });
  return { date: dateStr, skipped: false, classes, totals };
}

module.exports = {
  setIO,
  prepareDay,
  settleDay,
  evaluateSchedule,
  getSchedulesForDate,
  getLeaveStudentIds,
  recordRun
};
