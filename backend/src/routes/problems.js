const express = require('express');
const fs = require('fs');
const path = require('path');
const pool = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { upload, uploadsDir } = require('../middleware/upload');

const router = express.Router();

function removeLocalFile(mediaUrl) {
  if (!mediaUrl || !mediaUrl.startsWith('/uploads/') || mediaUrl.startsWith('/uploads/seed/')) {
    return;
  }
  const fullPath = path.join(uploadsDir, path.basename(mediaUrl));
  if (fs.existsSync(fullPath)) {
    fs.unlinkSync(fullPath);
  }
}

// Bütün problemləri filtrlə gətir (bloklanmamış istifadəçilərin)
router.get('/', async (req, res) => {
  try {
    const { category, city, status, q } = req.query;
    const conditions = ['u.is_blocked = FALSE'];
    const params = [];

    if (category && category !== 'Hamısı') {
      params.push(category);
      conditions.push(`p.category = $${params.length}`);
    }

    if (city && city.trim() !== '') {
      params.push(`%${city.trim()}%`);
      conditions.push(`p.city ILIKE $${params.length}`);
    }

    if (status && status !== 'ALL') {
      params.push(status);
      conditions.push(`p.status = $${params.length}`);
    }

    if (q && q.trim() !== '') {
      params.push(`%${q.trim()}%`);
      conditions.push(`(p.title ILIKE $${params.length} OR p.description ILIKE $${params.length})`);
    }

    const sql = `
      SELECT
        p.*,
        u.full_name AS customer_name,
        u.phone AS customer_phone,
        (SELECT COUNT(*)::int FROM problem_offers po WHERE po.problem_id = p.id) AS offers_count
      FROM problems p
      JOIN users u ON u.id = p.customer_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY p.created_at DESC
    `;

    const { rows } = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    console.error('Problemlər siyahısı xətası:', err);
    res.status(500).json({ message: 'Problemlər yüklənərkən xəta baş verdi.' });
  }
});

// Müştərinin öz problemləri
router.get('/my/list', authenticate, requireRole('CUSTOMER'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT p.*,
              (SELECT COUNT(*)::int FROM problem_offers po WHERE po.problem_id = p.id) AS offers_count
       FROM problems p
       WHERE p.customer_id = $1
       ORDER BY p.created_at DESC`,
      [req.user.id]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Şəxsi elanlar yüklənmədi.' });
  }
});

// Müştəri yeni problem paylaşır (CREATE - foto/video ilə)
router.post(
  '/',
  authenticate,
  requireRole('CUSTOMER'),
  upload.single('media'),
  async (req, res) => {
    try {
      const { title, category, city, description } = req.body;
      if (!title || !category || !city || !description) {
        return res.status(400).json({ message: 'Bütün məlumat sahələrini doldurun.' });
      }

      let mediaUrl = null;
      let mediaType = null;
      if (req.file) {
        mediaUrl = `/uploads/${req.file.filename}`;
        mediaType = req.file.mimetype.startsWith('video/') ? 'video' : 'image';
      }

      const { rows } = await pool.query(
        `INSERT INTO problems (customer_id, title, category, city, description, media_url, media_type)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [req.user.id, title.trim(), category, city.trim(), description.trim(), mediaUrl, mediaType]
      );

      res.status(201).json(rows[0]);
    } catch (err) {
      console.error('Problem yaratma xətası:', err);
      res.status(500).json({ message: 'Problem paylaşılarkən xəta baş verdi.' });
    }
  }
);

// Müştəri öz problemini redaktə edir və ya statusunu dəyişir (UPDATE)
router.put(
  '/:id',
  authenticate,
  requireRole('CUSTOMER'),
  upload.single('media'),
  async (req, res) => {
    try {
      const { id } = req.params;
      const existingRes = await pool.query(
        'SELECT * FROM problems WHERE id = $1 AND customer_id = $2',
        [id, req.user.id]
      );

      if (existingRes.rows.length === 0) {
        return res.status(404).json({ message: 'Problem tapılmadı və ya icazəniz yoxdur.' });
      }

      const current = existingRes.rows[0];
      const { title, category, city, description, status } = req.body;

      let mediaUrl = current.media_url;
      let mediaType = current.media_type;

      if (req.file) {
        removeLocalFile(current.media_url);
        mediaUrl = `/uploads/${req.file.filename}`;
        mediaType = req.file.mimetype.startsWith('video/') ? 'video' : 'image';
      }

      const { rows } = await pool.query(
        `UPDATE problems
         SET title = $1,
             category = $2,
             city = $3,
             description = $4,
             status = $5,
             media_url = $6,
             media_type = $7,
             updated_at = NOW()
         WHERE id = $8 AND customer_id = $9
         RETURNING *`,
        [
          title ? title.trim() : current.title,
          category || current.category,
          city ? city.trim() : current.city,
          description ? description.trim() : current.description,
          status && ['OPEN', 'RESOLVED'].includes(status) ? status : current.status,
          mediaUrl,
          mediaType,
          id,
          req.user.id,
        ]
      );

      res.json(rows[0]);
    } catch (err) {
      console.error('Problem yeniləmə xətası:', err);
      res.status(500).json({ message: 'Problem yenilənərkən xəta baş verdi.' });
    }
  }
);

