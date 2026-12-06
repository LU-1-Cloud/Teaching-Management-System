const express = require('express');
const router = express.Router();
const db = require('../config/db');
const auth = require('../middleware/auth');
const { isWeekend, isHoliday, isWorkday } = require('./holidays');

function notifyTeachers(io, classId, payload) {
  if (!io || !classId) return;
  const teachers = db.prepare('SELECT DISTINCT teacher_id FROM teacher_course_class WHERE class_id = ?').all(classId);
  teachers.forEach(({ teacher_id }) => {
    io.to(`teacher_${teacher_id}`).emit('new_leave_request', payload);
  });
}

function notifyStudent(io, studentId, payload) {
  if (!io) return;
  io.to(`student_${studentId}`).emit('leave_status_update', payload);
}

function notifyCounselors(io, classId, payload) {
  if (!io || !classId) return;
  const counselors = db.prepare(`
    SELECT DISTINCT co.id
    FROM counselors co
    JOIN majors m ON m.department_id = co.department_id
    JOIN grades g ON g.major_id = m.id
    JOIN classes c ON c.grade_id = g.id
    WHERE c.id = ?
  `).all(classId);
  counselors.forEach(({ id }) => {
    io.to(`counselor_${id}`).emit('new_leave_request', payload);
  });
}

function notifyAdmins(io, adminRole, payload) {
  if (!io) return;
  const admins = db.prepare('SELECT id FROM admins WHERE role = ?').all(adminRole);
  admins.forEach(({ id }) => {
    io.to(`admin_${id}`).emit('new_leave_request', payload);
  });
}

function getLeaveDays(request) {
  if (request.leave_type === 'one_semester') return 120;
  if (request.leave_type === 'two_days') return 2;
  if (request.leave_type === 'more_days') return request.duration_days || 3;
  return 1;
}

function needsCounselorApproval(request) {
  return getLeaveDays(request) >= 3;
}

function needsLeaderApproval(request) {
  return getLeaveDays(request) >= 5;
}

