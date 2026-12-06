const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const auth = require('../middleware/auth');
require('dotenv').config();

router.post('/login', (req, res) => {
  try {
    const { account, password, role } = req.body;
    let table, noField;
    switch (role) {
      case 'student': table = 'students'; noField = 'student_no'; break;
      case 'teacher': table = 'teachers'; noField = 'teacher_no'; break;
      case 'counselor': table = 'counselors'; noField = 'counselor_no'; break;
      case 'admin': table = 'admins'; noField = 'admin_no'; break;
      default: return res.status(400).json({ code: 400, message: '无效角色' });
    }
    const user = db.prepare(`SELECT * FROM ${table} WHERE ${noField} = ?`).get(account);
    if (!user) return res.status(401).json({ code: 401, message: '账号不存在' });

    const valid = bcrypt.compareSync(password, user.password);
    if (!valid) return res.status(401).json({ code: 401, message: '密码错误' });

    const payload = {
      id: user.id, name: user.name, role,
      ...(user.class_id && { class_id: user.class_id }),
      ...(user.department_id && { department_id: user.department_id })
    };
    const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '24h' });
    res.json({ code: 200, message: '登录成功', data: { token, user: { id: user.id, name: user.name, role, account } } });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/profile', auth(), (req, res) => {
  try {
    const { id, role } = req.user;
    let table;
    switch (role) {
      case 'student': table = 'students'; break;
      case 'teacher': table = 'teachers'; break;
      case 'counselor': table = 'counselors'; break;
      case 'admin': table = 'admins'; break;
    }
    const user = db.prepare(`SELECT id, name FROM ${table} WHERE id = ?`).get(id);
    res.json({ code: 200, data: user });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

module.exports = router;
