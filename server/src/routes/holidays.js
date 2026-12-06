const express = require('express');
const router = express.Router();
const db = require('../config/db');
const auth = require('../middleware/auth');

function isWeekend(dateStr) {
  const d = new Date(dateStr);
  const day = d.getDay();
  return day === 0 || day === 6;
}

function isHoliday(dateStr) {
  const row = db.prepare("SELECT type FROM holidays WHERE date = ?").get(dateStr);
  if (!row) return false;
  return row.type === 'holiday';
}

function isWorkday(dateStr) {
  const row = db.prepare("SELECT type FROM holidays WHERE date = ?").get(dateStr);
  if (row) return row.type === 'workday';
  const d = new Date(dateStr);
  const day = d.getDay();
  return day >= 1 && day <= 5;
}

function getWorkingDaysBetween(startDate, endDate) {
  const start = new Date(startDate);
  const end = new Date(endDate);
  let count = 0;
  const current = new Date(start);
  while (current <= end) {
    const dateStr = current.toISOString().slice(0, 10);
    if (isWorkday(dateStr)) count++;
    current.setDate(current.getDate() + 1);
  }
  return count;
}

function getWorkingDaysFrom(startDate, numDays) {
  const start = new Date(startDate);
  let workdays = 0;
  let calendarDays = 0;
  const current = new Date(start);
  const dates = [];
  while (workdays < numDays) {
    const dateStr = current.toISOString().slice(0, 10);
    if (isWorkday(dateStr)) {
      workdays++;
      dates.push(dateStr);
    }
    current.setDate(current.getDate() + 1);
    calendarDays++;
  }
  return { calendarDays, workdays: dates, endDate: dates[dates.length - 1] };
}

router.get('/', auth(), (req, res) => {
  try {
    const { year, type } = req.query;
    let sql = 'SELECT * FROM holidays WHERE 1=1';
    const params = [];
    if (year) { sql += ' AND year = ?'; params.push(parseInt(year)); }
    if (type) { sql += ' AND type = ?'; params.push(type); }
    sql += ' ORDER BY date';
    const rows = db.prepare(sql).all(...params);
    res.json({ code: 200, data: rows });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.get('/check', auth(), (req, res) => {
  try {
    const { start_date, end_date, duration_days } = req.query;
    if (start_date && end_date) {
      const workdays = getWorkingDaysBetween(start_date, end_date);
      const allDates = [];
      const current = new Date(start_date);
      const end = new Date(end_date);
      while (current <= end) {
        const dateStr = current.toISOString().slice(0, 10);
        allDates.push({
          date: dateStr,
          isWorkday: isWorkday(dateStr),
          isWeekend: isWeekend(dateStr),
          isHoliday: isHoliday(dateStr),
          holidayName: isHoliday(dateStr) ? (db.prepare("SELECT name FROM holidays WHERE date = ?").get(dateStr)?.name || '') : ''
        });
        current.setDate(current.getDate() + 1);
      }
      res.json({ code: 200, data: { workdays, totalDays: allDates.length, dates: allDates } });
    } else if (start_date && duration_days) {
      const result = getWorkingDaysFrom(start_date, parseInt(duration_days));
      res.json({ code: 200, data: result });
    } else {
      res.json({ code: 400, message: '请提供 start_date+end_date 或 start_date+duration_days' });
    }
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.post('/', auth(['admin', 'counselor']), (req, res) => {
  try {
    const { date, name, type, year } = req.body;
    if (!date || !name) return res.status(400).json({ code: 400, message: '日期和名称必填' });
    const y = year || new Date(date).getFullYear();
    db.prepare('INSERT OR REPLACE INTO holidays (date, name, type, year) VALUES (?, ?, ?, ?)')
      .run(date, name, type || 'holiday', y);
    res.json({ code: 200, message: '添加成功' });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

router.delete('/:id', auth(['admin', 'counselor']), (req, res) => {
  try {
    db.prepare('DELETE FROM holidays WHERE id = ?').run(parseInt(req.params.id));
    res.json({ code: 200, message: '已删除' });
  } catch (err) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

module.exports = router;
module.exports.isWeekend = isWeekend;
module.exports.isHoliday = isHoliday;
module.exports.isWorkday = isWorkday;
module.exports.getWorkingDaysFrom = getWorkingDaysFrom;