router.post('/apply', auth(['student']), (req, res) => {
  try {
    const { leave_type, leave_dates, duration_days, leave_periods, reason, attachments } = req.body;

    if (!leave_dates || !Array.isArray(leave_dates) || leave_dates.length === 0) {
      return res.status(400).json({ code: 400, message: '请选择请假日期' });
    }

    for (const date of leave_dates) {
      if (!isWorkday(date)) {
        return res.status(400).json({
          code: 400,
          message: `${date} ${isWeekend(date) ? '是周末' : '是节假日'}，不需要请假`
        });
      }
    }

    if (leave_type === 'more_days' && leave_dates.length < 3) {
      return res.status(400).json({ code: 400, message: '三天及以上的请假至少选择 3 天' });
    }

    const sortedDates = [...leave_dates].sort();
    const startDate = sortedDates[0];

    const result = db.prepare(`
      INSERT INTO leave_requests (student_id, leave_type, start_date, leave_dates, duration_days, leave_periods, reason, attachments)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(req.user.id, leave_type, startDate, JSON.stringify(sortedDates), sortedDates.length, JSON.stringify(leave_periods || []), reason, JSON.stringify(attachments || []));

    const student = db.prepare('SELECT name, class_id FROM students WHERE id = ?').get(req.user.id);
    notifyTeachers(req.app.get('io'), student?.class_id, {
      requestId: result.lastInsertRowid,
      studentName: student?.name,
      leaveType: leave_type,
      leaveDates: sortedDates,
      timestamp: new Date().toISOString()
    });

    res.json({ code: 200, message: '请假申请已提交', data: { id: result.lastInsertRowid } });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/my-requests', auth(['student']), (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT lr.*, st.name as student_name, c.name as class_name
      FROM leave_requests lr
      JOIN students st ON lr.student_id = st.id
      JOIN classes c ON st.class_id = c.id
      WHERE lr.student_id = ?
      ORDER BY lr.created_at DESC
    `).all(req.user.id);
    res.json({ code: 200, data: rows });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/teacher/pending', auth(['teacher']), (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT lr.*, st.name as student_name, st.student_no, c.name as class_name
      FROM leave_requests lr
      JOIN students st ON lr.student_id = st.id
      JOIN classes c ON st.class_id = c.id
      WHERE lr.status = 'pending'
        AND EXISTS (
          SELECT 1 FROM teacher_course_class tcc
          WHERE tcc.class_id = c.id AND tcc.teacher_id = ?
        )
      ORDER BY lr.created_at DESC
    `).all(req.user.id);
    res.json({ code: 200, data: rows });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.put('/teacher/approve', auth(['teacher']), (req, res) => {
  try {
    const { request_id, approved, comment } = req.body;
    const request = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(request_id);
    if (!request) return res.status(404).json({ code: 404, message: '申请不存在' });

    const newStatus = approved ? 'teacher_approved' : 'rejected';
    db.prepare(`UPDATE leave_requests SET status = ?, teacher_id = ?, teacher_comment = ?, teacher_approved_at = datetime('now') WHERE id = ?`)
      .run(newStatus, req.user.id, comment, request_id);

    const student = db.prepare('SELECT name, class_id FROM students WHERE id = ?').get(request.student_id);
    if (approved && !needsCounselorApproval(request)) {
      updateAttendanceForLeave(request);
    }
    if (approved && needsCounselorApproval(request)) {
      notifyCounselors(req.app.get('io'), student?.class_id, {
        requestId: request_id,
        studentName: student?.name,
        leaveType: request.leave_type,
        durationDays: getLeaveDays(request),
        startDate: request.start_date,
        timestamp: new Date().toISOString()
      });
    }
    notifyStudent(req.app.get('io'), request.student_id, {
      requestId: request_id,
      status: newStatus,
      approver: req.user.name,
      comment,
      timestamp: new Date().toISOString()
    });
    res.json({ code: 200, message: '审批完成' });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/counselor/pending', auth(['counselor']), (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT lr.*, st.name as student_name, st.student_no, c.name as class_name
      FROM leave_requests lr
      JOIN students st ON lr.student_id = st.id
      JOIN classes c ON st.class_id = c.id
      WHERE lr.status = 'teacher_approved'
        AND (
          lr.leave_type = 'one_semester'
          OR (lr.leave_type = 'more_days' AND COALESCE(lr.duration_days, 3) >= 3)
        )
        AND (
          ? IS NULL OR EXISTS (
            SELECT 1 FROM grades g
            JOIN majors m ON g.major_id = m.id
            WHERE g.id = c.grade_id AND m.department_id = ?
          )
        )
      ORDER BY lr.created_at DESC
    `).all(req.user.department_id || null, req.user.department_id || null);
    res.json({ code: 200, data: rows });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.put('/counselor/approve', auth(['counselor']), (req, res) => {
  try {
    const { request_id, approved, comment } = req.body;
    const request = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(request_id);
    if (!request) return res.status(404).json({ code: 404, message: '申请不存在' });
    if (request.status !== 'teacher_approved') {
      return res.status(400).json({ code: 400, message: '该申请不在辅导员审批环节' });
    }

    const needsLeader = needsLeaderApproval(request);
    const newStatus = approved ? (needsLeader ? 'counselor_approved' : 'approved') : 'rejected';
    db.prepare(`UPDATE leave_requests SET status = ?, counselor_id = ?, counselor_comment = ?, counselor_approved_at = datetime('now') WHERE id = ?`)
      .run(newStatus, req.user.id, comment, request_id);

    if (approved && !needsLeader) {
      updateAttendanceForLeave(request);
    }
    if (approved && needsLeader) {
      const student = db.prepare('SELECT name FROM students WHERE id = ?').get(request.student_id);
      notifyAdmins(req.app.get('io'), 'dean', {
        requestId: request_id,
        studentName: student?.name,
        leaveType: request.leave_type,
        durationDays: getLeaveDays(request),
        startDate: request.start_date,
        timestamp: new Date().toISOString()
      });
    }
    notifyStudent(req.app.get('io'), request.student_id, {
      requestId: request_id,
      status: newStatus,
      approver: req.user.name,
      comment,
      timestamp: new Date().toISOString()
    });
    res.json({ code: 200, message: '审批完成' });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.put('/dean/approve', auth(['admin']), (req, res) => {
  try {
    const { request_id, approved, comment } = req.body;
    const request = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(request_id);
    if (!request) return res.status(404).json({ code: 404, message: '申请不存在' });
    if (request.status !== 'counselor_approved') {
      return res.status(400).json({ code: 400, message: '该申请不在分院长审批环节' });
    }

    let newStatus = approved ? (request.leave_type === 'one_semester' ? 'dean_approved' : 'approved') : 'rejected';
    db.prepare(`UPDATE leave_requests SET status = ?, dean_id = ?, dean_comment = ?, dean_approved_at = datetime('now') WHERE id = ?`)
      .run(newStatus, req.user.id, comment, request_id);

    if (approved && request.leave_type !== 'one_semester') {
      updateAttendanceForLeave(request);
    }
    if (approved && request.leave_type === 'one_semester') {
      const student = db.prepare('SELECT name FROM students WHERE id = ?').get(request.student_id);
      notifyAdmins(req.app.get('io'), 'president', {
        requestId: request_id,
        studentName: student?.name,
        leaveType: request.leave_type,
        durationDays: getLeaveDays(request),
        startDate: request.start_date,
        timestamp: new Date().toISOString()
      });
    }
    notifyStudent(req.app.get('io'), request.student_id, {
      requestId: request_id,
      status: newStatus,
      approver: req.user.name,
      comment,
      timestamp: new Date().toISOString()
    });
    res.json({ code: 200, message: '审批完成' });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.put('/president/approve', auth(['admin']), (req, res) => {
  try {
    const { request_id, approved, comment } = req.body;
    const request = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(request_id);
    if (!request) return res.status(404).json({ code: 404, message: '申请不存在' });
    if (request.status !== 'dean_approved') {
      return res.status(400).json({ code: 400, message: '该申请不在院长审批环节' });
    }

    const newStatus = approved ? 'approved' : 'rejected';
    db.prepare(`UPDATE leave_requests SET status = ?, president_id = ?, president_comment = ?, president_approved_at = datetime('now') WHERE id = ?`)
      .run(newStatus, req.user.id, comment, request_id);

    if (approved) updateAttendanceForLeave(request);
    notifyStudent(req.app.get('io'), request.student_id, {
      requestId: request_id,
      status: newStatus,
      approver: req.user.name,
      comment,
      timestamp: new Date().toISOString()
    });
    res.json({ code: 200, message: '审批完成' });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/dean/pending', auth(['admin']), (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT lr.*, st.name as student_name, st.student_no, c.name as class_name
      FROM leave_requests lr
      JOIN students st ON lr.student_id = st.id
      JOIN classes c ON st.class_id = c.id
      WHERE lr.status = 'counselor_approved'
      ORDER BY lr.created_at DESC
    `).all();
    res.json({ code: 200, data: rows });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/president/pending', auth(['admin']), (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT lr.*, st.name as student_name, st.student_no, c.name as class_name
      FROM leave_requests lr
      JOIN students st ON lr.student_id = st.id
      JOIN classes c ON st.class_id = c.id
      WHERE lr.status = 'dean_approved' AND lr.leave_type = 'one_semester'
      ORDER BY lr.created_at DESC
    `).all();
    res.json({ code: 200, data: rows });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

function updateAttendanceForLeave(request) {
  const student = db.prepare('SELECT class_id FROM students WHERE id = ?').get(request.student_id);
  if (!student) return;

  const insertAttendance = db.prepare(`
    INSERT INTO attendance (student_id, schedule_id, date, status)
    VALUES (?, ?, ?, 'leave')
    ON CONFLICT(student_id, schedule_id, date) DO UPDATE SET status = 'leave'
  `);

  const transaction = db.transaction(() => {
    let datesToProcess = [];

    if (request.leave_dates) {
      // Use the specific dates selected by the student
      const parsedDates = typeof request.leave_dates === 'string'
        ? JSON.parse(request.leave_dates)
        : request.leave_dates;
      datesToProcess = parsedDates;
    } else if (request.end_date) {
      // Legacy: Use date range if end_date is provided
      const startDate = new Date(request.start_date);
      const endDate = new Date(request.end_date);
      const currentDate = new Date(startDate);
      while (currentDate <= endDate) {
        const dateStr = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}-${String(currentDate.getDate()).padStart(2, '0')}`;
        if (isWorkday(dateStr)) {
          datesToProcess.push(dateStr);
        }
        currentDate.setDate(currentDate.getDate() + 1);
      }
    } else {
      // Legacy: Fall back to duration_days calculation
      const startDate = new Date(request.start_date);
      const days = request.leave_type === 'one_semester' ? 120 : (request.duration_days || 1);
      let workdaysCounted = 0;
      let calendarOffset = 0;
      while (workdaysCounted < days) {
        const currentDate = new Date(startDate);
        currentDate.setDate(currentDate.getDate() + calendarOffset);
        calendarOffset++;
        const dateStr = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}-${String(currentDate.getDate()).padStart(2, '0')}`;

        if (!isWorkday(dateStr)) continue;

        workdaysCounted++;
        datesToProcess.push(dateStr);
      }
    }

    // Process all dates
    for (const dateStr of datesToProcess) {
      const currentDate = new Date(dateStr);
      const dayOfWeek = currentDate.getDay() || 7;
      const schedules = db.prepare('SELECT id FROM schedules WHERE class_id = ? AND day_of_week = ?')
        .all(student.class_id, dayOfWeek);

      for (const schedule of schedules) {
        insertAttendance.run(request.student_id, schedule.id, dateStr);
      }
    }
  });
  transaction();
}

module.exports = router;
