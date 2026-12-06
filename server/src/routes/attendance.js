const express = require('express');
const router = express.Router();
const db = require('../config/db');
const auth = require('../middleware/auth');
const { getDemoSessionByClass } = require('../demoSession');
const rules = require('../config/attendanceRules');
const scheduler = require('../jobs/scheduler');
const { isWorkday } = require('../routes/holidays');

const { localDateStr } = rules;

router.get('/rules', auth(), (req, res) => {
  res.json({
    code: 200,
    data: {
      late_after_minutes: rules.LATE_AFTER_MINUTES,
      absent_after_minutes: rules.ABSENT_AFTER_MINUTES,
      prepare_cron: rules.PREPARE_CRON,
      settle_cron: rules.SETTLE_CRON,
      week_days: '周一至周五'
    }
  });
});

router.post('/checkin', auth(['student']), (req, res) => {
  try {
    const { id: studentId, class_id } = req.user;
    const now = new Date();
    const date = localDateStr(now);
    const currentTime = now.toTimeString().slice(0, 8);
    const dayOfWeek = now.getDay() || 7;
    const demo = getDemoSessionByClass(class_id);

    let schedule;
    if (demo) {
      schedule = db.prepare('SELECT * FROM schedules WHERE id = ? AND class_id = ?')
        .get(demo.scheduleId, class_id);
    } else {
      // 先查询当前正在上的课
      schedule = db.prepare(`
        SELECT s.*, s.start_time, s.end_time
        FROM schedules s
        WHERE s.class_id = ? AND s.day_of_week = ?
        AND s.start_time <= ? AND s.end_time >= ?
      `).get(class_id, dayOfWeek, currentTime, currentTime);
      
      // 如果当前不在上课时间，查找今天的下一节课
      if (!schedule) {
        schedule = db.prepare(`
          SELECT s.*, s.start_time, s.end_time
          FROM schedules s
          WHERE s.class_id = ? AND s.day_of_week = ?
          AND s.start_time > ?
          ORDER BY s.start_time ASC
          LIMIT 1
        `).get(class_id, dayOfWeek, currentTime);
      }
      
      // 如果今天的课都已经开始了，查找今天最后一节课（允许补报到）
      if (!schedule) {
        schedule = db.prepare(`
          SELECT s.*, s.start_time, s.end_time
          FROM schedules s
          WHERE s.class_id = ? AND s.day_of_week = ?
          ORDER BY s.start_time DESC
          LIMIT 1
        `).get(class_id, dayOfWeek);
      }
    }

    if (!schedule) return res.status(400).json({ code: 400, message: '今天没有课程' });

    let status = 'present';
    if (!demo) {
      const diffMinutes = rules.minutesBetween(date, schedule.start_time, now);
      // 超过 10 分钟记迟到，超过 40 分钟记旷课
      status = rules.resolveStatus(diffMinutes);
    }

    const existing = db.prepare('SELECT id FROM attendance WHERE student_id = ? AND schedule_id = ? AND date = ?')
      .get(studentId, schedule.id, date);

    if (existing) {
      db.prepare(`UPDATE attendance SET status = ?, check_in_time = ?, manual_set = 0, updated_at = datetime('now') WHERE id = ?`)
        .run(status, currentTime, existing.id);
    } else {
      db.prepare('INSERT INTO attendance (student_id, schedule_id, date, status, check_in_time) VALUES (?, ?, ?, ?, ?)')
        .run(studentId, schedule.id, date, status, currentTime);
    }

    const io = req.app.get('io');
    if (io) {
      io.to(`classroom_${schedule.id}`).emit('attendance_updated', {
        studentId,
        status,
        date,
        scheduleId: schedule.id
      });
    }

    res.json({
      code: 200,
      message: '报到成功',
      data: {
        status,
        is_demo: !!demo,
        schedule,
        class_time: `${schedule.start_time.slice(0, 5)} - ${schedule.end_time.slice(0, 5)}`,
        minutes_from_start: Math.round(rules.minutesBetween(date, schedule.start_time, now)),
        late_after_minutes: rules.LATE_AFTER_MINUTES,
        absent_after_minutes: rules.ABSENT_AFTER_MINUTES
      }
    });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.put('/update', auth(['teacher']), (req, res) => {
  try {
    const { student_id, schedule_id, date, status } = req.body;
    db.prepare(`
      INSERT INTO attendance (student_id, schedule_id, date, status, manual_set)
      VALUES (?, ?, ?, ?, 1)
      ON CONFLICT(student_id, schedule_id, date)
      DO UPDATE SET status = excluded.status, manual_set = 1, updated_at = datetime('now')
    `).run(student_id, schedule_id, date, status);

    const io = req.app.get('io');
    if (io) {
      io.to(`classroom_${schedule_id}`).emit('attendance_updated', {
        studentId: student_id,
        status,
        date,
        scheduleId: schedule_id
      });
    }

    res.json({ code: 200, message: '考勤已修改' });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.post('/score', auth(['teacher']), (req, res) => {
  try {
    const { student_id, schedule_id, date, score, comment } = req.body;
    db.prepare('UPDATE attendance SET teacher_score = ?, teacher_comment = ? WHERE student_id = ? AND schedule_id = ? AND date = ?')
      .run(score, comment, student_id, schedule_id, date);
    res.json({ code: 200, message: '评分成功' });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/records', auth(['teacher', 'counselor', 'student']), (req, res) => {
  try {
    const { class_id, student_id, date, week_start, week_end, schedule_id } = req.query;
    let sql = `
      SELECT a.*, st.name as student_name, st.student_no, c.name as class_name,
             co.name as course_name, s.start_time, s.end_time
      FROM attendance a
      JOIN students st ON a.student_id = st.id
      JOIN classes c ON st.class_id = c.id
      JOIN schedules s ON a.schedule_id = s.id
      JOIN courses co ON s.course_id = co.id
      WHERE 1=1
    `;
    const params = [];

    if (req.user.role === 'student') { sql += ' AND a.student_id = ?'; params.push(req.user.id); }
    else if (student_id) { sql += ' AND a.student_id = ?'; params.push(parseInt(student_id)); }
    if (class_id) { sql += ' AND st.class_id = ?'; params.push(parseInt(class_id)); }
    if (date) { sql += ' AND a.date = ?'; params.push(date); }
    if (week_start && week_end) { sql += ' AND a.date BETWEEN ? AND ?'; params.push(week_start, week_end); }
    if (schedule_id) { sql += ' AND a.schedule_id = ?'; params.push(parseInt(schedule_id)); }

    sql += ' ORDER BY a.date DESC, s.start_time';
    const rows = db.prepare(sql).all(...params);
    res.json({ code: 200, data: rows });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

// 当天课表 + 各课次自动考勤进度
router.get('/today', auth(), (req, res) => {
  try {
    const date = req.query.date || localDateStr();
    const dow = rules.dayOfWeekOf(date);
    const where = ['s.day_of_week = ?'];
    const whereParams = [dow];

    if (req.user.role === 'student') {
      where.push('s.class_id = ?');
      whereParams.push(req.user.class_id);
    } else if (req.user.role === 'teacher') {
      where.push('s.teacher_id = ?');
      whereParams.push(req.user.id);
    }

    const rows = db.prepare(`
      SELECT s.id as schedule_id, s.class_id, s.teacher_id, s.start_time, s.end_time, s.classroom,
             s.period_start, s.period_end, s.day_of_week,
             c.name as course_name, cl.name as class_name, t.name as teacher_name,
             (SELECT COUNT(*) FROM students st WHERE st.class_id = s.class_id) as total_students,
             (SELECT COUNT(*) FROM attendance a WHERE a.schedule_id = s.id AND a.date = ? AND a.status = 'present') as present_count,
             (SELECT COUNT(*) FROM attendance a WHERE a.schedule_id = s.id AND a.date = ? AND a.status = 'late') as late_count,
             (SELECT COUNT(*) FROM attendance a WHERE a.schedule_id = s.id AND a.date = ? AND a.status = 'absent') as absent_count,
             (SELECT COUNT(*) FROM attendance a WHERE a.schedule_id = s.id AND a.date = ? AND a.status = 'leave') as leave_count,
             (SELECT COUNT(*) FROM attendance a WHERE a.schedule_id = s.id AND a.date = ? AND a.check_in_time IS NOT NULL) as checked_in_count
      FROM schedules s
      JOIN courses c ON s.course_id = c.id
      JOIN classes cl ON s.class_id = cl.id
      JOIN teachers t ON s.teacher_id = t.id
      WHERE ${where.join(' AND ')}
      ORDER BY s.start_time, cl.name
    `).all(date, date, date, date, date, ...whereParams);

    const currentTime = new Date().toTimeString().slice(0, 8);
    const myStatuses = req.user.role === 'student'
      ? db.prepare(`
          SELECT schedule_id, status, check_in_time FROM attendance WHERE student_id = ? AND date = ?
        `).all(req.user.id, date)
      : [];

    const data = rows.map((row) => ({
      ...row,
      week_name: rules.weekName(row.day_of_week),
      period_text: `第${row.period_start}-${row.period_end}节`,
      class_time: `${row.start_time.slice(0, 5)} - ${row.end_time.slice(0, 5)}`,
      state: row.start_time > currentTime ? 'upcoming' : (row.end_time >= currentTime ? 'in_class' : 'finished'),
      late_check_at: rules.addMinutes(row.start_time, rules.LATE_AFTER_MINUTES + 1),
      absent_check_at: rules.addMinutes(row.start_time, rules.ABSENT_AFTER_MINUTES + 1),
      my_status: myStatuses.find((item) => item.schedule_id === row.schedule_id)?.status || null
    }));

    res.json({
      code: 200,
      data: {
        date,
        is_workday: isWorkday(date),
        late_after_minutes: rules.LATE_AFTER_MINUTES,
        absent_after_minutes: rules.ABSENT_AFTER_MINUTES,
        classes: data
      }
    });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

// node-schedule 任务列表与最近执行日志
router.get('/scheduler', auth(['teacher', 'counselor', 'admin']), (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 20;
    res.json({
      code: 200,
      data: {
        server_time: new Date().toISOString(),
        jobs: scheduler.listJobs(),
        runs: scheduler.recentRuns(limit),
        rules: {
          late_after_minutes: rules.LATE_AFTER_MINUTES,
          absent_after_minutes: rules.ABSENT_AFTER_MINUTES,
          prepare_cron: rules.PREPARE_CRON,
          settle_cron: rules.SETTLE_CRON
        }
      }
    });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/runs', auth(['teacher', 'counselor', 'admin']), (req, res) => {
  try {
    const date = req.query.date;
    const limit = parseInt(req.query.limit) || 50;
    const rows = date
      ? db.prepare('SELECT * FROM attendance_runs WHERE date = ? ORDER BY id DESC LIMIT ?').all(date, limit)
      : scheduler.recentRuns(limit);
    res.json({ code: 200, data: rows });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

// 手动触发：prepare / settle / evaluate
router.post('/scheduler/run', auth(['teacher', 'counselor', 'admin']), (req, res) => {
  try {
    const { phase = 'settle', date, schedule_id } = req.body;
    const result = scheduler.runNow(phase, { date, schedule_id });
    if (result?.error) return res.status(400).json({ code: 400, message: result.error });
    res.json({ code: 200, message: '任务已执行', data: result });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

module.exports = router;
