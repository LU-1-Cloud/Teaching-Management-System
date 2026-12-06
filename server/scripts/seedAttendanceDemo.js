// 生成可视化看板用的历史考勤演示数据
// 用法：node scripts/seedAttendanceDemo.js [周数]   回滚：node scripts/seedAttendanceDemo.js --clean
const fs = require('fs');
const path = require('path');
const db = require('../src/config/db');
const { isWorkday } = require('../src/routes/holidays');
const { localDateStr, normalizeTime, dayOfWeekOf } = require('../src/config/attendanceRules');

const MANIFEST = path.resolve(__dirname, '../data/attendance_demo.json');
const CLEAN = process.argv[2] === '--clean';

if (CLEAN) {
  if (!fs.existsSync(MANIFEST)) {
    console.log('没有找到演示数据清单，无需清理。');
    process.exit(0);
  }
  const ids = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  const del = db.prepare('DELETE FROM attendance WHERE id = ?');
  const transaction = db.transaction(() => ids.forEach((id) => del.run(id)));
  transaction();
  fs.unlinkSync(MANIFEST);
  console.log(`已删除 ${ids.length} 条演示考勤记录。`);
  process.exit(0);
}

const weeks = parseInt(process.argv[2]) || 4;
const today = new Date();
const startDate = new Date(today.getTime() - weeks * 7 * 86400000);

// 固定种子，保证每次生成的分布一致、可复现
let seed = 20261111;
function random() {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
}

function pickStatus(classBias) {
  const value = random() + classBias;
  if (value < 0.06) return 'leave';
  if (value < 0.15) return 'absent';
  if (value < 0.3) return 'late';
  return 'present';
}

function checkInTime(status, startTime, dateStr) {
  if (status === 'late') return addMinutes(startTime, 11 + Math.floor(random() * 28));
  if (status === 'present') return addMinutes(startTime, Math.floor(random() * 9));
  return null;
}

function addMinutes(time, minutes) {
  const [h, m] = normalizeTime(time).split(':').map(Number);
  const total = h * 60 + m + minutes;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}:00`;
}

const schedules = db.prepare(`
  SELECT s.id, s.class_id, s.day_of_week, s.start_time, c.name as course_name, cl.name as class_name
  FROM schedules s
  JOIN courses c ON s.course_id = c.id
  JOIN classes cl ON s.class_id = cl.id
  ORDER BY s.day_of_week, s.start_time
`).all();

const studentsOf = db.prepare('SELECT id FROM students WHERE class_id = ?');
const findExisting = db.prepare('SELECT id FROM attendance WHERE student_id = ? AND schedule_id = ? AND date = ?');
const insert = db.prepare(`
  INSERT INTO attendance (student_id, schedule_id, date, status, check_in_time, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))
`);
const logRun = db.prepare(`
  INSERT INTO attendance_runs (date, phase, schedule_id, status, total, present, late, absent, leave, message, created_at)
  VALUES (?, 'demo-seed', NULL, 'success', ?, ?, ?, ?, ?, ?, datetime('now'))
`);

// 不同班级给一点偏差，让对比图有明显差异
const biasByClass = new Map();
db.prepare('SELECT DISTINCT class_id FROM schedules').all().forEach((row, index) => {
  biasByClass.set(row.class_id, (index % 3) * 0.05);
});

const createdIds = [];
const days = [];
let inserted = 0;

const transaction = db.transaction(() => {
  for (let i = 0; i < weeks * 7; i++) {
    const cursor = localDateStr(new Date(startDate.getTime() + i * 86400000));
    if (cursor >= localDateStr(today) || !isWorkday(cursor)) continue;
    const dow = dayOfWeekOf(cursor);
    let dayCounts = { present: 0, late: 0, absent: 0, leave: 0 };

    for (const schedule of schedules.filter((item) => item.day_of_week === dow)) {
      if (schedule.day_of_week !== dow) continue;
      const students = studentsOf.all(schedule.class_id);
      for (const student of students) {
        if (findExisting.get(student.id, schedule.id, cursor)) continue;
        const status = pickStatus(biasByClass.get(schedule.class_id) || 0);
        const result = insert.run(student.id, schedule.id, cursor, status, checkInTime(status, schedule.start_time, cursor));
        createdIds.push(result.lastInsertRowid);
        dayCounts[status]++;
        inserted++;
      }
    }

    const total = dayCounts.present + dayCounts.late + dayCounts.absent + dayCounts.leave;
    if (total) {
      logRun.run(cursor, total, dayCounts.present, dayCounts.late, dayCounts.absent, dayCounts.leave, `生成 ${cursor} 演示考勤 ${total} 条`);
      days.push(cursor);
    }
  }
});
transaction();

const previousIds = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : [];
fs.writeFileSync(MANIFEST, JSON.stringify([...new Set([...previousIds, ...createdIds])], null, 0), 'utf8');
console.log(`已生成 ${days.length} 个工作日、${inserted} 条演示考勤记录。`);
console.log(`清单文件：${MANIFEST}（回滚执行 node scripts/seedAttendanceDemo.js --clean）`);
