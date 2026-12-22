import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  CheckCircle,
  Trash2,
  Edit3,
  Plus,
  Upload,
  Save,
  X,
  Clock,
  Inbox,
} from 'lucide-react';
import { apiRequest } from '../api';
import { useAuth } from '../context/AuthContext';
import { CATEGORIES, CITIES } from '../constants/categories';
import MediaPreview from '../components/MediaPreview';

export default function DashboardPage() {
  const { user, masterProfile, loading, refreshUser } = useAuth();

  // Müştəri state-ləri
  const [myProblems, setMyProblems] = useState([]);
  const [editingProblem, setEditingProblem] = useState(null);

  // Usta state-ləri
  const [profileForm, setProfileForm] = useState({
    full_name: '',
    phone: '',
    city: '',
    specialty: CATEGORIES[0],
    service_areas: '',
    whatsapp: '',
    experience_years: 1,
    bio: '',
  });
  const [portfolio, setPortfolio] = useState([]);
  const [pTitle, setPTitle] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pFile, setPFile] = useState(null);
  const [editingPortfolio, setEditingPortfolio] = useState(null);

  // Birbaşa müraciətlər
  const [requests, setRequests] = useState([]);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    if (!user) return;
    loadDashboardData(false);

    const interval = setInterval(() => {
      if (document.hidden || editingProblem || editingPortfolio) return;
      loadDashboardData(true);
    }, 4000);

    return () => clearInterval(interval);
  }, [user, masterProfile, editingProblem, editingPortfolio]);

  async function loadDashboardData(silent = false) {
    try {
      const reqList = await apiRequest('/problems/requests/me');
      setRequests(reqList);

      if (user.role === 'CUSTOMER') {
        const list = await apiRequest('/problems/my/list');
        setMyProblems(list);
      } else if (user.role === 'MASTER') {
        if (!silent) {
          setProfileForm({
            full_name: user.full_name || '',
            phone: user.phone || '',
            city: user.city || 'Bakı',
            specialty: masterProfile?.specialty || CATEGORIES[0],
            service_areas: masterProfile?.service_areas || '',
            whatsapp: masterProfile?.whatsapp || user.phone || '',
            experience_years: masterProfile?.experience_years || 1,
            bio: masterProfile?.bio || '',
          });
        }
        const detail = await apiRequest(`/masters/${user.id}`);
        setPortfolio(detail.portfolio || []);
      }
    } catch (err) {
      console.error(err);
    }
  }

  if (loading) return <div className="p-10 text-center text-slate-500">Yüklənir...</div>;
  if (!user || user.role === 'ADMIN') return <Navigate to="/giris" replace />;

  // --- MÜŞƏRİ ƏMƏLİYYATLARI ---
  async function toggleProblemStatus(problem) {
    const nextStatus = problem.status === 'OPEN' ? 'RESOLVED' : 'OPEN';
    await apiRequest(`/problems/${problem.id}`, {
      method: 'PUT',
      body: JSON.stringify({ status: nextStatus }),
    });
    loadDashboardData();
  }

  async function deleteProblem(id) {
    if (!window.confirm('Bu elanı silmək istədiyinizə əminsiniz?')) return;
    await apiRequest(`/problems/${id}`, { method: 'DELETE' });
    loadDashboardData();
  }

  async function saveProblemEdit(e) {
    e.preventDefault();
    await apiRequest(`/problems/${editingProblem.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        title: editingProblem.title,
        category: editingProblem.category,
        city: editingProblem.city,
        description: editingProblem.description,
      }),
    });
    setEditingProblem(null);
    loadDashboardData();
  }

  // --- USTA ƏMƏLİYYATLARI ---
  async function handleSaveMasterProfile(e) {
    e.preventDefault();
    setStatusMsg('');
    await apiRequest('/masters/profile/me', {
      method: 'PUT',
      body: JSON.stringify(profileForm),
    });
    await refreshUser();
    setStatusMsg('Usta profiliniz uğurla yeniləndi!');
    setTimeout(() => setStatusMsg(''), 3000);
  }

  async function handleAddPortfolio(e) {
    e.preventDefault();
    if (!pFile) return alert('Zəhmət olmasa foto və ya video seçin.');
    const fd = new FormData();
    fd.append('title', pTitle);
    fd.append('description', pDesc);
    fd.append('media', pFile);

    await apiRequest('/masters/portfolio', {
      method: 'POST',
      body: fd,
    });
    setPTitle('');
    setPDesc('');
    setPFile(null);
    loadDashboardData();
  }

  async function savePortfolioEdit(e) {
    e.preventDefault();
    await apiRequest(`/masters/portfolio/${editingPortfolio.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        title: editingPortfolio.title,
        description: editingPortfolio.description,
      }),
    });
    setEditingPortfolio(null);
    loadDashboardData();
  }

  async function deletePortfolio(id) {
    if (!window.confirm('Bu portfel işini silmək istəyirsiniz?')) return;
    await apiRequest(`/masters/portfolio/${id}`, { method: 'DELETE' });
    loadDashboardData();
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            Xoş gəldiniz, {user.full_name}
          </h1>
          <p className="text-sm text-slate-600">
            Rol: <strong>{user.role === 'MASTER' ? 'Peşəkar Usta' : 'Müştəri'}</strong> • {user.email}
          </p>
        </div>
      </div>

      {/* MÜŞƏRİ KABİNETİ */}
      {user.role === 'CUSTOMER' && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-slate-900">Paylaşdığım Problemlər ({myProblems.length})</h2>
          {myProblems.length === 0 ? (
            <div className="bg-white p-8 rounded-2xl border border-slate-200 text-slate-600 text-sm">
              Hələ heç bir problem paylaşmamısınız. "Müştəri Problemləri" bölməsindən yeni elan əlavə edə bilərsiniz.
            </div>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {myProblems.map((p) => (
                <div key={p.id} className="bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col">
                  {p.media_url && (
                    <MediaPreview url={p.media_url} mediaType={p.media_type} alt={p.title} className="w-full h-44 object-cover" />
                  )}
                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between text-xs mb-2">
                        <span className="font-semibold text-blue-600">{p.category}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-semibold ${
                            p.status === 'RESOLVED'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-amber-100 text-amber-700'
                          }`}
                        >
                          {p.status === 'RESOLVED' ? 'Həll olunub' : 'Açıq'}
                        </span>
                      </div>
                      <h3 className="font-bold text-slate-900">{p.title}</h3>
                      <p className="mt-1 text-sm text-slate-600 line-clamp-2">{p.description}</p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-2">
                      <button
                        onClick={() => toggleProblemStatus(p)}
                        className="flex-1 inline-flex items-center justify-center gap-1 text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 py-2 px-2.5 rounded-lg"
                      >
                        <CheckCircle className="w-3.5 h-3.5" />
                        {p.status === 'OPEN' ? 'Həll Olundu' : 'Yenidən Aç'}
                      </button>
                      <button
                        onClick={() => setEditingProblem(p)}
                        className="inline-flex items-center justify-center gap-1 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 py-2 px-2.5 rounded-lg"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Redaktə
                      </button>
                      <button
                        onClick={() => deleteProblem(p.id)}
                        className="inline-flex items-center justify-center gap-1 text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 py-2 px-2.5 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* USTA KABİNETİ */}
      {user.role === 'MASTER' && (
        <>
          {/* Profil Redaktəsi */}
          <section className="bg-white rounded-2xl border border-slate-200 p-6">
            <h2 className="text-xl font-bold text-slate-900 mb-4">Usta Profili Məlumatları</h2>
            {statusMsg && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-50 text-emerald-700 text-sm font-medium">
                {statusMsg}
              </div>
            )}
            <form onSubmit={handleSaveMasterProfile} className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Ad və Soyad</label>
                <input
                  type="text"
                  required
                  value={profileForm.full_name}
                  onChange={(e) => setProfileForm({ ...profileForm, full_name: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Əsas İxtisas</label>
                <select
                  value={profileForm.specialty}
                  onChange={(e) => setProfileForm({ ...profileForm, specialty: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Təcrübə (İl)</label>
                <input
                  type="number"
                  min="1"
                  value={profileForm.experience_years}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, experience_years: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Telefon</label>
                <input
                  type="text"
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">WhatsApp Nömrəsi</label>
                <input
                  type="text"
                  value={profileForm.whatsapp}
                  onChange={(e) => setProfileForm({ ...profileForm, whatsapp: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Xidmət Əraziləri</label>
                <input
                  type="text"
                  value={profileForm.service_areas}
                  onChange={(e) => setProfileForm({ ...profileForm, service_areas: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Haqqınızda</label>
                <textarea
                  rows={3}
                  value={profileForm.bio}
                  onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold px-5 py-2.5 rounded-xl text-sm"
                >
                  <Save className="w-4 h-4" /> Profili Yadda Saxla
                </button>
              </div>
            </form>
          </section>

          {/* Portfel İdarəetməsi (CRUD) */}
          <section className="space-y-5">
            <h2 className="text-xl font-bold text-slate-900">Portfelim (Gördüyüm İşlər)</h2>

            <form
              onSubmit={handleAddPortfolio}
              className="bg-white rounded-2xl border border-slate-200 p-5 grid sm:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">İşin Başlığı</label>
                <input
                  type="text"
                  required
                  placeholder="Məs: Kombi montajı"
                  value={pTitle}
                  onChange={(e) => setPTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Qısa Açıqlama</label>
                <input
                  type="text"
                  placeholder="Ərazi və görülən iş..."
                  value={pDesc}
                  onChange={(e) => setPDesc(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Foto / Video</label>
                <label className="flex items-center gap-2 border border-slate-300 rounded-xl px-3 py-2 text-sm cursor-pointer hover:bg-slate-50 truncate">
                  <Upload className="w-4 h-4 text-blue-600 shrink-0" />
                  <span className="truncate">{pFile ? pFile.name : 'Fayl seçin'}</span>
                  <input
                    type="file"
                    accept="image/*,video/*"
                    onChange={(e) => setPFile(e.target.files[0])}
                    className="hidden"
                  />
                </label>
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2.5 px-4 rounded-xl text-sm"
              >
                <Plus className="w-4 h-4" /> Portfelə Əlavə Et
              </button>
            </form>

            <div className="grid md:grid-cols-3 gap-6">
              {portfolio.map((item) => (
                <div key={item.id} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                  <MediaPreview url={item.media_url} mediaType={item.media_type} alt={item.title} className="w-full h-44 object-cover" />
                  <div className="p-4">
                    <h3 className="font-bold text-slate-900">{item.title}</h3>
                    <p className="text-xs text-slate-600 mt-1">{item.description}</p>
                    <div className="mt-3 pt-3 border-t border-slate-100 flex gap-2">
                      <button
                        onClick={() => setEditingPortfolio(item)}
                        className="flex-1 inline-flex items-center justify-center gap-1 text-xs font-semibold bg-slate-100 hover:bg-slate-200 py-2 rounded-lg"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Redaktə
                      </button>
                      <button
                        onClick={() => deletePortfolio(item.id)}
                        className="inline-flex items-center justify-center gap-1 text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 py-2 px-3 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {/* Birbaşa Müraciətlər Bölməsi */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2 mb-4">
          <Inbox className="w-5 h-5 text-blue-600" />
          {user.role === 'MASTER'
            ? `Müştərilərdən Gələn Birbaşa Müraciətlər (${requests.length})`
            : `Ustalara Göndərdiyim Birbaşa Müraciətlər (${requests.length})`}
        </h2>
        {requests.length === 0 ? (
          <p className="text-sm text-slate-500">Hələ birbaşa müraciət yoxdur.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {requests.map((r) => (
              <div key={r.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="font-bold text-sm text-slate-900">{r.subject}</h4>
                  <p className="text-sm text-slate-600">{r.message}</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {user.role === 'MASTER'
                      ? `Müştəri: ${r.customer_name} • Tel: ${r.contact_phone}`
                      : `Usta: ${r.master_name} (${r.specialty}) • Tel: ${r.master_phone}`}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700">
                  <Clock className="w-3.5 h-3.5" /> Göndərilib
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Müştəri Elan Redaktə Modalı */}
      {editingProblem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">Elanı Redaktə Et</h3>
              <button onClick={() => setEditingProblem(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={saveProblemEdit} className="space-y-3">
              <input
                type="text"
                required
                value={editingProblem.title}
                onChange={(e) => setEditingProblem({ ...editingProblem, title: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                value={editingProblem.category}
                onChange={(e) => setEditingProblem({ ...editingProblem, category: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={editingProblem.city}
                onChange={(e) => setEditingProblem({ ...editingProblem, city: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <textarea
                rows={4}
                required
                value={editingProblem.description}
                onChange={(e) =>
                  setEditingProblem({ ...editingProblem, description: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="w-full bg-blue-600 text-white font-semibold py-2.5 rounded-xl text-sm"
              >
                Dəyişiklikləri Yadda Saxla
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Usta Portfel Redaktə Modalı */}
      {editingPortfolio && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">Portfel İşini Redaktə Et</h3>
              <button onClick={() => setEditingPortfolio(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={savePortfolioEdit} className="space-y-3">
              <input
                type="text"
                required
                value={editingPortfolio.title}
                onChange={(e) =>
                  setEditingPortfolio({ ...editingPortfolio, title: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <textarea
                rows={3}
                value={editingPortfolio.description || ''}
                onChange={(e) =>
                  setEditingPortfolio({ ...editingPortfolio, description: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="w-full bg-blue-600 text-white font-semibold py-2.5 rounded-xl text-sm"
              >
                Yadda Saxla
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}