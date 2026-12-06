const db = require('../config/db');

function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS majors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      department_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      FOREIGN KEY (department_id) REFERENCES departments(id)
    );

    CREATE TABLE IF NOT EXISTS grades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      major_id INTEGER NOT NULL,
      year INTEGER NOT NULL,
      semester_start_date TEXT,
      FOREIGN KEY (major_id) REFERENCES majors(id)
    );

    CREATE TABLE IF NOT EXISTS classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      grade_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      FOREIGN KEY (grade_id) REFERENCES grades(id)
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_no TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password TEXT NOT NULL,
      class_id INTEGER NOT NULL,
      FOREIGN KEY (class_id) REFERENCES classes(id)
    );

    CREATE TABLE IF NOT EXISTS teachers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_no TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS counselors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      counselor_no TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password TEXT NOT NULL,
      department_id INTEGER,
      FOREIGN KEY (department_id) REFERENCES departments(id)
    );

    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_no TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('dean','president')),
      department_id INTEGER,
      FOREIGN KEY (department_id) REFERENCES departments(id)
    );

    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      code TEXT
    );

    CREATE TABLE IF NOT EXISTS teaching_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      major_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      semester INTEGER NOT NULL,
      FOREIGN KEY (major_id) REFERENCES majors(id),
      FOREIGN KEY (course_id) REFERENCES courses(id)
    );

    CREATE TABLE IF NOT EXISTS teacher_course_class (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      class_id INTEGER NOT NULL,
      semester TEXT,
      FOREIGN KEY (teacher_id) REFERENCES teachers(id),
      FOREIGN KEY (course_id) REFERENCES courses(id),
      FOREIGN KEY (class_id) REFERENCES classes(id)
    );

    CREATE TABLE IF NOT EXISTS schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL,
      course_id INTEGER NOT NULL,
      teacher_id INTEGER NOT NULL,
      day_of_week INTEGER NOT NULL,
      period_start INTEGER NOT NULL,
      period_end INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      classroom TEXT,
      semester TEXT,
      FOREIGN KEY (class_id) REFERENCES classes(id),
      FOREIGN KEY (course_id) REFERENCES courses(id),
      FOREIGN KEY (teacher_id) REFERENCES teachers(id)
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      schedule_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'absent' CHECK(status IN ('present','late','absent','leave')),
      check_in_time TEXT,
      teacher_comment TEXT,
      teacher_score REAL,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (student_id) REFERENCES students(id),
      FOREIGN KEY (schedule_id) REFERENCES schedules(id),
      UNIQUE(student_id, schedule_id, date)
    );

    CREATE TABLE IF NOT EXISTS leave_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      leave_type TEXT NOT NULL CHECK(leave_type IN ('one_day','two_days','more_days','one_semester')),
      start_date TEXT NOT NULL,
      duration_days INTEGER,
      leave_periods TEXT,
      reason TEXT NOT NULL,
      attachments TEXT,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending','teacher_approved','counselor_approved','dean_approved','approved','rejected')),
      teacher_id INTEGER,
      teacher_comment TEXT,
      teacher_approved_at TEXT,
      counselor_id INTEGER,
      counselor_comment TEXT,
      counselor_approved_at TEXT,
      dean_id INTEGER,
      dean_comment TEXT,
      dean_approved_at TEXT,
      president_id INTEGER,
      president_comment TEXT,
      president_approved_at TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (student_id) REFERENCES students(id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL,
      sender_type TEXT NOT NULL,
      receiver_id INTEGER,
      receiver_type TEXT NOT NULL,
      schedule_id INTEGER,
      content TEXT NOT NULL,
      msg_type TEXT DEFAULT 'text',
      is_read INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS classroom_seats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      schedule_id INTEGER NOT NULL,
      rows_count INTEGER NOT NULL,
      cols_count INTEGER NOT NULL,
      aisle_positions TEXT,
      pillar_positions TEXT,
      seat_deadline TEXT,
      FOREIGN KEY (schedule_id) REFERENCES schedules(id)
    );

    CREATE TABLE IF NOT EXISTS seat_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      schedule_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      row_num INTEGER NOT NULL,
      col_num INTEGER NOT NULL,
      date TEXT NOT NULL,
      FOREIGN KEY (schedule_id) REFERENCES schedules(id),
      FOREIGN KEY (student_id) REFERENCES students(id),
      UNIQUE(schedule_id, student_id, date)
    );

    CREATE TABLE IF NOT EXISTS holidays (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'holiday' CHECK(type IN ('holiday','workday')),
      year INTEGER
    );

    CREATE TABLE IF NOT EXISTS attendance_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      phase TEXT NOT NULL,
      schedule_id INTEGER,
      status TEXT NOT NULL,
      total INTEGER DEFAULT 0,
      present INTEGER DEFAULT 0,
      late INTEGER DEFAULT 0,
      absent INTEGER DEFAULT 0,
      leave INTEGER DEFAULT 0,
      message TEXT,
      created_at TEXT
    );

    CREATE TABLE IF NOT EXISTS courseware (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      schedule_id INTEGER NOT NULL,
      teacher_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      content BLOB NOT NULL,
      remark TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (schedule_id) REFERENCES schedules(id),
      FOREIGN KEY (teacher_id) REFERENCES teachers(id)
    );
  `);

  migrateLeaveApprovalFlow();
  migratePillarPositions();
  migrateSeatDeadline();
  migrateLeaveEndDate();
  migrateLeaveDates();
  migrateAttendanceManualFlag();
  console.log('Database tables created.');
}

function migrateLeaveApprovalFlow() {
  const columns = db.prepare('PRAGMA table_info(leave_requests)').all().map((c) => c.name);
  const tableSql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'leave_requests'").get()?.sql || '';
  if (columns.includes('counselor_id') && tableSql.includes('counselor_approved')) return;

  db.pragma('foreign_keys = OFF');
  db.transaction(() => {
    db.exec(`
      CREATE TABLE leave_requests_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL,
        leave_type TEXT NOT NULL CHECK(leave_type IN ('one_day','two_days','more_days','one_semester')),
        start_date TEXT NOT NULL,
        duration_days INTEGER,
        leave_periods TEXT,
        reason TEXT NOT NULL,
        attachments TEXT,
        status TEXT DEFAULT 'pending' CHECK(status IN ('pending','teacher_approved','counselor_approved','dean_approved','approved','rejected')),
        teacher_id INTEGER,
        teacher_comment TEXT,
        teacher_approved_at TEXT,
        counselor_id INTEGER,
        counselor_comment TEXT,
        counselor_approved_at TEXT,
        dean_id INTEGER,
        dean_comment TEXT,
        dean_approved_at TEXT,
        president_id INTEGER,
        president_comment TEXT,
        president_approved_at TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now')),
        FOREIGN KEY (student_id) REFERENCES students(id)
      );

      INSERT INTO leave_requests_new (
        id, student_id, leave_type, start_date, duration_days, leave_periods, reason, attachments, status,
        teacher_id, teacher_comment, teacher_approved_at,
        dean_id, dean_comment, dean_approved_at,
        president_id, president_comment, president_approved_at,
        created_at, updated_at
      )
      SELECT
        id, student_id, leave_type, start_date, duration_days, leave_periods, reason, attachments, status,
        teacher_id, teacher_comment, teacher_approved_at,
        dean_id, dean_comment, dean_approved_at,
        president_id, president_comment, president_approved_at,
        created_at, updated_at
      FROM leave_requests;

      DROP TABLE leave_requests;
      ALTER TABLE leave_requests_new RENAME TO leave_requests;
    `);
  })();
  db.pragma('foreign_keys = ON');
  console.log('leave_requests migrated for counselor approval.');
}

function migratePillarPositions() {
  const columns = db.prepare('PRAGMA table_info(classroom_seats)').all().map((c) => c.name);
  if (columns.includes('pillar_positions')) return;
  db.exec('ALTER TABLE classroom_seats ADD COLUMN pillar_positions TEXT');
  console.log('classroom_seats migrated for pillar_positions.');
}

function migrateSeatDeadline() {
  const columns = db.prepare('PRAGMA table_info(classroom_seats)').all().map((c) => c.name);
  if (columns.includes('seat_deadline')) return;
  db.exec('ALTER TABLE classroom_seats ADD COLUMN seat_deadline TEXT');
  console.log('classroom_seats migrated for seat_deadline.');
}

function migrateLeaveEndDate() {
  const columns = db.prepare('PRAGMA table_info(leave_requests)').all().map((c) => c.name);
  if (columns.includes('end_date')) return;
  db.exec('ALTER TABLE leave_requests ADD COLUMN end_date TEXT');
  console.log('leave_requests migrated for end_date.');
}

function migrateLeaveDates() {
  const columns = db.prepare('PRAGMA table_info(leave_requests)').all().map((c) => c.name);
  if (columns.includes('leave_dates')) return;
  db.exec('ALTER TABLE leave_requests ADD COLUMN leave_dates TEXT');
  console.log('leave_requests migrated for leave_dates.');
}

function migrateAttendanceManualFlag() {
  const columns = db.prepare('PRAGMA table_info(attendance)').all().map((c) => c.name);
  if (columns.includes('manual_set')) return;
  db.exec('ALTER TABLE attendance ADD COLUMN manual_set INTEGER DEFAULT 0');
  console.log('attendance migrated for manual_set.');
}

function seedDatabase() {
  const bcrypt = require('bcryptjs');
  const hash = bcrypt.hashSync('123456', 10);

  const existing = db.prepare('SELECT COUNT(*) as cnt FROM departments').get();
  if (existing.cnt > 0) {
    console.log('Seed data already exists, skipping.');
    return;
  }

  const insertDept = db.prepare('INSERT INTO departments (name) VALUES (?)');
  insertDept.run('信息工程系');

  const insertMajor = db.prepare('INSERT INTO majors (department_id, name) VALUES (?, ?)');
  insertMajor.run(1, '软件技术');
  insertMajor.run(1, '动漫设计');
  insertMajor.run(1, '电子商务');
  insertMajor.run(1, '网络技术');

  const insertGrade = db.prepare('INSERT INTO grades (major_id, year, semester_start_date) VALUES (?, ?, ?)');
  insertGrade.run(1, 2018, '2020-03-02');
  insertGrade.run(2, 2018, '2020-03-02');
  insertGrade.run(3, 2018, '2020-03-02');
  insertGrade.run(4, 2018, '2020-03-02');
  insertGrade.run(1, 2019, '2020-03-02');
  insertGrade.run(2, 2019, '2020-03-02');

  const insertClass = db.prepare('INSERT INTO classes (grade_id, name) VALUES (?, ?)');
  insertClass.run(1, '18软件1班');
  insertClass.run(1, '18软件2班');
  insertClass.run(2, '18动漫1班');
  insertClass.run(2, '18动漫2班');
  insertClass.run(3, '18电商1班');
  insertClass.run(4, '18网络1班');
  insertClass.run(5, '19软件1班');
  insertClass.run(6, '19动漫1班');

  const insertCourse = db.prepare('INSERT INTO courses (name, code) VALUES (?, ?)');
  insertCourse.run('动画设计', 'AD101');
  insertCourse.run('英语', 'EN101');
  insertCourse.run('体育', 'PE101');
  insertCourse.run('Java程序设计', 'CS201');
  insertCourse.run('数据库原理', 'CS202');
  insertCourse.run('网页设计', 'CS203');
  insertCourse.run('电子商务概论', 'EC101');
  insertCourse.run('计算机网络', 'NT101');

  const insertTeacher = db.prepare('INSERT INTO teachers (teacher_no, name, password) VALUES (?, ?, ?)');
  insertTeacher.run('T001', '王老师', hash);
  insertTeacher.run('T002', '李老师', hash);
  insertTeacher.run('T003', '张老师', hash);

  const insertCounselor = db.prepare('INSERT INTO counselors (counselor_no, name, password, department_id) VALUES (?, ?, ?, ?)');
  insertCounselor.run('C001', '刘辅导员', hash, 1);

  const insertAdmin = db.prepare('INSERT INTO admins (admin_no, name, password, role, department_id) VALUES (?, ?, ?, ?, ?)');
  insertAdmin.run('D001', '陈分院长', hash, 'dean', 1);
  insertAdmin.run('P001', '赵院长', hash, 'president', 1);

  const insertTcc = db.prepare('INSERT INTO teacher_course_class (teacher_id, course_id, class_id, semester) VALUES (?, ?, ?, ?)');
  insertTcc.run(1, 4, 1, '2019-2020-2');
  insertTcc.run(1, 4, 2, '2019-2020-2');
  insertTcc.run(1, 5, 1, '2019-2020-2');
  insertTcc.run(2, 1, 3, '2019-2020-2');
  insertTcc.run(2, 1, 4, '2019-2020-2');
  insertTcc.run(3, 2, 1, '2019-2020-2');
  insertTcc.run(3, 2, 3, '2019-2020-2');

  const insertSchedule = db.prepare('INSERT INTO schedules (id, class_id, course_id, teacher_id, day_of_week, period_start, period_end, start_time, end_time, classroom, semester) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  // 每间教室有各自的上下课时间：A101 08:00/09:45/14:00，B202 08:30，C301 08:30/10:20/15:00，C302 08:30/14:30，D402 10:50/13:30
  insertSchedule.run(1, 1, 4, 1, 1, 1, 2, '08:00:00', '09:30:00', 'A101', '2019-2020-2');
  insertSchedule.run(2, 1, 5, 1, 1, 3, 4, '09:45:00', '11:15:00', 'A101', '2019-2020-2');
  insertSchedule.run(3, 1, 2, 3, 2, 1, 2, '08:30:00', '10:00:00', 'B202', '2019-2020-2');
  insertSchedule.run(4, 1, 4, 1, 3, 1, 2, '08:30:00', '10:00:00', 'C301', '2019-2020-2');
  insertSchedule.run(5, 3, 1, 2, 1, 1, 2, '08:30:00', '10:00:00', 'C301', '2019-2020-2');
  insertSchedule.run(6, 3, 1, 2, 1, 3, 4, '10:20:00', '11:50:00', 'C301', '2019-2020-2');
  insertSchedule.run(7, 3, 2, 3, 2, 1, 2, '08:30:00', '10:00:00', 'B202', '2019-2020-2');
  insertSchedule.run(8, 4, 1, 2, 1, 1, 2, '08:30:00', '10:00:00', 'C302', '2019-2020-2');
  insertSchedule.run(9, 4, 1, 2, 2, 3, 4, '14:30:00', '16:00:00', 'C302', '2019-2020-2');
  insertSchedule.run(10, 1, 4, 1, 4, 1, 2, '08:00:00', '09:30:00', 'A101', '2019-2020-2');
  insertSchedule.run(11, 1, 5, 1, 4, 5, 6, '13:30:00', '15:00:00', 'D402', '2019-2020-2');
  insertSchedule.run(12, 1, 4, 1, 5, 1, 2, '08:00:00', '09:30:00', 'A101', '2019-2020-2');
  insertSchedule.run(13, 1, 5, 1, 5, 5, 6, '15:00:00', '16:30:00', 'C301', '2019-2020-2');
  insertSchedule.run(14, 1, 4, 1, 2, 5, 6, '14:00:00', '15:30:00', 'A101', '2019-2020-2');
  insertSchedule.run(15, 1, 5, 1, 2, 3, 4, '10:50:00', '12:20:00', 'D402', '2019-2020-2');
  insertSchedule.run(16, 1, 5, 1, 3, 3, 4, '10:50:00', '12:20:00', 'D402', '2019-2020-2');

  const insertSeat = db.prepare('INSERT INTO classroom_seats (schedule_id, rows_count, cols_count, aisle_positions, pillar_positions) VALUES (?, ?, ?, ?, ?)');
  // A101: 8行10列，中间过道，2根柱子
  insertSeat.run(1, 8, 10, '[4,5]', '[[3,2],[6,9]]');
  insertSeat.run(2, 8, 10, '[4,5]', '[[3,2],[6,9]]');
  insertSeat.run(10, 8, 10, '[4,5]', '[[3,2],[6,9]]');
  insertSeat.run(12, 8, 10, '[4,5]', '[[3,2],[6,9]]');
  insertSeat.run(14, 8, 10, '[4,5]', '[[3,2],[6,9]]');
  // B202: 6行12列，两侧过道，4根柱子
  insertSeat.run(3, 6, 12, '[3,4,9,10]', '[[2,1],[2,12],[5,1],[5,12]]');
  insertSeat.run(7, 6, 12, '[3,4,9,10]', '[[2,1],[2,12],[5,1],[5,12]]');
  // C301: 10行8列，单侧过道，3根柱子
  insertSeat.run(4, 10, 8, '[4]', '[[1,1],[5,8],[9,1]]');
  insertSeat.run(5, 10, 8, '[4]', '[[1,1],[5,8],[9,1]]');
  insertSeat.run(6, 10, 8, '[4]', '[[1,1],[5,8],[9,1]]');
  insertSeat.run(13, 10, 8, '[4]', '[[1,1],[5,8],[9,1]]');
  // C302: 7行9列，中间过道，1根柱子
  insertSeat.run(8, 7, 9, '[4,5]', '[[4,3]]');
  insertSeat.run(9, 7, 9, '[4,5]', '[[4,3]]');
  // D402: 6行12列，两侧过道，4根柱子
  insertSeat.run(11, 6, 12, '[3,4,9,10]', '[[2,1],[2,12],[5,1],[5,12]]');
  insertSeat.run(15, 6, 12, '[3,4,9,10]', '[[2,1],[2,12],[5,1],[5,12]]');
  insertSeat.run(16, 6, 12, '[3,4,9,10]', '[[2,1],[2,12],[5,1],[5,12]]');

  const insertStudent = db.prepare('INSERT INTO students (student_no, name, password, class_id) VALUES (?, ?, ?, ?)');
  const students = [
    ['2018001', '张三', 1], ['2018002', '李四', 1], ['2018003', '王五', 1],
    ['2018004', '赵六', 1], ['2018005', '孙七', 1], ['2018006', '周八', 2],
    ['2018007', '吴九', 2], ['2018008', '郑十', 3], ['2018009', '钱十一', 3],
    ['2018010', '陈十二', 4]
  ];
  for (const [no, name, cls] of students) {
    insertStudent.run(no, name, hash, cls);
  }

  console.log('Seed data inserted.');
}

function ensureHolidays() {
  const insertHoliday = db.prepare('INSERT OR IGNORE INTO holidays (date, name, type, year) VALUES (?, ?, ?, ?)');
  const holidays = [
    ['2020-01-01', '元旦', 'holiday', 2020],
    ['2020-01-24', '春节', 'holiday', 2020],
    ['2020-01-25', '春节', 'holiday', 2020],
    ['2020-01-26', '春节', 'holiday', 2020],
    ['2020-01-27', '春节', 'holiday', 2020],
    ['2020-01-28', '春节', 'holiday', 2020],
    ['2020-01-29', '春节', 'holiday', 2020],
    ['2020-01-30', '春节', 'holiday', 2020],
    ['2020-04-04', '清明节', 'holiday', 2020],
    ['2020-04-05', '清明节', 'holiday', 2020],
    ['2020-04-06', '清明节', 'holiday', 2020],
    ['2020-05-01', '劳动节', 'holiday', 2020],
    ['2020-05-02', '劳动节', 'holiday', 2020],
    ['2020-05-03', '劳动节', 'holiday', 2020],
    ['2020-05-04', '劳动节', 'holiday', 2020],
    ['2020-05-05', '劳动节', 'holiday', 2020],
    ['2020-06-25', '端午节', 'holiday', 2020],
    ['2020-06-26', '端午节', 'holiday', 2020],
    ['2020-06-27', '端午节', 'holiday', 2020],
    ['2020-10-01', '国庆节', 'holiday', 2020],
    ['2020-10-02', '国庆节', 'holiday', 2020],
    ['2020-10-03', '国庆节', 'holiday', 2020],
    ['2020-10-04', '国庆节', 'holiday', 2020],
    ['2020-10-05', '国庆节', 'holiday', 2020],
    ['2020-10-06', '国庆节', 'holiday', 2020],
    ['2020-10-07', '国庆节', 'holiday', 2020],
    ['2020-10-08', '国庆节', 'holiday', 2020],
    ['2020-03-07', '补班', 'workday', 2020],
    ['2020-04-26', '补班', 'workday', 2020],
    ['2020-06-28', '补班', 'workday', 2020],
    ['2020-09-27', '补班', 'workday', 2020],
    ['2020-10-10', '补班', 'workday', 2020],

    // 2025 年国务院办公厅放假安排
    ['2025-01-01', '元旦', 'holiday', 2025],
    ['2025-01-26', '补班', 'workday', 2025],
    ['2025-01-28', '春节', 'holiday', 2025],
    ['2025-01-29', '春节', 'holiday', 2025],
    ['2025-01-30', '春节', 'holiday', 2025],
    ['2025-01-31', '春节', 'holiday', 2025],
    ['2025-02-01', '春节', 'holiday', 2025],
    ['2025-02-02', '春节', 'holiday', 2025],
    ['2025-02-03', '春节', 'holiday', 2025],
    ['2025-02-04', '春节', 'holiday', 2025],
    ['2025-02-08', '补班', 'workday', 2025],
    ['2025-04-04', '清明节', 'holiday', 2025],
    ['2025-04-05', '清明节', 'holiday', 2025],
    ['2025-04-06', '清明节', 'holiday', 2025],
    ['2025-04-27', '补班', 'workday', 2025],
    ['2025-05-01', '劳动节', 'holiday', 2025],
    ['2025-05-02', '劳动节', 'holiday', 2025],
    ['2025-05-03', '劳动节', 'holiday', 2025],
    ['2025-05-04', '劳动节', 'holiday', 2025],
    ['2025-05-05', '劳动节', 'holiday', 2025],
    ['2025-05-31', '端午节', 'holiday', 2025],
    ['2025-06-01', '端午节', 'holiday', 2025],
    ['2025-06-02', '端午节', 'holiday', 2025],
    ['2025-09-28', '补班', 'workday', 2025],
    ['2025-10-01', '国庆节', 'holiday', 2025],
    ['2025-10-02', '国庆节', 'holiday', 2025],
    ['2025-10-03', '国庆节', 'holiday', 2025],
    ['2025-10-04', '国庆节', 'holiday', 2025],
    ['2025-10-05', '国庆节', 'holiday', 2025],
    ['2025-10-06', '中秋节', 'holiday', 2025],
    ['2025-10-07', '国庆节', 'holiday', 2025],
    ['2025-10-08', '国庆节', 'holiday', 2025],
    ['2025-10-11', '补班', 'workday', 2025],

    // 2026 年国务院办公厅放假安排
    ['2026-01-01', '元旦', 'holiday', 2026],
    ['2026-01-02', '元旦', 'holiday', 2026],
    ['2026-01-03', '元旦', 'holiday', 2026],
    ['2026-01-04', '补班', 'workday', 2026],
    ['2026-02-14', '补班', 'workday', 2026],
    ['2026-02-15', '春节', 'holiday', 2026],
    ['2026-02-16', '春节', 'holiday', 2026],
    ['2026-02-17', '春节', 'holiday', 2026],
    ['2026-02-18', '春节', 'holiday', 2026],
    ['2026-02-19', '春节', 'holiday', 2026],
    ['2026-02-20', '春节', 'holiday', 2026],
    ['2026-02-21', '春节', 'holiday', 2026],
    ['2026-02-22', '春节', 'holiday', 2026],
    ['2026-02-23', '春节', 'holiday', 2026],
    ['2026-02-28', '补班', 'workday', 2026],
    ['2026-04-04', '清明节', 'holiday', 2026],
    ['2026-04-05', '清明节', 'holiday', 2026],
    ['2026-04-06', '清明节', 'holiday', 2026],
    ['2026-05-01', '劳动节', 'holiday', 2026],
    ['2026-05-02', '劳动节', 'holiday', 2026],
    ['2026-05-03', '劳动节', 'holiday', 2026],
    ['2026-05-04', '劳动节', 'holiday', 2026],
    ['2026-05-05', '劳动节', 'holiday', 2026],
    ['2026-05-09', '补班', 'workday', 2026],
    ['2026-06-19', '端午节', 'holiday', 2026],
    ['2026-06-20', '端午节', 'holiday', 2026],
    ['2026-06-21', '端午节', 'holiday', 2026],
    ['2026-09-20', '补班', 'workday', 2026],
    ['2026-09-25', '中秋节', 'holiday', 2026],
    ['2026-09-26', '中秋节', 'holiday', 2026],
    ['2026-09-27', '中秋节', 'holiday', 2026],
    ['2026-10-01', '国庆节', 'holiday', 2026],
    ['2026-10-02', '国庆节', 'holiday', 2026],
    ['2026-10-03', '国庆节', 'holiday', 2026],
    ['2026-10-04', '国庆节', 'holiday', 2026],
    ['2026-10-05', '国庆节', 'holiday', 2026],
    ['2026-10-06', '国庆节', 'holiday', 2026],
    ['2026-10-07', '国庆节', 'holiday', 2026],
    ['2026-10-10', '补班', 'workday', 2026],
  ];

  const insertAll = db.transaction(() => {
    let inserted = 0;
    for (const [date, name, type, year] of holidays) {
      inserted += insertHoliday.run(date, name, type, year).changes;
    }
    return inserted;
  });

  const inserted = insertAll();
  if (inserted > 0) console.log(`Holiday seed data inserted (${inserted} new).`);
}

module.exports = { initDatabase, seedDatabase, ensureHolidays };
