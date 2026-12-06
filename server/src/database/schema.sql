-- 课堂教学管理系统数据库
CREATE DATABASE IF NOT EXISTS classroom_management DEFAULT CHARSET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE classroom_management;

-- 系
CREATE TABLE departments (
  id INT PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL COMMENT '系名称',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 专业
CREATE TABLE majors (
  id INT PRIMARY KEY AUTO_INCREMENT,
  department_id INT NOT NULL,
  name VARCHAR(100) NOT NULL COMMENT '专业名称',
  FOREIGN KEY (department_id) REFERENCES departments(id)
);

-- 年级
CREATE TABLE grades (
  id INT PRIMARY KEY AUTO_INCREMENT,
  major_id INT NOT NULL,
  year INT NOT NULL COMMENT '年级年份 如2018',
  semester_start_date DATE COMMENT '学期开始日期',
  FOREIGN KEY (major_id) REFERENCES majors(id)
);

-- 班级
CREATE TABLE classes (
  id INT PRIMARY KEY AUTO_INCREMENT,
  grade_id INT NOT NULL,
  name VARCHAR(50) NOT NULL COMMENT '班级名称 如18动漫1班',
  FOREIGN KEY (grade_id) REFERENCES grades(id)
);

-- 学生
CREATE TABLE students (
  id INT PRIMARY KEY AUTO_INCREMENT,
  student_no VARCHAR(20) UNIQUE NOT NULL COMMENT '学号',
  name VARCHAR(50) NOT NULL,
  password VARCHAR(255) NOT NULL,
  class_id INT NOT NULL,
  FOREIGN KEY (class_id) REFERENCES classes(id)
);

-- 教师
CREATE TABLE teachers (
  id INT PRIMARY KEY AUTO_INCREMENT,
  teacher_no VARCHAR(20) UNIQUE NOT NULL COMMENT '工号',
  name VARCHAR(50) NOT NULL,
  password VARCHAR(255) NOT NULL
);

-- 辅导员
CREATE TABLE counselors (
  id INT PRIMARY KEY AUTO_INCREMENT,
  counselor_no VARCHAR(20) UNIQUE NOT NULL,
  name VARCHAR(50) NOT NULL,
  password VARCHAR(255) NOT NULL,
  department_id INT,
  FOREIGN KEY (department_id) REFERENCES departments(id)
);

-- 管理员（分院长/院长）
CREATE TABLE admins (
  id INT PRIMARY KEY AUTO_INCREMENT,
  admin_no VARCHAR(20) UNIQUE NOT NULL,
  name VARCHAR(50) NOT NULL,
  password VARCHAR(255) NOT NULL,
  role ENUM('dean', 'president') NOT NULL COMMENT 'dean=分院长, president=院长',
  department_id INT,
  FOREIGN KEY (department_id) REFERENCES departments(id)
);

-- 课程
CREATE TABLE courses (
  id INT PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL COMMENT '课程名称',
  code VARCHAR(20) COMMENT '课程代码'
);

-- 教学计划
CREATE TABLE teaching_plans (
  id INT PRIMARY KEY AUTO_INCREMENT,
  major_id INT NOT NULL,
  course_id INT NOT NULL,
  semester INT NOT NULL COMMENT '第几学期开设',
  FOREIGN KEY (major_id) REFERENCES majors(id),
  FOREIGN KEY (course_id) REFERENCES courses(id)
);

-- 教师-课程-班级关联（哪位老师教哪个班的哪门课）
CREATE TABLE teacher_course_class (
  id INT PRIMARY KEY AUTO_INCREMENT,
  teacher_id INT NOT NULL,
  course_id INT NOT NULL,
  class_id INT NOT NULL,
  semester VARCHAR(20) COMMENT '学期 如2019-2020-2',
  FOREIGN KEY (teacher_id) REFERENCES teachers(id),
  FOREIGN KEY (course_id) REFERENCES courses(id),
  FOREIGN KEY (class_id) REFERENCES classes(id)
);

-- 课程表（每节课的具体时间）
CREATE TABLE schedules (
  id INT PRIMARY KEY AUTO_INCREMENT,
  class_id INT NOT NULL,
  course_id INT NOT NULL,
  teacher_id INT NOT NULL,
  day_of_week TINYINT NOT NULL COMMENT '星期几 1=周一...7=周日',
  period_start TINYINT NOT NULL COMMENT '第几节课开始',
  period_end TINYINT NOT NULL COMMENT '第几节课结束',
  start_time TIME NOT NULL COMMENT '上课开始时间',
  end_time TIME NOT NULL COMMENT '上课结束时间',
  classroom VARCHAR(50) COMMENT '教室',
  semester VARCHAR(20) COMMENT '学期',
  FOREIGN KEY (class_id) REFERENCES classes(id),
  FOREIGN KEY (course_id) REFERENCES courses(id),
  FOREIGN KEY (teacher_id) REFERENCES teachers(id)
);

-- 考勤记录
CREATE TABLE attendance (
  id INT PRIMARY KEY AUTO_INCREMENT,
  student_id INT NOT NULL,
  schedule_id INT NOT NULL,
  date DATE NOT NULL COMMENT '考勤日期',
  status ENUM('present', 'late', 'absent', 'leave') NOT NULL DEFAULT 'absent' COMMENT '出勤状态',
  check_in_time TIME COMMENT '报到时间',
  teacher_comment TEXT COMMENT '教师评价',
  teacher_score DECIMAL(5,2) COMMENT '教师评分',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(id),
  FOREIGN KEY (schedule_id) REFERENCES schedules(id),
  UNIQUE KEY uk_attendance (student_id, schedule_id, date)
);

-- 请假申请
CREATE TABLE leave_requests (
  id INT PRIMARY KEY AUTO_INCREMENT,
  student_id INT NOT NULL,
  leave_type ENUM('one_day', 'two_days', 'more_days', 'one_semester') NOT NULL COMMENT '请假类型',
  start_date DATE NOT NULL COMMENT '请假开始日期',
  end_date DATE COMMENT '请假结束日期',
  duration_days INT COMMENT '请假天数',
  leave_periods TEXT COMMENT '请假的课次JSON',
  reason TEXT NOT NULL COMMENT '请假理由',
  attachments TEXT COMMENT '附件图片URLs JSON',
  status ENUM('pending', 'teacher_approved', 'counselor_approved', 'dean_approved', 'approved', 'rejected') DEFAULT 'pending' COMMENT '审批状态',
  teacher_id INT COMMENT '审批教师',
  teacher_comment TEXT,
  teacher_approved_at TIMESTAMP NULL,
  counselor_id INT COMMENT '审批辅导员',
  counselor_comment TEXT,
  counselor_approved_at TIMESTAMP NULL,
  dean_id INT COMMENT '审批分院长',
  dean_comment TEXT,
  dean_approved_at TIMESTAMP NULL,
  president_id INT COMMENT '审批院长',
  president_comment TEXT,
  president_approved_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(id)
);

-- 课堂消息
CREATE TABLE messages (
  id INT PRIMARY KEY AUTO_INCREMENT,
  sender_id INT NOT NULL,
  sender_type ENUM('student', 'teacher') NOT NULL,
  receiver_id INT COMMENT '接收者ID（学生ID或教师ID）',
  receiver_type ENUM('student', 'teacher', 'all') NOT NULL,
  schedule_id INT COMMENT '关联的课程',
  content TEXT NOT NULL,
  msg_type ENUM('text', 'question', 'hand_raise', 'reply') DEFAULT 'text',
  is_read BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (sender_id) REFERENCES students(id)
);

-- 教室座位配置
CREATE TABLE classroom_seats (
  id INT PRIMARY KEY AUTO_INCREMENT,
  schedule_id INT NOT NULL,
  rows_count INT NOT NULL COMMENT '行数',
  cols_count INT NOT NULL COMMENT '列数',
  aisle_positions TEXT COMMENT '过道位置JSON',
  pillar_positions TEXT COMMENT '柱子位置JSON',
  FOREIGN KEY (schedule_id) REFERENCES schedules(id)
);

-- 学生座位分配（每节课的座位）
CREATE TABLE seat_assignments (
  id INT PRIMARY KEY AUTO_INCREMENT,
  schedule_id INT NOT NULL,
  student_id INT NOT NULL,
  row_num INT NOT NULL,
  col_num INT NOT NULL,
  date DATE NOT NULL,
  FOREIGN KEY (schedule_id) REFERENCES schedules(id),
  FOREIGN KEY (student_id) REFERENCES students(id),
  UNIQUE KEY uk_seat (schedule_id, student_id, date)
);
