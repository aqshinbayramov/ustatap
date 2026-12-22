const jwt = require('jsonwebtoken');
const pool = require('../db');

const JWT_SECRET = process.env.JWT_SECRET || 'ustatap_default_secret_key_2026';

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Giriş tələb olunur (Token tapılmadı).' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, JWT_SECRET);

    const { rows } = await pool.query(
      'SELECT id, full_name, email, role, phone, city, is_blocked FROM users WHERE id = $1',
      [decoded.id]
    );

    if (rows.length === 0) {
      return res.status(401).json({ message: 'İstifadəçi hesabı tapılmadı.' });
    }

    const user = rows[0];
    if (user.is_blocked) {
      return res.status(403).json({
        message: 'Hesabınız administrator tərəfindən bloklanıb. Sistemdən istifadə məhdudlaşdırılıb.',
      });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ message: 'Sessiya bitib və ya token etibarsızdır.' });
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        message: 'Bu əməliyyat üçün icazəniz yoxdur (403 Forbidden).',
      });
    }
    next();
  };
}

module.exports = { authenticate, requireRole, JWT_SECRET };