const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const auth = require('../middleware/auth');

const UPLOAD_ROOT = path.resolve(__dirname, '../../uploads');
const LEAVE_DIR = path.join(UPLOAD_ROOT, 'leave');
fs.mkdirSync(LEAVE_DIR, { recursive: true });

// 只接受图片，扩展名由服务端按 mime 生成，避免任意文件名与可执行后缀
const IMAGE_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/bmp': '.bmp'
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, LEAVE_DIR),
  filename: (req, file, cb) => {
    const name = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${IMAGE_EXT[file.mimetype]}`;
    cb(null, name);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!IMAGE_EXT[file.mimetype]) {
      const err = new Error('仅支持 jpg / png / gif / webp / bmp 图片');
      err.code = 'UNSUPPORTED_IMAGE';
      return cb(err);
    }
    cb(null, true);
  }
});

router.post('/leave', auth(['student']), (req, res) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      const tooLarge = err.code === 'LIMIT_FILE_SIZE';
      return res.status(400).json({
        code: 400,
        message: tooLarge ? '图片不能超过 5MB' : err.message || '图片上传失败'
      });
    }
    if (!req.file) return res.status(400).json({ code: 400, message: '请选择图片文件' });

    res.json({
      code: 200,
      message: '上传成功',
      data: {
        url: `/uploads/leave/${req.file.filename}`,
        size: req.file.size
      }
    });
  });
});

module.exports = { router, UPLOAD_ROOT };
