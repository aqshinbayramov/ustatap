const crypto = require('crypto');
const net = require('net');
const argon2 = require('argon2');

const HMAC_SECRET = process.env.ADMIN_HMAC_SECRET || process.env.JWT_SECRET || 'ustatap_admin_hmac_2026';

// Fərdi RBAC İcazələr Kataloqu
const ADMIN_PERMISSIONS = [
  { key: 'dashboard.view', label: 'Statistikaya baxmaq', group: 'Ümumi' },
  { key: 'users.view', label: 'İstifadəçilərə baxmaq', group: 'İstifadəçilər' },
  { key: 'users.edit', label: 'İstifadəçi məlumatlarını redaktə etmək', group: 'İstifadəçilər' },
  { key: 'users.block', label: 'İstifadəçiləri bloklamaq / blokdan çıxarmaq', group: 'İstifadəçilər' },
  { key: 'users.delete', label: 'İstifadəçiləri silmək', group: 'İstifadəçilər' },
  { key: 'masters.verify', label: 'Ustaların hesablarını yoxlamaq və təsdiqləmək', group: 'Ustalar' },
  { key: 'problems.manage', label: 'Elanları və sifarişləri idarə etmək', group: 'Məzmun' },
  { key: 'portfolio.manage', label: 'Portfel məzmununu redaktə etmək və silmək', group: 'Məzmun' },
  { key: 'requests.view', label: 'Müraciətləri və şikayətləri yoxlamaq', group: 'Müraciətlər' },
  { key: 'reviews.manage', label: 'Rəyləri idarə etmək', group: 'Məzmun' },
  { key: 'categories.manage', label: 'Kateqoriyaları idarə etmək', group: 'Sistem' },
];

const VALID_PERMISSION_KEYS = new Set(ADMIN_PERMISSIONS.map((p) => p.key));

// Argon2id şifrə hash-ləmə (OWASP tövsiyə parametrləri)
async function hashPasswordArgon2(plainPassword) {
  return argon2.hash(plainPassword, {
    type: argon2.argon2id,
    memoryCost: 65536, // 64 MB
    timeCost: 3,
    parallelism: 1,
  });
}

async function verifyPasswordArgon2(hash, plainPassword) {
  try {
    return await argon2.verify(hash, plainPassword);
  } catch {
    return false;
  }
}

// Kriptoqrafik təhlükəsiz token və hash utilitləri
function generateSecureToken(byteLength = 32) {
  return crypto.randomBytes(byteLength).toString('hex');
}

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

function hashOtpCode(code, saltContext) {
  return crypto
    .createHmac('sha256', HMAC_SECRET)
    .update(`${saltContext}:${String(code).trim()}`)
    .digest('hex');
}

function verifyOtpHash(code, saltContext, storedHash) {
  const computed = hashOtpCode(code, saltContext);
  const a = Buffer.from(computed, 'hex');
  const b = Buffer.from(String(storedHash || ''), 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// Şifrə təhlükəsizlik yoxlaması (Backend səviyyəsində məcburi)
function validateStrongPassword(password) {
  if (!password || typeof password !== 'string') {
    return 'Şifrə mütləq daxil edilməlidir.';
  }
  if (password.length < 8) {
    return 'Şifrə minimum 8 simvoldan ibarət olmalıdır.';
  }
  if (!/[A-ZƏÖÜĞÇŞİ]/.test(password)) {
    return 'Şifrədə ən azı 1 böyük hərf olmalıdır.';
  }
  if (!/[a-zəöüğçşıi]/.test(password)) {
    return 'Şifrədə ən azı 1 kiçik hərf olmalıdır.';
  }
  if (!/[0-9]/.test(password)) {
    return 'Şifrədə ən azı 1 rəqəm olmalıdır.';
  }
  return null;
}

// IPv4 / IPv6 normallaşdırma və validasiya
function normalizeIp(rawIp) {
  if (!rawIp || typeof rawIp !== 'string') return '';
  let ip = rawIp.trim();

  // [::1]:8080 kimi formatları təmizlə
  if (ip.startsWith('[') && ip.includes(']')) {
    ip = ip.slice(1, ip.indexOf(']'));
  }

  // IPv4-mapped IPv6 ünvanını (::ffff:192.168.1.5) saf IPv4-ə çevir
  if (ip.toLowerCase().startsWith('::ffff:')) {
    const v4Part = ip.slice(7);
    if (net.isIPv4(v4Part)) {
      ip = v4Part;
    }
  }

  // IPv4 port hissəsini təmizlə (1.2.3.4:54321 -> 1.2.3.4)
  if (ip.includes(':') && !net.isIPv6(ip)) {
    const maybeV4 = ip.split(':')[0];
    if (net.isIPv4(maybeV4)) {
      ip = maybeV4;
    }
  }

  return ip.toLowerCase();
}

function isValidIp(ip) {
  const clean = normalizeIp(ip);
  return net.isIP(clean) !== 0;
}

/**
 * Təhlükəsiz real IP çıxarılması:
 * Saxta X-Forwarded-For / X-Real-IP başlıqlarına etibar edilmir!
 * Yalnız TRUST_PROXY=true olduqda (etibarlı Nginx reverse proxy arxasında)
 * proxy başlığı oxunur; əks halda birbaşa TCP socket IP-si istifadə olunur.
 */
function extractClientIp(req) {
  const trustProxy = process.env.TRUST_PROXY === 'true';

  if (trustProxy) {
    // Nginx tərəfindən overwrite edilən X-Real-IP üstün tutulur
    const realIp = req.headers['x-real-ip'];
    if (typeof realIp === 'string' && isValidIp(realIp)) {
      return normalizeIp(realIp);
    }

    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      // Etibarlı tək proxy arxasında ən son əlavə olunan (və ya Nginx $remote_addr) ünvan
      const parts = xff.split(',').map((s) => normalizeIp(s)).filter(Boolean);
      if (parts.length > 0 && isValidIp(parts[0])) {
        return parts[0];
      }
    }
  }

  const directIp = req.socket?.remoteAddress || req.connection?.remoteAddress || req.ip || '';
  return normalizeIp(directIp);
}

// Sadə və təhlükəsiz cihaz/brauzer məlumatı çıxarılması
function parseDeviceInfo(userAgent = '') {
  const ua = String(userAgent || '');
  if (!ua) return 'Naməlum cihaz';

  let browser = 'Naməlum brauzer';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';
  else if (/curl\//i.test(ua)) browser = 'cURL';

  let os = 'Naməlum OS';
  if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iOS/i.test(ua)) os = 'iOS';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} (${os})`;
}

function sanitizePermissions(perms) {
  if (!Array.isArray(perms)) return [];
  return [...new Set(perms.filter((p) => typeof p === 'string' && VALID_PERMISSION_KEYS.has(p)))];
}

module.exports = {
  ADMIN_PERMISSIONS,
  VALID_PERMISSION_KEYS,
  hashPasswordArgon2,
  verifyPasswordArgon2,
  generateSecureToken,
  hashToken,
  hashOtpCode,
  verifyOtpHash,
  validateStrongPassword,
  normalizeIp,
  isValidIp,
  extractClientIp,
  parseDeviceInfo,
  sanitizePermissions,
};