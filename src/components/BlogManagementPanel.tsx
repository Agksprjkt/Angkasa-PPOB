'use client';

import { useCallback, useEffect, useEffectEvent, useRef, useState, type ClipboardEvent as ReactClipboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { usePPOB } from '@/context/PPOBContext';
import { blogFonts, blogFontSizes, blogTaxonomyValues, countBlogWords, safeBlogHref, sanitizeBlogHtml, slugifyBlogTitle } from '@/lib/blog-content';
import { getBlogClipboardImages } from '@/lib/blog-clipboard';

const taxonomy = (value: string | string[]) => blogTaxonomyValues(value).join(', ');
const taxonomyValues = (value: string) => value.split(',').map((part) => part.trim()).filter(Boolean);
const localDateValue = (value: string | number | null) => { if (!value) return ''; const date = new Date(value); return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };

type Post = { id: string; title: string; slug: string; excerpt: string; content: string; status: 'draft' | 'scheduled' | 'published'; scheduledAt: string | number | null; publishedAt: string | number | null; seoTitle: string; seoDescription: string; coverFile: string | null; coverAlt: string; categories: string; tags: string; updatedAt: number };
type Draft = Omit<Post, 'id' | 'updatedAt' | 'publishedAt'> & { id?: string };
const empty: Draft = { title: '', slug: '', excerpt: '', content: '', status: 'draft', scheduledAt: null, seoTitle: '', seoDescription: '', coverFile: null, coverAlt: '', categories: '', tags: '' };
const dateValue = (value: string | number | null | undefined) => value ? new Date(value).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '—';

export default function BlogManagementPanel({ view, onViewChange }: { view: 'list' | 'editor'; onViewChange: (view: 'list' | 'editor') => void }) {
  const { addToast } = usePPOB();
  const [posts, setPosts] = useState<Post[]>([]);
  const [draft, setDraft] = useState<Draft>(empty);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [autosaveState, setAutosaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [autosaveSnapshot, setAutosaveSnapshot] = useState(JSON.stringify(empty));
  const savingRef = useRef(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const inlineImageRef = useRef<HTMLInputElement>(null);
  const selectionRef = useRef<Range | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [coverUrl, setCoverUrl] = useState('');
  const wordCount = countBlogWords(draft.content);
  const dirty = JSON.stringify(draft) !== autosaveSnapshot || Boolean(coverFile);
  const busy = saving || uploadingImage;

  useEffect(() => () => { if (coverUrl) URL.revokeObjectURL(coverUrl); }, [coverUrl]);
  const captureEditorSelection = useCallback(() => {
    const selection = window.getSelection();
    if (selection?.rangeCount && editorRef.current?.contains(selection.getRangeAt(0).commonAncestorContainer)) {
      selectionRef.current = selection.getRangeAt(0).cloneRange();
    }
  }, []);
  useEffect(() => {
    document.addEventListener('selectionchange', captureEditorSelection);
    return () => document.removeEventListener('selectionchange', captureEditorSelection);
  }, [captureEditorSelection]);
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => { if (dirty || busy) { event.preventDefault(); event.returnValue = ''; } };
    const navigate = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target.closest('a, [role="tab"], button[data-admin-tab]') : null;
      if (target && (dirty || busy) && !window.confirm('Perubahan belum tersimpan atau unggahan berjalan. Tinggalkan editor?')) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener('beforeunload', unload);
    document.addEventListener('click', navigate, true);
    return () => { window.removeEventListener('beforeunload', unload); document.removeEventListener('click', navigate, true); };
  }, [dirty, busy]);
  const restoreSelection = (range = selectionRef.current) => {
    const editor = editorRef.current;
    if (!editor) return false;
    editor.focus();
    if (range && editor.contains(range.commonAncestorContainer)) { const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(range); return true; }
    return false;
  };
  const canReplaceDraft = () => !savingRef.current && !uploadingImage && (!dirty || window.confirm('Buang perubahan artikel yang belum tersimpan?'));
  const resetDraft = () => { setAutosaveSnapshot(JSON.stringify(empty)); selectionRef.current = null; setDraft(empty); setCoverFile(null); setPreview(false); setAutosaveState('idle'); };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/admin/blog', { cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? 'BLOG_UNAVAILABLE');
      setPosts(body.posts as Post[]);
    } catch (error) { addToast('Blog gagal dimuat', error instanceof Error ? error.message : 'Muat ulang panel.', 'error'); }
    finally { setLoading(false); }
  }, [addToast]);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);
  useEffect(() => { if (editorRef.current && !preview && editorRef.current.innerHTML !== draft.content) editorRef.current.innerHTML = draft.content; }, [draft.content, preview, view]);

  const edit = (post: Post) => { if (!canReplaceDraft()) return; const next: Draft = { id: post.id, title: post.title, slug: post.slug, excerpt: post.excerpt, content: sanitizeBlogHtml(post.content), status: post.status, scheduledAt: post.scheduledAt ? new Date(post.scheduledAt).toISOString() : null, seoTitle: post.seoTitle, seoDescription: post.seoDescription, coverFile: post.coverFile, coverAlt: post.coverAlt, categories: taxonomy(post.categories), tags: taxonomy(post.tags) }; setAutosaveSnapshot(JSON.stringify(next)); selectionRef.current = null; setDraft(next); setCoverFile(null); setAutosaveState('idle'); setPreview(false); onViewChange('editor'); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const uploadCover = async (file: File) => {
    const form = new FormData(); form.set('file', file);
    const response = await fetch('/api/blog/cover', { method: 'POST', body: form });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error ?? 'IMAGE_UPLOAD_FAILED');
    return body.filename as string;
  };
  const save = async (status: Draft['status'], autosave = false) => {
    if (savingRef.current || uploadingImage) return;
    if (!draft.title.trim()) { if (!autosave) addToast('Judul wajib diisi', 'Isi judul sebelum menyimpan artikel.', 'warning'); return; }
    if (status === 'scheduled' && (!draft.scheduledAt || new Date(draft.scheduledAt).getTime() <= Date.now())) { addToast('Waktu terbit tidak valid', 'Pilih tanggal dan waktu mendatang.', 'warning'); return; }
    savingRef.current = true;
    setSaving(true);
    setAutosaveState('saving');
    const submitted = { ...draft, content: editorRef.current?.innerHTML ?? draft.content };
    try {
      const uploadedCover = coverFile ? await uploadCover(coverFile) : null;
      // Keep successful upload on failed save; retry must not upload or lose it again.
      if (uploadedCover) { setDraft((current) => ({ ...current, coverFile: uploadedCover })); setCoverFile(null); }
      const payload = { ...submitted, coverFile: uploadedCover ?? submitted.coverFile, content: sanitizeBlogHtml(submitted.content), slug: submitted.slug || slugifyBlogTitle(submitted.title), status, categories: taxonomyValues(submitted.categories), tags: taxonomyValues(submitted.tags) };
      const response = await fetch('/api/admin/blog', { method: submitted.id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const body = await response.json();
      if (!response.ok || !body.post?.id) throw new Error(body.error ?? 'BLOG_SAVE_FAILED');
      const saved = { ...submitted, id: body.post.id as string, coverFile: payload.coverFile, status };
      setAutosaveSnapshot(JSON.stringify(saved));
      setDraft((current) => ({ ...current, id: saved.id, coverFile: saved.coverFile, status }));
      setAutosaveState('saved');
      if (!autosave) addToast('Artikel tersimpan', status === 'published' ? 'Artikel terbit.' : status === 'scheduled' ? 'Artikel dijadwalkan.' : 'Draft tersimpan.', 'success');
      await load();
    } catch (error) { setAutosaveState('error'); if (!autosave) addToast('Artikel gagal disimpan', error instanceof Error ? error.message : 'Periksa koneksi.', 'error'); }
    finally { savingRef.current = false; setSaving(false); }
  };
  const unpublish = async (post: Post) => {
    if (!canReplaceDraft()) return;
    try {
      const response = await fetch('/api/admin/blog', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...post, categories: taxonomyValues(taxonomy(post.categories)), tags: taxonomyValues(taxonomy(post.tags)), status: 'draft' }) });
      if (!response.ok) throw new Error('BLOG_UPDATE_FAILED');
      if (draft.id === post.id) resetDraft();
      addToast('Artikel kembali menjadi draft', post.title, 'success');
      await load();
    } catch (error) { addToast('Gagal membatalkan publikasi', error instanceof Error ? error.message : 'Coba lagi.', 'error'); }
  };
  const remove = async (post: Post) => {
    if (!canReplaceDraft()) return;
    if (!window.confirm(`Hapus artikel “${post.title}”? Tindakan ini tidak dapat dibatalkan.`)) return;
    try { const response = await fetch(`/api/admin/blog?id=${encodeURIComponent(post.id)}`, { method: 'DELETE' }); if (!response.ok) throw new Error('BLOG_DELETE_FAILED'); addToast('Artikel dihapus', post.title, 'success'); if (draft.id === post.id) resetDraft(); await load(); }
    catch (error) { addToast('Gagal menghapus artikel', error instanceof Error ? error.message : 'Coba lagi.', 'error'); }
  };
  const insertInlineImage = async (file?: File, pasted = false) => {
    if (inlineImageRef.current) inlineImageRef.current.value = '';
    if (!file || busy) return;
    const range = selectionRef.current?.cloneRange();
    if (!range || !editorRef.current?.contains(range.commonAncestorContainer)) { addToast('Pilih posisi gambar', 'Klik posisi di isi artikel terlebih dahulu.', 'warning'); return; }
    const alt = pasted ? '' : window.prompt('Teks alternatif gambar (kosong untuk dekorasi):');
    if (alt === null) return;
    setUploadingImage(true);
    try {
      const filename = await uploadCover(file);
      if (!restoreSelection(range)) throw new Error('IMAGE_SELECTION_LOST');
      const image = document.createElement('img');
      image.src = `/api/blog-assets/${encodeURIComponent(filename)}`;
      image.alt = alt;
      range.deleteContents();
      range.insertNode(image);
      range.setStartAfter(image);
      range.collapse(true);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      selectionRef.current = range.cloneRange();
      if (editorRef.current) update('content', editorRef.current.innerHTML);
      addToast('Gambar artikel disisipkan', 'Alt text gambar tersimpan.', 'success');
    } catch (error) { addToast('Gambar gagal diunggah', error instanceof Error ? error.message : 'Coba lagi.', 'error'); }
    finally { setUploadingImage(false); }
  };
  const handleEditorPaste = (event: ReactClipboardEvent<HTMLDivElement>) => {
    event.preventDefault();
    const clipboard = event.clipboardData;
    const images = getBlogClipboardImages(clipboard.items);
    const html = clipboard.getData('text/html');
    const text = clipboard.getData('text/plain');
    if (html) document.execCommand('insertHTML', false, sanitizeBlogHtml(html));
    else if (text) document.execCommand('insertText', false, text);
    captureEditorSelection();
    update('content', event.currentTarget.innerHTML);
    if (images.length) {
      void (async () => {
        for (const image of images) await insertInlineImage(image, true);
      })();
    }
  };
  const selectCover = (file?: File) => {
    if (!file) return;
    setCoverUrl(URL.createObjectURL(file));
    setCoverFile(file);
    addToast('Cover dipilih', 'Gambar akan diunggah saat artikel disimpan.', 'success');
  };
  const visible = posts.filter((post) => (filter === 'all' || post.status === filter) && `${post.title} ${post.slug}`.toLowerCase().includes(search.toLowerCase()));
  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const autosave = useEffectEvent(() => { void save('draft', true); });
  useEffect(() => {
    if (view !== 'editor' || preview || draft.status !== 'draft' || !draft.title.trim() || coverFile || busy || autosaveState === 'error') return;
    if (JSON.stringify(draft) === autosaveSnapshot) return;
    const timer = window.setTimeout(autosave, 1200);
    return () => window.clearTimeout(timer);
  }, [coverFile, draft, preview, busy, autosaveState, autosaveSnapshot, view]);
  const command = (name: string, value?: string) => {
    if (busy || !restoreSelection()) return;
    if (name === 'createLink' && (!value || !safeBlogHref(value))) { addToast('Tautan tidak valid', 'Gunakan HTTPS, mailto, atau path lokal.', 'warning'); return; }
    document.execCommand('styleWithCSS', false, 'false');
    document.execCommand(name, false, value);
    if (name === 'removeFormat') { document.execCommand('unlink'); document.execCommand('justifyLeft'); document.execCommand('formatBlock', false, 'p'); }
    const selection = window.getSelection();
    if (selection?.rangeCount) selectionRef.current = selection.getRangeAt(0).cloneRange();
    if (editorRef.current) update('content', editorRef.current.innerHTML);
  };
  const publishLabel = saving ? 'Menyimpan…' : 'Terbitkan';

  return <div className="space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">Editorial</p><h2 className="mt-1 text-2xl font-bold text-slate-900">{view === 'list' ? 'Daftar Artikel' : 'Editor Artikel'}</h2><p className="mt-1 text-sm text-slate-500">Tulis tutorial, kabar, dan kampanye untuk pelanggan.</p></div><div className="flex gap-2"><Button type="button" variant={view === 'list' ? 'default' : 'outline'} disabled={busy} onClick={() => onViewChange('list')}>Daftar Artikel</Button><Button type="button" variant={view === 'editor' ? 'default' : 'outline'} disabled={busy} onClick={() => onViewChange('editor')}>Editor Artikel</Button><a href="/blog" target="_blank" rel="noreferrer" className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Lihat blog publik</a></div></header>
    {view === 'editor' && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-5 flex items-center justify-between gap-3"><div><h3 className="text-lg font-bold">{draft.id ? 'Edit artikel' : 'Artikel baru'}</h3><p className="text-sm text-slate-500">Draft pribadi sampai diterbitkan.</p></div>{draft.id && <Button type="button" variant="outline" disabled={busy} onClick={() => { if (canReplaceDraft()) resetDraft(); }}>Artikel baru</Button>}</div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]"><div className="space-y-4">
        <div><Label htmlFor="blog-title">Judul</Label><Input id="blog-title" className="mt-1 text-lg font-semibold" maxLength={180} value={draft.title} onChange={(event) => { const title = event.target.value; setDraft((current) => ({ ...current, title, slug: !current.id && (!current.slug || current.slug === slugifyBlogTitle(current.title)) ? slugifyBlogTitle(title) : current.slug })); }} placeholder="Contoh: Cara beli token listrik di Angkasa Pay" /></div>
        <div><Label htmlFor="blog-slug">Slug URL</Label><Input id="blog-slug" className="mt-1" value={draft.slug} onChange={(event) => update('slug', slugifyBlogTitle(event.target.value))} placeholder="cara-beli-token-listrik" /></div>
        <div><Label htmlFor="blog-excerpt">Ringkasan</Label><textarea id="blog-excerpt" maxLength={500} rows={3} value={draft.excerpt} onChange={(event) => update('excerpt', event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600" placeholder="Ringkasan singkat untuk kartu artikel dan hasil pencarian." /></div>
        <div><div className="mb-2 flex items-center justify-between gap-3"><div><Label>Isi artikel</Label><p className="mt-1 text-xs text-slate-500">{wordCount} kata {autosaveState === 'saving' ? '· menyimpan draft…' : autosaveState === 'saved' ? '· draft tersimpan' : autosaveState === 'error' ? '· autosave gagal, perubahan belum tersimpan' : '· autosave draft aktif'}</p></div><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { selectionRef.current = null; setPreview((value) => !value); }}>{preview ? 'Kembali ke editor' : 'Preview'}</Button></div>{preview ? <article className="prose prose-slate min-h-56 max-w-none rounded-lg border border-slate-200 p-5"><h1>{draft.title || 'Judul artikel'}</h1><p>{draft.excerpt}</p><div className="blog-content" dangerouslySetInnerHTML={{ __html: sanitizeBlogHtml(draft.content) }} /></article> : <><fieldset disabled={busy} aria-label="Format artikel" onMouseDown={(event) => { if ((event.target as HTMLElement).closest('button')) event.preventDefault(); }} className="flex flex-wrap gap-1 rounded-t-lg border border-b-0 border-slate-200 bg-slate-50 p-2"><label className="text-xs">Font<select aria-label="Font teks pilihan" defaultValue="" className="ml-1 h-9 rounded border bg-white px-2 text-sm" onChange={(event) => { command('fontName', event.target.value); event.target.value = ''; }}><option value="" disabled>Pilih font</option>{blogFonts.map((font) => <option key={font} value={font}>{font}</option>)}</select></label><label className="text-xs">Ukuran<select aria-label="Ukuran teks pilihan" defaultValue="" className="ml-1 h-9 rounded border bg-white px-2 text-sm" onChange={(event) => { command('fontSize', event.target.value); event.target.value = ''; }}><option value="" disabled>Pilih ukuran</option>{blogFontSizes.map((size, index) => <option key={size} value={index + 1}>{size}</option>)}</select></label>{[['justifyLeft', 'Rata kiri'], ['justifyCenter', 'Tengah'], ['justifyRight', 'Kanan'], ['justifyFull', 'Rata penuh'], ['removeFormat', 'Hapus format']].map(([action, label]) => <Button key={action} type="button" size="sm" variant="outline" onClick={() => command(action)}>{label}</Button>)}<input ref={inlineImageRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => void insertInlineImage(event.target.files?.[0])} /><Button type="button" size="sm" variant="outline" onClick={() => { captureEditorSelection(); inlineImageRef.current?.click(); }}>Sisipkan gambar</Button><Button type="button" size="sm" variant="outline" onClick={() => command('undo')}>Urungkan</Button><Button type="button" size="sm" variant="outline" onClick={() => command('redo')}>Ulangi</Button><Button type="button" size="sm" variant="outline" onClick={() => command('formatBlock', 'p')}>Paragraf</Button>{[['bold','Tebal'],['italic','Miring'],['underline','Garis bawah'],['insertUnorderedList','• Daftar'],['insertOrderedList','1. Daftar'],['formatBlock','H2'],['formatBlock','H3'],['formatBlock','Kutipan'],['createLink','Tautan']].map(([action,label], index) => <Button key={`${action}-${index}`} type="button" size="sm" variant="outline" onClick={() => action === 'formatBlock' ? command(action, index === 5 ? 'h2' : index === 6 ? 'h3' : 'blockquote') : action === 'createLink' ? (() => { const url = window.prompt('Alamat tautan HTTPS:'); if (url) command(action, url); })() : command(action)}>{label}</Button>)}</fieldset><div ref={editorRef} contentEditable={!uploadingImage} suppressContentEditableWarning role="textbox" aria-label="Isi artikel" aria-multiline="true" onInput={(event) => update('content', event.currentTarget.innerHTML)} onPaste={handleEditorPaste} onDrop={(event) => event.preventDefault()} className="blog-content min-h-72 max-w-none rounded-b-lg border border-slate-200 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600" /></>}</div>
      </div><aside className="space-y-4 rounded-xl bg-slate-50 p-4"><div><Label htmlFor="blog-categories">Kategori (pisahkan koma)</Label><Input id="blog-categories" className="mt-1" value={draft.categories} onChange={(event) => update('categories', event.target.value)} /></div><div><Label htmlFor="blog-tags">Tag (pisahkan koma)</Label><Input id="blog-tags" className="mt-1" value={draft.tags} onChange={(event) => update('tags', event.target.value)} /></div><div><Label htmlFor="blog-cover">Cover image</Label><Input id="blog-cover" className="mt-1" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => { selectCover(event.target.files?.[0]); event.target.value = ''; }} />{(coverFile || draft.coverFile) && <img src={coverFile ? coverUrl : `/api/blog-assets/${encodeURIComponent(draft.coverFile ?? '')}`} alt={draft.coverAlt || ''} className="mt-3 aspect-video w-full rounded-lg object-cover" />}</div><div><Label htmlFor="blog-cover-alt">Alt text cover</Label><Input id="blog-cover-alt" className="mt-1" maxLength={300} value={draft.coverAlt} onChange={(event) => update('coverAlt', event.target.value)} /></div><fieldset className="space-y-3 rounded-lg border border-slate-200 bg-white p-3"><legend className="px-1 text-sm font-semibold">SEO</legend><div><Label htmlFor="blog-seo-title">SEO title</Label><Input id="blog-seo-title" className="mt-1" maxLength={180} value={draft.seoTitle} onChange={(event) => update('seoTitle', event.target.value)} /></div><div><Label htmlFor="blog-seo-description">Meta description</Label><textarea id="blog-seo-description" rows={3} maxLength={320} value={draft.seoDescription} onChange={(event) => update('seoDescription', event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm" /></div></fieldset><div><Label htmlFor="blog-schedule">Jadwalkan (zona perangkat)</Label><Input id="blog-schedule" className="mt-1" type="datetime-local" value={localDateValue(draft.scheduledAt)} onChange={(event) => update('scheduledAt', event.target.value ? new Date(event.target.value).toISOString() : null)} /><p className="mt-1 text-xs text-slate-500">Waktu mengikuti zona perangkat admin.</p></div><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => void save('draft')}>Simpan draft</Button><Button type="button" disabled={busy} onClick={() => void save('published')}>{publishLabel}</Button>{draft.scheduledAt && <Button type="button" variant="secondary" disabled={busy} onClick={() => void save('scheduled')}>Jadwalkan</Button>}</div></aside></div>
    </section>}
    {view === 'list' && <section className="rounded-2xl border border-slate-200 bg-white p-5"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h3 className="text-lg font-bold">Semua artikel <span className="text-sm font-normal text-slate-500">({visible.length})</span></h3><div className="flex flex-wrap gap-2"><Input aria-label="Cari artikel" placeholder="Cari judul atau slug" value={search} onChange={(event) => setSearch(event.target.value)} /><select aria-label="Filter status artikel" className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">Semua status</option><option value="draft">Draft</option><option value="scheduled">Terjadwal</option><option value="published">Terbit</option></select></div></div>{loading ? <p className="py-8 text-center text-sm text-slate-500">Memuat artikel…</p> : visible.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">Belum ada artikel yang cocok.</p> : <div className="divide-y divide-slate-100">{visible.map((post) => <article key={post.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0"><h4 className="truncate font-semibold">{post.title}</h4><p className="text-xs text-slate-500">/{post.slug} · diperbarui {dateValue(post.updatedAt)}</p><span className="mt-1 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold">{post.status === 'published' ? 'Terbit' : post.status === 'scheduled' ? `Terjadwal · ${dateValue(post.scheduledAt)}` : 'Draft'}</span></div><div className="flex gap-2"><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => edit(post)}>Edit</Button>{post.status !== 'draft' && <Button type="button" size="sm" variant="outline" onClick={() => void unpublish(post)}>Unpublish</Button>}<Button type="button" size="sm" variant="destructive" onClick={() => void remove(post)}>Hapus</Button></div></article>)}    </div>}</section>}
  </div>;
}
