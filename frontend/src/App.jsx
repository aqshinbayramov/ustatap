import React from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar';
import HomePage from './pages/HomePage';
import MastersPage from './pages/MastersPage';
import ProblemsPage from './pages/ProblemsPage';
import AuthPage from './pages/AuthPage';
import DashboardPage from './pages/DashboardPage';
import AdminControlCenter from './pages/AdminControlCenter';
import AdminRegisterPage from './pages/AdminRegisterPage';

function NotFoundView() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6 text-center">
      <div>
        <h1 className="text-5xl font-extrabold text-slate-900">404</h1>
        <p className="mt-2 text-sm text-slate-500">Axtardığınız səhifə tapılmadı.</p>
      </div>
    </div>
  );
}

export default function App() {
  const location = useLocation();
  const isAdminArea = location.pathname.startsWith('/ustatap-control-center');

  if (isAdminArea) {
    return (
      <Routes>
        <Route path="/ustatap-control-center" element={<AdminControlCenter />} />
        <Route path="/ustatap-control-center/register" element={<AdminRegisterPage />} />
        <Route path="*" element={<NotFoundView />} />
      </Routes>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/ustalar" element={<MastersPage />} />
          <Route path="/problemler" element={<ProblemsPage />} />
          <Route path="/giris" element={<AuthPage />} />
          <Route path="/panel" element={<DashboardPage />} />
          <Route path="*" element={<NotFoundView />} />
        </Routes>
      </main>
      <footer className="bg-white border-t border-slate-200 py-6 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} UstaTAP — Bütün hüquqlar qorunur.
      </footer>
    </div>
  );
}