'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Campaign = { id: string; title: string; body: string; url: string; frequency: string; nextRunAt: string | null; lastSentAt: string | null; sentCount: number };

export default function PushPromotionCampaignPanel() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [form, setForm] = useState({ title: '', body: '', url: '/', frequency: 'once', nextRunAt: '' });
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function refresh() {
    const response = await fetch('/api/admin/push-campaigns', { cache: 'no-store' });
    const result = await response.json();
    if (response.ok) setCampaigns(result.campaigns);
    else setMessage(result.error || 'Gagal memuat kampanye');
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
            if (!response.ok) throw new Error(result.error === 'CAMPAIGN_NOT_DUE' ? 'Kampanye belum siap dikirim.' : result.error || 'Gagal mengirim kampanye');
            setMessage(`Kirim selesai: ${result.sent} berhasil, ${result.failed} gagal dari ${result.recipients} penerima`); await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Gagal mengirim kampanye'); }
    finally { setBusy(false); }
  }
  async function remove(id: string) {
    if (!window.confirm('Hapus kampanye ini?')) return;
    const response = await fetch(`/api/admin/push-campaigns?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (response.ok) await refresh(); else setMessage('Gagal menghapus kampanye');
  }
  return <Card><CardHeader><CardTitle>Kampanye Push Promosi</CardTitle></CardHeader><CardContent className="space-y-5">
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
  </CardContent></Card>;
}
