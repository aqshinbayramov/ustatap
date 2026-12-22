import React, { useEffect, useState, useCallback } from 'react';
import {
  Shield,
  LayoutDashboard,
  Users,
  UserCheck,
  Key,
  Link2,
  Globe,
  FileText,
  Bell,
  Settings,
  Briefcase,
  Image,
  Inbox,
  LogOut,
  Menu,
  X,
  Ban,
  Unlock,
  Trash2,
  Edit3,
  KeyRound,
  AlertTriangle,
} from 'lucide-react';
import { adminApiRequest, getAdminToken, setAdminToken, clearAdminToken } from '../adminApi';
import { CATEGORIES } from '../constants/categories';
import MediaPreview from '../components/MediaPreview';
import {
  PendingApprovalsSection,
  AdminManagementSection,
  PermissionsSection,
  InvitationsSection,
  IpWhitelistSection,
  AuditLogsSection,
  NotificationsSection,
  SecuritySettingsSection,
} from '../components/AdminSecuritySections';

export default function AdminControlCenter() {
  // IP Whitelist qapısı: checking | blocked | allowed
  const [ipGate, setIpGate] = useState('checking');
  const [admin, setAdmin] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  // Daimi Admin Login state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  // Şifrə dəyişmə modal/ekranı
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [cpCurrent, setCpCurrent] = useState('');
  const [cpNew, setCpNew] = useState('');
  const [cpConfirm, setCpConfirm] = useState('');
  const [cpError, setCpError] = useState('');

  // Naviqasiya & Bildiriş Toast
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [focusedAdminId, setFocusedAdminId] = useState(null);

  // Platforma və Təhlükəsizlik dataları
  const [stats, setStats] = useState(null);
  const [usersList, setUsersList] = useState([]);
  const [problemsList, setProblemsList] = useState([]);
  const [portfolioList, setPortfolioList] = useState([]);
  const [requestsList, setRequestsList] = useState([]);
  const [editProblem, setEditProblem] = useState(null);

  // Super Admin dataları
  const [permissionsCatalog, setPermissionsCatalog] = useState([]);
  const [pendingList, setPendingList] = useState([]);
  const [adminsList, setAdminsList] = useState([]);
  const [invitationsList, setInvitationsList] = useState([]);
  const [ipData, setIpData] = useState({ current_ip: '', items: [] });
  const [auditLogs, setAuditLogs] = useState([]);
  const [notificationsData, setNotificationsData] = useState({ unread_count: 0, items: [] });
  const [securitySettings, setSecuritySettings] = useState(null);

  const isSuperAdmin = admin?.role === 'SUPER_ADMIN';

  const hasPerm = useCallback(
    (key) => {
      if (!admin) return false;
      if (admin.role === 'SUPER_ADMIN') return true;
      return Array.isArray(admin.permissions) && admin.permissions.includes(key);
    },
    [admin]
  );

  function notify(type, message) {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  }

  // 1. IP Whitelist + Mövcud sessiya yoxlaması
  useEffect(() => {
    async function initGate() {
      try {
        await adminApiRequest('/admin-auth/access-check', { skipAuth: true });
        setIpGate('allowed');

        if (getAdminToken()) {
          try {
            const me = await adminApiRequest('/admin-auth/me');
            setAdmin(me.admin);
          } catch {
            clearAdminToken();
            setAdmin(null);
          }
        }
      } catch {
        setIpGate('blocked');
      } finally {
        setAuthLoading(false);
      }
    }
    initGate();
  }, []);

  // 2. Məlumatların icazələrə uyğun yüklənməsi
  const loadData = useCallback(async () => {
    if (!admin || admin.must_change_password) return;

    try {
      const jobs = [];

      if (hasPerm('dashboard.view')) {
        jobs.push(adminApiRequest('/admin/stats').then(setStats).catch(() => {}));
      }
      if (hasPerm('users.view')) {
        jobs.push(adminApiRequest('/admin/users').then(setUsersList).catch(() => {}));
      }
      if (hasPerm('problems.manage')) {
        jobs.push(adminApiRequest('/admin/problems').then(setProblemsList).catch(() => {}));
      }
      if (hasPerm('portfolio.manage')) {
        jobs.push(adminApiRequest('/admin/portfolio').then(setPortfolioList).catch(() => {}));
      }
      if (hasPerm('requests.view')) {
        jobs.push(adminApiRequest('/admin/requests').then(setRequestsList).catch(() => {}));
      }

      if (isSuperAdmin) {
        jobs.push(
          adminApiRequest('/admin/permissions-catalog').then(setPermissionsCatalog).catch(() => {}),
          adminApiRequest('/admin/pending-approvals').then(setPendingList).catch(() => {}),
          adminApiRequest('/admin/admins').then(setAdminsList).catch(() => {}),
          adminApiRequest('/admin/invitations').then(setInvitationsList).catch(() => {}),
          adminApiRequest('/admin/ip-whitelist').then(setIpData).catch(() => {}),
          adminApiRequest('/admin/audit-logs?limit=150').then(setAuditLogs).catch(() => {}),
          adminApiRequest('/admin/notifications').then(setNotificationsData).catch(() => {}),
          adminApiRequest('/admin/security-settings').then(setSecuritySettings).catch(() => {})
        );
      }

      await Promise.all(jobs);
    } catch (err) {
      if (err.status === 401 || err.status === 404) {
        clearAdminToken();
        setAdmin(null);
        if (err.status === 404) setIpGate('blocked');
      }
    }
  }, [admin, hasPerm, isSuperAdmin]);

  // 4 saniyəlik canlı sinxronizasiya
  useEffect(() => {
    if (!admin || admin.must_change_password) return;
    loadData();

    const interval = setInterval(() => {
      if (document.hidden || editProblem || showChangePassword) return;
      loadData();
    }, 4000);

    return () => clearInterval(interval);
  }, [admin, loadData, editProblem, showChangePassword]);

  async function handleLogin(e) {
    e.preventDefault();
    setAuthError('');
    setLoggingIn(true);
    try {
      const res = await adminApiRequest('/admin-auth/login', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      setAdminToken(res.token);
      setAdmin(res.admin);
      setPassword('');
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleLogout() {
    try {
      await adminApiRequest('/admin-auth/logout', { method: 'POST' });
    } catch {}
    clearAdminToken();
    setAdmin(null);
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setCpError('');
    try {
      const res = await adminApiRequest('/admin-auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          current_password: cpCurrent,
          new_password: cpNew,
          confirm_password: cpConfirm,
        }),
      });
      setAdmin((prev) => ({ ...prev, must_change_password: false }));
      setShowChangePassword(false);
      setCpCurrent('');
      setCpNew('');
      setCpConfirm('');
      notify('success', res.message);
    } catch (err) {
      setCpError(err.message);
    }
  }

  // Platforma moderasiya əməliyyatları
  async function toggleBlockUser(u) {
    try {
      await adminApiRequest(`/admin/users/${u.id}/block`, {
        method: 'PATCH',
        body: JSON.stringify({ is_blocked: !u.is_blocked }),
      });
      notify('success', u.is_blocked ? 'İstifadəçi blokdan çıxarıldı.' : 'İstifadəçi bloklandı.');
      loadData();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function deleteUser(id) {
    if (!window.confirm('Bu istifadəçini və bütün məlumatlarını birdəfəlik silmək istəyirsiniz?')) return;
    try {
      await adminApiRequest(`/admin/users/${id}`, { method: 'DELETE' });
      notify('success', 'İstifadəçi silindi.');
      loadData();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function saveProblemEdit(e) {
    e.preventDefault();
    try {
      await adminApiRequest(`/admin/problems/${editProblem.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: editProblem.title,
          category: editProblem.category,
          city: editProblem.city,
          description: editProblem.description,
          status: editProblem.status,
        }),
      });
      setEditProblem(null);
      notify('success', 'Elan yeniləndi.');
      loadData();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function deleteProblem(id) {
    if (!window.confirm('Bu elanı silmək istəyirsiniz?')) return;
    try {
      await adminApiRequest(`/admin/problems/${id}`, { method: 'DELETE' });
      notify('success', 'Elan silindi.');
      loadData();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function deletePortfolio(id) {
    if (!window.confirm('Bu portfel mediasını silmək istəyirsiniz?')) return;
    try {
      await adminApiRequest(`/admin/portfolio/${id}`, { method: 'DELETE' });
      notify('success', 'Portfel faylı silindi.');
      loadData();
    } catch (err) {
      notify('error', err.message);
    }
  }

  // İCAZƏSİZ IP -> 404 NOT FOUND (Admin login səhifəsi heç göstərilmir)
  if (ipGate === 'blocked') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6 text-center">
        <div>
          <h1 className="text-5xl font-extrabold text-slate-900">404</h1>
          <p className="mt-2 text-sm text-slate-500">Axtardığınız səhifə tapılmadı.</p>
        </div>
      </div>
    );
  }

  if (ipGate === 'checking' || authLoading) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-400 flex items-center justify-center">
        Təhlükəsizlik yoxlaması aparılır...
      </div>
    );
  }

  // DAİMİ ADMİN GİRİŞ SƏHİFƏSİ (Yalnız IP Whitelist-dən keçənlər görür)
  if (!admin) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-11 h-11 rounded-xl bg-rose-600/20 border border-rose-500/40 text-rose-400 flex items-center justify-center">
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight">UstaTAP Admin Portal</h1>
              <p className="text-xs text-slate-400">IP təsdiqləndi • Təsdiqlənmiş admin girişi</p>
            </div>
          </div>

          {authError && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs">
              {authError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">E-poçt və ya Telefon</label>
              <input
                type="text"
                required
                placeholder="admin@ustatap.az və ya +994..."
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">Şifrə</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500"
              />
            </div>
            <button
              disabled={loggingIn}
              type="submit"
              className="w-full bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-semibold py-2.5 rounded-xl text-sm transition"
            >
              {loggingIn ? 'Yoxlanılır...' : 'İdarəetmə Mərkəzinə Daxil Ol'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // MƏCBURİ ŞİFRƏ YENİLƏMƏ EKRANI
  if (admin.must_change_password) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-900 border border-amber-500/40 rounded-2xl p-8 space-y-4">
          <div className="flex items-center gap-2 text-amber-300 font-bold">
            <AlertTriangle className="w-5 h-5" />
            <span>Məcburi Şifrə Yeniləməsi</span>
          </div>
          <p className="text-xs text-slate-400">
            Super Admin tələbinə əsasən paneldən istifadə etməzdən əvvəl yeni güclü şifrə təyin etməlisiniz.
          </p>
          {cpError && <div className="p-3 rounded-xl bg-rose-500/15 text-rose-300 text-xs">{cpError}</div>}
          <form onSubmit={handleChangePassword} className="space-y-3">
            <input
              type="password"
              required
              placeholder="Cari şifrə"
              value={cpCurrent}
              onChange={(e) => setCpCurrent(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-white"
            />
            <input
              type="password"
              required
              placeholder="Yeni şifrə (min 8 simvol, böyük/kiçik hərf, rəqəm)"
              value={cpNew}
              onChange={(e) => setCpNew(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-white"
            />
            <input
              type="password"
              required
              placeholder="Yeni şifrənin təkrarı"
              value={cpConfirm}
              onChange={(e) => setCpConfirm(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-white"
            />
            <button type="submit" className="w-full bg-rose-600 hover:bg-rose-700 py-2.5 rounded-xl text-sm font-semibold">
              Şifrəni Yenilə və Davam Et
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Naviqasiya menyusu (İcazələrə görə dinamik süzülür)
  const navItems = [
    hasPerm('dashboard.view') && { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    isSuperAdmin && { id: 'admins', label: 'Admin Management', icon: Shield },
    isSuperAdmin && { id: 'pending', label: 'Pending Approvals', icon: UserCheck, badge: pendingList.length },
    isSuperAdmin && { id: 'permissions', label: 'Permissions', icon: Key },
    isSuperAdmin && { id: 'invitations', label: 'Admin Invitations', icon: Link2 },
    isSuperAdmin && { id: 'ip-access', label: 'IP Access Management', icon: Globe },
    isSuperAdmin && { id: 'audit', label: 'Audit Logs', icon: FileText },
    isSuperAdmin && { id: 'notifications', label: 'Security Notifications', icon: Bell, badge: notificationsData.unread_count },
    isSuperAdmin && { id: 'settings', label: 'Security Settings', icon: Settings },
    hasPerm('users.view') && { id: 'users', label: 'İstifadəçilər', icon: Users, divider: true },
    hasPerm('problems.manage') && { id: 'problems', label: 'Elanlar', icon: Briefcase },
    hasPerm('portfolio.manage') && { id: 'portfolio', label: 'Portfel Mediaları', icon: Image },
    hasPerm('requests.view') && { id: 'requests', label: 'Müraciətlər', icon: Inbox },
  ].filter(Boolean);

  const currentTabValid = navItems.some((item) => item.id === activeTab);
  const resolvedTab = currentTabValid ? activeTab : navItems[0]?.id || 'dashboard';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex">
      {/* Sidebar (Desktop + Mobile Drawer) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-slate-900 border-r border-slate-800 flex flex-col transform transition-transform lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Shield className="w-6 h-6 text-rose-500" />
            <div>
              <div className="font-extrabold text-sm">UstaTAP Control</div>
              <div className="text-[11px] text-rose-400 font-semibold">
                {isSuperAdmin ? 'Super Admin' : 'Admin'}
              </div>
            </div>
          </div>
          <button onClick={() => setMobileMenuOpen(false)} className="lg:hidden p-1 text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = resolvedTab === item.id;
            return (
              <React.Fragment key={item.id}>
                {item.divider && <div className="my-2 border-t border-slate-800" />}
                <button
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                    active
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge > 0 && (
                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      active ? 'bg-white text-rose-600' : 'bg-rose-600 text-white'
                    }`}>
                      {item.badge}
                    </span>
                  )}
                </button>
              </React.Fragment>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-2">
          <div className="px-2 text-xs">
            <div className="font-bold text-white truncate">{admin.full_name}</div>
            <div className="text-slate-400 truncate text-[11px]">{admin.email}</div>
          </div>
          <button
            onClick={() => setShowChangePassword(true)}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
          >
            <KeyRound className="w-3.5 h-3.5" /> Şifrəni Dəyiş
          </button>
          <button
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 text-xs font-semibold text-rose-300"
          >
            <LogOut className="w-3.5 h-3.5" /> Çıxış
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-slate-900/90 backdrop-blur border-b border-slate-800 px-4 sm:px-6 py-3.5 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileMenuOpen(true)} className="lg:hidden p-1.5 rounded-lg bg-slate-800 text-slate-300">
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-bold text-white">
              {navItems.find((n) => n.id === resolvedTab)?.label || 'Admin Panel'}
            </span>
          </div>
          <div className="text-xs text-emerald-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="hidden sm:inline">Canlı sinxronizasiya</span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          {toast && (
            <div className={`p-3.5 rounded-xl text-xs font-semibold border ${
              toast.type === 'error'
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
            }`}>
              {toast.message}
            </div>
          )}

          {/* 1. DASHBOARD */}
          {resolvedTab === 'dashboard' && stats && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                  <div className="text-xs text-slate-400">Ümumi İstifadəçi</div>
                  <div className="text-2xl font-extrabold mt-1">{stats.total_users}</div>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                  <div className="text-xs text-slate-400">Ustalar</div>
                  <div className="text-2xl font-extrabold text-blue-400 mt-1">{stats.total_masters}</div>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                  <div className="text-xs text-slate-400">Müştərilər</div>
                  <div className="text-2xl font-extrabold text-emerald-400 mt-1">{stats.total_customers}</div>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                  <div className="text-xs text-slate-400">Yarımçıq Qeydiyyat</div>
                  <div className="text-2xl font-extrabold text-amber-300 mt-1">{stats.incomplete_users ?? 0}</div>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                  <div className="text-xs text-slate-400">Aktiv Elanlar</div>
                  <div className="text-2xl font-extrabold text-amber-400 mt-1">{stats.active_problems}</div>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                  <div className="text-xs text-slate-400">Bloklanmış</div>
                  <div className="text-2xl font-extrabold text-rose-400 mt-1">{stats.blocked_users}</div>
                </div>
              </div>

              {isSuperAdmin && stats.security && (
                <div>
                  <h3 className="text-sm font-bold text-slate-300 mb-3">Təhlükəsizlik və Admin Vəziyyəti</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                      <div className="text-xs text-slate-400">Aktiv Adminlər</div>
                      <div className="text-2xl font-extrabold text-blue-400 mt-1">{stats.security.active_admins}</div>
                    </div>
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                      <div className="text-xs text-slate-400">Təsdiq Gözləyən</div>
                      <div className="text-2xl font-extrabold text-amber-300 mt-1">{stats.security.pending_approvals}</div>
                    </div>
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                      <div className="text-xs text-slate-400">Aktiv Dəvətlər</div>
                      <div className="text-2xl font-extrabold text-indigo-400 mt-1">{stats.security.active_invitations}</div>
                    </div>
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                      <div className="text-xs text-slate-400">Whitelist IP-lər</div>
                      <div className="text-2xl font-extrabold text-emerald-400 mt-1">{stats.security.active_whitelist_ips}</div>
                    </div>
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                      <div className="text-xs text-slate-400">Aktiv Sessiyalar</div>
                      <div className="text-2xl font-extrabold text-white mt-1">{stats.security.active_sessions}</div>
                    </div>
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                      <div className="text-xs text-slate-400">Oxunmamış Bildiriş</div>
                      <div className="text-2xl font-extrabold text-rose-400 mt-1">{stats.security.unread_notifications}</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 2–9. SUPER ADMIN BÖLMƏLƏRİ */}
          {resolvedTab === 'admins' && isSuperAdmin && (
            <AdminManagementSection
              adminsList={adminsList}
              onRefresh={loadData}
              notify={notify}
              onOpenPermissions={(id) => {
                setFocusedAdminId(id);
                setActiveTab('permissions');
              }}
              onOpenIpForAdmin={(id) => {
                setFocusedAdminId(id);
                setActiveTab('ip-access');
              }}
            />
          )}

          {resolvedTab === 'pending' && isSuperAdmin && (
            <PendingApprovalsSection
              pendingList={pendingList}
              permissionsCatalog={permissionsCatalog}
              onRefresh={loadData}
              notify={notify}
            />
          )}

          {resolvedTab === 'permissions' && isSuperAdmin && (
            <PermissionsSection
              adminsList={adminsList}
              permissionsCatalog={permissionsCatalog}
              initialAdminId={focusedAdminId}
              onRefresh={loadData}
              notify={notify}
            />
          )}

          {resolvedTab === 'invitations' && isSuperAdmin && (
            <InvitationsSection
              invitationsList={invitationsList}
              onRefresh={loadData}
              notify={notify}
            />
          )}

          {resolvedTab === 'ip-access' && isSuperAdmin && (
            <IpWhitelistSection
              ipData={ipData}
              adminsList={adminsList}
              preselectedAdminId={focusedAdminId}
              onRefresh={loadData}
              notify={notify}
            />
          )}

          {resolvedTab === 'audit' && isSuperAdmin && (
            <AuditLogsSection auditLogs={auditLogs} onRefresh={loadData} />
          )}

          {resolvedTab === 'notifications' && isSuperAdmin && (
            <NotificationsSection
              notificationsData={notificationsData}
              onRefresh={loadData}
              notify={notify}
            />
          )}

          {resolvedTab === 'settings' && isSuperAdmin && securitySettings && (
            <SecuritySettingsSection
              settings={securitySettings}
              onRefresh={loadData}
              notify={notify}
            />
          )}

          {/* PLATFORMA MODERASİYASI: İSTİFADƏÇİLƏR */}
          {resolvedTab === 'users' && hasPerm('users.view') && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-800/70 uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Ad Soyad</th>
                    <th className="px-4 py-3">E-poçt / Telefon</th>
                    <th className="px-4 py-3">Rol</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Əməliyyat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {usersList.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-semibold text-white">{u.full_name}</td>
                      <td className="px-4 py-3 text-slate-400">
                        {u.email || 'E-poçt yoxdur'}
                        <div>{u.phone}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full font-semibold ${
                          u.role === 'MASTER' ? 'bg-blue-500/20 text-blue-300' : 'bg-emerald-500/20 text-emerald-300'
                        }`}>
                          {u.role === 'MASTER' ? `Usta (${u.specialty || ''})` : 'Müştəri'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {u.is_blocked ? (
                          <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-400 font-bold">Bloklanıb</span>
                        ) : u.is_verified === false ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 font-bold">Yarımçıq</span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-bold">Aktiv</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right space-x-2">
                        {hasPerm('users.block') && (
                          <button
                            onClick={() => toggleBlockUser(u)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold ${
                              u.is_blocked ? 'bg-emerald-600/20 text-emerald-300' : 'bg-amber-600/20 text-amber-300'
                            }`}
                          >
                            {u.is_blocked ? <><Unlock className="w-3.5 h-3.5" /> Aç</> : <><Ban className="w-3.5 h-3.5" /> Blokla</>}
                          </button>
                        )}
                        {hasPerm('users.delete') && (
                          <button
                            onClick={() => deleteUser(u.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600/20 text-rose-300 font-semibold"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Sil
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* PLATFORMA MODERASİYASI: ELANLAR */}
          {resolvedTab === 'problems' && hasPerm('problems.manage') && (
            <div className="grid md:grid-cols-3 gap-5">
              {problemsList.map((p) => (
                <div key={p.id} className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex flex-col">
                  {p.media_url && (
                    <MediaPreview url={p.media_url} mediaType={p.media_type} alt={p.title} className="w-full h-44 object-cover" />
                  )}
                  <div className="p-4 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="text-xs text-slate-400 mb-1">{p.category} • {p.city} • {p.customer_name}</div>
                      <h3 className="font-bold text-white text-sm">{p.title}</h3>
                      <p className="text-xs text-slate-400 mt-1 line-clamp-3">{p.description}</p>
                    </div>
                    <div className="mt-4 pt-3 border-t border-slate-800 flex gap-2">
                      <button
                        onClick={() => setEditProblem(p)}
                        className="flex-1 inline-flex items-center justify-center gap-1 bg-slate-800 hover:bg-slate-700 py-2 rounded-lg text-xs font-semibold"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Redaktə
                      </button>
                      <button
                        onClick={() => deleteProblem(p.id)}
                        className="inline-flex items-center justify-center gap-1 bg-rose-600/20 text-rose-300 py-2 px-3 rounded-lg text-xs font-semibold"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Sil
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* PLATFORMA MODERASİYASI: PORTFEL */}
          {resolvedTab === 'portfolio' && hasPerm('portfolio.manage') && (
            <div className="grid md:grid-cols-3 gap-5">
              {portfolioList.map((item) => (
                <div key={item.id} className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
                  <MediaPreview url={item.media_url} mediaType={item.media_type} alt={item.title} className="w-full h-44 object-cover" />
                  <div className="p-4">
                    <div className="text-xs text-blue-400 mb-1">Usta: {item.master_name}</div>
                    <h3 className="font-bold text-sm">{item.title}</h3>
                    <p className="text-xs text-slate-400 mt-1">{item.description}</p>
                    <button
                      onClick={() => deletePortfolio(item.id)}
                      className="mt-3 w-full inline-flex items-center justify-center gap-1 bg-rose-600/20 text-rose-300 py-2 rounded-lg text-xs font-semibold"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Medianı Sil
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* PLATFORMA MODERASİYASI: MÜRACİƏTLƏR */}
          {resolvedTab === 'requests' && hasPerm('requests.view') && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl divide-y divide-slate-800">
              {requestsList.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-400">Birbaşa müraciət yoxdur.</div>
              ) : (
                requestsList.map((r) => (
                  <div key={r.id} className="p-4 flex flex-wrap justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold text-white">{r.subject}</div>
                      <div className="text-slate-400 mt-0.5">{r.message}</div>
                      <div className="text-slate-500 mt-1">
                        Müştəri: {r.customer_name} → Usta: {r.master_name} • Tel: {r.contact_phone}
                      </div>
                    </div>
                    <span className="self-start px-2.5 py-1 rounded-full bg-blue-500/15 text-blue-300 font-semibold">
                      {r.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </main>
      </div>

      {/* Elan Redaktə Modalı */}
      {editProblem && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Elanı Redaktə Et</h3>
              <button onClick={() => setEditProblem(null)}><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={saveProblemEdit} className="space-y-3">
              <input
                type="text"
                required
                value={editProblem.title}
                onChange={(e) => setEditProblem({ ...editProblem, title: e.target.value })}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
              />
              <select
                value={editProblem.category}
                onChange={(e) => setEditProblem({ ...editProblem, category: e.target.value })}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
              >
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select
                value={editProblem.status}
                onChange={(e) => setEditProblem({ ...editProblem, status: e.target.value })}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
              >
                <option value="OPEN">OPEN (Açıq)</option>
                <option value="RESOLVED">RESOLVED (Həll olunub)</option>
              </select>
              <textarea
                rows={4}
                required
                value={editProblem.description}
                onChange={(e) => setEditProblem({ ...editProblem, description: e.target.value })}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
              />
              <button type="submit" className="w-full bg-rose-600 hover:bg-rose-700 text-white font-semibold py-2.5 rounded-xl text-sm">
                Yadda Saxla
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Könüllü Şifrə Yeniləmə Modalı */}
      {showChangePassword && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Şifrəni Yenilə</h3>
              <button onClick={() => setShowChangePassword(false)}><X className="w-5 h-5" /></button>
            </div>
            {cpError && <div className="p-2.5 rounded-xl bg-rose-500/15 text-rose-300 text-xs">{cpError}</div>}
            <form onSubmit={handleChangePassword} className="space-y-3">
              <input
                type="password"
                required
                placeholder="Cari şifrə"
                value={cpCurrent}
                onChange={(e) => setCpCurrent(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
              />
              <input
                type="password"
                required
                placeholder="Yeni şifrə"
                value={cpNew}
                onChange={(e) => setCpNew(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
              />
              <input
                type="password"
                required
                placeholder="Yeni şifrənin təkrarı"
                value={cpConfirm}
                onChange={(e) => setCpConfirm(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
              />
              <button type="submit" className="w-full bg-rose-600 hover:bg-rose-700 text-white py-2.5 rounded-xl text-sm font-semibold">
                Yenilə (Digər sessiyalar bağlanacaq)
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}