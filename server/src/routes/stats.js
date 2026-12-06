const express = require('express');
const router = express.Router();
const db = require('../config/db');
const auth = require('../middleware/auth');
const { localDateStr, normalizeTime } = require('../config/attendanceRules');

const STATUS_COLS = `
  SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) as present,
  SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END) as late,
  SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) as absent,
  SUM(CASE WHEN a.status = 'leave' THEN 1 ELSE 0 END) as leave,
  COUNT(*) as total
`;

function withRate(row) {
  const total = row.total || 0;
  return {
    ...row,
    check_rate: total ? Math.round(((row.present + row.late) / total) * 1000) / 10 : 0,
    punctual_rate: total ? Math.round((row.present / total) * 1000) / 10 : 0,
    absent_rate: total ? Math.round((row.absent / total) * 1000) / 10 : 0
  };
}

// 考勤可视化看板：趋势、状态占比、班级/课程/专业对比
router.get('/dashboard', auth(['teacher', 'counselor', 'admin']), (req, res) => {
  try {
    const end_date = req.query.end_date || localDateStr();
    const start = new Date(`${end_date}T00:00:00`);
    start.setDate(start.getDate() - 13);
    const start_date = req.query.start_date || localDateStr(start);

    const teacherScope = req.user.role === 'teacher' ? ' AND s.teacher_id = ?' : '';
    const classScope = req.query.class_id ? ' AND cl.id = ?' : '';

    const scopeParams = [];
    if (req.user.role === 'teacher') scopeParams.push(req.user.id);
    if (req.query.class_id) scopeParams.push(parseInt(req.query.class_id));

    const baseFrom = `
      FROM attendance a
      JOIN students st ON a.student_id = st.id
      JOIN schedules s ON a.schedule_id = s.id
      JOIN courses co ON s.course_id = co.id
      JOIN classes cl ON st.class_id = cl.id
      WHERE a.date BETWEEN ? AND ?${teacherScope}${classScope}
    `;

    const summaryRow = db.prepare(`
      SELECT ${STATUS_COLS},
             COUNT(DISTINCT a.student_id) as student_count,
             COUNT(DISTINCT a.schedule_id) as session_count
      ${baseFrom}
    `).get(start_date, end_date, ...scopeParams);

    const trend = db.prepare(`
      SELECT a.date as date, ${STATUS_COLS}
      ${baseFrom}
      GROUP BY a.date ORDER BY a.date
    `).all(start_date, end_date, ...scopeParams).map(withRate);

    const byClass = db.prepare(`
      SELECT cl.id as class_id, cl.name as class_name, ${STATUS_COLS}
      ${baseFrom}
      GROUP BY cl.id ORDER BY absent DESC, total DESC
    `).all(start_date, end_date, ...scopeParams).map(withRate);

    const byCourse = db.prepare(`
      SELECT co.id as course_id, co.name as course_name, ${STATUS_COLS}
      ${baseFrom}
      GROUP BY co.id ORDER BY total DESC
    `).all(start_date, end_date, ...scopeParams).map(withRate);

    const byMajor = db.prepare(`
      SELECT m.id as major_id, m.name as major_name, ${STATUS_COLS}
      FROM attendance a
      JOIN students st ON a.student_id = st.id
      JOIN schedules s ON a.schedule_id = s.id
      JOIN classes cl ON st.class_id = cl.id
      JOIN grades g ON cl.grade_id = g.id
      JOIN majors m ON g.major_id = m.id
      WHERE a.date BETWEEN ? AND ?${teacherScope}${classScope}
      GROUP BY m.id ORDER BY total DESC
    `).all(start_date, end_date, ...scopeParams).map(withRate);

    // 按上课时间段统计迟到/旷课，直接展示课程时间
    const byClassTime = db.prepare(`
      SELECT s.start_time as start_time, s.end_time as end_time,
             SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END) as late,
             SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) as absent,
             SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) as arrived,
             COUNT(*) as total
      FROM attendance a
      JOIN schedules s ON a.schedule_id = s.id
      JOIN students st ON a.student_id = st.id
      JOIN classes cl ON st.class_id = cl.id
      WHERE a.date BETWEEN ? AND ?${teacherScope}${classScope}
      GROUP BY substr(s.start_time, 1, 5), substr(s.end_time, 1, 5)
      ORDER BY s.start_time
    `).all(start_date, end_date, ...scopeParams).map((row) => ({
      ...row,
      start_time: normalizeTime(row.start_time),
      end_time: normalizeTime(row.end_time),
      class_time: `${normalizeTime(row.start_time).slice(0, 5)}-${normalizeTime(row.end_time).slice(0, 5)}`,
      late_rate: row.total ? Math.round((row.late / row.total) * 1000) / 10 : 0
    }));

    res.json({
      code: 200,
      data: {
        range: { start_date, end_date },
        summary: withRate(summaryRow || { total: 0 }),
        trend,
        by_class: byClass,
        by_course: byCourse,
        by_major: byMajor,
        by_class_time: byClassTime,
        status_pie: [
          { name: '出勤', value: summaryRow?.present || 0, key: 'present' },
          { name: '迟到', value: summaryRow?.late || 0, key: 'late' },
          { name: '旷课', value: summaryRow?.absent || 0, key: 'absent' },
          { name: '请假', value: summaryRow?.leave || 0, key: 'leave' }
        ]
      }
    });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

// 学生个人考勤概览
router.get('/my-dashboard', auth(['student']), (req, res) => {
  try {
    const end_date = req.query.end_date || localDateStr();
    const start = new Date(`${end_date}T00:00:00`);
    start.setDate(start.getDate() - 13);
    const start_date = req.query.start_date || localDateStr(start);

    const summaryRow = db.prepare(`
      SELECT ${STATUS_COLS}
      FROM attendance a
      JOIN schedules s ON a.schedule_id = s.id
      WHERE a.student_id = ? AND a.date BETWEEN ? AND ?
    `).get(req.user.id, start_date, end_date);

    const trend = db.prepare(`
      SELECT a.date as date, ${STATUS_COLS}
      FROM attendance a
      JOIN schedules s ON a.schedule_id = s.id
      WHERE a.student_id = ? AND a.date BETWEEN ? AND ?
      GROUP BY a.date ORDER BY a.date
    `).all(req.user.id, start_date, end_date).map(withRate);

    const byClassTime = db.prepare(`
      SELECT s.start_time as start_time, s.end_time as end_time, ${STATUS_COLS}
      FROM attendance a
      JOIN schedules s ON a.schedule_id = s.id
      WHERE a.student_id = ? AND a.date BETWEEN ? AND ?
      GROUP BY substr(s.start_time, 1, 5), substr(s.end_time, 1, 5)
      ORDER BY s.start_time
    `).all(req.user.id, start_date, end_date).map((row) => ({
      ...row,
      class_time: `${normalizeTime(row.start_time).slice(0, 5)}-${normalizeTime(row.end_time).slice(0, 5)}`
    }));

    res.json({
      code: 200,
      data: { range: { start_date, end_date }, summary: withRate(summaryRow || { total: 0 }), trend, by_class_time: byClassTime }
    });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/by-student', auth(['counselor', 'student', 'teacher']), (req, res) => {
  try {
    const { student_id, student_no, start_date, end_date } = req.query;
    let sql = `
      SELECT st.name, st.student_no, c.name as class_name,
        SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END) as late_count,
        SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) as absent_count,
        SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) as present_count,
        SUM(CASE WHEN a.status = 'leave' THEN 1 ELSE 0 END) as leave_count,
        COUNT(*) as total_count
      FROM attendance a
      JOIN students st ON a.student_id = st.id
      JOIN classes c ON st.class_id = c.id
      WHERE 1=1
    `;
    const params = [];
    if (req.user.role === 'student') { sql += ' AND a.student_id = ?'; params.push(req.user.id); }
    else if (student_id) { sql += ' AND a.student_id = ?'; params.push(parseInt(student_id)); }
    else if (student_no) { sql += ' AND st.student_no = ?'; params.push(student_no); }
    if (start_date && end_date) { sql += ' AND a.date BETWEEN ? AND ?'; params.push(start_date, end_date); }
    sql += ' GROUP BY st.id';
    const rows = db.prepare(sql).all(...params);
    res.json({ code: 200, data: rows });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/by-class', auth(['counselor', 'teacher']), (req, res) => {
  try {
    const { class_id, date, start_date, end_date } = req.query;
    let sql = `
      SELECT c.id as class_id, c.name as class_name,
        SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END) as late_count,
        SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) as absent_count,
        COUNT(DISTINCT CASE WHEN a.status = 'late' THEN a.student_id END) as late_students,
        COUNT(DISTINCT CASE WHEN a.status = 'absent' THEN a.student_id END) as absent_students
      FROM attendance a
      JOIN students st ON a.student_id = st.id
      JOIN classes c ON st.class_id = c.id
      WHERE 1=1
    `;
    const params = [];
    if (class_id) { sql += ' AND c.id = ?'; params.push(parseInt(class_id)); }
    if (date) { sql += ' AND a.date = ?'; params.push(date); }
    if (start_date && end_date) { sql += ' AND a.date BETWEEN ? AND ?'; params.push(start_date, end_date); }
    sql += ' GROUP BY c.id';
    const rows = db.prepare(sql).all(...params);
    res.json({ code: 200, data: rows });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/by-major', auth(['counselor']), (req, res) => {
  try {
    const { major_id, date, start_date, end_date } = req.query;
    let sql = `
      SELECT m.id as major_id, m.name as major_name,
        SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END) as late_count,
        SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) as absent_count,
        COUNT(DISTINCT CASE WHEN a.status = 'late' THEN a.student_id END) as late_students,
        COUNT(DISTINCT CASE WHEN a.status = 'absent' THEN a.student_id END) as absent_students
      FROM attendance a
      JOIN students st ON a.student_id = st.id
      JOIN classes c ON st.class_id = c.id
      JOIN grades g ON c.grade_id = g.id
      JOIN majors m ON g.major_id = m.id
      WHERE 1=1
    `;
    const params = [];
    if (major_id) { sql += ' AND m.id = ?'; params.push(parseInt(major_id)); }
    if (date) { sql += ' AND a.date = ?'; params.push(date); }
    if (start_date && end_date) { sql += ' AND a.date BETWEEN ? AND ?'; params.push(start_date, end_date); }
    sql += ' GROUP BY m.id';
    const rows = db.prepare(sql).all(...params);
    res.json({ code: 200, data: rows });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/by-grade', auth(['counselor']), (req, res) => {
  try {
    const { grade_id, date, start_date, end_date } = req.query;
    let sql = `
      SELECT g.id as grade_id, g.year as grade_year, m.name as major_name,
        SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END) as late_count,
        SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) as absent_count,
        COUNT(DISTINCT CASE WHEN a.status = 'late' THEN a.student_id END) as late_students,
        COUNT(DISTINCT CASE WHEN a.status = 'absent' THEN a.student_id END) as absent_students
      FROM attendance a
      JOIN students st ON a.student_id = st.id
      JOIN classes c ON st.class_id = c.id
      JOIN grades g ON c.grade_id = g.id
      JOIN majors m ON g.major_id = m.id
      WHERE 1=1
    `;
    const params = [];
    if (grade_id) { sql += ' AND g.id = ?'; params.push(parseInt(grade_id)); }
    if (date) { sql += ' AND a.date = ?'; params.push(date); }
    if (start_date && end_date) { sql += ' AND a.date BETWEEN ? AND ?'; params.push(start_date, end_date); }
    sql += ' GROUP BY g.id';
    const rows = db.prepare(sql).all(...params);
    res.json({ code: 200, data: rows });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/compare-majors', auth(['counselor']), (req, res) => {
  try {
    const { major_ids, date, start_date, end_date } = req.query;
    const ids = JSON.parse(major_ids);
    const placeholders = ids.map(() => '?').join(',');
    let sql = `
      SELECT m.id as major_id, m.name as major_name,
        SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END) as late_count,
        SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) as absent_count,
        COUNT(DISTINCT a.student_id) as total_students
      FROM attendance a
      JOIN students st ON a.student_id = st.id
      JOIN classes c ON st.class_id = c.id
      JOIN grades g ON c.grade_id = g.id
      JOIN majors m ON g.major_id = m.id
      WHERE m.id IN (${placeholders})
    `;
    const params = [...ids];
    if (date) { sql += ' AND a.date = ?'; params.push(date); }
    if (start_date && end_date) { sql += ' AND a.date BETWEEN ? AND ?'; params.push(start_date, end_date); }
    sql += ' GROUP BY m.id';
    const rows = db.prepare(sql).all(...params);
    res.json({ code: 200, data: rows });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

module.exports = router;
