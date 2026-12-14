'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Campaign = { id: string; title: string; body: string; url: string; frequency: string; nextRunAt: string | null; lastSentAt: string | null; sentCount: number };
type Subscriber = { id: string; userId: string; name: string; role: 'user' | 'agent'; updatedAt: string };

export default function PushPromotionCampaignPanel() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [form, setForm] = useState({ title: '', body: '', url: '/', frequency: 'once', nextRunAt: '' });
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function refresh() {
    const [campaignResponse, subscriberResponse] = await Promise.all([
      fetch('/api/admin/push-campaigns', { cache: 'no-store' }),
      fetch('/api/admin/push-subscribers', { cache: 'no-store' }),
    ]);
    const [campaignResult, subscriberResult] = await Promise.all([campaignResponse.json(), subscriberResponse.json()]);
    if (campaignResponse.ok) setCampaigns(campaignResult.campaigns);
    else setMessage(campaignResult.error || 'Gagal memuat kampanye');
    if (subscriberResponse.ok) setSubscribers(subscriberResult.subscribers);
  }
  useEffect(() => { const timer = window.setTimeout(() => void refresh(), 0); return () => window.clearTimeout(timer); }, []);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/admin/push-campaigns', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, nextRunAt: new Date(form.nextRunAt).toISOString() }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Gagal membuat kampanye');
      setMessage('Kampanye dibuat'); setForm({ title: '', body: '', url: '/', frequency: 'once', nextRunAt: '' }); await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Gagal membuat kampanye'); }
    finally { setBusy(false); }
  }
  async function send(id: string) {
    setBusy(true); setMessage('');
    try {
      const response = await fetch(`/api/admin/push-campaigns?id=${encodeURIComponent(id)}`, { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Gagal mengirim kampanye');
      setMessage(`Kirim selesai: ${result.sent ?? 0} berhasil, ${result.failed ?? 0} gagal dari ${result.recipients ?? 0} user/member terdaftar.${Array.isArray(result.statusCodes) && result.statusCodes.length ? ` Kode error: ${[...new Set(result.statusCodes)].join(', ')}` : ''}`);
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Gagal mengirim kampanye'); }
    finally { setBusy(false); }
  }
  async function remove(id: string) {
    if (!window.confirm('Hapus kampanye ini?')) return;
    const response = await fetch(`/api/admin/push-campaigns?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (response.ok) await refresh(); else setMessage('Gagal menghapus kampanye');
  }
  return <div className="space-y-5">
    <Card><CardHeader><CardTitle>User/member yang mengaktifkan notifikasi ({subscribers.length})</CardTitle></CardHeader><CardContent>
      {subscribers.length === 0 ? <p className="text-sm text-slate-500">Belum ada user/member yang berlangganan notifikasi.</p> : <ul className="divide-y">{subscribers.map(subscriber => <li key={subscriber.id} className="flex justify-between gap-4 py-3 text-sm"><span className="font-medium">{subscriber.name}</span><span className="text-slate-500">{subscriber.role === 'agent' ? 'Member' : 'User'} · aktif {new Date(subscriber.updatedAt).toLocaleString('id-ID')}</span></li>)}</ul>}
    </CardContent></Card>
    <Card><CardHeader><CardTitle>Kampanye Push Promosi</CardTitle></CardHeader><CardContent className="space-y-5">
    <form onSubmit={submit} className="grid gap-3 md:grid-cols-2">
      <div><Label>Judul</Label><Input required maxLength={120} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} /></div>
      <div><Label>Tautan (URL relatif atau HTTPS)</Label><Input required maxLength={500} value={form.url} onChange={e => setForm({ ...form, url: e.target.value })} /></div>
      <div className="md:col-span-2"><Label>Pesan</Label><Input required maxLength={500} value={form.body} onChange={e => setForm({ ...form, body: e.target.value })} /></div>
      <div><Label>Jadwal berikutnya</Label><Input required type="datetime-local" value={form.nextRunAt} onChange={e => setForm({ ...form, nextRunAt: e.target.value })} /></div>
      <div><Label>Pengulangan</Label><select className="h-10 w-full rounded-md border px-3" value={form.frequency} onChange={e => setForm({ ...form, frequency: e.target.value })}><option value="once">Sekali</option><option value="daily">Harian</option><option value="weekly">Mingguan</option><option value="monthly">Bulanan</option></select></div>
      <Button disabled={busy} type="submit" className="md:col-span-2">Buat kampanye</Button>
    </form>
    {message && <p role="status">{message}</p>}
    <div className="space-y-3">{campaigns.map(c => <article key={c.id} className="rounded-lg border p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">{c.title}</h3><p>{c.body}</p><p className="text-sm text-slate-500">{c.frequency} · berikutnya: {c.nextRunAt ? new Date(c.nextRunAt).toLocaleString('id-ID') : 'nonaktif'} · kirim: {c.sentCount} · terakhir: {c.lastSentAt ? new Date(c.lastSentAt).toLocaleString('id-ID') : 'belum pernah'}</p></div><div className="flex gap-2"><Button disabled={busy} type="button" onClick={() => void send(c.id)}>Kirim sekarang</Button><Button variant="outline" type="button" onClick={() => void remove(c.id)}>Hapus</Button></div></div></article>)}</div>
  </CardContent></Card>
  </div>;
}
