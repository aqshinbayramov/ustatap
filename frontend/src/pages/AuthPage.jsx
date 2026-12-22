import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Wrench,
  User,
  LogIn,
  UserPlus,
  Check,
  X,
  Eye,
  EyeOff,
  ShieldCheck,
  Mail,
  Smartphone,
  ArrowLeft,
  RefreshCw,
  Edit3,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CATEGORIES, CITIES } from '../constants/categories';

export default function AuthPage() {
  const { login, register, sendOtp, verifyOtp, updateContact } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login');
  const [role, setRole] = useState('CUSTOMER');

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');

  const [specialty, setSpecialty] = useState('');
  const [serviceAreas, setServiceAreas] = useState('');
  const [experienceYears, setExperienceYears] = useState('');
  const [bio, setBio] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showPasswordPopover, setShowPasswordPopover] = useState(false);

  // OTP Təsdiqləmə vəziyyətləri
  const [otpState, setOtpState] = useState(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpInfoMsg, setOtpInfoMsg] = useState('');
  const [otpLoading, setOtpLoading] = useState(false);

  // OTP ekranında əlaqə məlumatını düzəltmə vəziyyətləri
  const [editingContact, setEditingContact] = useState(false);
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');

  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const passwordChecks = [
    {
      id: 'length',
      label: 'Minimum 8 simvol',
      valid: password.length >= 8,
    },
    {
      id: 'uppercase',
      label: 'Ən azı 1 böyük hərf (A-Z)',
      valid: /[A-ZƏÖÜĞÇŞİ]/.test(password),
    },
    {
      id: 'lowercase',
      label: 'Ən azı 1 kiçik hərf (a-z)',
      valid: /[a-zəöüğçşıi]/.test(password),
    },
    {
      id: 'number',
      label: 'Ən azı 1 rəqəm (0-9)',
      valid: /[0-9]/.test(password),
    },
  ];

  const isPasswordStrong = passwordChecks.every((rule) => rule.valid);

  function clearFieldError(field) {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const updated = { ...prev };
        delete updated[field];
        return updated;
      });
    }
  }

  function validateForm() {
    const errors = {};
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (mode === 'login') {
      if (!email.trim()) {
        errors.email = 'Zəhmət olmasa e-poçt ünvanını və ya telefon nömrəsini daxil edin.';
      } else if (email.includes('@') && !emailRegex.test(email.trim())) {
        errors.email = 'Zəhmət olmasa düzgün e-poçt ünvanı daxil edin.';
      }

      if (!password) {
        errors.password = 'Zəhmət olmasa şifrəni daxil edin.';
      }

      setFieldErrors(errors);
      return Object.keys(errors).length === 0;
    }

    if (!firstName.trim()) {
      errors.firstName = 'Ad mütləq daxil edilməlidir.';
    }

    if (!lastName.trim()) {
      errors.lastName = 'Soyad mütləq daxil edilməlidir.';
    }

    if (email.trim() && !emailRegex.test(email.trim())) {
      errors.email = 'Zəhmət olmasa düzgün e-poçt ünvanı daxil edin.';
    }

    if (!password) {
      errors.password = 'Şifrə mütləq daxil edilməlidir.';
    } else if (!isPasswordStrong) {
      errors.password = 'Şifrə bütün təhlükəsizlik tələblərinə cavab verməlidir.';
    }

    if (!confirmPassword) {
      errors.confirmPassword = 'Şifrə təsdiqi mütləq daxil edilməlidir.';
    } else if (password !== confirmPassword) {
      errors.confirmPassword = 'Daxil edilən şifrələr eyni deyil.';
    }

    if (!phone.trim()) {
      errors.phone = 'Telefon nömrəsi mütləq daxil edilməlidir.';
    }

    if (!city.trim()) {
      errors.city = 'Zəhmət olmasa şəhər seçin.';
    }

    if (role === 'MASTER') {
      if (!specialty.trim()) {
        errors.specialty = 'Zəhmət olmasa əsas ixtisas seçin.';
      }

      if (!experienceYears || Number(experienceYears) < 1 || Number(experienceYears) > 60) {
        errors.experienceYears = 'Təcrübə ili (minimum 1 il) mütləq daxil edilməlidir.';
      }

      if (!serviceAreas.trim()) {
        errors.serviceAreas = 'Xidmət göstərdiyiniz ərazilər mütləq doldurulmalıdır.';
      }
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!validateForm()) {
      if (mode === 'register' && !isPasswordStrong) {
        setShowPasswordPopover(true);
      }
      return;
    }

    setLoading(true);
    try {
      let result;
      if (mode === 'login') {
        result = await login(email, password);
      } else {
        result = await register({
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          full_name: `${firstName.trim()} ${lastName.trim()}`,
          email: email.trim(),
          password,
          confirm_password: confirmPassword,
          role,
          phone: phone.trim(),
          city: city.trim(),
          specialty: specialty.trim(),
          service_areas: serviceAreas.trim(),
          whatsapp: phone.trim(),
          experience_years: Number(experienceYears),
          bio: bio.trim(),
        });
      }

      if (result && result.requiresVerification) {
        setOtpState({
          userId: result.userId,
          canChooseChannel: result.canChooseChannel,
          email: result.email,
          phone: result.phone,
          activeChannel: result.activeChannel,
          target: result.target || '',
          devCode: result.devCode || null,
        });
        setOtpInfoMsg(result.message || '');
        setOtpCode('');
        setEditingContact(false);
        return;
      }

      navigate('/panel');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleSelectOtpChannel(channel) {
    if (!otpState) return;
    setError('');
    setOtpLoading(true);
    try {
      const res = await sendOtp(otpState.userId, channel);
      setOtpState((prev) => ({
        ...prev,
        activeChannel: res.activeChannel,
        target: res.target,
        devCode: res.devCode || null,
      }));
      setOtpInfoMsg(res.message);
      setOtpCode('');
    } catch (err) {
      setError(err.message);
    } finally {
      setOtpLoading(false);
    }
  }

  async function handleSaveEditedContact(e) {
    e.preventDefault();
    if (!otpState) return;
    setError('');
    setOtpLoading(true);
    try {
      const res = await updateContact(otpState.userId, editEmail, editPhone);
      setOtpState({
        userId: res.userId,
        canChooseChannel: res.canChooseChannel,
        email: res.email,
        phone: res.phone,
        activeChannel: res.activeChannel,
        target: res.target || '',
        devCode: res.devCode || null,
      });
      setOtpInfoMsg(res.message);
      setOtpCode('');
      setEditingContact(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setOtpLoading(false);
    }
  }

  async function handleVerifyOtpSubmit(e) {
    e.preventDefault();
    setError('');

    if (!otpCode.trim() || otpCode.trim().length < 6) {
      setError('Zəhmət olmasa 6 rəqəmli təsdiq kodunu tam daxil edin.');
      return;
    }

    setOtpLoading(true);
    try {
      await verifyOtp(otpState.userId, otpCode.trim());
      navigate('/panel');
    } catch (err) {
      setError(err.message);
    } finally {
      setOtpLoading(false);
    }
  }

  function switchMode(newMode) {
    setMode(newMode);
    setError('');
    setFieldErrors({});
    setShowPasswordPopover(false);
    setOtpState(null);
    setOtpCode('');
    setOtpInfoMsg('');
    setEditingContact(false);
  }

  function inputClass(field) {
    return `w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition ${
      fieldErrors[field]
        ? 'border-rose-500 bg-rose-50/30 focus:border-rose-600'
        : 'border-slate-300 bg-white focus:border-blue-600'
    }`;
  }

  // OTP TƏSDİQLƏMƏ EKRANI
  if (otpState) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-lg p-6 sm:p-8">
          <div className="flex items-center justify-between mb-4">
            <button
              type="button"
              onClick={() => {
                setOtpState(null);
                setError('');
                setOtpCode('');
                setEditingContact(false);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              <ArrowLeft className="w-4 h-4" /> Geri qayıt
            </button>

            {!editingContact && (
              <button
                type="button"
                onClick={() => {
                  setEditEmail(otpState.email || '');
                  setEditPhone(otpState.phone || '');
                  setEditingContact(true);
                  setError('');
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800"
              >
                <Edit3 className="w-3.5 h-3.5" /> E-poçt / nömrəni düzəlt
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Hesab Təsdiqləməsi (OTP)</h2>
              <p className="text-xs text-slate-500">
                Təhlükəsizlik üçün birdəfəlik 6 rəqəmli kod tələb olunur (2 dəqiqə etibarlıdır)
              </p>
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {error}
            </div>
          )}

          {otpInfoMsg && !editingContact && (
            <div className="mb-4 p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-sm">
              {otpInfoMsg}
            </div>
          )}

          {/* Səhv yazılmış e-poçt və ya mobil nömrəni düzəltmə forması */}
          {editingContact ? (
            <form
              onSubmit={handleSaveEditedContact}
              className="space-y-3 p-4 rounded-xl bg-slate-50 border border-slate-200"
            >
              <div className="text-xs font-bold text-slate-700">
                Əlaqə məlumatlarını düzəldin
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  E-poçt Ünvanı (Könüllü)
                </label>
                <input
                  type="email"
                  placeholder="numune@gmail.com"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Mobil Nömrə <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="+994 50 000 00 00"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-600"
                />
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="submit"
                  disabled={otpLoading}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold py-2 rounded-xl text-xs transition"
                >
                  {otpLoading ? 'Yadda saxlanır...' : 'Yadda Saxla və Yeni Kod Göndər'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingContact(false);
                    setError('');
                  }}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Ləğv et
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Həm e-poçt, həm də telefon daxil edilibsə -> Kanal seçimi */}
              {otpState.canChooseChannel && (
                <div className="mb-5">
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-2">
                    Təsdiqləmə Metodunu Seçin
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={otpLoading}
                      onClick={() => handleSelectOtpChannel('EMAIL')}
                      className={`p-3.5 rounded-xl border text-left transition flex items-center gap-3 ${
                        otpState.activeChannel === 'EMAIL'
                          ? 'border-blue-600 bg-blue-50/70 text-blue-900'
                          : 'border-slate-200 hover:border-blue-300 text-slate-700'
                      }`}
                    >
                      <Mail className="w-5 h-5 text-blue-600 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-bold text-sm">E-poçt (Gmail)</div>
                        <div className="text-[11px] text-slate-500 truncate">{otpState.email}</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={otpLoading}
                      onClick={() => handleSelectOtpChannel('SMS')}
                      className={`p-3.5 rounded-xl border text-left transition flex items-center gap-3 ${
                        otpState.activeChannel === 'SMS'
                          ? 'border-blue-600 bg-blue-50/70 text-blue-900'
                          : 'border-slate-200 hover:border-blue-300 text-slate-700'
                      }`}
                    >
                      <Smartphone className="w-5 h-5 text-blue-600 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-bold text-sm">Mobil Nömrə (SMS)</div>
                        <div className="text-[11px] text-slate-500 truncate">{otpState.phone}</div>
                      </div>
                    </button>
                  </div>
                </div>
              )}

              {/* Kod göndərilibsə -> 6 rəqəmli OTP giriş xanası */}
              {otpState.activeChannel && (
                <form onSubmit={handleVerifyOtpSubmit} className="space-y-4">
                  {otpState.devCode && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                      <strong>Test rejimi (SMS açarı hələ əlavə edilməyib):</strong> Təsdiq kodunuz:{' '}
                      <span className="font-mono font-bold text-sm tracking-wider">
                        {otpState.devCode}
                      </span>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {otpState.activeChannel === 'EMAIL'
                        ? `${otpState.target} ünvanına gələn 6 rəqəmli kod`
                        : `${otpState.target} nömrəsinə gələn 6 rəqəmli SMS kod`}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="000000"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                      className="w-full rounded-xl border border-slate-300 px-4 py-3 text-center text-2xl font-mono font-bold tracking-[0.4em] outline-none focus:border-blue-600"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={otpLoading}
                    className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold py-3 rounded-xl text-sm shadow-sm transition"
                  >
                    {otpLoading ? 'Yoxlanılır...' : 'Kodu Təsdiqlə və Daxil Ol'}
                  </button>

                  <div className="text-center">
                    <button
                      type="button"
                      disabled={otpLoading}
                      onClick={() => handleSelectOtpChannel(otpState.activeChannel)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-800"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Kodu yenidən göndər
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  // STANDART GİRİŞ / QEYDİYYAT EKRANI
  return (
    <div className="max-w-lg mx-auto px-4 py-12">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-lg p-6 sm:p-8">
        <div className="flex rounded-xl bg-slate-100 p-1 mb-6">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`flex-1 py-2.5 rounded-lg text-sm font-semibold transition flex items-center justify-center gap-2 ${
              mode === 'login' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'
            }`}
          >
            <LogIn className="w-4 h-4" /> Daxil Ol
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`flex-1 py-2.5 rounded-lg text-sm font-semibold transition flex items-center justify-center gap-2 ${
              mode === 'register' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'
            }`}
          >
            <UserPlus className="w-4 h-4" /> Qeydiyyat
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-2">
                  Hesab Növünü Seçin
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setRole('CUSTOMER');
                      setFieldErrors({});
                    }}
                    className={`p-3.5 rounded-xl border text-left transition flex items-center gap-3 ${
                      role === 'CUSTOMER'
                        ? 'border-blue-600 bg-blue-50/70 text-blue-900'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    <User className="w-5 h-5 text-blue-600 shrink-0" />
                    <div>
                      <div className="font-bold text-sm">Müştəri</div>
                      <div className="text-[11px] text-slate-500">Problem paylaş, usta tap</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setRole('MASTER');
                      setFieldErrors({});
                    }}
                    className={`p-3.5 rounded-xl border text-left transition flex items-center gap-3 ${
                      role === 'MASTER'
                        ? 'border-blue-600 bg-blue-50/70 text-blue-900'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    <Wrench className="w-5 h-5 text-blue-600 shrink-0" />
                    <div>
                      <div className="font-bold text-sm">Usta</div>
                      <div className="text-[11px] text-slate-500">Portfel yarat, sifariş al</div>
                    </div>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ad <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Məs: Orxan"
                    value={firstName}
                    onChange={(e) => {
                      setFirstName(e.target.value);
                      clearFieldError('firstName');
                    }}
                    className={inputClass('firstName')}
                  />
                  {fieldErrors.firstName && (
                    <p className="mt-1 text-xs text-rose-600">{fieldErrors.firstName}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Soyad <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Məs: Əliyev"
                    value={lastName}
                    onChange={(e) => {
                      setLastName(e.target.value);
                      clearFieldError('lastName');
                    }}
                    className={inputClass('lastName')}
                  />
                  {fieldErrors.lastName && (
                    <p className="mt-1 text-xs text-rose-600">{fieldErrors.lastName}</p>
                  )}
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {mode === 'login' ? (
                <>
                  E-poçt və ya Telefon Nömrəsi <span className="text-rose-500">*</span>
                </>
              ) : (
                <>
                  E-poçt Ünvanı <span className="text-slate-400 font-normal">(Könüllü)</span>
                </>
              )}
            </label>
            <input
              type={mode === 'login' ? 'text' : 'email'}
              placeholder={
                mode === 'login' ? 'numune@mail.az və ya +994 50 000 00 00' : 'numune@mail.az'
              }
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                clearFieldError('email');
              }}
              className={inputClass('email')}
            />
            {fieldErrors.email && (
              <p className="mt-1 text-xs text-rose-600">{fieldErrors.email}</p>
            )}
          </div>

          <div className="relative">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Şifrə <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                value={password}
                onFocus={() => {
                  if (mode === 'register') setShowPasswordPopover(true);
                }}
                onBlur={() => setShowPasswordPopover(false)}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearFieldError('password');
                }}
                className={`${inputClass('password')} pr-10`}
              />
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {fieldErrors.password && (
              <p className="mt-1 text-xs text-rose-600">{fieldErrors.password}</p>
            )}

            {mode === 'register' && showPasswordPopover && (
              <div className="mt-2 p-3.5 rounded-xl bg-slate-900 text-white shadow-xl border border-slate-700 z-20 transition-all">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 mb-2 pb-1.5 border-b border-slate-700">
                  <ShieldCheck className="w-4 h-4 text-blue-400" />
                  Şifrə tələbləri:
                </div>
                <ul className="space-y-1.5">
                  {passwordChecks.map((rule) => (
                    <li
                      key={rule.id}
                      className={`flex items-center justify-between text-xs ${
                        rule.valid ? 'text-emerald-400' : 'text-slate-300'
                      }`}
                    >
                      <span>{rule.label}</span>
                      {rule.valid ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-400">
                          <Check className="w-3.5 h-3.5" /> Tamamlandı
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-400">
                          <X className="w-3.5 h-3.5" /> Gözlənilir
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Şifrəni Təsdiqlə <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    placeholder="Şifrəni təkrar daxil edin"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      clearFieldError('confirmPassword');
                    }}
                    className={`${inputClass('confirmPassword')} pr-10`}
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {fieldErrors.confirmPassword && (
                  <p className="mt-1 text-xs text-rose-600">{fieldErrors.confirmPassword}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Telefon / WhatsApp <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="+994 50 000 00 00"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      clearFieldError('phone');
                    }}
                    className={inputClass('phone')}
                  />
                  {fieldErrors.phone && (
                    <p className="mt-1 text-xs text-rose-600">{fieldErrors.phone}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Şəhər / Rayon <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={city}
                    onChange={(e) => {
                      setCity(e.target.value);
                      clearFieldError('city');
                    }}
                    className={inputClass('city')}
                  >
                    <option value="">Şəhər seçin</option>
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.city && (
                    <p className="mt-1 text-xs text-rose-600">{fieldErrors.city}</p>
                  )}
                </div>
              </div>

              {role === 'MASTER' && (
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Əsas İxtisas <span className="text-rose-500">*</span>
                      </label>
                      <select
                        value={specialty}
                        onChange={(e) => {
                          setSpecialty(e.target.value);
                          clearFieldError('specialty');
                        }}
                        className={inputClass('specialty')}
                      >
                        <option value="">İxtisas seçin</option>
                        {CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      {fieldErrors.specialty && (
                        <p className="mt-1 text-xs text-rose-600">{fieldErrors.specialty}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Təcrübə (İl) <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="60"
                        placeholder="Məs: 3"
                        value={experienceYears}
                        onChange={(e) => {
                          setExperienceYears(e.target.value);
                          clearFieldError('experienceYears');
                        }}
                        className={inputClass('experienceYears')}
                      />
                      {fieldErrors.experienceYears && (
                        <p className="mt-1 text-xs text-rose-600">{fieldErrors.experienceYears}</p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Xidmət Göstərdiyiniz Ərazilər <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Məs: Yasamal, Nəsimi, Nərimanov"
                      value={serviceAreas}
                      onChange={(e) => {
                        setServiceAreas(e.target.value);
                        clearFieldError('serviceAreas');
                      }}
                      className={inputClass('serviceAreas')}
                    />
                    {fieldErrors.serviceAreas && (
                      <p className="mt-1 text-xs text-rose-600">{fieldErrors.serviceAreas}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Özünüz Haqqında Qısa Məlumat
                    </label>
                    <textarea
                      rows={3}
                      placeholder="Hansı işləri görürsünüz, zəmanət verirsinizmi?"
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600"
                    />
                  </div>
                </div>
              )}
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold py-3 rounded-xl text-sm shadow-sm transition"
          >
            {loading
              ? 'Gözləyin...'
              : mode === 'login'
              ? 'Daxil Ol'
              : 'Qeydiyyatı Tamamla'}
          </button>
        </form>
      </div>
    </div>
  );
}