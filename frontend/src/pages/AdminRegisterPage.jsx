import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Shield,
  UserPlus,
  LogIn,
  Check,
  X,
  Eye,
  EyeOff,
  Mail,
  Smartphone,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Clock,
} from 'lucide-react';
import { adminApiRequest } from '../adminApi';

export default function AdminRegisterPage() {
  const navigate = useNavigate();
  const [inviteCode, setInviteCode] = useState('');

  const [step, setStep] = useState('checking'); // checking | invalid | form | otp | completed
  const [invalidReason, setInvalidReason] = useState('');
  const [claimToken, setClaimToken] = useState('');
  const [canShowLoginOption, setCanShowLoginOption] = useState(false);

  // Form sahələri
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);

  // OTP mərhələsi
  const [regSessionToken, setRegSessionToken] = useState('');
  const [smsCode, setSmsCode] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [smsMeta, setSmsMeta] = useState(null);
  const [emailMeta, setEmailMeta] = useState(null);
  const [completedMessage, setCompletedMessage] = useState('');

  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [nowTick, setNowTick] = useState(Date.now());

  const passwordChecks = [
    { id: 'len', label: 'Minimum 8 simvol', valid: password.length >= 8 },
    { id: 'upper', label: 'Ən azı 1 böyük hərf (A-Z)', valid: /[A-ZƏÖÜĞÇŞİ]/.test(password) },
    { id: 'lower', label: 'Ən azı 1 kiçik hərf (a-z)', valid: /[a-zəöüğçşıi]/.test(password) },
    { id: 'num', label: 'Ən azı 1 rəqəm (0-9)', valid: /[0-9]/.test(password) },
  ];
  const isPasswordStrong = passwordChecks.every((c) => c.valid);

  // Geri sayım taymeri (OTP müddəti və resend gözləməsi üçün)
  useEffect(() => {
    if (step !== 'otp') return;
    const t = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [step]);

  // Dəvət kodu yalnız forma göndəriləndə yoxlanılır (yazarkən səhifə bağlanmasın)
  useEffect(() => {
    setInvalidReason('');
    setStep('form');
  }, []);

  async function handleRegisterSubmit(e) {
    e.preventDefault();
    const cleanCode = inviteCode.trim();
    if (!cleanCode) {
      setError('Dəvət kodu mütləqdir.');
      return;
    }
    setError('');
    setInfoMsg('');
    try {
      const storageKey = `ustatap_invite_claim_${cleanCode.slice(0, 12)}`;
      const existingClaim = sessionStorage.getItem(storageKey) || claimToken || '';
      const claimData = await adminApiRequest('/admin-auth/invite/claim', {
        method: 'POST',
        body: JSON.stringify({ token: cleanCode, claimToken: existingClaim }),
      });
      const activeClaim = claimData?.claimToken || existingClaim;
      if (!activeClaim) {
        setError('Dəvət sessiyası yaradıla bilmədi. Dəvət kodunu yenidən yoxlayın.');
        return;
      }
      sessionStorage.setItem(storageKey, activeClaim);
      setClaimToken(activeClaim);
      window.__ustatapActiveClaim = activeClaim;
    } catch (err) {
      setError(err?.message || 'Dəvət kodu etibarsızdır və ya vaxtı bitib.');
      return;
    }

    if (!firstName.trim() || !lastName.trim() || !phone.trim() || !email.trim() || !password || !confirmPassword) {
      setError('Bütün sahələrin doldurulması məcburidir.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Düzgün e-poçt ünvanı daxil edin.');
      return;
    }
    if (!isPasswordStrong) {
      setError('Şifrə bütün təhlükəsizlik tələblərinə cavab verməlidir.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Şifrə və təkrar şifrə eyni deyil.');
      return;
    }

    setLoading(true);
    try {
      const storageKey = `ustatap_invite_claim_${cleanCode.slice(0, 12)}`;
      const effectiveClaimToken =
        window.__ustatapActiveClaim ||
        claimToken ||
        sessionStorage.getItem(storageKey) ||
        '';
      if (!effectiveClaimToken) {
        setError('Dəvət sessiyası tapılmadı. Dəvət kodunu yenidən daxil edib yoxlayın.');
        setLoading(false);
        return;
      }

      const res = await adminApiRequest('/admin-auth/invite/register', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          token: cleanCode,
          claimToken: effectiveClaimToken,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          phone: phone.trim(),
          email: email.trim().toLowerCase(),
          password,
          confirm_password: confirmPassword,
        }),
      });

      setRegSessionToken(res.regSessionToken);
      setPhoneVerified(Boolean(res.phoneVerified));
      setEmailVerified(Boolean(res.emailVerified));
      setSmsMeta(res.sms);
      setEmailMeta(res.emailOtp);
      setInfoMsg(res.message);
      setStep('otp');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyChannel(channel) {
    setError('');
    setInfoMsg('');
    const code = channel === 'SMS' ? smsCode.trim() : emailCode.trim();
    if (code.length !== 6) {
      setError('6 rəqəmli təsdiq kodunu tam daxil edin.');
      return;
    }

    setLoading(true);
    try {
      const res = await adminApiRequest('/admin-auth/invite/verify-otp', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ regSessionToken, channel, code }),
      });

      setPhoneVerified(Boolean(res.phoneVerified));
      setEmailVerified(Boolean(res.emailVerified));

      if (res.completed) {
        const activeCode = inviteCode.trim();
        if (activeCode) {
          sessionStorage.removeItem(`ustatap_invite_claim_${activeCode.slice(0, 12)}`);
        }
        window.__ustatapActiveClaim = '';
        setCompletedMessage(res.message);
        setStep('completed');
      } else {
        setInfoMsg(res.message);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleResend(channel) {
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      const res = await adminApiRequest('/admin-auth/invite/resend-otp', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ regSessionToken, channel }),
      });
      const meta = {
        expiresAt: res.expiresAt,
        resendAvailableAt: res.resendAvailableAt,
        delivered: res.delivered,
        devCode: res.devCode,
      };
      if (channel === 'SMS') {
        setSmsMeta(meta);
        setSmsCode('');
      } else {
        setEmailMeta(meta);
        setEmailCode('');
      }
      setInfoMsg(res.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function secondsLeft(isoDate) {
    if (!isoDate) return 0;
    return Math.max(0, Math.ceil((new Date(isoDate).getTime() - nowTick) / 1000));
  }

  if (step === 'checking') {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center p-4">
        Dəvət kodu yoxlanılır...
      </div>
    );
  }

  if (step === 'invalid') {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold">Dəvət Kodu Etibarsızdır</h1>
          <p className="text-sm text-slate-400">{invalidReason}</p>
        </div>
      </div>
    );
  }

  if (step === 'completed') {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="max-w-lg w-full bg-slate-900 border border-emerald-500/30 rounded-2xl p-8 text-center space-y-4 shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h1 className="text-xl font-extrabold text-emerald-300">Qeydiyyat Tamamlandı</h1>
          <p className="text-sm text-slate-300 leading-relaxed">{completedMessage}</p>
          <div className="pt-2 text-xs text-slate-500">
            Status: <span className="text-amber-300 font-semibold">Pending Approval (Baş Admin təsdiqi gözləyir)</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4 py-10">
      <div className="max-w-xl w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-2xl">
        <div className="flex items-center justify-between gap-3 mb-6 pb-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-600/20 border border-rose-500/40 text-rose-400 flex items-center justify-center">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold">Admin Qeydiyyatı</h1>
              <p className="text-xs text-slate-400">Birdəfəlik təhlükəsiz dəvət sessiyası</p>
            </div>
          </div>

          {canShowLoginOption && (
            <button
              type="button"
              onClick={() => navigate('/ustatap-control-center')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition"
            >
              <LogIn className="w-3.5 h-3.5" /> Mövcud Admin Girişi
            </button>
          )}
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs">
            {error}
          </div>
        )}
        {infoMsg && (
          <div className="mb-4 p-3 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-200 text-xs">
            {infoMsg}
          </div>
        )}

        {/* MƏRHƏLƏ 1: QEYDİYYAT FORMASI */}
        {step === 'form' && (
          <form onSubmit={handleRegisterSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">Dəvət Kodu *</label>
              <input
                type="text"
                required
                value={inviteCode}
                onChange={(e) => {
                  setInviteCode(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Admin paneldən verilən dəvət kodunu daxil edin"
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Ad *</label>
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Soyad *</label>
                <input
                  type="text"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Mobil Telefon *</label>
                <input
                  type="text"
                  required
                  placeholder="+994 50 000 00 00"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">E-poçt Ünvanı *</label>
                <input
                  type="email"
                  required
                  placeholder="admin@ustatap.az"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">Şifrə *</label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 pr-10 text-sm text-white focus:outline-none focus:border-rose-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((p) => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
                {passwordChecks.map((rule) => (
                  <div
                    key={rule.id}
                    className={`flex items-center gap-1 ${rule.valid ? 'text-emerald-400' : 'text-slate-500'}`}
                  >
                    {rule.valid ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                    <span>{rule.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">Şifrəni Təkrar Daxil Edin *</label>
              <div className="relative">
                <input
                  type={showConfirmPass ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 pr-10 text-sm text-white focus:outline-none focus:border-rose-500"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPass((p) => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  {showConfirmPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-semibold py-3 rounded-xl text-sm transition"
            >
              <UserPlus className="w-4 h-4" />
              {loading ? 'Göndərilir...' : 'Davam Et və OTP Kodlarını Göndər'}
            </button>
          </form>
        )}

        {/* MƏRHƏLƏ 2: HƏM SMS, HƏM E-POÇT OTP TƏSDİQLƏMƏSİ */}
        {step === 'otp' && (
          <div className="space-y-5">
            <p className="text-xs text-slate-400">
              Qeydiyyatı tamamlamaq üçün <strong>həm mobil nömrə</strong>, həm də <strong>e-poçt</strong> təsdiq kodlarını daxil etməlisiniz. Hər kod 2 dəqiqə etibarlıdır.
            </p>

            {/* SMS OTP Bloku */}
            <div className={`p-4 rounded-xl border ${phoneVerified ? 'bg-emerald-500/10 border-emerald-500/40' : 'bg-slate-950 border-slate-800'}`}>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <Smartphone className="w-4 h-4 text-blue-400" />
                  <span>1. Mobil Nömrə (SMS): {phone}</span>
                </div>
                {phoneVerified ? (
                  <span className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-4 h-4" /> Təsdiqləndi
                  </span>
                ) : (
                  <span className="text-xs text-amber-300 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> {secondsLeft(smsMeta?.expiresAt)}s
                  </span>
                )}
              </div>

              {!phoneVerified && (
                <div className="space-y-2.5">
                  {smsMeta?.devCode && (
                    <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs">
                      Test rejimi SMS kodu: <strong className="font-mono text-sm">{smsMeta.devCode}</strong>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="6 rəqəmli SMS kod"
                      value={smsCode}
                      onChange={(e) => setSmsCode(e.target.value.replace(/\D/g, ''))}
                      className="flex-1 rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-center font-mono text-base tracking-widest text-white"
                    />
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleVerifyChannel('SMS')}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-xs font-semibold"
                    >
                      Təsdiqlə
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={loading || secondsLeft(smsMeta?.resendAvailableAt) > 0}
                    onClick={() => handleResend('SMS')}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white disabled:opacity-40"
                  >
                    <RefreshCw className="w-3 h-3" />
                    {secondsLeft(smsMeta?.resendAvailableAt) > 0
                      ? `Yeni SMS kod (${secondsLeft(smsMeta?.resendAvailableAt)}s)`
                      : 'SMS kodu yenidən göndər'}
                  </button>
                </div>
              )}
            </div>

            {/* E-poçt OTP Bloku */}
            <div className={`p-4 rounded-xl border ${emailVerified ? 'bg-emerald-500/10 border-emerald-500/40' : 'bg-slate-950 border-slate-800'}`}>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <Mail className="w-4 h-4 text-rose-400" />
                  <span>2. E-poçt Ünvanı: {email}</span>
                </div>
                {emailVerified ? (
                  <span className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-4 h-4" /> Təsdiqləndi
                  </span>
                ) : (
                  <span className="text-xs text-amber-300 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> {secondsLeft(emailMeta?.expiresAt)}s
                  </span>
                )}
              </div>

              {!emailVerified && (
                <div className="space-y-2.5">
                  {emailMeta?.devCode && (
                    <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs">
                      Test rejimi E-poçt kodu: <strong className="font-mono text-sm">{emailMeta.devCode}</strong>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="6 rəqəmli E-poçt kod"
                      value={emailCode}
                      onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, ''))}
                      className="flex-1 rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-center font-mono text-base tracking-widest text-white"
                    />
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleVerifyChannel('EMAIL')}
                      className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-xs font-semibold"
                    >
                      Təsdiqlə
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={loading || secondsLeft(emailMeta?.resendAvailableAt) > 0}
                    onClick={() => handleResend('EMAIL')}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white disabled:opacity-40"
                  >
                    <RefreshCw className="w-3 h-3" />
                    {secondsLeft(emailMeta?.resendAvailableAt) > 0
                      ? `Yeni E-poçt kod (${secondsLeft(emailMeta?.resendAvailableAt)}s)`
                      : 'E-poçt kodu yenidən göndər'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}