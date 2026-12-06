const jwt = require('jsonwebtoken');
require('dotenv').config();

module.exports = (allowedRoles) => {
  return (req, res, next) => {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) {
      return res.status(401).json({ code: 401, message: '未登录' });
    }
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      if (allowedRoles && !allowedRoles.includes(decoded.role)) {
        return res.status(403).json({ code: 403, message: '无权限' });
      }
      req.user = decoded;
      next();
    } catch (err) {
      return res.status(401).json({ code: 401, message: '登录已过期' });
    }
  };
};
