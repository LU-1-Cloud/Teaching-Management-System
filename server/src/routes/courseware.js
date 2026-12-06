const express = require('express');
const router = express.Router();
const path = require('path');
const multer = require('multer');
const db = require('../config/db');
const auth = require('../middleware/auth');

const MAX_SIZE = 20 * 1024 * 1024;
const MAX_PER_SCHEDULE = 20;

const ALLOW_TYPE = {
  '.pdf': 'application/pdf',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.txt': 'text/plain',
  '.zip': 'application/zip'
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SIZE, files: 1 }
});

function pickSchedule(scheduleId) {
  return db.prepare('SELECT id, teacher_id, class_id FROM schedules WHERE id = ?').get(scheduleId);
}

function canAccess(user, schedule) {
  if (!schedule) return false;
  if (user.role === 'teacher') return schedule.teacher_id === user.id;
  if (user.role === 'student') return schedule.class_id === user.class_id;
  return false;
}

// 落库名不带用户可控的路径分隔符，下载时只按记录 id 取，不参与文件系统操作
// busboy 对不带 filename* 的原始 UTF-8 文件名按 latin1 解码，先还原再清洗，否则中文名会退化成下划线
function decodeFileName(raw) {
  const name = String(raw || '');
  if (!/[\u0080-\u00ff]/.test(name)) return name;
  const fixed = Buffer.from(name, 'latin1').toString('utf8');
  return fixed.includes('\uFFFD') ? name : fixed;
}

function safeFileName(raw) {
  const base = path.basename(decodeFileName(raw)).replace(/[^\w一-龥. -]/g, '_').slice(0, 120);
  return base || 'courseware';
}

const LIST_FIELDS = `
  SELECT cw.id, cw.schedule_id, cw.teacher_id, cw.title, cw.file_name, cw.mime_type,
         cw.file_size, cw.remark, cw.created_at, cw.updated_at, t.name AS teacher_name
  FROM courseware cw
  JOIN teachers t ON cw.teacher_id = t.id
`;

router.get('/list', auth(['teacher', 'student']), (req, res) => {
  try {
    const scheduleId = parseInt(req.query.schedule_id);
    if (!scheduleId) return res.status(400).json({ code: 400, message: '请提供课次' });

    const schedule = pickSchedule(scheduleId);
    if (!canAccess(req.user, schedule)) {
      return res.status(403).json({ code: 403, message: '无权查看该课次的课件' });
    }

    const rows = db.prepare(`${LIST_FIELDS} WHERE cw.schedule_id = ? ORDER BY cw.id DESC`).all(scheduleId);
    res.json({ code: 200, data: rows });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.post('/', auth(['teacher']), upload.single('file'), (req, res) => {
  try {
    const scheduleId = parseInt(req.body.schedule_id);
    const title = String(req.body.title || '').trim();
    if (!scheduleId) return res.status(400).json({ code: 400, message: '请提供课次' });
    if (!title) return res.status(400).json({ code: 400, message: '课件名称不能为空' });
    if (title.length > 100) return res.status(400).json({ code: 400, message: '课件名称不能超过 100 字' });
    if (!req.file) return res.status(400).json({ code: 400, message: '请选择课件文件' });

    const ext = path.extname(req.file.originalname).toLowerCase();
    if (!ALLOW_TYPE[ext]) {
      return res.status(400).json({ code: 400, message: '仅支持 pdf / ppt / pptx / doc / docx / xls / xlsx / txt / zip' });
    }

    const schedule = pickSchedule(scheduleId);
    if (schedule?.teacher_id !== req.user.id) {
      return res.status(403).json({ code: 403, message: '无权操作该课次' });
    }

    const count = db.prepare('SELECT COUNT(*) AS cnt FROM courseware WHERE schedule_id = ?').get(scheduleId).cnt;
    if (count >= MAX_PER_SCHEDULE) {
      return res.status(400).json({ code: 400, message: `该课次最多保存 ${MAX_PER_SCHEDULE} 个课件` });
    }

    const info = db.prepare(`
      INSERT INTO courseware (schedule_id, teacher_id, title, file_name, mime_type, file_size, content, remark)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      scheduleId,
      req.user.id,
      title,
      safeFileName(req.file.originalname),
      ALLOW_TYPE[ext],
      req.file.size,
      req.file.buffer,
      String(req.body.remark || '').trim().slice(0, 200) || null
    );

    const row = db.prepare(`${LIST_FIELDS} WHERE cw.id = ?`).get(info.lastInsertRowid);
    res.json({ code: 200, message: '课件已保存到数据库', data: row });
  } catch (err) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ code: 400, message: '课件不能超过 20MB' });
    }
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.put('/:id', auth(['teacher']), upload.single('file'), (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const row = db.prepare('SELECT * FROM courseware WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ code: 404, message: '课件不存在' });
    if (row.teacher_id !== req.user.id) {
      return res.status(403).json({ code: 403, message: '只能修改自己上传的课件' });
    }

    const title = req.body.title === undefined ? row.title : String(req.body.title).trim();
    if (!title) return res.status(400).json({ code: 400, message: '课件名称不能为空' });
    if (title.length > 100) return res.status(400).json({ code: 400, message: '课件名称不能超过 100 字' });
    const remark = req.body.remark === undefined
      ? row.remark
      : String(req.body.remark).trim().slice(0, 200) || null;

    let file = null;
    if (req.file) {
      const ext = path.extname(req.file.originalname).toLowerCase();
      if (!ALLOW_TYPE[ext]) {
        return res.status(400).json({ code: 400, message: '仅支持 pdf / ppt / pptx / doc / docx / xls / xlsx / txt / zip' });
      }
      file = { name: safeFileName(req.file.originalname), mime: ALLOW_TYPE[ext], size: req.file.size, buffer: req.file.buffer };
    }

    if (file) {
      db.prepare(`
        UPDATE courseware
        SET title = ?, remark = ?, file_name = ?, mime_type = ?, file_size = ?, content = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(title, remark, file.name, file.mime, file.size, file.buffer, id);
    } else {
      db.prepare(`
        UPDATE courseware SET title = ?, remark = ?, updated_at = datetime('now') WHERE id = ?
      `).run(title, remark, id);
    }

    const data = db.prepare(`${LIST_FIELDS} WHERE cw.id = ?`).get(id);
    res.json({ code: 200, message: '课件已更新', data });
  } catch (err) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ code: 400, message: '课件不能超过 20MB' });
    }
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/:id/download', auth(['teacher', 'student']), (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const row = db.prepare('SELECT * FROM courseware WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ code: 404, message: '课件不存在' });
    if (!canAccess(req.user, pickSchedule(row.schedule_id))) {
      return res.status(403).json({ code: 403, message: '无权下载该课件' });
    }

    const buffer = Buffer.isBuffer(row.content) ? row.content : Buffer.from(row.content);
    const fallback = row.file_name.replace(/[^\w.-]/g, '_');
    res.setHeader('Content-Type', row.mime_type);
    res.setHeader('Content-Length', buffer.length);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(row.file_name)}`
    );
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.delete('/:id', auth(['teacher']), (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const row = db.prepare('SELECT teacher_id FROM courseware WHERE id = ?').get(id);
    if (!row) return res.status(404).json({ code: 404, message: '课件不存在' });
    if (row.teacher_id !== req.user.id) {
      return res.status(403).json({ code: 403, message: '只能删除自己上传的课件' });
    }

    db.prepare('DELETE FROM courseware WHERE id = ?').run(id);
    res.json({ code: 200, message: '课件已删除' });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

module.exports = router;
