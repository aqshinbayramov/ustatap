const express = require('express');
const cors = require('cors');
require('dotenv').config();

const pool = require('./db');
const initDb = require('./initDb');
const { uploadsDir } = require('./middleware/upload');

const authRoutes = require('./routes/auth');
const mastersRoutes = require('./routes/masters');
const problemsRoutes = require('./routes/problems');
const adminAuthRoutes = require('./routes/adminAuth');
const adminRoutes = require('./routes/admin');

const app = express();
const PORT = Number(process.env.PORT) || 5000;

if (process.env.TRUST_PROXY === 'true') {
  app.set('trust proxy', 1);
}

// Əsas təhlükəsizlik başlıqları (XSS / Clickjacking / MIME sniffing qoruması)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  next();
});

app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Yüklənən foto və videoları statik təqdim et
app.use('/uploads', express.static(uploadsDir));

// DevOps Health Check Endpoint (Backend + PostgreSQL statusu)
app.get('/api/health', async (req, res) => {
  try {
    const dbCheck = await pool.query('SELECT NOW() AS server_time');
    res.status(200).json({
      status: 'ok',
      service: 'ustatap-backend',
      database: 'connected',
      db_time: dbCheck.rows[0].server_time,
      uptime_seconds: Math.floor(process.uptime()),
    });
  } catch (err) {
    res.status(503).json({
      status: 'error',
      service: 'ustatap-backend',
      database: 'disconnected',
      error: err.message,
    });
  }
});

// İctimai API Marşrutları
app.use('/api/auth', authRoutes);
app.use('/api/masters', mastersRoutes);
app.use('/api/problems', problemsRoutes);

// İzolyasiya edilmiş Admin API Marşrutları (Subdomain miqrasiyasına tam hazır)
app.use('/api/admin-auth', adminAuthRoutes);
app.use('/api/admin', adminRoutes);

// Multer və digər xətaların idarə olunması
app.use((err, req, res, next) => {
  console.error('API Xətası:', err.message);
  res.status(400).json({ message: err.message || 'Sorğu zamanı xəta baş verdi.' });
});

// Arxa plan təmizləyicisi (yarımçıq istifadəçilər + vaxtı bitmiş dəvət/qeydiyyat sessiyaları)
async function runBackgroundCleanup() {
  try {
    const { rows } = await pool.query(`
      DELETE FROM users
      WHERE role != 'ADMIN'
        AND is_verified = FALSE
        AND created_at < NOW() - INTERVAL '24 hours'
      RETURNING id
    `);
    if (rows.length > 0) {
      console.log(`[Cleanup] 24 saatı tamam olmuş ${rows.length} yarımçıq qeydiyyat silindi.`);
    }

    await pool.query(`
      UPDATE admin_invitations
      SET status = 'EXPIRED'
      WHERE status IN ('ACTIVE', 'CLAIMED') AND expires_at <= NOW()
    `);

    await pool.query(`
      DELETE FROM admin_registration_sessions
      WHERE completed_at IS NULL AND expires_at < NOW() - INTERVAL '1 hour'
    `);
  } catch (err) {
    console.error('[Cleanup] Xəta:', err.message);
  }
}

async function startServer() {
  try {
    await initDb();
    await runBackgroundCleanup();
    setInterval(runBackgroundCleanup, 30 * 60 * 1000);

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`UstaTAP Backend ${PORT} portunda işə düşdü.`);
    });
  } catch (err) {
    console.error('Verilənlər bazasına qoşulma xətası:', err);
    process.exit(1);
  }
}

startServer();