const express = require('express');
const router = express.Router();
const db = require('../config/db');
const auth = require('../middleware/auth');
const {
  startDemoSession,
  stopDemoSession,
  getDemoSessionByClass
} = require('../demoSession');

function localDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getScheduleById(id) {
  return db.prepare(`
    SELECT s.*, s.id as schedule_id, c.name as course_name,
           t.name as teacher_name, cl.name as class_name
    FROM schedules s
    JOIN courses c ON s.course_id = c.id
    JOIN teachers t ON s.teacher_id = t.id
    JOIN classes cl ON s.class_id = cl.id
    WHERE s.id = ?
  `).get(id);
}

function getStudentDemoSchedule(classId) {
  const demo = getDemoSessionByClass(classId);
  if (!demo) return null;
  const schedule = getScheduleById(demo.scheduleId);
  if (!schedule || schedule.class_id !== classId) return null;
  return { ...schedule, is_demo: true, demo_started_at: demo.startedAt };
}

function ensureSeatAssignments(scheduleId, date) {
  const existing = db.prepare('SELECT COUNT(*) as cnt FROM seat_assignments WHERE schedule_id = ? AND date = ?')
    .get(scheduleId, date);
  if (existing.cnt > 0) return;
}

// 教室可用座位：按排从前到后、每排从左到右，排除过道与柱子
function getSeatPositions(config) {
  let aisles = [];
  try { aisles = JSON.parse(config.aisle_positions || '[]'); } catch (e) { aisles = []; }
  let pillars = [];
  try { pillars = JSON.parse(config.pillar_positions || '[]'); } catch (e) { pillars = []; }

  const positions = [];
  for (let row = 1; row <= config.rows_count; row++) {
    for (let col = 1; col <= config.cols_count; col++) {
      if (!aisles.includes(col) && !pillars.some(p => p[0] === row && p[1] === col)) {
        positions.push([row, col]);
      }
    }
  }
  return positions;
}

