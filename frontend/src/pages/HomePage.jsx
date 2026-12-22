import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Wrench,
  Search,
  Camera,
  CheckCircle,
  ArrowRight,
  Award,
  MapPin,
  MessageSquare,
} from 'lucide-react';
import { apiRequest } from '../api';
import { CATEGORIES } from '../constants/categories';
import MediaPreview from '../components/MediaPreview';

export default function HomePage() {
  const [masters, setMasters] = useState([]);
  const [problems, setProblems] = useState([]);

  useEffect(() => {
    function loadHomeData() {
      apiRequest('/masters').then((d) => setMasters(d.slice(0, 3))).catch(() => {});
      apiRequest('/problems?status=OPEN').then((d) => setProblems(d.slice(0, 3))).catch(() => {});
    }

    loadHomeData();
    const interval = setInterval(() => {
      if (!document.hidden) loadHomeData();
    }, 10000);

    return () => clearInterval(interval);
  }, []);

  return (
    <div>
      {/* Hero */}
      <section className="bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 text-white py-16 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-500/20 border border-blue-400/30 text-blue-200 text-xs font-semibold mb-6">
              <Wrench className="w-3.5 h-3.5" />
              Azərbaycanın Müasir Usta Platforması
            </span>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight">
              Evinizdə və ya avtomobilinizdə problem var?{' '}
              <span className="text-blue-400">Foto/video paylaşın, peşəkar usta tapın!</span>
            </h1>
            <p className="mt-5 text-lg text-slate-300 leading-relaxed">
              Santexnika, elektrik, kombi, məişət texnikası, mebel və avtomobil təmiri üzrə
              təcrübəli ustaların real işlərinə baxın və birbaşa əlaqə saxlayın.
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Link
                to="/problemler"
                className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white px-6 py-3.5 rounded-xl font-semibold shadow-lg transition"
              >
                <Camera className="w-5 h-5" />
                Problemi Paylaş
              </Link>
              <Link
                to="/ustalar"
                className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white border border-white/20 px-6 py-3.5 rounded-xl font-semibold transition"
              >
                <Search className="w-5 h-5" />
                Ustaları Axtar
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Kateqoriyalar */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-8">
        <div className="bg-white rounded-2xl shadow-md border border-slate-200 p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 mb-4">
            Populyar Xidmət Sahələri
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {CATEGORIES.map((cat) => (
              <Link
                key={cat}
                to={`/ustalar?specialty=${encodeURIComponent(cat)}`}
                className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 hover:border-blue-500 hover:bg-blue-50/50 transition group"
              >
                <span className="font-semibold text-sm text-slate-800 group-hover:text-blue-700">
                  {cat}
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 transition" />
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Seçilmiş Ustalar */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Təcrübəli Ustalarımız</h2>
            <p className="text-sm text-slate-600">Portfeli və müştəri rəyləri ilə seçilən mütəxəssislər</p>
          </div>
          <Link
            to="/ustalar"
            className="inline-flex items-center gap-1 text-sm font-semibold text-blue-600 hover:text-blue-700"
          >
            Hamısına bax <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          {masters.map((m) => (
            <div
              key={m.id}
              className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm hover:shadow-md transition flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">{m.full_name}</h3>
                    <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-700">
                      {m.specialty}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg">
                    <Award className="w-3.5 h-3.5" /> {m.experience_years} il
                  </span>
                </div>
                <p className="mt-3 text-sm text-slate-600 line-clamp-3">{m.bio}</p>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" /> {m.city}
                </span>
                <Link
                  to="/ustalar"
                  className="font-semibold text-blue-600 hover:underline"
                >
                  Profil və Portfel →
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Son Açıq Problemlər */}
      <section className="bg-slate-100/80 border-t border-slate-200 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">Son Paylaşılan Problemlər</h2>
              <p className="text-sm text-slate-600">Usta köməyi gözləyən aktiv müraciətlər</p>
            </div>
            <Link
              to="/problemler"
              className="inline-flex items-center gap-1 text-sm font-semibold text-blue-600 hover:text-blue-700"
            >
              Bütün elanlar <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {problems.map((p) => (
              <div
                key={p.id}
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm flex flex-col"
              >
                <MediaPreview url={p.media_url} mediaType={p.media_type} alt={p.title} className="w-full h-44 object-cover" />
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span className="font-semibold text-blue-600 bg-blue-50 px-2.5 py-0.5 rounded-full">
                        {p.category}
                      </span>
                      <span className="text-slate-500">{p.city}</span>
                    </div>
                    <h3 className="font-bold text-slate-900 line-clamp-2">{p.title}</h3>
                    <p className="mt-2 text-sm text-slate-600 line-clamp-2">{p.description}</p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="w-3.5 h-3.5" /> {p.offers_count} usta təklifi
                    </span>
                    <Link to="/problemler" className="font-semibold text-blue-600 hover:underline">
                      Ətraflı bax
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Necə İşləyir */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid md:grid-cols-3 gap-8">
          <div className="p-6 rounded-2xl bg-white border border-slate-200">
            <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center font-bold mb-4">
              1
            </div>
            <h3 className="font-bold text-lg text-slate-900">Problemi Foto/Video ilə Yüklə</h3>
            <p className="mt-2 text-sm text-slate-600">
              Nasazlığın şəklini və ya qısa videosunu çəkib ərazinizi qeyd edərək paylaşın.
            </p>
          </div>
          <div className="p-6 rounded-2xl bg-white border border-slate-200">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center font-bold mb-4">
              2
            </div>
            <h3 className="font-bold text-lg text-slate-900">Ustaların Portfelinə Bax</h3>
            <p className="mt-2 text-sm text-slate-600">
              İxtisas və əraziyə görə ustaları süzün, əvvəlki işlərinin foto və videolarını incələyin.
            </p>
          </div>
          <div className="p-6 rounded-2xl bg-white border border-slate-200">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center font-bold mb-4">
              3
            </div>
            <h3 className="font-bold text-lg text-slate-900">Birbaşa Əlaqə və Həll</h3>
            <p className="mt-2 text-sm text-slate-600">
              Telefon/WhatsApp ilə əlaqə saxlayın və ya platforma üzərindən birbaşa müraciət göndərin.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}