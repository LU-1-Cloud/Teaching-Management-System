const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
require('dotenv').config();

const { initDatabase, seedDatabase, ensureHolidays } = require('./database/init');
const authRoutes = require('./routes/auth');
const attendanceRoutes = require('./routes/attendance');
const classroomRoutes = require('./routes/classroom');
const leaveRoutes = require('./routes/leave');
const statsRoutes = require('./routes/stats');
const holidayRoutes = require('./routes/holidays');
const coursewareRoutes = require('./routes/courseware');
const { router: uploadRoutes, UPLOAD_ROOT } = require('./routes/upload');
const { setupSocketHandlers } = require('./socket');
const { initScheduler } = require('./jobs/scheduler');

initDatabase();
seedDatabase();
ensureHolidays();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 请假附件等上传图片：文件名为服务端随机生成，只读提供，禁止被当作脚本执行
app.use(
  '/uploads',
  express.static(UPLOAD_ROOT, {
    index: false,
    dotfiles: 'ignore',
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; sandbox");
      res.setHeader('Cache-Control', 'private, max-age=86400');
    }
  })
);

app.use('/api/upload', uploadRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/classroom', classroomRoutes);
app.use('/api/leave', leaveRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/holidays', holidayRoutes);
app.use('/api/courseware', coursewareRoutes);

setupSocketHandlers(io);
app.set('io', io);
initScheduler(io);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
