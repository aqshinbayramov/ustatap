import React, { useState } from 'react';
import {
  Check,
  X,
  Copy,
  Plus,
  Trash2,
  Edit3,
  Power,
  KeyRound,
  Ban,
  Unlock,
  Globe,
  Shield,
  Bell,
  Save,
  RefreshCw,
} from 'lucide-react';
import { adminApiRequest } from '../adminApi';

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('az-AZ', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/* ============================================================================
   1. PENDING APPROVALS (TƏSDİQ GÖZLƏYƏN ADMİNLƏR)
   ============================================================================ */
export function PendingApprovalsSection({ pendingList, permissionsCatalog, onRefresh, notify }) {
  const [selectedAdmin, setSelectedAdmin] = useState(null);
  const [selectedPerms, setSelectedPerms] = useState([]);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [busy, setBusy] = useState(false);

  function togglePerm(key) {
    setSelectedPerms((prev) =>
      prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]
    );
  }

  async function handleApprove() {
    if (selectedPerms.length === 0) {
      notify('error', 'Təsdiqləməzdən əvvəl ən azı 1 icazə seçməlisiniz.');
      return;
    }
    setBusy(true);
    try {
      await adminApiRequest(`/admin/pending-approvals/${selectedAdmin.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ permissions: selectedPerms }),
      });
      notify('success', `${selectedAdmin.full_name} təsdiqləndi və aktivləşdirildi.`);
      setSelectedAdmin(null);
      setSelectedPerms([]);
      onRefresh();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleReject() {
    setBusy(true);
    try {
      await adminApiRequest(`/admin/pending-approvals/${rejectTarget.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason }),
      });
      notify('success', `${rejectTarget.full_name} müraciəti rədd edildi.`);
      setRejectTarget(null);
      setRejectReason('');
      onRefresh();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold">Təsdiq Gözləyən Adminlər ({pendingList.length})</h2>
      {pendingList.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-400">
          Hazırda təsdiq gözləyən admin müraciəti yoxdur.
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {pendingList.map((a) => (
            <div key={a.id} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-white">{a.full_name}</h3>
                  <p className="text-xs text-slate-400">{a.email} • {a.phone}</p>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-300">
                  Pending Approval
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-slate-950 rounded-xl p-2.5 border border-slate-800">
                  <span className="text-slate-400 block">Mobil təsdiq:</span>
                  <span className={a.phone_verified ? 'text-emerald-400 font-semibold' : 'text-rose-400'}>
                    {a.phone_verified ? 'Təsdiqlənib' : 'Təsdiqlənməyib'}
                  </span>
                </div>
                <div className="bg-slate-950 rounded-xl p-2.5 border border-slate-800">
                  <span className="text-slate-400 block">E-poçt təsdiq:</span>
                  <span className={a.email_verified ? 'text-emerald-400 font-semibold' : 'text-rose-400'}>
                    {a.email_verified ? 'Təsdiqlənib' : 'Təsdiqlənməyib'}
                  </span>
                </div>
              </div>

              <div className="text-xs text-slate-500">Qeydiyyat tarixi: {formatDate(a.created_at)}</div>

              <div className="flex gap-2 pt-2 border-t border-slate-800">
                <button
                  onClick={() => {
                    setSelectedAdmin(a);
                    setSelectedPerms(['dashboard.view', 'users.view']);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white py-2 rounded-xl text-xs font-semibold"
                >
                  <Check className="w-4 h-4" /> İcazə Təyin Et və Təsdiqlə
                </button>
                <button
                  onClick={() => {
                    setRejectTarget(a);
                    setRejectReason('');
                  }}
                  className="inline-flex items-center justify-center gap-1 bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 px-3.5 py-2 rounded-xl text-xs font-semibold"
                >
                  <X className="w-4 h-4" /> Rədd Et
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Təsdiq + İcazə Təyini Modalı */}
      {selectedAdmin && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">İcazələri Seç və Təsdiqlə</h3>
                <p className="text-xs text-slate-400">{selectedAdmin.full_name} ({selectedAdmin.email})</p>
              </div>
              <button onClick={() => setSelectedAdmin(null)}><X className="w-5 h-5" /></button>
            </div>

            <div className="space-y-2">
              {permissionsCatalog.map((perm) => (
                <label
                  key={perm.key}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer hover:border-slate-700"
                >
                  <div>
                    <div className="text-xs font-semibold text-white">{perm.label}</div>
                    <div className="text-[11px] text-slate-500">{perm.group} • {perm.key}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={selectedPerms.includes(perm.key)}
                    onChange={() => togglePerm(perm.key)}
                    className="w-4 h-4 accent-emerald-500"
                  />
                </label>
              ))}
            </div>

            <button
              disabled={busy}
              onClick={handleApprove}
              className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white py-2.5 rounded-xl text-sm font-semibold"
            >
              {busy ? 'Təsdiqlənir...' : `Hesabı Aktivləşdir (${selectedPerms.length} icazə)`}
            </button>
          </div>
        </div>
      )}

      {/* Rədd Etmə Modalı */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Müraciəti Rədd Et</h3>
              <button onClick={() => setRejectTarget(null)}><X className="w-5 h-5" /></button>
            </div>
            <p className="text-xs text-slate-400">
              <strong>{rejectTarget.full_name}</strong> müraciətini rədd etmək üçün səbəb qeyd edə bilərsiniz (opsional):
            </p>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Rədd səbəbi..."
              className="w-full rounded-xl bg-slate-950 border border-slate-700 p-3 text-sm text-white"
            />
            <button
              disabled={busy}
              onClick={handleReject}
              className="w-full bg-rose-600 hover:bg-rose-700 text-white py-2.5 rounded-xl text-sm font-semibold"
            >
              Rədd Et
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   2. ADMIN MANAGEMENT (ADMİNLƏRİN İDARƏ EDİLMƏSİ)
   ============================================================================ */
export function AdminManagementSection({ adminsList, onRefresh, notify, onOpenPermissions, onOpenIpForAdmin }) {
  const [editTarget, setEditTarget] = useState(null);
  const [busyId, setBusyId] = useState(null);

  async function saveEdit(e) {
    e.preventDefault();
    setBusyId(editTarget.id);
    try {
      await adminApiRequest(`/admin/admins/${editTarget.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          first_name: editTarget.first_name,
          last_name: editTarget.last_name,
          email: editTarget.email,
          phone: editTarget.phone,
          notes: editTarget.notes,
        }),
      });
      notify('success', 'Admin məlumatları yeniləndi.');
      setEditTarget(null);
      onRefresh();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function toggleStatus(admin) {
    const nextStatus = admin.status === 'ACTIVE' ? 'DEACTIVATED' : 'ACTIVE';
    if (nextStatus === 'DEACTIVATED' && !window.confirm(`${admin.full_name} hesabını deaktiv etmək və bütün sessiyalarını bağlamaq istəyirsiniz?`)) {
      return;
    }
    try {
      await adminApiRequest(`/admin/admins/${admin.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      notify('success', `Admin statusu "${nextStatus}" olaraq yeniləndi.`);
      onRefresh();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function revokeSessions(admin) {
    try {
      const res = await adminApiRequest(`/admin/admins/${admin.id}/revoke-sessions`, { method: 'POST' });
      notify('success', res.message);
      onRefresh();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function forcePasswordReset(admin) {
    try {
      const res = await adminApiRequest(`/admin/admins/${admin.id}/force-password-reset`, { method: 'POST' });
      notify('success', res.message);
      onRefresh();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function deleteAdmin(admin) {
    if (!window.confirm(`${admin.full_name} hesabını birdəfəlik silmək istəyirsiniz?`)) return;
    try {
      await adminApiRequest(`/admin/admins/${admin.id}`, { method: 'DELETE' });
      notify('success', 'Admin hesabı silindi.');
      onRefresh();
    } catch (err) {
      notify('error', err.message);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Admin Hesabları ({adminsList.length})</h2>
        <span className="text-xs text-slate-400">Super Admin hesabı təhlükəsizlik üçün bu siyahıdan ayrı qorunur</span>
      </div>

      {adminsList.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-400">
          Hələ əlavə admin hesabı yoxdur. "Admin Invitations" bölməsindən yeni dəvət kodu yaradın.
        </div>
      ) : (
        <div className="space-y-4">
          {adminsList.map((a) => (
            <div key={a.id} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-white text-base">{a.full_name}</h3>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                      a.status === 'ACTIVE'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : a.status === 'PENDING_APPROVAL'
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-rose-500/15 text-rose-400'
                    }`}>
                      {a.status}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] bg-blue-500/15 text-blue-300 font-semibold">
                      {a.role}
                    </span>
                    {a.must_change_password && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] bg-amber-500/20 text-amber-300">
                        Şifrə yeniləmə məcburidir
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{a.email} • {a.phone}</p>
                  {a.notes && <p className="text-xs text-slate-500 mt-1">Qeyd: {a.notes}</p>}
                </div>

                <div className="text-right text-xs text-slate-400 space-y-0.5">
                  <div>Qeydiyyat: <span className="text-slate-200">{formatDate(a.created_at)}</span></div>
                  <div>Son giriş: <span className="text-slate-200">{formatDate(a.last_login_at)}</span></div>
                  <div>Son IP: <span className="font-mono text-slate-200">{a.last_login_ip || '—'}</span></div>
                  <div>Cihaz: <span className="text-slate-200">{a.last_login_device || '—'}</span></div>
                  <div>Aktiv sessiya: <span className="text-emerald-400 font-bold">{a.active_sessions_count || 0}</span></div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(a.permissions || []).length === 0 ? (
                  <span className="text-xs text-slate-500">İcazə təyin edilməyib</span>
                ) : (
                  a.permissions.map((p) => (
                    <span key={p} className="px-2 py-0.5 rounded-lg bg-slate-800 text-slate-300 text-[11px] font-mono">
                      {p}
                    </span>
                  ))
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-800">
                <button
                  onClick={() => setEditTarget({ ...a })}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Redaktə
                </button>
                <button
                  onClick={() => onOpenPermissions(a.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 text-xs font-semibold"
                >
                  <Shield className="w-3.5 h-3.5" /> İcazələr
                </button>
                <button
                  onClick={() => onOpenIpForAdmin(a.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 text-xs font-semibold"
                >
                  <Globe className="w-3.5 h-3.5" /> IP İcazələri ({(a.linked_ips || []).length})
                </button>
                {(a.status === 'ACTIVE' || a.status === 'DEACTIVATED') && (
                  <button
                    onClick={() => toggleStatus(a)}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      a.status === 'ACTIVE'
                        ? 'bg-amber-600/20 text-amber-300 hover:bg-amber-600/30'
                        : 'bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/30'
                    }`}
                  >
                    {a.status === 'ACTIVE' ? <><Ban className="w-3.5 h-3.5" /> Deaktiv Et</> : <><Unlock className="w-3.5 h-3.5" /> Aktivləşdir</>}
                  </button>
                )}
                <button
                  onClick={() => revokeSessions(a)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold"
                >
                  <Power className="w-3.5 h-3.5" /> Sessiyaları Bağla
                </button>
                <button
                  onClick={() => forcePasswordReset(a)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                >
                  <KeyRound className="w-3.5 h-3.5" /> Şifrə Yeniləmə Tələb Et
                </button>
                <button
                  onClick={() => deleteAdmin(a)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 text-xs font-semibold ml-auto"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Sil
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Admin Redaktə Modalı */}
      {editTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Admin Məlumatlarını Redaktə Et</h3>
              <button onClick={() => setEditTarget(null)}><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={saveEdit} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={editTarget.first_name}
                  onChange={(e) => setEditTarget({ ...editTarget, first_name: e.target.value })}
                  placeholder="Ad"
                  className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
                />
                <input
                  type="text"
                  required
                  value={editTarget.last_name}
                  onChange={(e) => setEditTarget({ ...editTarget, last_name: e.target.value })}
                  placeholder="Soyad"
                  className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
                />
              </div>
              <input
                type="email"
                required
                value={editTarget.email}
                onChange={(e) => setEditTarget({ ...editTarget, email: e.target.value })}
                placeholder="E-poçt"
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
              />
              <input
                type="text"
                required
                value={editTarget.phone}
                onChange={(e) => setEditTarget({ ...editTarget, phone: e.target.value })}
                placeholder="Telefon"
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
              />
              <textarea
                rows={2}
                value={editTarget.notes || ''}
                onChange={(e) => setEditTarget({ ...editTarget, notes: e.target.value })}
                placeholder="Qeyd (opsional)"
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
              />
              <button
                disabled={busyId === editTarget.id}
                type="submit"
                className="w-full bg-rose-600 hover:bg-rose-700 text-white py-2.5 rounded-xl text-sm font-semibold"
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

/* ============================================================================
   3. PERMISSIONS MANAGEMENT (FƏRDİ RBAC İCAZƏLƏRİ)
   ============================================================================ */
export function PermissionsSection({ adminsList, permissionsCatalog, initialAdminId, onRefresh, notify }) {
  const [selectedId, setSelectedId] = useState(initialAdminId || adminsList[0]?.id || '');
  const activeAdmin = adminsList.find((a) => String(a.id) === String(selectedId)) || null;
  const [draftPerms, setDraftPerms] = useState(activeAdmin?.permissions || []);
  const [saving, setSaving] = useState(false);

  function handleSelectAdmin(id) {
    setSelectedId(id);
    const found = adminsList.find((a) => String(a.id) === String(id));
    setDraftPerms(found?.permissions || []);
  }

  function togglePerm(key) {
    setDraftPerms((prev) =>
      prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]
    );
  }

  async function savePerms() {
    if (!activeAdmin) return;
    setSaving(true);
    try {
      await adminApiRequest(`/admin/admins/${activeAdmin.id}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ permissions: draftPerms }),
      });
      notify('success', `${activeAdmin.full_name} üçün icazələr yeniləndi.`);
      onRefresh();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold">Səlahiyyətlərin İdarə Edilməsi (RBAC)</h2>
      {adminsList.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-400">
          İcazə təyin etmək üçün əvvəlcə admin hesabı olmalıdır.
        </div>
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-5">
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">Admin Seçin</label>
            <select
              value={selectedId}
              onChange={(e) => handleSelectAdmin(e.target.value)}
              className="w-full sm:max-w-md rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white"
            >
              {adminsList.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.full_name} ({a.email}) — {a.status}
                </option>
              ))}
            </select>
          </div>

          {activeAdmin && (
            <>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {permissionsCatalog.map((perm) => (
                  <label
                    key={perm.key}
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer hover:border-slate-700"
                  >
                    <div>
                      <div className="text-xs font-semibold text-white">{perm.label}</div>
                      <div className="text-[11px] text-slate-500">{perm.group} • {perm.key}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={draftPerms.includes(perm.key)}
                      onChange={() => togglePerm(perm.key)}
                      className="w-4 h-4 accent-rose-500"
                    />
                  </label>
                ))}
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-800">
                <span className="text-xs text-slate-400">
                  Seçilmiş icazə sayı: <strong>{draftPerms.length}</strong> (0 icazə saxlansa aktiv sessiyalar bağlanır)
                </span>
                <button
                  disabled={saving}
                  onClick={savePerms}
                  className="inline-flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl text-sm font-semibold"
                >
                  <Save className="w-4 h-4" /> {saving ? 'Saxlanır...' : 'İcazələri Yadda Saxla'}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   4. ADMIN INVITATIONS (BİRDƏFƏLİK DƏVƏT LİNKLƏRİ)
   ============================================================================ */
export function InvitationsSection({ invitationsList, onRefresh, notify }) {
  const [ttlMinutes, setTtlMinutes] = useState(15);
  const [note, setNote] = useState('');
  const [createdLink, setCreatedLink] = useState('');
  const [creating, setCreating] = useState(false);
  const [createdCode, setCreatedCode] = useState('');

  async function handleCreateInvite(e) {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await adminApiRequest('/admin/invitations', {
        method: 'POST',
        body: JSON.stringify({ ttl_minutes: Number(ttlMinutes), note }),
      });
      const origin = (import.meta.env.VITE_PUBLIC_URL || window.location.origin).replace(/\/+$/, '');
      const fullUrl = `${origin}${res.invitePath}`;
      setCreatedLink(fullUrl);
      setCreatedCode(res.token || '');
      setNote('');
      notify('success', 'Birdəfəlik dəvət kodu yaradıldı.');
      onRefresh();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(id) {
    try {
      await adminApiRequest(`/admin/invitations/${id}/revoke`, { method: 'POST' });
      notify('success', 'Dəvət kodu ləğv edildi.');
      onRefresh();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function copyLink() {
    if (!createdLink) {
      notify('error', 'Kopyalanacaq link tapılmadı.');
      return;
    }

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(createdLink);
        notify('success', 'Dəvət kodu buferə kopyalandı.');
        return;
      }
    } catch (_) {
      // HTTP mühitində və ya clipboard icazəsi olmadıqda fallback istifadə olunur
    }

    try {
      const textarea = document.createElement('textarea');
      textarea.value = createdLink;
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, textarea.value.length);
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);

      if (copied) {
        notify('success', 'Dəvət kodu buferə kopyalandı.');
      } else {
        notify('error', 'Link avtomatik kopyalana bilmədi, sahədən əllə kopyalayın.');
      }
    } catch (_) {
      notify('error', 'Link avtomatik kopyalana bilmədi, sahədən əllə kopyalayın.');
    }
  }

  return (
    <div className="space-y-5">
      <h2 className="text-lg font-bold">Birdəfəlik Dəvət Kodları</h2>

      <form onSubmit={handleCreateInvite} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 grid sm:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-xs font-semibold text-slate-400 mb-1">Müddət (dəqiqə)</label>
          <input
            type="number"
            min={5}
            max={1440}
            value={ttlMinutes}
            onChange={(e) => setTtlMinutes(e.target.value)}
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-semibold text-slate-400 mb-1">Açıqlama / Kim üçün (opsional)</label>
          <input
            type="text"
            placeholder="Məs: Moderator Elvin üçün"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
          />
        </div>
        <button
          disabled={creating}
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 bg-rose-600 hover:bg-rose-700 text-white py-2.5 px-4 rounded-xl text-sm font-semibold"
        >
          <Plus className="w-4 h-4" /> Dəvət Kodu Yarat
        </button>
      </form>

      {(createdLink || createdCode) && (
        <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-2xl p-4 space-y-3">
          <div className="text-xs font-bold text-emerald-300">
            Yeni Birdəfəlik Dəvət (yalnız indi görünür — kodu ayrıca ötürün, linki URL-də tokensiz açın):
          </div>
          {createdCode && (
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-slate-300">Dəvət Kodu:</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={createdCode}
                  className="flex-1 rounded-xl bg-slate-950 border border-emerald-500/30 px-3 py-2 font-mono text-xs text-emerald-200"
                />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      if (navigator.clipboard && window.isSecureContext) {
                        await navigator.clipboard.writeText(createdCode);
                        notify('success', 'Dəvət kodu buferə kopyalandı.');
                        return;
                      }
                    } catch (_) {}
                    const ta = document.createElement('textarea');
                    ta.value = createdCode;
                    ta.style.position = 'fixed';
                    ta.style.top = '-9999px';
                    document.body.appendChild(ta);
                    ta.focus();
                    ta.select();
                    const ok = document.execCommand('copy');
                    document.body.removeChild(ta);
                    notify(ok ? 'success' : 'error', ok ? 'Dəvət kodu buferə kopyalandı.' : 'Kodu əllə kopyalayın.');
                  }}
                  className="inline-flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-white px-4 py-2 rounded-xl text-xs font-semibold"
                >
                  <Copy className="w-4 h-4" /> Kodu Kopyala
                </button>
              </div>
            </div>
          )}
          {createdLink && (
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-slate-300">Qeydiyyat Linki:</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={createdLink}
                  className="flex-1 rounded-xl bg-slate-950 border border-emerald-500/30 px-3 py-2 font-mono text-xs text-emerald-200"
                />
                <button
                  type="button"
                  onClick={copyLink}
                  className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-semibold"
                >
                  <Copy className="w-4 h-4" /> Kopyala
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-800/70 uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">ID / Qeyd</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Yaradılma / Bitmə</th>
              <th className="px-4 py-3">Yaradan</th>
              <th className="px-4 py-3">Əlaqəli Hesab</th>
              <th className="px-4 py-3 text-right">Əməliyyat</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {invitationsList.map((inv) => (
              <tr key={inv.id} className="hover:bg-slate-800/40">
                <td className="px-4 py-3">
                  <div className="font-bold text-white">#{inv.id}</div>
                  <div className="text-slate-400">{inv.note || '—'}</div>
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full font-bold ${
                    inv.status === 'ACTIVE'
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : inv.status === 'CLAIMED'
                      ? 'bg-blue-500/15 text-blue-300'
                      : inv.status === 'COMPLETED'
                      ? 'bg-indigo-500/15 text-indigo-300'
                      : 'bg-slate-700 text-slate-400'
                  }`}>
                    {inv.status}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-300">
                  <div>{formatDate(inv.created_at)}</div>
                  <div className="text-slate-500">Bitmə: {formatDate(inv.expires_at)}</div>
                </td>
                <td className="px-4 py-3 text-slate-300">{inv.created_by_name || '—'}</td>
                <td className="px-4 py-3 text-slate-300">
                  {inv.registered_admin_name ? (
                    <>
                      <div className="font-semibold text-white">{inv.registered_admin_name}</div>
                      <div className="text-slate-400">{inv.registered_admin_status}</div>
                    </>
                  ) : (
                    <span className="text-slate-500">İstifadə edilməyib</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  {(inv.status === 'ACTIVE' || inv.status === 'CLAIMED') && (
                    <button
                      onClick={() => handleRevoke(inv.id)}
                      className="px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 font-semibold"
                    >
                      Ləğv Et
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ============================================================================
   5. IP ACCESS MANAGEMENT (IP WHITELIST)
   ============================================================================ */
export function IpWhitelistSection({ ipData, adminsList, preselectedAdminId, onRefresh, notify }) {
  const [ipAddress, setIpAddress] = useState('');
  const [adminId, setAdminId] = useState(preselectedAdminId ? String(preselectedAdminId) : '');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleAddIp(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await adminApiRequest('/admin/ip-whitelist', {
        method: 'POST',
        body: JSON.stringify({
          ip_address: ipAddress.trim(),
          admin_id: adminId ? Number(adminId) : null,
          description: description.trim(),
        }),
      });
      setIpAddress('');
      setDescription('');
      notify('success', 'IP ünvanı whitelist-ə əlavə edildi.');
      onRefresh();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(item) {
    try {
      await adminApiRequest(`/admin/ip-whitelist/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: !item.is_active }),
      });
      notify('success', `IP statusu yeniləndi.`);
      onRefresh();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function deleteIp(item) {
    if (!window.confirm(`${item.ip_address} ünvanını whitelist-dən silmək istəyirsiniz?`)) return;
    try {
      await adminApiRequest(`/admin/ip-whitelist/${item.id}`, { method: 'DELETE' });
      notify('success', 'IP ünvanı silindi.');
      onRefresh();
    } catch (err) {
      notify('error', err.message);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">IP Whitelist İdarəetməsi</h2>
        <div className="text-xs bg-slate-900 border border-slate-800 px-3 py-1.5 rounded-xl">
          Cari IP ünvanınız: <span className="font-mono text-emerald-400 font-bold">{ipData.current_ip || '—'}</span>
        </div>
      </div>

      <form onSubmit={handleAddIp} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 grid sm:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-xs font-semibold text-slate-400 mb-1">IPv4 / IPv6 Ünvanı *</label>
          <input
            type="text"
            required
            placeholder="Məs: 185.12.34.56"
            value={ipAddress}
            onChange={(e) => setIpAddress(e.target.value)}
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm font-mono text-white"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-400 mb-1">Bağlı Admin (opsional)</label>
          <select
            value={adminId}
            onChange={(e) => setAdminId(e.target.value)}
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
          >
            <option value="">Qlobal (Bütün icazəli adminlər)</option>
            {adminsList.map((a) => (
              <option key={a.id} value={a.id}>{a.full_name} ({a.email})</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-400 mb-1">Açıqlama</label>
          <input
            type="text"
            placeholder="Məs: Ofis fiber IP"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
          />
        </div>
        <button
          disabled={busy}
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 bg-rose-600 hover:bg-rose-700 text-white py-2.5 px-4 rounded-xl text-sm font-semibold"
        >
          <Plus className="w-4 h-4" /> IP Əlavə Et
        </button>
      </form>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-800/70 uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">IP Ünvanı</th>
              <th className="px-4 py-3">Bağlı Hesab</th>
              <th className="px-4 py-3">Açıqlama</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Yaradılıb</th>
              <th className="px-4 py-3 text-right">Əməliyyat</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {(ipData.items || []).map((item) => (
              <tr key={item.id} className="hover:bg-slate-800/40">
                <td className="px-4 py-3 font-mono font-bold text-white">{item.ip_address}</td>
                <td className="px-4 py-3 text-slate-300">
                  {item.admin_name ? `${item.admin_name} (${item.admin_role})` : 'Qlobal'}
                </td>
                <td className="px-4 py-3 text-slate-400">{item.description || '—'}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full font-bold ${
                    item.is_active ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-700 text-slate-400'
                  }`}>
                    {item.is_active ? 'Aktiv' : 'Deaktiv'}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-400">{formatDate(item.created_at)}</td>
                <td className="px-4 py-3 text-right space-x-2">
                  <button
                    onClick={() => toggleActive(item)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
                  >
                    {item.is_active ? 'Deaktiv Et' : 'Aktiv Et'}
                  </button>
                  <button
                    onClick={() => deleteIp(item)}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 font-semibold"
                  >
                    Sil
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ============================================================================
   6. AUDIT LOGS (YALNIZ SUPER ADMIN)
   ============================================================================ */
export function AuditLogsSection({ auditLogs, onRefresh }) {
  const [filterResult, setFilterResult] = useState('ALL');
  const [searchText, setSearchText] = useState('');

  const filtered = auditLogs.filter((log) => {
    if (filterResult !== 'ALL' && log.result !== filterResult) return false;
    if (searchText.trim()) {
      const q = searchText.toLowerCase();
      return (
        String(log.action || '').toLowerCase().includes(q) ||
        String(log.actor_name || '').toLowerCase().includes(q) ||
        String(log.ip_address || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Audit Log Tarixçəsi ({filtered.length})</h2>
        <div className="flex gap-2">
          <input
            type="text"
            placeholder="Əməliyyat, admin və ya IP axtar..."
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            className="rounded-xl bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-white"
          />
          <select
            value={filterResult}
            onChange={(e) => setFilterResult(e.target.value)}
            className="rounded-xl bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-white"
          >
            <option value="ALL">Bütün nəticələr</option>
            <option value="SUCCESS">SUCCESS</option>
            <option value="FAILURE">FAILURE</option>
            <option value="BLOCKED">BLOCKED</option>
          </select>
          <button
            onClick={onRefresh}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-800/70 uppercase text-slate-400">
            <tr>
              <th className="px-4 py-3">Tarix</th>
              <th className="px-4 py-3">Admin</th>
              <th className="px-4 py-3">Əməliyyat</th>
              <th className="px-4 py-3">Nəticə</th>
              <th className="px-4 py-3">IP / Cihaz</th>
              <th className="px-4 py-3">Detallar</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {filtered.map((log) => (
              <tr key={log.id} className="hover:bg-slate-800/40">
                <td className="px-4 py-3 text-slate-400 whitespace-nowrap">{formatDate(log.created_at)}</td>
                <td className="px-4 py-3">
                  <div className="font-semibold text-white">{log.actor_name || 'Sistem / Qonaq'}</div>
                  <div className="text-slate-500">{log.actor_email || '—'}</div>
                </td>
                <td className="px-4 py-3 font-mono text-blue-300">{log.action}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full font-bold ${
                    log.result === 'SUCCESS'
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : log.result === 'BLOCKED'
                      ? 'bg-rose-500/15 text-rose-400'
                      : 'bg-amber-500/15 text-amber-300'
                  }`}>
                    {log.result}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="font-mono text-slate-200">{log.ip_address || '—'}</div>
                  <div className="text-slate-500">{log.device_info || '—'}</div>
                </td>
                <td className="px-4 py-3 text-slate-400 max-w-xs truncate font-mono text-[11px]">
                  {log.details ? JSON.stringify(log.details) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ============================================================================
   7. SECURITY NOTIFICATIONS (TƏHLÜKƏSİZLİK BİLDİRİŞLƏRİ)
   ============================================================================ */
export function NotificationsSection({ notificationsData, onRefresh, notify }) {
  async function markRead(id) {
    try {
      await adminApiRequest(`/admin/notifications/${id}/read`, { method: 'PATCH' });
      onRefresh();
    } catch (err) {
      notify('error', err.message);
    }
  }

  async function markAllRead() {
    try {
      await adminApiRequest('/admin/notifications/read-all', { method: 'POST' });
      notify('success', 'Bütün bildirişlər oxundu kimi işarələndi.');
      onRefresh();
    } catch (err) {
      notify('error', err.message);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold flex items-center gap-2">
          <Bell className="w-5 h-5 text-rose-400" />
          Təhlükəsizlik Bildirişləri (Oxunmamış: {notificationsData.unread_count || 0})
        </h2>
        {(notificationsData.unread_count || 0) > 0 && (
          <button
            onClick={markAllRead}
            className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
          >
            Hamısını Oxundu Et
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {(notificationsData.items || []).length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-400">
            Bildiriş yoxdur.
          </div>
        ) : (
          notificationsData.items.map((n) => (
            <div
              key={n.id}
              className={`p-4 rounded-2xl border flex flex-wrap items-start justify-between gap-3 ${
                n.is_read
                  ? 'bg-slate-900/60 border-slate-800/80'
                  : 'bg-slate-900 border-rose-500/40'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                    n.severity === 'CRITICAL'
                      ? 'bg-rose-600 text-white'
                      : n.severity === 'WARNING'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-blue-500/20 text-blue-300'
                  }`}>
                    {n.severity}
                  </span>
                  <h4 className="font-bold text-sm text-white">{n.title}</h4>
                  {n.email_sent && (
                    <span className="text-[10px] text-emerald-400">• E-poçt göndərildi</span>
                  )}
                </div>
                <p className="text-xs text-slate-300">{n.message}</p>
                <div className="text-[11px] text-slate-500">
                  {formatDate(n.created_at)} • IP: <span className="font-mono">{n.ip_address || '—'}</span>
                </div>
              </div>
              {!n.is_read && (
                <button
                  onClick={() => markRead(n.id)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
                >
                  Oxundu
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   8. SECURITY SETTINGS (TƏHLÜKƏSİZLİK PARAMETRLƏRİ)
   ============================================================================ */
export function SecuritySettingsSection({ settings, onRefresh, notify }) {
  const [form, setForm] = useState(settings || {});
  const [saving, setSaving] = useState(false);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await adminApiRequest('/admin/security-settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      notify('success', 'Təhlükəsizlik parametrləri yadda saxlanıldı.');
      onRefresh();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold">Təhlükəsizlik Parametrləri</h2>
      <form onSubmit={handleSave} className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5 max-w-2xl">
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">Standart Dəvət Kodu Müddəti (dəq)</label>
            <input
              type="number"
              min={5}
              value={form.default_invite_ttl_minutes ?? 15}
              onChange={(e) => setForm({ ...form, default_invite_ttl_minutes: Number(e.target.value) })}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">Admin Sessiya Müddəti (saat)</label>
            <input
              type="number"
              min={1}
              value={form.session_ttl_hours ?? 8}
              onChange={(e) => setForm({ ...form, session_ttl_hours: Number(e.target.value) })}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">Maksimum Uğursuz Giriş Cəhdi</label>
            <input
              type="number"
              min={3}
              value={form.max_login_attempts ?? 5}
              onChange={(e) => setForm({ ...form, max_login_attempts: Number(e.target.value) })}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">Kilidlənmə Müddəti (dəq)</label>
            <input
              type="number"
              min={1}
              value={form.lockout_minutes ?? 15}
              onChange={(e) => setForm({ ...form, lockout_minutes: Number(e.target.value) })}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">OTP Etibarlılıq Müddəti (dəq)</label>
            <input
              type="number"
              min={1}
              value={form.otp_ttl_minutes ?? 2}
              onChange={(e) => setForm({ ...form, otp_ttl_minutes: Number(e.target.value) })}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">OTP Təkrar Göndərmə Gözləməsi (san)</label>
            <input
              type="number"
              min={15}
              value={form.otp_resend_cooldown_seconds ?? 60}
              onChange={(e) => setForm({ ...form, otp_resend_cooldown_seconds: Number(e.target.value) })}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
            />
          </div>
        </div>

        <label className="flex items-center gap-3 p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(form.email_notifications_enabled)}
            onChange={(e) => setForm({ ...form, email_notifications_enabled: e.target.checked })}
            className="w-4 h-4 accent-rose-500"
          />
          <span className="text-xs text-slate-200">
            Kritik təhlükəsizlik hadisələrində Super Admin e-poçtuna avtomatik bildiriş göndər
          </span>
        </label>

        <button
          disabled={saving}
          type="submit"
          className="inline-flex items-center gap-2 bg-rose-600 hover:bg-rose-700 text-white px-5 py-2.5 rounded-xl text-sm font-semibold"
        >
          <Save className="w-4 h-4" /> {saving ? 'Saxlanır...' : 'Parametrləri Yadda Saxla'}
        </button>
      </form>
    </div>
  );
}