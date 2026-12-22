const bcrypt = require('bcryptjs');
const pool = require('./db');
const { initAdminSchema } = require('./db/adminSchema');

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      first_name VARCHAR(60),
      last_name VARCHAR(60),
      full_name VARCHAR(120) NOT NULL,
      email VARCHAR(150) UNIQUE,
      password_hash TEXT NOT NULL,
      role VARCHAR(20) NOT NULL CHECK (role IN ('CUSTOMER', 'MASTER', 'ADMIN')),
      phone VARCHAR(40),
      city VARCHAR(80),
      is_blocked BOOLEAN DEFAULT FALSE,
      is_verified BOOLEAN DEFAULT TRUE,
      verified_via VARCHAR(20),
      created_at TIMESTAMP DEFAULT NOW()
    );

    ALTER TABLE users ADD COLUMN IF NOT EXISTS first_name VARCHAR(60);
    ALTER TABLE users ADD COLUMN IF NOT EXISTS last_name VARCHAR(60);
    ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_verified BOOLEAN DEFAULT TRUE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS verified_via VARCHAR(20);

    CREATE TABLE IF NOT EXISTS otp_verifications (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      channel VARCHAR(10) NOT NULL CHECK (channel IN ('EMAIL', 'SMS')),
      target VARCHAR(150) NOT NULL,
      code VARCHAR(10) NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS master_profiles (
      id SERIAL PRIMARY KEY,
      user_id INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      specialty VARCHAR(80) NOT NULL,
      service_areas TEXT NOT NULL,
      whatsapp VARCHAR(40),
      experience_years INTEGER DEFAULT 1,
      bio TEXT,
      updated_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS portfolio_items (
      id SERIAL PRIMARY KEY,
      master_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title VARCHAR(150) NOT NULL,
      description TEXT,
      media_url TEXT NOT NULL,
      media_type VARCHAR(20) DEFAULT 'image',
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS problems (
      id SERIAL PRIMARY KEY,
      customer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title VARCHAR(180) NOT NULL,
      category VARCHAR(80) NOT NULL,
      city VARCHAR(80) NOT NULL,
      description TEXT NOT NULL,
      media_url TEXT,
      media_type VARCHAR(20),
      status VARCHAR(20) DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RESOLVED')),
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS problem_offers (
      id SERIAL PRIMARY KEY,
      problem_id INTEGER NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
      master_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message TEXT NOT NULL,
      estimated_price VARCHAR(60),
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS service_requests (
      id SERIAL PRIMARY KEY,
      customer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      master_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject VARCHAR(160) NOT NULL,
      message TEXT NOT NULL,
      contact_phone VARCHAR(40),
      status VARCHAR(20) DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'COMPLETED')),
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);

  // .env faylından Admin hesabını avtomatik yarat/yenilə
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@ustatap.az').trim().toLowerCase();
  const adminPass = process.env.ADMIN_PASSWORD || 'AdminUstaTap2026!';
  const adminHash = await bcrypt.hash(adminPass, 10);

  await pool.query(
    `INSERT INTO users (full_name, email, password_hash, role, phone, city, is_blocked, is_verified, verified_via)
     VALUES ($1, $2, $3, 'ADMIN', '+994 50 000 00 00', 'Bakı', FALSE, TRUE, 'EMAIL')
     ON CONFLICT (email) DO UPDATE SET role = 'ADMIN', password_hash = EXCLUDED.password_hash, is_verified = TRUE`,
    ['Baş Administrator', adminEmail, adminHash]
  );

  const { initAdminSchema } = require('./db/adminSchema');
  await initAdminSchema();
}



module.exports = initDb;