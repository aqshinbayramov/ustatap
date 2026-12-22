const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { authenticate, JWT_SECRET } = require('../middleware/auth');
const { generateOtpCode, sendEmailOtp, sendSmsOtp } = require('../utils/otpService');

const router = express.Router();

function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email || null, role: user.role },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

async function issueOtpForUser(user, channel) {
  const normalizedChannel = channel === 'EMAIL' ? 'EMAIL' : 'SMS';
  const target = normalizedChannel === 'EMAIL' ? user.email : user.phone;

  if (!target) {
    throw new Error('Seçilmiş təsdiqləmə metodu üçün əlaqə məlumatı mövcud deyil.');
  }

  const code = generateOtpCode();
  const expiresAt = new Date(Date.now() + 2 * 60 * 1000); // 2 dəqiqə

  await pool.query('DELETE FROM otp_verifications WHERE user_id = $1', [user.id]);
  await pool.query(
    `INSERT INTO otp_verifications (user_id, channel, target, code, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [user.id, normalizedChannel, target, code, expiresAt]
  );

  if (normalizedChannel === 'EMAIL') {
    const result = await sendEmailOtp(target, code, user.first_name);
    return { channel: 'EMAIL', target, ...result };
  } else {
    const result = await sendSmsOtp(target, code);
    return { channel: 'SMS', target, ...result };
  }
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
      const existing = await pool.query('SELECT id, is_verified FROM users WHERE email = $1', [
        normalizedEmail,
      ]);
      if (existing.rows.length > 0) {
        if (existing.rows[0].is_verified === false) {
          // Əvvəlki yarımçıq qeydiyyatı silirik ki, istifadəçi yenidən qeydiyyatdan keçə bilsin
          await pool.query('DELETE FROM users WHERE id = $1', [existing.rows[0].id]);
        } else {
          return res.status(409).json({ message: 'Bu e-poçt ünvanı artıq qeydiyyatdan keçib.' });
        }
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const combinedFullName = `${cleanFirstName} ${cleanLastName}`;
    const emailToSave = normalizedEmail || null;

    const userRes = await pool.query(
      `INSERT INTO users (first_name, last_name, full_name, email, password_hash, role, phone, city, is_verified)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE)
       RETURNING id, first_name, last_name, full_name, email, role, phone, city, is_blocked, is_verified`,
      [
        cleanFirstName,
        cleanLastName,
        combinedFullName,
        emailToSave,
        passwordHash,
        role,
        cleanPhone,
        cleanCity,
      ]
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

    if (!emailToSave) {
      const otpInfo = await issueOtpForUser(newUser, 'SMS');
      return res.status(201).json({
        requiresVerification: true,
        canChooseChannel: false,
        userId: newUser.id,
        email: null,
        phone: newUser.phone,
        activeChannel: 'SMS',
        target: otpInfo.target,
        devCode: otpInfo.devCode || null,
        message: 'Mobil nömrənizə 6 rəqəmli təsdiq kodu göndərildi.',
      });
    }

    return res.status(201).json({
      requiresVerification: true,
      canChooseChannel: true,
      userId: newUser.id,
      email: newUser.email,
      phone: newUser.phone,
      activeChannel: null,
      message: 'Təsdiqləmə metodunu seçin (E-poçt və ya SMS).',
    });
  } catch (err) {
    console.error('Qeydiyyat xətası:', err);
    res.status(500).json({ message: 'Server xətası baş verdi.' });
  }
});

// OTP ekranında səhv yazılmış e-poçt və ya mobil nömrəni düzəlt
router.patch('/update-contact', async (req, res) => {
  try {
    const { userId, email, phone } = req.body;
    if (!userId) {
      return res.status(400).json({ message: 'İstifadəçi məlumatı tapılmadı.' });
    }

    const userRes = await pool.query(
      'SELECT id, first_name, email, phone, is_verified FROM users WHERE id = $1',
      [userId]
    );

    if (userRes.rows.length === 0) {
      return res.status(404).json({ message: 'İstifadəçi tapılmadı.' });
    }

    const user = userRes.rows[0];
    if (user.is_verified) {
      return res.status(400).json({ message: 'Bu hesab artıq təsdiqlənib.' });
    }

    const normalizedEmail = (email || '').trim().toLowerCase();
    const cleanPhone = (phone || '').trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (normalizedEmail && !emailRegex.test(normalizedEmail)) {
      return res.status(400).json({ message: 'Düzgün e-poçt ünvanı daxil edin.' });
    }

    if (!cleanPhone) {
      return res.status(400).json({ message: 'Mobil nömrə boş buraxıla bilməz.' });
    }

    if (normalizedEmail) {
      const conflict = await pool.query(
        'SELECT id, is_verified FROM users WHERE email = $1 AND id != $2',
        [normalizedEmail, userId]
      );
      if (conflict.rows.length > 0) {
        if (conflict.rows[0].is_verified === false) {
          await pool.query('DELETE FROM users WHERE id = $1', [conflict.rows[0].id]);
        } else {
          return res.status(409).json({ message: 'Bu e-poçt ünvanı artıq başqa hesabda istifadə olunur.' });
        }
      }
    }

    const emailToSave = normalizedEmail || null;

    const updatedRes = await pool.query(
      `UPDATE users
       SET email = $1, phone = $2
       WHERE id = $3
       RETURNING id, first_name, email, phone`,
      [emailToSave, cleanPhone, userId]
    );

    const updatedUser = updatedRes.rows[0];
    await pool.query('DELETE FROM otp_verifications WHERE user_id = $1', [userId]);

    if (!emailToSave) {
      const otpInfo = await issueOtpForUser(updatedUser, 'SMS');
      return res.json({
        canChooseChannel: false,
        userId: updatedUser.id,
        email: null,
        phone: updatedUser.phone,
        activeChannel: 'SMS',
        target: otpInfo.target,
        devCode: otpInfo.devCode || null,
        message: 'Əlaqə məlumatı yeniləndi və yeni SMS kodu göndərildi.',
      });
    }

    return res.json({
      canChooseChannel: true,
      userId: updatedUser.id,
      email: updatedUser.email,
      phone: updatedUser.phone,
      activeChannel: null,
      target: '',
      devCode: null,
      message: 'Əlaqə məlumatı yeniləndi. Zəhmət olmasa təsdiqləmə metodunu seçin.',
    });
  } catch (err) {
    console.error('Əlaqə yeniləmə xətası:', err);
    res.status(500).json({ message: 'Əlaqə məlumatları yenilənərkən xəta baş verdi.' });
  }
});

// Seçilmiş kanala (EMAIL və ya SMS) OTP göndər / yenidən göndər
router.post('/send-otp', async (req, res) => {
  try {
    const { userId, channel } = req.body;
    if (!userId || !['EMAIL', 'SMS'].includes(channel)) {
      return res.status(400).json({ message: 'İstifadəçi və təsdiqləmə kanalı düzgün seçilməyib.' });
    }

    const { rows } = await pool.query(
      'SELECT id, first_name, email, phone, is_verified FROM users WHERE id = $1',
      [userId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'İstifadəçi tapılmadı.' });
    }

    const user = rows[0];
    if (user.is_verified) {
      return res.status(400).json({ message: 'Bu hesab artıq təsdiqlənib.' });
    }

    if (channel === 'EMAIL' && !user.email) {
      return res.status(400).json({ message: 'Bu hesabda e-poçt ünvanı qeyd olunmayıb.' });
    }

    const otpInfo = await issueOtpForUser(user, channel);

    res.json({
      activeChannel: otpInfo.channel,
      target: otpInfo.target,
      devCode: otpInfo.devCode || null,
      message:
        otpInfo.channel === 'EMAIL'
          ? `${otpInfo.target} ünvanına 6 rəqəmli kod göndərildi.`
          : `${otpInfo.target} nömrəsinə 6 rəqəmli SMS kod göndərildi.`,
    });
  } catch (err) {
    console.error('OTP göndərmə xətası:', err);
    res.status(500).json({ message: 'Təsdiq kodu göndərilərkən xəta baş verdi.' });
  }
});

// OTP Kodunu Təsdiqlə və Hesaba Daxil Ol
router.post('/verify-otp', async (req, res) => {
  try {
    const { userId, code } = req.body;
    const cleanCode = String(code || '').trim();

    if (!userId || !cleanCode) {
      return res.status(400).json({ message: '6 rəqəmli təsdiq kodunu daxil edin.' });
    }

    const otpRes = await pool.query(
      `SELECT * FROM otp_verifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [userId]
    );

    if (otpRes.rows.length === 0) {
      return res.status(400).json({ message: 'Aktiv təsdiq kodu tapılmadı. Yenidən kod istəyin.' });
    }

    const otpRecord = otpRes.rows[0];

    if (new Date(otpRecord.expires_at) < new Date()) {
      return res.status(400).json({ message: 'Kodun etibarlılıq müddəti bitib. Yeni kod göndərin.' });
    }

    if (otpRecord.code !== cleanCode) {
      return res.status(400).json({ message: 'Daxil etdiyiniz təsdiq kodu yanlışdır.' });
    }

    await pool.query('DELETE FROM otp_verifications WHERE user_id = $1', [userId]);

    const userRes = await pool.query(
      `UPDATE users
       SET is_verified = TRUE, verified_via = $1
       WHERE id = $2
       RETURNING id, first_name, last_name, full_name, email, role, phone, city, is_blocked, is_verified, verified_via`,
      [otpRecord.channel, userId]
    );

    const verifiedUser = userRes.rows[0];
    const token = signToken(verifiedUser);

    res.json({ token, user: verifiedUser });
  } catch (err) {
    console.error('OTP təsdiqləmə xətası:', err);
    res.status(500).json({ message: 'Təsdiqləmə zamanı server xətası baş verdi.' });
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

    if (matchedUser.is_verified === false) {
      if (!matchedUser.email) {
        const otpInfo = await issueOtpForUser(matchedUser, 'SMS');
        return res.status(200).json({
          requiresVerification: true,
          canChooseChannel: false,
          userId: matchedUser.id,
          email: null,
          phone: matchedUser.phone,
          activeChannel: 'SMS',
          target: otpInfo.target,
          devCode: otpInfo.devCode || null,
          message: 'Hesabınız hələ təsdiqlənməyib. Mobil nömrənizə kod göndərildi.',
        });
      }

      return res.status(200).json({
        requiresVerification: true,
        canChooseChannel: true,
        userId: matchedUser.id,
        email: matchedUser.email,
        phone: matchedUser.phone,
        activeChannel: null,
        message: 'Hesabınızı aktivləşdirmək üçün təsdiqləmə metodunu seçin.',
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
      is_verified: matchedUser.is_verified,
      verified_via: matchedUser.verified_via,
    };

    const token = signToken(safeUser);
    res.json({ token, user: safeUser });
  } catch (err) {
    console.error('Giriş xətası:', err);
    res.status(500).json({ message: 'Server xətası baş verdi.' });
  }
});

// Köhnə admin giriş endpoint-i bağlanıb (yeni sistem: /api/admin-auth/login)
router.post('/admin-login', (req, res) => {
  return res.status(404).json({ message: 'Not Found' });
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