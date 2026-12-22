const nodemailer = require('nodemailer');

function generateOtpCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

async function sendEmailOtp(toEmail, code, firstName) {
  const smtpHost = process.env.SMTP_HOST || 'smtp.gmail.com';
  const smtpPort = Number(process.env.SMTP_PORT || 587);
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();

  if (!smtpUser || !smtpPass) {
    console.log(`[OTP - E-POÇT TEST REJİMİ] Alıcı: ${toEmail} | Təsdiq kodu: ${code}`);
    return { delivered: false, devCode: code };
  }

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });

  await transporter.sendMail({
    from: `"UstaTAP.az" <${smtpUser}>`,
    to: toEmail,
    subject: 'UstaTAP — Hesab Təsdiqləmə Kodu (OTP)',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
        <h2 style="color: #1d4ed8; margin-top: 0;">Salam, ${firstName || 'İstifadəçi'}!</h2>
        <p style="color: #64748b; font-size: 13px;">Bu kod 2 dəqiqə ərzində etibarlıdır. Kodu heç kimlə paylaşmayın.</p>        <div style="background: #f1f5f9; padding: 16px; text-align: center; border-radius: 8px; font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #0f172a; margin: 20px 0;">
          ${code}
        </div>
        <p style="color: #64748b; font-size: 13px;">Bu kod 5 dəqiqə ərzində etibarlıdır. Kodu heç kimlə paylaşmayın.</p>
      </div>
    `,
  });

  console.log(`[OTP - E-POÇT GÖNDƏRİLDİ] Alıcı: ${toEmail}`);
  return { delivered: true };
}

async function sendSmsOtp(phone, code) {
  const smsWebhookUrl = (process.env.SMS_API_URL || '').trim();
  const smsApiKey = (process.env.SMS_API_KEY || '').trim();

  if (!smsWebhookUrl) {
    console.log(`[OTP - SMS TEST REJİMİ] Nömrə: ${phone} | Təsdiq kodu: ${code}`);
    return { delivered: false, devCode: code };
  }

  const response = await fetch(smsWebhookUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(smsApiKey ? { Authorization: `Bearer ${smsApiKey}` } : {}),
    },
    body: JSON.stringify({
      to: phone,
      message: `UstaTAP tesdiq kodunuz: ${code}. Kod 2 deqiqe etibarlidir.`,    }),
  });

  if (!response.ok) {
    throw new Error(`SMS provayder xətası: ${response.status}`);
  }

  console.log(`[OTP - SMS GÖNDƏRİLDİ] Nömrə: ${phone}`);
  return { delivered: true };
}

module.exports = {
  generateOtpCode,
  sendEmailOtp,
  sendSmsOtp,
};