router.get('/seats', auth(['teacher', 'student']), (req, res) => {
  try {
    const { schedule_id } = req.query;
    const date = req.query.date || localDateStr();
    const scheduleId = parseInt(schedule_id);
    if (!scheduleId) return res.status(400).json({ code: 400, message: '请提供课次' });

    ensureSeatAssignments(scheduleId, date);

    const seats = db.prepare(`
      SELECT sa.row_num, sa.col_num, sa.student_id, st.name as student_name,
             a.status as attendance_status
      FROM seat_assignments sa
      JOIN students st ON sa.student_id = st.id
      LEFT JOIN attendance a ON a.student_id = sa.student_id
        AND a.schedule_id = sa.schedule_id AND a.date = sa.date
      WHERE sa.schedule_id = ? AND sa.date = ?
      ORDER BY sa.row_num, sa.col_num
    `).all(scheduleId, date);

    const config = db.prepare('SELECT * FROM classroom_seats WHERE schedule_id = ?').get(scheduleId)
      || { rows_count: 8, cols_count: 10, aisle_positions: '[4,5]', pillar_positions: '[]' };

    res.json({
      code: 200,
      data: {
        date,
        seats,
        config,
        totalStudents: seats.length,
        presentCount: seats.filter(s => s.attendance_status === 'present').length,
        absentNames: seats.filter(s => s.attendance_status === 'absent').map(s => s.student_name)
      }
    });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.post('/choose-seat', auth(['student']), (req, res) => {
  try {
    const { schedule_id, row, col } = req.body;
    const scheduleId = parseInt(schedule_id);
    const rowNum = parseInt(row);
    const colNum = parseInt(col);
    if (!scheduleId || !rowNum || !colNum) {
      return res.status(400).json({ code: 400, message: '请提供课次和座位位置' });
    }

    const studentId = req.user.id;
    const date = localDateStr();

    const config = db.prepare('SELECT * FROM classroom_seats WHERE schedule_id = ?').get(scheduleId);
    if (!config) return res.status(404).json({ code: 404, message: '教室配置不存在' });

    let aisles = [];
    try { aisles = JSON.parse(config.aisle_positions || '[]'); } catch (e) { aisles = []; }
    let pillars = [];
    try { pillars = JSON.parse(config.pillar_positions || '[]'); } catch (e) { pillars = []; }

    if (rowNum < 1 || rowNum > config.rows_count || colNum < 1 || colNum > config.cols_count) {
      return res.status(400).json({ code: 400, message: '座位位置超出范围' });
    }
    if (aisles.includes(colNum)) {
      return res.status(400).json({ code: 400, message: '该位置是过道' });
    }
    if (pillars.some(p => p[0] === rowNum && p[1] === colNum)) {
      return res.status(400).json({ code: 400, message: '该位置有柱子' });
    }

    const taken = db.prepare('SELECT student_id FROM seat_assignments WHERE schedule_id = ? AND date = ? AND row_num = ? AND col_num = ?')
      .get(scheduleId, date, rowNum, colNum);
    if (taken && taken.student_id !== studentId) {
      return res.status(400).json({ code: 400, message: '该座位已被选择' });
    }

    const existing = db.prepare('SELECT row_num, col_num FROM seat_assignments WHERE schedule_id = ? AND student_id = ? AND date = ?')
      .get(scheduleId, studentId, date);

    db.transaction(() => {
      if (existing) {
        db.prepare('UPDATE seat_assignments SET row_num = ?, col_num = ? WHERE schedule_id = ? AND student_id = ? AND date = ?')
          .run(rowNum, colNum, scheduleId, studentId, date);
      } else {
        db.prepare('INSERT INTO seat_assignments (schedule_id, student_id, row_num, col_num, date) VALUES (?, ?, ?, ?, ?)')
          .run(scheduleId, studentId, rowNum, colNum, date);
      }
    })();

    const io = req.app.get('io');
    if (io) {
      io.to(`classroom_${scheduleId}`).emit('seat_chosen', {
        studentId,
        studentName: req.user.name,
        rowNum,
        colNum,
        previousRow: existing?.row_num,
        previousCol: existing?.col_num
      });
    }

    res.json({ code: 200, message: '选座成功', data: { row: rowNum, col: colNum } });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

// 学生进入教室自动入座：已有座位直接返回，否则分配最靠前的可用座位
router.post('/auto-seat', auth(['student']), (req, res) => {
  try {
    const scheduleId = parseInt(req.body.schedule_id);
    if (!scheduleId) return res.status(400).json({ code: 400, message: '请提供课次' });

    const studentId = req.user.id;
    const date = localDateStr();

    const schedule = db.prepare('SELECT class_id FROM schedules WHERE id = ?').get(scheduleId);
    if (!schedule) return res.status(404).json({ code: 404, message: '课次不存在' });
    if (schedule.class_id !== req.user.class_id) {
      return res.status(403).json({ code: 403, message: '不属于该班级课次' });
    }

    const config = db.prepare('SELECT * FROM classroom_seats WHERE schedule_id = ?').get(scheduleId);
    if (!config) return res.status(404).json({ code: 404, message: '教室配置不存在' });

    const existing = db.prepare('SELECT row_num, col_num FROM seat_assignments WHERE schedule_id = ? AND student_id = ? AND date = ?')
      .get(scheduleId, studentId, date);
    if (existing) {
      return res.json({
        code: 200,
        message: '已在座位上',
        data: { row: existing.row_num, col: existing.col_num, assigned: false }
      });
    }

    const takenSet = new Set(
      db.prepare('SELECT row_num, col_num FROM seat_assignments WHERE schedule_id = ? AND date = ?')
        .all(scheduleId, date)
        .map(s => `${s.row_num}-${s.col_num}`)
    );
    const position = getSeatPositions(config).find(([row, col]) => !takenSet.has(`${row}-${col}`));
    if (!position) return res.status(409).json({ code: 409, message: '座位已满，请联系老师安排' });

    const [rowNum, colNum] = position;
    db.prepare('INSERT INTO seat_assignments (schedule_id, student_id, row_num, col_num, date) VALUES (?, ?, ?, ?, ?)')
      .run(scheduleId, studentId, rowNum, colNum, date);

    const io = req.app.get('io');
    if (io) {
      io.to(`classroom_${scheduleId}`).emit('seat_chosen', {
        studentId,
        studentName: req.user.name,
        rowNum,
        colNum,
        auto: true
      });
    }

    res.json({
      code: 200,
      message: `已自动入座第${rowNum}排第${colNum}列`,
      data: { row: rowNum, col: colNum, assigned: true }
    });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.post('/adjust-seat', auth(['teacher']), (req, res) => {
  try {
    const { schedule_id, student_id, row, col } = req.body;
    const scheduleId = parseInt(schedule_id);
    const studentId = parseInt(student_id);
    const rowNum = parseInt(row);
    const colNum = parseInt(col);
    if (!scheduleId || !studentId || !rowNum || !colNum) {
      return res.status(400).json({ code: 400, message: '参数不完整' });
    }

    const date = localDateStr();
    const config = db.prepare('SELECT * FROM classroom_seats WHERE schedule_id = ?').get(scheduleId);
    if (!config) return res.status(404).json({ code: 404, message: '教室配置不存在' });

    let aisles = [];
    try { aisles = JSON.parse(config.aisle_positions || '[]'); } catch (e) { aisles = []; }
    let pillars = [];
    try { pillars = JSON.parse(config.pillar_positions || '[]'); } catch (e) { pillars = []; }

    if (rowNum < 1 || rowNum > config.rows_count || colNum < 1 || colNum > config.cols_count) {
      return res.status(400).json({ code: 400, message: '座位位置超出范围' });
    }
    if (aisles.includes(colNum)) {
      return res.status(400).json({ code: 400, message: '该位置是过道' });
    }
    if (pillars.some(p => p[0] === rowNum && p[1] === colNum)) {
      return res.status(400).json({ code: 400, message: '该位置有柱子' });
    }

    const taken = db.prepare('SELECT student_id FROM seat_assignments WHERE schedule_id = ? AND date = ? AND row_num = ? AND col_num = ?')
      .get(scheduleId, date, rowNum, colNum);
    if (taken && taken.student_id !== studentId) {
      return res.status(400).json({ code: 400, message: '该座位已被其他学生占用' });
    }

    const existing = db.prepare('SELECT row_num, col_num FROM seat_assignments WHERE schedule_id = ? AND student_id = ? AND date = ?')
      .get(scheduleId, studentId, date);

    if (existing) {
      db.prepare('UPDATE seat_assignments SET row_num = ?, col_num = ? WHERE schedule_id = ? AND student_id = ? AND date = ?')
        .run(rowNum, colNum, scheduleId, studentId, date);
    } else {
      db.prepare('INSERT INTO seat_assignments (schedule_id, student_id, row_num, col_num, date) VALUES (?, ?, ?, ?, ?)')
        .run(scheduleId, studentId, rowNum, colNum, date);
    }

    const student = db.prepare('SELECT name FROM students WHERE id = ?').get(studentId);
    const io = req.app.get('io');
    if (io) {
      io.to(`classroom_${scheduleId}`).emit('seat_adjusted', {
        studentId,
        studentName: student?.name,
        rowNum,
        colNum,
        adjustedBy: req.user.name
      });
    }

    res.json({ code: 200, message: '调座成功', data: { row: rowNum, col: colNum } });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.post('/set-seat-deadline', auth(['teacher']), (req, res) => {
  try {
    const { schedule_id, deadline } = req.body;
    const scheduleId = parseInt(schedule_id);
    if (!scheduleId) return res.status(400).json({ code: 400, message: '请提供课次' });

    const config = db.prepare('SELECT id FROM classroom_seats WHERE schedule_id = ?').get(scheduleId);
    if (!config) return res.status(404).json({ code: 404, message: '教室配置不存在' });

    db.prepare('UPDATE classroom_seats SET seat_deadline = ? WHERE schedule_id = ?').run(deadline || null, scheduleId);

    const io = req.app.get('io');
    if (io) {
      io.to(`classroom_${scheduleId}`).emit('seat_deadline_updated', { deadline, scheduleId });
    }

    res.json({ code: 200, message: deadline ? `选座截止时间已设置为 ${deadline}` : '选座截止时间已清除' });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.post('/auto-assign-seats', auth(['teacher']), (req, res) => {
  try {
    const { schedule_id } = req.body;
    const scheduleId = parseInt(schedule_id);
    if (!scheduleId) return res.status(400).json({ code: 400, message: '请提供课次' });

    const date = localDateStr();
    const schedule = db.prepare('SELECT class_id FROM schedules WHERE id = ?').get(scheduleId);
    if (!schedule) return res.status(404).json({ code: 404, message: '课次不存在' });

    const config = db.prepare('SELECT * FROM classroom_seats WHERE schedule_id = ?').get(scheduleId);
    if (!config) return res.status(404).json({ code: 404, message: '教室配置不存在' });

    const allPositions = getSeatPositions(config);

    const assignedSeats = db.prepare('SELECT row_num, col_num FROM seat_assignments WHERE schedule_id = ? AND date = ?')
      .all(scheduleId, date);
    const assignedSet = new Set(assignedSeats.map(s => `${s.row_num}-${s.col_num}`));
    const availablePositions = allPositions.filter(p => !assignedSet.has(`${p[0]}-${p[1]}`));

    const unseatedStudents = db.prepare(`
      SELECT s.id, s.student_no FROM students s
      WHERE s.class_id = ?
      AND s.id NOT IN (SELECT student_id FROM seat_assignments WHERE schedule_id = ? AND date = ?)
      ORDER BY s.student_no
    `).all(schedule.class_id, scheduleId, date);

    const insert = db.prepare('INSERT INTO seat_assignments (schedule_id, student_id, row_num, col_num, date) VALUES (?, ?, ?, ?, ?)');
    let assigned = 0;
    db.transaction(() => {
      unseatedStudents.forEach((student, index) => {
        if (index < availablePositions.length) {
          const pos = availablePositions[index];
          insert.run(scheduleId, student.id, pos[0], pos[1], date);
          assigned++;
        }
      });
    })();

    const io = req.app.get('io');
    if (io) {
      io.to(`classroom_${scheduleId}`).emit('seats_auto_assigned', { count: assigned, scheduleId });
    }

    res.json({ code: 200, message: `已自动分配 ${assigned} 个座位`, data: { assigned } });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/current-schedule', auth(['student', 'teacher']), (req, res) => {
  try {
    if (req.user.role === 'student') {
      const demo = getStudentDemoSchedule(req.user.class_id);
      if (demo) return res.json({ code: 200, data: demo });
    }

    const now = new Date();
    const dayOfWeek = now.getDay() || 7;
    const currentTime = now.toTimeString().slice(0, 8);
    const classId = req.user.class_id;
    if (!classId) return res.json({ code: 200, data: null });

    // 先查询当前正在上的课
    const schedule = db.prepare(`
      SELECT s.*, s.id as schedule_id, c.name as course_name,
             t.name as teacher_name, cl.name as class_name
      FROM schedules s
      JOIN courses c ON s.course_id = c.id
      JOIN teachers t ON s.teacher_id = t.id
      JOIN classes cl ON s.class_id = cl.id
      WHERE s.class_id = ? AND s.day_of_week = ?
      AND s.start_time <= ? AND s.end_time >= ?
    `).get(classId, dayOfWeek, currentTime, currentTime);

    if (schedule) return res.json({ code: 200, data: schedule });

    // 学生可以提前进入课堂
    if (req.user.role === 'student') {
      // 查询即将开始的课程（未来30分钟内）
      const thirtyMinutesAfter = new Date(now.getTime() + 30 * 60 * 1000);
      const soonTime = thirtyMinutesAfter.toTimeString().slice(0, 8);
      
      const upcomingSchedule = db.prepare(`
        SELECT s.*, s.id as schedule_id, c.name as course_name,
               t.name as teacher_name, cl.name as class_name
        FROM schedules s
        JOIN courses c ON s.course_id = c.id
        JOIN teachers t ON s.teacher_id = t.id
        JOIN classes cl ON s.class_id = cl.id
        WHERE s.class_id = ? AND s.day_of_week = ?
        AND s.start_time > ? AND s.start_time <= ?
        ORDER BY s.start_time ASC
        LIMIT 1
      `).get(classId, dayOfWeek, currentTime, soonTime);

      if (upcomingSchedule) {
        return res.json({ code: 200, data: { ...upcomingSchedule, is_upcoming: true } });
      }

      // 如果今天还有课，返回今天的下一节课（允许学生提前进入）
      const nextSchedule = db.prepare(`
        SELECT s.*, s.id as schedule_id, c.name as course_name,
               t.name as teacher_name, cl.name as class_name
        FROM schedules s
        JOIN courses c ON s.course_id = c.id
        JOIN teachers t ON s.teacher_id = t.id
        JOIN classes cl ON s.class_id = cl.id
        WHERE s.class_id = ? AND s.day_of_week = ?
        AND s.start_time > ?
        ORDER BY s.start_time ASC
        LIMIT 1
      `).get(classId, dayOfWeek, currentTime);

      if (nextSchedule) {
        return res.json({ code: 200, data: { ...nextSchedule, is_upcoming: true } });
      }

      // 如果今天的课都已经结束了，返回最后一节课（允许学生复习/进入）
      const lastSchedule = db.prepare(`
        SELECT s.*, s.id as schedule_id, c.name as course_name,
               t.name as teacher_name, cl.name as class_name
        FROM schedules s
        JOIN courses c ON s.course_id = c.id
        JOIN teachers t ON s.teacher_id = t.id
        JOIN classes cl ON s.class_id = cl.id
        WHERE s.class_id = ? AND s.day_of_week = ?
        ORDER BY s.start_time DESC
        LIMIT 1
      `).get(classId, dayOfWeek);

      if (lastSchedule) {
        return res.json({ code: 200, data: { ...lastSchedule, is_upcoming: true } });
      }
    }

    res.json({ code: 200, data: null });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/teacher-courses', auth(['teacher']), (req, res) => {
  try {
    const courses = db.prepare(`
      SELECT tcc.*, c.name as course_name, cl.name as class_name,
             g.year as grade_year, m.name as major_name
      FROM teacher_course_class tcc
      JOIN courses c ON tcc.course_id = c.id
      JOIN classes cl ON tcc.class_id = cl.id
      JOIN grades g ON cl.grade_id = g.id
      JOIN majors m ON g.major_id = m.id
      WHERE tcc.teacher_id = ?
    `).all(req.user.id);
    res.json({ code: 200, data: courses });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/teacher-schedules', auth(['teacher']), (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT s.id as schedule_id, s.*, c.name as course_name,
             cl.name as class_name
      FROM schedules s
      JOIN courses c ON s.course_id = c.id
      JOIN classes cl ON s.class_id = cl.id
      WHERE s.teacher_id = ?
      ORDER BY s.day_of_week, s.period_start
    `).all(req.user.id);

    const today = new Date().getDay() || 7;
    const data = rows.map(row => {
      const demo = getDemoSessionByClass(row.class_id);
      return {
        ...row,
        is_today: row.day_of_week === today,
        is_demo: !!(demo && demo.scheduleId === row.schedule_id)
      };
    });
    res.json({ code: 200, data });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/schedule/:id', auth(['teacher', 'student']), (req, res) => {
  try {
    const schedule = getScheduleById(parseInt(req.params.id));
    if (!schedule) return res.status(404).json({ code: 404, message: '课次不存在' });
    if (req.user.role === 'teacher' && schedule.teacher_id !== req.user.id) {
      return res.status(403).json({ code: 403, message: '无权限' });
    }
    if (req.user.role === 'student' && schedule.class_id !== req.user.class_id) {
      return res.status(403).json({ code: 403, message: '无权限' });
    }
    res.json({ code: 200, data: schedule });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.post('/demo/start', auth(['teacher']), (req, res) => {
  try {
    const scheduleId = parseInt(req.body.schedule_id);
    const schedule = db.prepare(`
      SELECT s.*, c.name as course_name, cl.name as class_name
      FROM schedules s
      JOIN courses c ON s.course_id = c.id
      JOIN classes cl ON s.class_id = cl.id
      WHERE s.id = ? AND s.teacher_id = ?
    `).get(scheduleId, req.user.id);
    if (!schedule) return res.status(404).json({ code: 404, message: '课次不存在' });

    startDemoSession({
      classId: schedule.class_id,
      scheduleId: schedule.id,
      teacherId: req.user.id
    });

    const io = req.app.get('io');
    if (io) {
      io.emit('demo_started', {
        scheduleId: schedule.id,
        classId: schedule.class_id,
        courseName: schedule.course_name,
        teacherName: req.user.name
      });
    }

    res.json({ code: 200, message: '演示课堂已开始', data: { ...schedule, is_demo: true } });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.post('/demo/stop', auth(['teacher']), (req, res) => {
  try {
    const scheduleId = parseInt(req.body.schedule_id);
    const schedule = db.prepare('SELECT * FROM schedules WHERE id = ? AND teacher_id = ?')
      .get(scheduleId, req.user.id);
    if (!schedule) return res.status(404).json({ code: 404, message: '课次不存在' });

    stopDemoSession(schedule.class_id, schedule.id);

    const io = req.app.get('io');
    if (io) {
      io.emit('demo_stopped', { scheduleId: schedule.id, classId: schedule.class_id });
    }

    res.json({ code: 200, message: '演示课堂已结束' });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/student-schedules', auth(['student']), (req, res) => {
  try {
    const { date } = req.query;
    if (!date) return res.status(400).json({ code: 400, message: '请提供日期' });

    const classId = req.user.class_id;
    if (!classId) return res.json({ code: 200, data: [] });

    const d = new Date(date);
    const dayOfWeek = d.getDay() || 7;

    const schedules = db.prepare(`
      SELECT s.id, s.period_start, s.period_end, s.start_time, s.end_time, s.classroom,
             c.name as course_name, t.name as teacher_name
      FROM schedules s
      JOIN courses c ON s.course_id = c.id
      JOIN teachers t ON s.teacher_id = t.id
      WHERE s.class_id = ? AND s.day_of_week = ?
      ORDER BY s.period_start
    `).all(classId, dayOfWeek);

    res.json({ code: 200, data: schedules });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

const CHAT_MAX_LENGTH = 500;

const CHAT_SELECT = `
  SELECT m.id, m.sender_id, m.sender_type, m.receiver_id, m.receiver_type,
         m.msg_type, m.content, m.created_at,
         COALESCE(st.name, t.name) AS sender_name
  FROM messages m
  LEFT JOIN students st ON m.sender_type = 'student' AND st.id = m.sender_id
  LEFT JOIN teachers t ON m.sender_type = 'teacher' AND t.id = m.sender_id
`;

function toChatMessage(row) {
  return {
    id: row.id,
    senderId: row.sender_id,
    senderName: row.sender_name || '未知用户',
    senderType: row.sender_type,
    receiverId: row.receiver_id,
    receiverType: row.receiver_type,
    msgType: row.msg_type,
    content: row.content,
    createdAt: row.created_at
  };
}

function canUseClassChat(user, schedule) {
  if (user.role === 'teacher') return schedule.teacher_id === user.id;
  if (user.role === 'student') return schedule.class_id === user.class_id;
  return false;
}

// 课堂互动历史：教师可见全部，学生只能看到全班消息与发给自己的私聊
router.get('/chat/history', auth(['teacher', 'student']), (req, res) => {
  try {
    const scheduleId = parseInt(req.query.schedule_id);
    if (!scheduleId) return res.status(400).json({ code: 400, message: '请提供课次' });

    const schedule = db.prepare('SELECT teacher_id, class_id FROM schedules WHERE id = ?').get(scheduleId);
    if (!schedule) return res.status(404).json({ code: 404, message: '课次不存在' });
    if (!canUseClassChat(req.user, schedule)) {
      return res.status(403).json({ code: 403, message: '无权查看该课堂的互动消息' });
    }

    const limit = Math.min(parseInt(req.query.limit) || 100, 300);
    const isTeacher = req.user.role === 'teacher';
    const scope = isTeacher ? '' : " AND (m.receiver_type = 'all' OR (m.receiver_type = 'student' AND m.receiver_id = ?))";
    const sql = `${CHAT_SELECT} WHERE m.schedule_id = ?${scope} ORDER BY m.id DESC LIMIT ?`;
    const rows = isTeacher
      ? db.prepare(sql).all(scheduleId, limit)
      : db.prepare(sql).all(scheduleId, req.user.id, limit);

    res.json({ code: 200, data: rows.reverse().map(toChatMessage) });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

// 发送课堂消息：默认进入全班消息流，教师可定向单个学生私聊
router.post('/chat', auth(['teacher', 'student']), (req, res) => {
  try {
    const scheduleId = parseInt(req.body.schedule_id);
    const content = String(req.body.content || '').trim();
    const receiverId = parseInt(req.body.receiver_id) || null;

    if (!scheduleId) return res.status(400).json({ code: 400, message: '请提供课次' });
    if (!content) return res.status(400).json({ code: 400, message: '消息内容不能为空' });
    if (content.length > CHAT_MAX_LENGTH) {
      return res.status(400).json({ code: 400, message: `消息不能超过 ${CHAT_MAX_LENGTH} 字` });
    }

    const schedule = db.prepare('SELECT teacher_id, class_id FROM schedules WHERE id = ?').get(scheduleId);
    if (!schedule) return res.status(404).json({ code: 404, message: '课次不存在' });
    if (!canUseClassChat(req.user, schedule)) {
      return res.status(403).json({ code: 403, message: '无权参与该课堂互动' });
    }

    const senderType = req.user.role;
    const isPrivate = senderType === 'teacher' && !!receiverId;
    if (isPrivate) {
      const member = db.prepare('SELECT id FROM students WHERE id = ? AND class_id = ?')
        .get(receiverId, schedule.class_id);
      if (!member) return res.status(400).json({ code: 400, message: '该学生不属于本课堂' });
    }

    const msgType = isPrivate ? 'reply' : (senderType === 'student' ? 'question' : 'text');
    const info = db.prepare(`
      INSERT INTO messages (sender_id, sender_type, receiver_id, receiver_type, schedule_id, content, msg_type, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))
    `).run(
      req.user.id,
      senderType,
      isPrivate ? receiverId : null,
      isPrivate ? 'student' : 'all',
      scheduleId,
      content,
      msgType
    );

    const message = toChatMessage(db.prepare(`${CHAT_SELECT} WHERE m.id = ?`).get(info.lastInsertRowid));

    const io = req.app.get('io');
    if (io) {
      if (isPrivate) {
        io.to(`student_${receiverId}`).emit('chat_message', message);
        io.to(`teacher_${req.user.id}`).emit('chat_message', message);
      } else {
        io.to(`classroom_${scheduleId}`).emit('chat_message', message);
        // 学生提问时在教师端座位表点亮提醒，沿用原有交互
        if (senderType === 'student') {
          io.to(`teacher_${schedule.teacher_id}`).emit('new_student_message', {
            studentId: message.senderId,
            studentName: message.senderName,
            content,
            msgType: 'question',
            timestamp: new Date().toISOString()
          });
        }
      }
    }

    res.json({ code: 200, message: '已发送', data: message });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

module.exports = router;
