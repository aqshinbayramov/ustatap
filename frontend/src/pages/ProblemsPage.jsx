import React, { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  MessageSquare,
  MapPin,
  CheckCircle,
  Clock,
  X,
  Send,
  Upload,
  Phone,
} from 'lucide-react';
import { apiRequest } from '../api';
import { CATEGORIES, CITIES } from '../constants/categories';
import { useAuth } from '../context/AuthContext';
import MediaPreview from '../components/MediaPreview';

export default function ProblemsPage() {
  const { user } = useAuth();
  const [problems, setProblems] = useState([]);
  const [loading, setLoading] = useState(true);

  const [category, setCategory] = useState('Hamısı');
  const [city, setCity] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQ, setSearchQ] = useState('');

  // Yeni Problem Modalı
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [newCat, setNewCat] = useState(CATEGORIES[0]);
  const [newCity, setNewCity] = useState(CITIES[0]);
  const [description, setDescription] = useState('');
  const [mediaFile, setMediaFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Problem Detalları & Usta Təklifləri Modalı
  const [activeProblem, setActiveProblem] = useState(null);
  const [offers, setOffers] = useState([]);
  const [offerMsg, setOfferMsg] = useState('');
  const [offerPrice, setOfferPrice] = useState('');

  async function fetchProblems(silent = false) {
    if (!silent) setLoading(true);
    try {
      const params = new URLSearchParams();
      if (category !== 'Hamısı') params.set('category', category);
      if (city.trim()) params.set('city', city.trim());
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (searchQ.trim()) params.set('q', searchQ.trim());

      const data = await apiRequest(`/problems?${params.toString()}`);
      setProblems(data);
    } catch (err) {
      console.error(err);
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    fetchProblems(false);

    const interval = setInterval(() => {
      if (document.hidden || showCreate) return;
      fetchProblems(true);
      if (activeProblem) {
        apiRequest(`/problems/${activeProblem.id}/offers`)
          .then((data) => setOffers(data))
          .catch(() => {});
      }
    }, 10000);

    return () => clearInterval(interval);
  }, [category, statusFilter, city, searchQ, showCreate, activeProblem]);

  async function handleCreateProblem(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('title', title);
      fd.append('category', newCat);
      fd.append('city', newCity);
      fd.append('description', description);
      if (mediaFile) {
        fd.append('media', mediaFile);
      }

      await apiRequest('/problems', {
        method: 'POST',
        body: fd,
      });

      setShowCreate(false);
      setTitle('');
      setDescription('');
      setMediaFile(null);
      fetchProblems();
    } catch (err) {
      alert(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function openProblemModal(problem) {
    setActiveProblem(problem);
    setOfferMsg('');
    setOfferPrice('');
    try {
      const data = await apiRequest(`/problems/${problem.id}/offers`);
      setOffers(data);
    } catch {
      setOffers([]);
    }
  }

  async function handleAddOffer(e) {
    e.preventDefault();
    try {
      await apiRequest(`/problems/${activeProblem.id}/offers`, {
        method: 'POST',
        body: JSON.stringify({
          message: offerMsg,
          estimated_price: offerPrice || 'Razılaşma yolu ilə',
        }),
      });
      setOfferMsg('');
      setOfferPrice('');
      const updatedOffers = await apiRequest(`/problems/${activeProblem.id}/offers`);
      setOffers(updatedOffers);
      fetchProblems();
    } catch (err) {
      alert(err.message);
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-extrabold text-slate-900">Müştəri Problemləri</h1>
          <p className="mt-1 text-slate-600">
            Foto və video ilə paylaşılmış real məişət və texniki problemlər.
          </p>
        </div>

        {user?.role === 'CUSTOMER' && (
          <button
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold px-5 py-3 rounded-xl shadow-sm transition"
          >
            <Plus className="w-5 h-5" />
            Yeni Problem Paylaş
          </button>
        )}
      </div>

      {/* Filtr */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          fetchProblems();
        }}
        className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm mb-8 grid sm:grid-cols-5 gap-3"
      >
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
        >
          <option value="Hamısı">Bütün kateqoriyalar</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
        >
          <option value="ALL">Bütün statuslar</option>
          <option value="OPEN">Açıq (Həll gözləyir)</option>
          <option value="RESOLVED">Həll olunub</option>
        </select>

        <input
          type="text"
          placeholder="Şəhər / Rayon..."
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
        />

        <input
          type="text"
          placeholder="Açar söz..."
          value={searchQ}
          onChange={(e) => setSearchQ(e.target.value)}
          className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
        />

        <button
          type="submit"
          className="inline-flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold py-2.5 px-4 rounded-xl text-sm"
        >
          <Search className="w-4 h-4" /> Axtar
        </button>
      </form>

      {/* Kartlar */}
      {loading ? (
        <div className="text-center py-12 text-slate-500">Yüklənir...</div>
      ) : problems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-600">
          Göstəriləcək problem tapılmadı.
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {problems.map((p) => (
            <div
              key={p.id}
              className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md transition flex flex-col"
            >
              {p.media_url && (
                <MediaPreview
                  url={p.media_url}
                  mediaType={p.media_type}
                  alt={p.title}
                  className="w-full h-48 object-cover"
                />
              )}

              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700">
                      {p.category}
                    </span>
                    {p.status === 'RESOLVED' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                        <CheckCircle className="w-3.5 h-3.5" /> Həll olunub
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full">
                        <Clock className="w-3.5 h-3.5" /> Açıq elan
                      </span>
                    )}
                  </div>

                  <h3 className="font-bold text-lg text-slate-900">{p.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 line-clamp-3">{p.description}</p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100">
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-3">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" /> {p.city}
                    </span>
                    <span>Müəllif: {p.customer_name}</span>
                  </div>

                  <button
                    onClick={() => openProblemModal(p)}
                    className="w-full inline-flex items-center justify-center gap-2 bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-800 font-semibold py-2.5 px-4 rounded-xl text-sm transition"
                  >
                    <MessageSquare className="w-4 h-4" />
                    Bax və Təkliflər ({p.offers_count})
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Yeni Problem Paylaşma Modalı */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-slate-900">Yeni Problem Paylaş</h2>
              <button onClick={() => setShowCreate(false)} className="p-1.5 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateProblem} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Problemin Başlığı</label>
                <input
                  type="text"
                  required
                  placeholder="Məs: Kombi su buraxır və qızdırmır"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Kateqoriya</label>
                  <select
                    value={newCat}
                    onChange={(e) => setNewCat(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Şəhər / Rayon</label>
                  <select
                    value={newCity}
                    onChange={(e) => setNewCity(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ətraflı Təsvir</label>
                <textarea
                  required
                  rows={4}
                  placeholder="Problemin nə vaxt yarandığını və detallarını yazın..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Foto və ya Video Yüklə (Maks 50MB)
                </label>
                <label className="flex items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-xl p-4 cursor-pointer hover:border-blue-500 text-sm text-slate-600">
                  <Upload className="w-5 h-5 text-blue-600" />
                  <span>{mediaFile ? mediaFile.name : 'Şəkil (JPG/PNG) və ya Video (MP4) seçin'}</span>
                  <input
                    type="file"
                    accept="image/*,video/*"
                    onChange={(e) => setMediaFile(e.target.files[0])}
                    className="hidden"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold py-3 rounded-xl text-sm"
              >
                {submitting ? 'Yüklənir...' : 'Elanı Dərc Et'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Problem Detalları və Usta Təklifləri Modalı */}
      {activeProblem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between z-10">
              <div>
                <span className="text-xs font-semibold text-blue-600">
                  {activeProblem.category} • {activeProblem.city}
                </span>
                <h2 className="text-lg font-extrabold text-slate-900">{activeProblem.title}</h2>
              </div>
              <button
                onClick={() => setActiveProblem(null)}
                className="p-2 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {activeProblem.media_url && (
                <MediaPreview
                  url={activeProblem.media_url}
                  mediaType={activeProblem.media_type}
                  alt={activeProblem.title}
                  className="w-full max-h-80 object-cover rounded-xl"
                />
              )}

              <div>
                <p className="text-sm text-slate-700 leading-relaxed">{activeProblem.description}</p>
                <div className="mt-3 text-xs text-slate-500 flex flex-wrap gap-4">
                  <span>Paylaşdı: <strong>{activeProblem.customer_name}</strong></span>
                  {activeProblem.customer_phone && (
                    <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                      <Phone className="w-3.5 h-3.5 text-blue-600" /> {activeProblem.customer_phone}
                    </span>
                  )}
                </div>
              </div>

              {/* Usta Kömək Təklifi Formu */}
              {user?.role === 'MASTER' && activeProblem.status === 'OPEN' && (
                <form
                  onSubmit={handleAddOffer}
                  className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 space-y-3"
                >
                  <h3 className="text-sm font-bold text-blue-950">
                    Usta Kimi Kömək Təklifi / Şərh Göndər
                  </h3>
                  <textarea
                    required
                    rows={3}
                    placeholder="Problemi necə həll edəcəyinizi və nə vaxt gələ biləcəyinizi yazın..."
                    value={offerMsg}
                    onChange={(e) => setOfferMsg(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                  <div className="flex flex-wrap gap-3">
                    <input
                      type="text"
                      placeholder="Təxmini qiymət (Məs: 30 AZN)"
                      value={offerPrice}
                      onChange={(e) => setOfferPrice(e.target.value)}
                      className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold px-5 py-2 rounded-xl text-sm"
                    >
                      <Send className="w-4 h-4" /> Təklif Göndər
                    </button>
                  </div>
                </form>
              )}

              {/* Təkliflər Siyahısı */}
              <div>
                <h3 className="text-base font-bold text-slate-900 mb-3">
                  Ustaların Təklifləri ({offers.length})
                </h3>
                {offers.length === 0 ? (
                  <p className="text-sm text-slate-500">Hələ heç bir usta təklif bildirməyib.</p>
                ) : (
                  <div className="space-y-3">
                    {offers.map((o) => (
                      <div
                        key={o.id}
                        className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-bold text-sm text-slate-900">{o.master_name}</span>
                            <span className="ml-2 text-xs font-semibold text-blue-700 bg-blue-100 px-2 py-0.5 rounded-full">
                              {o.specialty || 'Usta'}
                            </span>
                          </div>
                          <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-lg">
                            {o.estimated_price}
                          </span>
                        </div>
                        <p className="text-sm text-slate-700">{o.message}</p>
                        <div className="text-xs text-slate-600 flex items-center gap-4 pt-1">
                          <a href={`tel:${o.master_phone}`} className="font-semibold text-blue-600 hover:underline">
                            Tel: {o.master_phone}
                          </a>
                          {o.whatsapp && (
                            <a
                              href={`https://wa.me/${o.whatsapp.replace(/\D/g, '')}`}
                              target="_blank"
                              rel="noreferrer"
                              className="font-semibold text-emerald-600 hover:underline"
                            >
                              WhatsApp-a keç
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}