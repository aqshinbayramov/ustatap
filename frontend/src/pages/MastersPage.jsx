import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Search,
  MapPin,
  Phone,
  Award,
  Briefcase,
  X,
  Send,
  ExternalLink,
  CheckCircle,
} from 'lucide-react';
import { apiRequest } from '../api';
import { CATEGORIES } from '../constants/categories';
import { useAuth } from '../context/AuthContext';
import MediaPreview from '../components/MediaPreview';

export default function MastersPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();

  const [masters, setMasters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [specialty, setSpecialty] = useState(searchParams.get('specialty') || 'Hamısı');
  const [area, setArea] = useState('');
  const [keyword, setKeyword] = useState('');

  const [selectedMaster, setSelectedMaster] = useState(null);
  const [reqSubject, setReqSubject] = useState('');
  const [reqMessage, setReqMessage] = useState('');
  const [reqPhone, setReqPhone] = useState('');
  const [reqSuccess, setReqSuccess] = useState('');
  const [reqError, setReqError] = useState('');

  async function fetchMasters(silent = false) {
    if (!silent) setLoading(true);
    try {
      const params = new URLSearchParams();
      if (specialty && specialty !== 'Hamısı') params.set('specialty', specialty);
      if (area.trim()) params.set('area', area.trim());
      if (keyword.trim()) params.set('q', keyword.trim());

      const data = await apiRequest(`/masters?${params.toString()}`);
      setMasters(data);
    } catch (err) {
      console.error(err);
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    fetchMasters(false);

    const interval = setInterval(() => {
      if (document.hidden || selectedMaster) return;
      fetchMasters(true);
    }, 10000);

    return () => clearInterval(interval);
  }, [specialty, area, keyword, selectedMaster]);

  async function openMasterDetail(id) {
    try {
      const data = await apiRequest(`/masters/${id}`);
      setSelectedMaster(data);
      setReqSubject('');
      setReqMessage('');
      setReqPhone(user?.phone || '');
      setReqSuccess('');
      setReqError('');
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleDirectRequest(e) {
    e.preventDefault();
    setReqError('');
    setReqSuccess('');
    try {
      await apiRequest('/problems/direct-request', {
        method: 'POST',
        body: JSON.stringify({
          master_id: selectedMaster.id,
          subject: reqSubject,
          message: reqMessage,
          contact_phone: reqPhone,
        }),
      });
      setReqSuccess('Müraciətiniz ustaya uğurla göndərildi!');
      setReqSubject('');
      setReqMessage('');
    } catch (err) {
      setReqError(err.message);
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="mb-8">
        <h1 className="text-3xl font-extrabold text-slate-900">Peşəkar Ustalar Kataloqu</h1>
        <p className="mt-1 text-slate-600">
          İxtisas, xidmət ərazisi və açar sözə görə axtarış aparın, ustaların portfel işlərini incələyin.
        </p>
      </div>

      {/* Filtr Paneli */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          fetchMasters();
        }}
        className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm mb-8 grid sm:grid-cols-4 gap-4"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">İxtisas / Kateqoriya</label>
          <select
            value={specialty}
            onChange={(e) => setSpecialty(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="Hamısı">Bütün ixtisaslar</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Xidmət Ərazisi</label>
          <input
            type="text"
            placeholder="Məs: Yasamal, Xırdalan..."
            value={area}
            onChange={(e) => setArea(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Açar Söz / Ad</label>
          <input
            type="text"
            placeholder="Məs: kombi yuyulması, Rəşad..."
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-end">
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2.5 px-4 rounded-xl text-sm transition"
          >
            <Search className="w-4 h-4" />
            Usta Axtar
          </button>
        </div>
      </form>

      {/* Ustalar Siyahısı */}
      {loading ? (
        <div className="text-center py-12 text-slate-500">Ustalar yüklənir...</div>
      ) : masters.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-600">
          Axtarış kriteriyalarına uyğun usta tapılmadı.
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {masters.map((m) => (
            <div
              key={m.id}
              className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm hover:shadow-md transition flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">{m.full_name}</h3>
                    <span className="inline-block mt-1 px-3 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-700">
                      {m.specialty}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg">
                    <Award className="w-3.5 h-3.5" /> {m.experience_years} il təcrübə
                  </span>
                </div>

                <p className="mt-3 text-sm text-slate-600 line-clamp-3">{m.bio}</p>

                <div className="mt-4 space-y-1.5 text-xs text-slate-600">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>
                      <strong>Ərazilər:</strong> {m.service_areas}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Briefcase className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      <strong>Portfel:</strong> {m.portfolio_count} görülmüş iş
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center gap-2">
                <button
                  onClick={() => openMasterDetail(m.id)}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold py-2.5 px-4 rounded-xl transition"
                >
                  Profil & Portfelə Bax
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Usta Profili və Portfel Modalı */}
      {selectedMaster && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between z-10">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">{selectedMaster.full_name}</h2>
                <p className="text-xs text-blue-600 font-semibold">
                  {selectedMaster.specialty} • {selectedMaster.experience_years} il təcrübə
                </p>
              </div>
              <button
                onClick={() => setSelectedMaster(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Əlaqə və Haqqında */}
              <div className="grid md:grid-cols-3 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div className="md:col-span-2">
                  <h3 className="text-xs font-bold uppercase text-slate-500 mb-1">Usta Haqqında</h3>
                  <p className="text-sm text-slate-700 leading-relaxed">{selectedMaster.bio}</p>
                  <p className="mt-2 text-xs text-slate-600">
                    <strong>Xidmət əraziləri:</strong> {selectedMaster.service_areas}
                  </p>
                </div>

                <div className="space-y-2 flex flex-col justify-center">
                  <a
                    href={`tel:${selectedMaster.phone}`}
                    className="inline-flex items-center justify-center gap-2 w-full bg-slate-900 text-white py-2.5 px-3 rounded-xl text-sm font-semibold hover:bg-slate-800"
                  >
                    <Phone className="w-4 h-4" /> {selectedMaster.phone}
                  </a>
                  {selectedMaster.whatsapp && (
                    <a
                      href={`https://wa.me/${selectedMaster.whatsapp.replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center gap-2 w-full bg-emerald-600 text-white py-2.5 px-3 rounded-xl text-sm font-semibold hover:bg-emerald-700"
                    >
                      WhatsApp ilə Yaz <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>

              {/* Portfel */}
              <div>
                <h3 className="text-lg font-bold text-slate-900 mb-3">
                  Görülmüş İşlər (Portfel — {selectedMaster.portfolio?.length || 0})
                </h3>
                {selectedMaster.portfolio?.length === 0 ? (
                  <p className="text-sm text-slate-500">Hələ portfel işi əlavə edilməyib.</p>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-4">
                    {selectedMaster.portfolio.map((item) => (
                      <div
                        key={item.id}
                        className="border border-slate-200 rounded-xl overflow-hidden bg-white"
                      >
                        <MediaPreview
                          url={item.media_url}
                          mediaType={item.media_type}
                          alt={item.title}
                          className="w-full h-48 object-cover"
                        />
                        <div className="p-3.5">
                          <h4 className="font-bold text-sm text-slate-900">{item.title}</h4>
                          {item.description && (
                            <p className="mt-1 text-xs text-slate-600">{item.description}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Müştəri Ustaya Birbaşa Müraciət Göndərir */}
              <div className="border-t border-slate-200 pt-5">
                <h3 className="text-base font-bold text-slate-900 mb-2">
                  Ustaya Birbaşa Müraciət Göndər
                </h3>
                {user?.role === 'CUSTOMER' ? (
                  <form onSubmit={handleDirectRequest} className="space-y-3">
                    {reqSuccess && (
                      <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700 text-sm flex items-center gap-2">
                        <CheckCircle className="w-4 h-4" /> {reqSuccess}
                      </div>
                    )}
                    {reqError && (
                      <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">{reqError}</div>
                    )}
                    <div className="grid sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        placeholder="Mövzu (Məs: Kombi təmiri lazımdır)"
                        value={reqSubject}
                        onChange={(e) => setReqSubject(e.target.value)}
                        className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                      <input
                        type="text"
                        required
                        placeholder="Əlaqə telefonunuz"
                        value={reqPhone}
                        onChange={(e) => setReqPhone(e.target.value)}
                        className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <textarea
                      required
                      rows={3}
                      placeholder="Problemi və ünvanınızı qısaca yazın..."
                      value={reqMessage}
                      onChange={(e) => setReqMessage(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold px-5 py-2.5 rounded-xl text-sm"
                    >
                      <Send className="w-4 h-4" /> Müraciəti Göndər
                    </button>
                  </form>
                ) : (
                  <p className="text-sm text-slate-600 bg-slate-100 p-3 rounded-xl">
                    Platforma daxilində birbaşa müraciət göndərmək üçün <strong>Müştəri</strong> hesabı ilə daxil olun (və ya yuxarıdakı telefon/WhatsApp ilə birbaşa əlaqə saxlayın).
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}