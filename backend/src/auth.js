const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { authenticate, JWT_SECRET } = require('../middleware/auth');

const router = express.Router();

function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email || null, role: user.role },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

// İctimai Qeydiyyat: Yalnız CUSTOMER və MASTER icazəlidir
router.post('/register', async (req, res) => {
  try {
    const {
      first_name,
      last_name,
      email,
      password,
      confirm_password,
      role,
      phone,
      city,
      specialty,
      service_areas,
      whatsapp,
      experience_years,
      bio,
    } = req.body;

    const cleanFirstName = (first_name || '').trim();
    const cleanLastName = (last_name || '').trim();

    if (!cleanFirstName || !cleanLastName) {
      return res.status(400).json({ message: 'Ad və Soyad mütləq doldurulmalıdır.' });
    }

    // E-poçt könüllüdür: yazılıbsa formatı və təkrarlanmaması yoxlanılır, boşdursa NULL yazılır
    const normalizedEmail = (email || '').trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (normalizedEmail && !emailRegex.test(normalizedEmail)) {
      return res.status(400).json({ message: 'Düzgün e-poçt ünvanı daxil edin.' });
    }

    if (!['CUSTOMER', 'MASTER'].includes(role)) {
      return res.status(403).json({
        message: 'Qeydiyyat zamanı yalnız Müştəri və ya Usta rolu seçilə bilər.',
      });
    }

    if (!password || typeof password !== 'string') {
      return res.status(400).json({ message: 'Şifrə mütləq daxil edilməlidir.' });
    }

    if (password.length < 8) {
      return res.status(400).json({ message: 'Şifrə minimum 8 simvoldan ibarət olmalıdır.' });
    }

    if (!/[A-ZƏÖÜĞÇŞİ]/.test(password)) {
      return res.status(400).json({ message: 'Şifrədə ən azı 1 böyük hərf olmalıdır.' });
    }

    if (!/[a-zəöüğçşıi]/.test(password)) {
      return res.status(400).json({ message: 'Şifrədə ən azı 1 kiçik hərf olmalıdır.' });
    }

    if (!/[0-9]/.test(password)) {
      return res.status(400).json({ message: 'Şifrədə ən azı 1 rəqəm olmalıdır.' });
    }

    if (confirm_password !== undefined && password !== confirm_password) {
      return res.status(400).json({ message: 'Şifrə və şifrə təsdiqi eyni deyil.' });
    }

    const cleanPhone = (phone || '').trim();
    const cleanCity = (city || '').trim();

    if (!cleanPhone) {
      return res.status(400).json({ message: 'Telefon nömrəsi mütləq doldurulmalıdır.' });
    }

    if (!cleanCity) {
      return res.status(400).json({ message: 'Şəhər / Rayon mütləq seçilməlidir.' });
    }

    const cleanSpecialty = (specialty || '').trim();
    const cleanServiceAreas = (service_areas || '').trim();
    const expNum = Number(experience_years);

    if (role === 'MASTER') {
      if (!cleanSpecialty) {
        return res.status(400).json({ message: 'Əsas ixtisas mütləq seçilməlidir.' });
      }
      if (!experience_years || Number.isNaN(expNum) || expNum < 1 || expNum > 60) {
        return res.status(400).json({ message: 'Təcrübə ili (minimum 1 il) mütləq daxil edilməlidir.' });
      }
      if (!cleanServiceAreas) {
        return res.status(400).json({ message: 'Xidmət göstərdiyiniz ərazilər mütləq doldurulmalıdır.' });
      }
    }

    if (normalizedEmail) {
      const existing = await pool.query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
      if (existing.rows.length > 0) {
        return res.status(409).json({ message: 'Bu e-poçt ünvanı artıq qeydiyyatdan keçib.' });
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const combinedFullName = `${cleanFirstName} ${cleanLastName}`;
    const emailToSave = normalizedEmail || null;

    const userRes = await pool.query(
      `INSERT INTO users (first_name, last_name, full_name, email, password_hash, role, phone, city)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, first_name, last_name, full_name, email, role, phone, city, is_blocked`,
      [cleanFirstName, cleanLastName, combinedFullName, emailToSave, passwordHash, role, cleanPhone, cleanCity]
    );

    const newUser = userRes.rows[0];

    if (role === 'MASTER') {
      await pool.query(
        `INSERT INTO master_profiles (user_id, specialty, service_areas, whatsapp, experience_years, bio)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          newUser.id,
          cleanSpecialty,
          cleanServiceAreas,
          (whatsapp || cleanPhone).trim(),
          expNum,
          (bio || '').trim(),
        ]
      );
    }

    const token = signToken(newUser);
    res.status(201).json({ token, user: newUser });
  } catch (err) {
    console.error('Qeydiyyat xətası:', err);
    res.status(500).json({ message: 'Server xətası baş verdi.' });
  }
});

// İctimai Giriş (E-poçt və ya Telefon nömrəsi ilə)
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ message: 'E-poçt (və ya telefon) və şifrəni daxil edin.' });
    }

    const identifier = email.trim();
    let candidateUsers = [];

    if (identifier.includes('@')) {
      const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [
        identifier.toLowerCase(),
      ]);
      candidateUsers = rows;
    } else {
      const digits = identifier.replace(/\D/g, '');
      if (digits.length >= 7) {
        const { rows } = await pool.query(
          `SELECT * FROM users
           WHERE role != 'ADMIN'
             AND (
               phone = $1
               OR (
                 LENGTH($2) >= 9
                 AND RIGHT(regexp_replace(COALESCE(phone, ''), '\\D', '', 'g'), 9) = RIGHT($2, 9)
               )
               OR regexp_replace(COALESCE(phone, ''), '\\D', '', 'g') = $2
             )`,
          [identifier, digits]
        );
        candidateUsers = rows;
      }
    }

    if (candidateUsers.length === 0) {
      return res.status(401).json({ message: 'Məlumatlar və ya şifrə yanlışdır.' });
    }

    let matchedUser = null;
    for (const u of candidateUsers) {
      if (u.role === 'ADMIN') continue;
      const ok = await bcrypt.compare(password, u.password_hash);
      if (ok) {
        matchedUser = u;
        break;
      }
    }

    if (!matchedUser) {
      return res.status(401).json({ message: 'Məlumatlar və ya şifrə yanlışdır.' });
    }

    if (matchedUser.is_blocked) {
      return res.status(403).json({
        message: 'Hesabınız qaydaları pozduğuna görə administrator tərəfindən bloklanıb.',
      });
    }

    const safeUser = {
      id: matchedUser.id,
      first_name: matchedUser.first_name,
      last_name: matchedUser.last_name,
      full_name: matchedUser.full_name,
      email: matchedUser.email,
      role: matchedUser.role,
      phone: matchedUser.phone,
      city: matchedUser.city,
      is_blocked: matchedUser.is_blocked,
    };

    const token = signToken(safeUser);
    res.json({ token, user: safeUser });
  } catch (err) {
    console.error('Giriş xətası:', err);
    res.status(500).json({ message: 'Server xətası baş verdi.' });
  }
});

// Gizli Admin Giriş Endpoint-i
router.post('/admin-login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ message: 'Admin e-poçtu və şifrəsi tələb olunur.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const { rows } = await pool.query(
      "SELECT * FROM users WHERE email = $1 AND role = 'ADMIN'",
      [normalizedEmail]
    );

    if (rows.length === 0) {
      return res.status(403).json({ message: 'Administrator icazəsi rədd edildi.' });
    }

    const admin = rows[0];
    const isMatch = await bcrypt.compare(password, admin.password_hash);
    if (!isMatch) {
      return res.status(403).json({ message: 'Administrator şifrəsi yanlışdır.' });
    }

    const safeAdmin = {
      id: admin.id,
      first_name: admin.first_name,
      last_name: admin.last_name,
      full_name: admin.full_name,
      email: admin.email,
      role: admin.role,
      phone: admin.phone,
      city: admin.city,
    };

    const token = signToken(safeAdmin);
    res.json({ token, user: safeAdmin });
  } catch (err) {
    console.error('Admin giriş xətası:', err);
    res.status(500).json({ message: 'Server xətası baş verdi.' });
  }
});

// Cari istifadəçi məlumatı
router.get('/me', authenticate, async (req, res) => {
  try {
    let profile = null;
    if (req.user.role === 'MASTER') {
      const pRes = await pool.query('SELECT * FROM master_profiles WHERE user_id = $1', [
        req.user.id,
      ]);
      profile = pRes.rows[0] || null;
    }
    res.json({ user: req.user, masterProfile: profile });
  } catch (err) {
    res.status(500).json({ message: 'Məlumat alınarkən xəta baş verdi.' });
  }
});

module.exports = router;