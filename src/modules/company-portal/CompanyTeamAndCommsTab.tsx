import React, { useEffect, useState } from 'react';
import { Bell, Plus, Send, Trash2, Users } from 'lucide-react';
import { CompanyMessage, HrRole, NotificationItem, SafeUser } from '../../types/gcc';
import { apiRequest, formatDateID, formatPhoneID, HR_ROLE_LABELS } from '../../services/api';
import { ConfirmModal, Modal, ModuleSkeleton, useToast } from '../../components/ui';

export const CompanyTeamTab: React.FC<{
  companyId: string;
  canManageTeam: boolean;
  isVerified: boolean;
  currentUserId: string;
}> = ({ companyId, canManageTeam, isVerified, currentUserId }) => {
  const { pushToast } = useToast();
  const [members, setMembers] = useState<SafeUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SafeUser | null>(null);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    hrRole: 'hrd_recruitment' as HrRole,
  });

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: SafeUser[] }>(
        `/api/company-portal/team?companyId=${encodeURIComponent(companyId)}`,
      );
      setMembers(res.items || []);
    } catch (e: any) {
      pushToast(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [companyId]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(`/api/company-portal/team?companyId=${encodeURIComponent(companyId)}`, {
        method: 'POST',
        body: JSON.stringify({ ...form, companyId }),
      });
      pushToast('Anggota tim HRD berhasil ditambahkan.');
      setOpen(false);
      setForm({ fullName: '', email: '', phone: '', password: '', hrRole: 'hrd_recruitment' });
      await load();
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleRoleChange = async (userId: string, hrRole: HrRole) => {
    try {
      await apiRequest(`/api/company-portal/team/${userId}?companyId=${encodeURIComponent(companyId)}`, {
        method: 'PUT',
        body: JSON.stringify({ hrRole, companyId }),
      });
      pushToast('Peran tim HRD diperbarui.');
      await load();
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/company-portal/team/${deleteTarget.id}?companyId=${encodeURIComponent(companyId)}`, {
        method: 'DELETE',
      });
      pushToast('Anggota tim HRD dihapus.');
      setDeleteTarget(null);
      await load();
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  if (loading) return <ModuleSkeleton />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#0F2240]">Manajemen Tim HRD</h2>
          <p className="text-xs text-slate-500">Kelola beberapa akun HR dalam satu perusahaan dengan pemeriksaan hak akses di backend.</p>
        </div>
        {canManageTeam && isVerified && (
          <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0">
            <Plus className="h-3.5 w-3.5 text-[#D8B565]" />
            <span>Tambah Akun HR</span>
          </button>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#F8FAFC] border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Nama & Email</th>
              <th className="px-4 py-3 font-semibold">Telepon</th>
              <th className="px-4 py-3 font-semibold">Peran HRD</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {members.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-3">
                  <p className="font-semibold text-[#0F2240]">{m.fullName}</p>
                  <p className="text-[11px] text-slate-500">{m.email}</p>
                </td>
                <td className="px-4 py-3 text-slate-600">{m.phone || '-'}</td>
                <td className="px-4 py-3">
                  {canManageTeam && isVerified ? (
                    <select
                      value={m.hrRole || 'hrd_manager'}
                      onChange={(e) => void handleRoleChange(m.id, e.target.value as HrRole)}
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px]"
                    >
                      <option value="hrd_manager">{HR_ROLE_LABELS.hrd_manager}</option>
                      <option value="hrd_recruitment">{HR_ROLE_LABELS.hrd_recruitment}</option>
                      <option value="hrd_admin">{HR_ROLE_LABELS.hrd_admin}</option>
                    </select>
                  ) : (
                    HR_ROLE_LABELS[m.hrRole || 'hrd_manager']
                  )}
                </td>
                <td className="px-4 py-3 font-medium text-emerald-700">{m.status === 'active' ? 'Aktif' : 'Nonaktif'}</td>
                <td className="px-4 py-3 text-right">
                  {canManageTeam && isVerified && m.id !== currentUserId && (
                    <button type="button" onClick={() => setDeleteTarget(m)} className="rounded p-1.5 text-rose-700 hover:bg-rose-50" title="Hapus">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px] text-slate-600">
        <div><p className="font-bold text-[#0F2240] mb-0.5 inline-flex items-center gap-1"><Users className="h-3.5 w-3.5 text-[#9E771E]" />HRD Manager</p><p>Akses penuh perusahaan termasuk lowongan, ATS, jadwal, kemitraan, penempatan, dan kelola tim HR.</p></div>
        <div><p className="font-bold text-[#0F2240] mb-0.5">HRD Recruitment</p><p>Fokus pada Talent Pool, favorit, tahapan ATS pelamar, dan penjadwalan tes/wawancara.</p></div>
        <div><p className="font-bold text-[#0F2240] mb-0.5">HRD Administrator</p><p>Fokus pada profil perusahaan, legalitas, lowongan, program, kemitraan/MoU, penempatan, dan laporan.</p></div>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Tambah Akun Tim HRD">
        <form onSubmit={handleAdd} className="space-y-3">
          <div><label className="text-xs font-medium text-slate-700">Nama Lengkap *</label><input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Email *</label><input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">No. Telepon</label><input value={form.phone} onChange={(e) => setForm({ ...form, phone: formatPhoneID(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-700">Peran HRD</label>
              <select value={form.hrRole} onChange={(e) => setForm({ ...form, hrRole: e.target.value as HrRole })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
                <option value="hrd_manager">HRD Manager</option>
                <option value="hrd_recruitment">HRD Recruitment</option>
                <option value="hrd_admin">HRD Administrator</option>
              </select>
            </div>
            <div><label className="text-xs font-medium text-slate-700">Kata Sandi Awal *</label><input required type="password" minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">Simpan Akun</button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Hapus Anggota Tim HR?"
        description={`Akun ${deleteTarget?.email || ''} akan dihapus dari perusahaan.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
};

export const CompanyCommsTab: React.FC<{ companyId: string }> = ({ companyId }) => {
  const { pushToast } = useToast();
  const [messages, setMessages] = useState<CompanyMessage[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ messages: CompanyMessage[]; notifications: NotificationItem[] }>(
        `/api/company-portal/messages?companyId=${encodeURIComponent(companyId)}`,
      );
      setMessages(res.messages || []);
      setNotifications(res.notifications || []);
    } catch (e: any) {
      pushToast(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [companyId]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      await apiRequest(`/api/company-portal/messages?companyId=${encodeURIComponent(companyId)}`, {
        method: 'POST',
        body: JSON.stringify({ companyId, subject, body }),
      });
      pushToast('Pesan berhasil dikirim.');
      setSubject('');
      setBody('');
      await load();
    } catch (err: any) {
      pushToast(err.message, 'error');
    } finally {
      setSending(false);
    }
  };

  if (loading) return <ModuleSkeleton />;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Compose & Message History */}
      <div className="space-y-4">
        <form onSubmit={handleSend} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#0F2240]">Kirim Pesan / Koordinasi BKK</h3>
          <input required value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subjek pesan" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs" />
          <textarea required rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Tuliskan informasi jadwal rekrutmen, MoU, atau kebutuhan SDM..." className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs" />
          <button type="submit" disabled={sending} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60">
            <Send className="h-3.5 w-3.5 text-[#D8B565]" />
            <span>{sending ? 'Mengirim...' : 'Kirim Pesan'}</span>
          </button>
        </form>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-[#0F2240] mb-3">Riwayat Komunikasi</h3>
          {messages.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">Belum ada pesan komunikasi.</p>
          ) : (
            <ul className="space-y-3">
              {messages.map((m) => (
                <li key={m.id} className="rounded-lg border border-slate-100 bg-[#F8FAFC] p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#0F2240]">{m.subject}</span>
                    <span className="text-[10px] text-slate-400">{formatDateID(m.createdAt)}</span>
                  </div>
                  <p className="text-slate-700 mt-1 whitespace-pre-line">{m.body}</p>
                  <p className="text-[10px] text-[#9E771E] mt-1 font-medium">Dari: {m.senderName} ({m.senderRole})</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Notifications */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-semibold text-[#0F2240] mb-3 inline-flex items-center gap-1.5">
          <Bell className="h-4 w-4 text-[#C59A3D]" />
          <span>Pusat Notifikasi</span>
        </h3>
        {notifications.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">Belum ada notifikasi.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {notifications.map((n) => (
              <li key={n.id} className="py-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-[#0F2240]">{n.title}</p>
                  <span className="text-[10px] text-slate-400 whitespace-nowrap">{formatDateID(n.createdAt)}</span>
                </div>
                <p className="text-slate-600 mt-0.5">{n.message}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
