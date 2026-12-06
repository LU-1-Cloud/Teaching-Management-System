function setupSocketHandlers(io) {
  const onlineTeachers = new Map();
  const onlineStudents = new Map();

  io.on('connection', (socket) => {
    console.log('Client connected:', socket.id);

    socket.on('join', (data) => {
      const { userId, role, scheduleId } = data;
      if (role === 'teacher') {
        onlineTeachers.set(userId, socket.id);
        socket.join(`teacher_${userId}`);
        if (scheduleId) socket.join(`classroom_${scheduleId}`);
      } else if (role === 'student') {
        onlineStudents.set(userId, socket.id);
        socket.join(`student_${userId}`);
        if (scheduleId) socket.join(`classroom_${scheduleId}`);
      } else if (role === 'counselor') {
        socket.join(`counselor_${userId}`);
      } else if (role === 'admin') {
        socket.join(`admin_${userId}`);
      }
    });

    socket.on('leave_classroom', (data) => {
      const { userId, scheduleId } = data;
      socket.leave(`classroom_${scheduleId}`);
    });

    // 学生举手
    socket.on('hand_raise', (data) => {
      const { studentId, studentName, scheduleId } = data;
      io.to(`classroom_${scheduleId}`).emit('hand_raised', {
        studentId, studentName, timestamp: new Date().toISOString()
      });
    });

    // 学生放下手
    socket.on('hand_down', (data) => {
      const { studentId, scheduleId } = data;
      io.to(`classroom_${scheduleId}`).emit('hand_down', { studentId });
    });

    // 课堂互动消息由 /api/classroom/chat 落库后推送，这里不再接收裸消息，
    // 避免绕过班级校验与历史记录

    // 请假申请通知
    socket.on('leave_request_notify', (data) => {
      const { teacherId, studentName } = data;
      if (!teacherId) return;
      io.to(`teacher_${teacherId}`).emit('new_leave_request', {
        studentName, timestamp: new Date().toISOString()
      });
    });

    // 请假审批通知
    socket.on('leave_approved_notify', (data) => {
      const { studentId, status, approver } = data;
      io.to(`student_${studentId}`).emit('leave_status_update', {
        status, approver, timestamp: new Date().toISOString()
      });
    });

    socket.on('disconnect', () => {
      for (const [userId, sid] of onlineTeachers.entries()) {
        if (sid === socket.id) { onlineTeachers.delete(userId); break; }
      }
      for (const [userId, sid] of onlineStudents.entries()) {
        if (sid === socket.id) { onlineStudents.delete(userId); break; }
      }
      console.log('Client disconnected:', socket.id);
    });
  });
}

module.exports = { setupSocketHandlers };