// Müştəri öz problemini silir (DELETE)
router.delete('/:id', authenticate, requireRole('CUSTOMER'), async (req, res) => {
  try {
    const { id } = req.params;
    const { rows } = await pool.query(
      'DELETE FROM problems WHERE id = $1 AND customer_id = $2 RETURNING media_url',
      [id, req.user.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Problem tapılmadı.' });
    }

    removeLocalFile(rows[0].media_url);
    res.json({ message: 'Problem silindi.' });
  } catch (err) {
    res.status(500).json({ message: 'Problem silinərkən xəta baş verdi.' });
  }
});

// Problemin təkliflərini/şərhlərini gətir
router.get('/:id/offers', async (req, res) => {
  try {
    const { id } = req.params;
    const { rows } = await pool.query(
      `SELECT po.*, u.full_name AS master_name, u.phone AS master_phone,
              mp.specialty, mp.whatsapp, mp.experience_years
       FROM problem_offers po
       JOIN users u ON u.id = po.master_id
       LEFT JOIN master_profiles mp ON mp.user_id = u.id
       WHERE po.problem_id = $1 AND u.is_blocked = FALSE
       ORDER BY po.created_at DESC`,
      [id]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Təkliflər yüklənmədi.' });
  }
});

// Usta problemə kömək təklifi / şərh yazır
router.post('/:id/offers', authenticate, requireRole('MASTER'), async (req, res) => {
  try {
    const { id } = req.params;
    const { message, estimated_price } = req.body;

    if (!message || !message.trim()) {
      return res.status(400).json({ message: 'Təklif mətni boş ola bilməz.' });
    }

    const { rows } = await pool.query(
      `INSERT INTO problem_offers (problem_id, master_id, message, estimated_price)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [id, req.user.id, message.trim(), estimated_price || 'Razılaşma yolu ilə']
    );

    res.status(201).json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'Təklif göndərilərkən xəta baş verdi.' });
  }
});

// Müştəri konkret ustaya birbaşa müraciət göndərir
router.post('/direct-request', authenticate, requireRole('CUSTOMER'), async (req, res) => {
  try {
    const { master_id, subject, message, contact_phone } = req.body;
    if (!master_id || !subject || !message) {
      return res.status(400).json({ message: 'Mövzu və mesaj sahələrini doldurun.' });
    }

    const { rows } = await pool.query(
      `INSERT INTO service_requests (customer_id, master_id, subject, message, contact_phone)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [
        req.user.id,
        master_id,
        subject.trim(),
        message.trim(),
        contact_phone || req.user.phone || '',
      ]
    );

    res.status(201).json(rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'Müraciət göndərilərkən xəta baş verdi.' });
  }
});

// İstifadəçinin birbaşa müraciətləri (Müştəri göndərdikləri / Usta qəbul etdikləri)
router.get('/requests/me', authenticate, async (req, res) => {
  try {
    if (req.user.role === 'CUSTOMER') {
      const { rows } = await pool.query(
        `SELECT sr.*, u.full_name AS master_name, u.phone AS master_phone, mp.specialty
         FROM service_requests sr
         JOIN users u ON u.id = sr.master_id
         LEFT JOIN master_profiles mp ON mp.user_id = u.id
         WHERE sr.customer_id = $1
         ORDER BY sr.created_at DESC`,
        [req.user.id]
      );
      return res.json(rows);
    }

    if (req.user.role === 'MASTER') {
      const { rows } = await pool.query(
        `SELECT sr.*, u.full_name AS customer_name, u.city AS customer_city
         FROM service_requests sr
         JOIN users u ON u.id = sr.customer_id
         WHERE sr.master_id = $1
         ORDER BY sr.created_at DESC`,
        [req.user.id]
      );
      return res.json(rows);
    }

    res.json([]);
  } catch (err) {
    res.status(500).json({ message: 'Müraciətlər yüklənmədi.' });
  }
});

module.exports = router;