# 教学管理系统（课堂教学 + 请假管理）

## 项目结构

```
├── server/          # 后端 (Node.js + Express + SQLite + Socket.IO)
├── web/             # Web前端 (Vue 3 + Element Plus) - 课堂教学 + 请假管理
├── mp-weixin/       # 微信小程序前端 - 课堂教学 + 请假管理
└── PROJECT_PLAN.md  # 项目计划书
```

## 功能模块

### Web端（浏览器访问）
- **教师端**: 课程列表、课堂座位表、考勤管理、课堂互动（消息/举手）、请假审批
- **学生端**: 当前课程、课堂报到、课堂互动（消息/举手）、请假申请、请假记录查看
- **辅导员端**: 按学生/班级/专业/年级查看考勤统计、跨专业对比
- **领导端（分院长/院长）**: 请假审批（多级审批流程）

### 微信小程序端
- **教师端**: 课堂管理（学生考勤列表）、请假审批
- **学生端**: 课堂报到、课堂互动（举手/消息）、请假申请、请假记录
- **辅导员端**: 考勤统计查询（按学生/班级/专业）
- **领导端**: 请假审批（分院长/院长）

## 快速开始

### 1. 后端
```bash
cd server
cp .env.example .env   # 按本机数据库信息填写
npm install
npm run dev
# 服务运行在 http://localhost:3000
```

### 2. Web前端
```bash
cd web
npm install
npm run dev
# 访问 http://localhost:5173
```

### 3. 小程序端
```bash
cd mp-weixin
npm install
# H5开发（浏览器预览）
npm run dev:h5
# 微信小程序开发
npm run dev:mp-weixin
```

### 4. 多角色同屏演示（多端口）
```bash
cd web
npm run dev:roles                                  # 默认 5173 教师 / 5174 学生 / 5175 辅导员 / 5176 分院长
npm run dev:roles -- teacher student1 student2      # 自选角色，只起课堂互动需要的三个端口
npm run dev:roles -- --all --base 6100 --no-open    # 全部 7 个角色、换起始端口、不自动开浏览器
```

每个端口是独立 origin，`localStorage` 里的 token 互不覆盖，因此同一浏览器多窗口登录不同角色不会顶号；实时事件仍走同一 Socket.IO 服务的 `classroom_{scheduleId}` 房间，一端举手另一端立刻高亮。账号已由 `?as=<账号>` 自动填入登录页，Ctrl+C 一次关掉全部端口。

## 测试账号

| 角色 | 账号 | 密码 |
|------|------|------|
| 学生 | 2018001 | 123456 |
| 教师 | T001 | 123456 |
| 辅导员 | C001 | 123456 |
| 分院长 | D001 | 123456 |
| 院长 | P001 | 123456 |

## 技术栈

- **后端**: Node.js, Express, SQLite (better-sqlite3), Socket.IO, JWT, bcryptjs
- **Web前端**: Vue 3, Element Plus, Pinia, Vue Router, Socket.IO Client
- **小程序**: UniApp (Vue 3), 支持微信小程序 + H5

## 请假审批流程

1. **一天内请假**: 学生申请 → 教师审批
2. **两天内请假**: 学生申请 → 教师审批
3. **两天以上请假**: 学生申请 → 教师审批 → 分院长审批
4. **休学**: 学生申请 → 教师审批 → 分院长审批 → 院长审批
