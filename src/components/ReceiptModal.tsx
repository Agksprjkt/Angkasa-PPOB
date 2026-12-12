'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import type { Transaction } from '@/types/ppob';
import {
  X,
  Printer,
  Share2,
  Copy,
  Check,
  CheckCircle2,
  FileText,
} from 'lucide-react';
import {
  defaultStoreIdentity,
  shareReceiptImage,
  type StoreIdentity,
} from '@/lib/receipt-image';

interface ReceiptModalProps {
  transaction: Transaction | null;
  onClose: () => void;
}

export default function ReceiptModal({ transaction, onClose }: ReceiptModalProps) {
  const [copiedSn, setCopiedSn] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [shareMessage, setShareMessage] = useState('');
  const [storeIdentityError, setStoreIdentityError] = useState('');
  const [storeIdentity, setStoreIdentity] = useState<StoreIdentity>(defaultStoreIdentity);

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/receipt-identity', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const body = await response.json() as Partial<StoreIdentity> & { error?: string };
        if (!response.ok || typeof body.storeName !== 'string') {
          throw new Error(body.error ?? 'Identitas toko gagal dimuat.');
        }
        setStoreIdentity({
          storeName: body.storeName,
          supportPhone: typeof body.supportPhone === 'string' ? body.supportPhone : '',
          logoUrl: typeof body.logoUrl === 'string' ? body.logoUrl : null,
        });
        setStoreIdentityError('');
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setStoreIdentityError(error instanceof Error ? error.message : 'Identitas toko gagal dimuat.');
        }
      });
    return () => controller.abort();
  }, []);

  if (!transaction) return null;

  const handleCopySn = async () => {
    if (transaction.sn) {
      try {
        await navigator.clipboard.writeText(transaction.sn);
        setShareMessage('SN/Token berhasil disalin.');
      } catch {
        setShareMessage('SN/Token tidak dapat disalin otomatis. Pilih dan salin teksnya secara manual.');
      }
      setCopiedSn(true);
      setTimeout(() => setCopiedSn(false), 2000);
    }
  };

  const handleShare = async () => {
    setIsSharing(true);
    setShareMessage('');
    try {
      setShareMessage(await shareReceiptImage(transaction, storeIdentity));
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setShareMessage(error instanceof Error ? error.message : 'Struk gagal dibagikan.');
    } finally {
      setIsSharing(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };
  const statusLabel = transaction.status === 'success'
    ? 'LUNAS / BERHASIL'
    : transaction.status === 'pending'
      ? 'SEDANG DIPROSES'
      : 'GAGAL';
  const statusClassName = transaction.status === 'success'
    ? 'bg-emerald-100 text-emerald-800'
    : transaction.status === 'pending'
      ? 'bg-amber-100 text-amber-800'
      : 'bg-rose-100 text-rose-800';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-2xl max-w-sm w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Top Actions */}
        <div className="flex items-center justify-between p-4 border-b border-slate-100 bg-slate-50">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            {transaction.status === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <FileText className="w-4 h-4 text-blue-600" />
            )}
            <span>{transaction.status === 'success' ? 'Struk Resmi Digital' : 'Detail Transaksi'}</span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Printable Struk Body */}
        <div className="p-6 overflow-y-auto print:p-0 print:m-0" id="receipt-print-area">
          <div className="text-center pb-4 border-b border-dashed border-slate-300">
            {storeIdentity.logoUrl ? (
              <Image
                src={storeIdentity.logoUrl}
                alt={storeIdentity.storeName}
                width={192}
                height={56}
                unoptimized
                className="mx-auto mb-2 max-h-14 max-w-48 object-contain"
              />
            ) : (
              <p className="mb-2 text-base font-bold tracking-tight text-slate-900">
                {storeIdentity.storeName}
              </p>
            )}
            <p className="text-[11px] text-slate-500">
              {transaction.status === 'success'
                ? 'Bukti Pembayaran Transaksi Resmi'
                : 'Informasi status dan rincian transaksi'}
            </p>
            <div className={`mt-2 inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${statusClassName}`}>
              {statusLabel}
            </div>
          </div>

          {/* Struk Line Details */}
          <div className="py-4 space-y-2.5 text-xs border-b border-dashed border-slate-300">
            <div className="flex justify-between text-slate-500">
              <span>Waktu Transaksi</span>
              <span className="text-slate-900 font-medium font-mono text-[11px]">
                {new Date(transaction.createdAt).toLocaleString('id-ID')}
              </span>
            </div>

            <div className="flex justify-between text-slate-500">
              <span>No. Referensi</span>
              <span className="text-slate-900 font-medium font-mono text-[11px]">
                {transaction.referenceId}
              </span>
            </div>

            <div className="flex justify-between text-slate-500">
              <span>Kategori</span>
              <span className="text-slate-900 font-medium uppercase">
                {transaction.operator} • {transaction.category}
              </span>
            </div>

            <div className="flex justify-between text-slate-500">
              <span>Produk</span>
              <span className="text-slate-900 font-bold text-right max-w-[60%]">
                {transaction.productName}
              </span>
            </div>

            <div className="flex justify-between text-slate-500">
              <span>No. Tujuan</span>
              <span className="text-slate-900 font-mono font-bold">
                {transaction.destination}
              </span>
            </div>

            {transaction.serverZoneId && (
              <div className="flex justify-between text-slate-500">
                <span>Server ID</span>
                <span className="text-slate-900 font-mono font-bold">
                  {transaction.serverZoneId}
                </span>
              </div>
            )}

            {transaction.customerName && (
              <div className="flex justify-between text-slate-500">
                <span>Nama Pelanggan</span>
                <span className="text-slate-900 font-semibold text-right">
                  {transaction.customerName}
                </span>
              </div>
            )}
          </div>

          {/* Serial Number (SN) / PLN Token Highlight */}
          {transaction.sn && (
            <div className="py-4 border-b border-dashed border-slate-300">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 text-center">
                {transaction.category === 'pln' ? '20 DIGIT TOKEN LISTRIK' : 'SERIAL NUMBER (SN)'}
              </div>
              <div className="p-3 rounded-xl bg-slate-900 text-white font-mono text-center font-bold text-sm tracking-widest break-all select-all flex items-center justify-between gap-2">
                <span className="flex-1">{transaction.sn}</span>
                <button
                  type="button"
                  onClick={handleCopySn}
                  className="print:hidden p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors flex-shrink-0"
                  title="Salin SN"
                  aria-label="Salin SN atau token"
                >
                  {copiedSn ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
              {copiedSn && (
                <p className="text-[10px] text-center text-emerald-600 font-medium mt-1">
                  SN/Token berhasil disalin ke clipboard!
                </p>
              )}
            </div>
          )}

          {/* Price Total */}
          <div className="pt-4 flex justify-between items-baseline">
            <span className="text-xs font-semibold text-slate-600">Total Pembayaran</span>
            <span className="text-lg font-bold text-slate-900 font-sans">
              Rp {transaction.amount.toLocaleString('id-ID')}
            </span>
          </div>

          <p className="text-[10px] text-slate-400 text-center mt-4 leading-tight">
            Simpan struk ini sebagai bukti transaksi.
            {storeIdentity.supportPhone ? ` Bantuan: ${storeIdentity.supportPhone}` : ''}
          </p>
          {storeIdentityError && (
            <p role="status" className="mt-2 text-center text-[10px] text-amber-700">
              Identitas toko tidak dapat dimuat; struk memakai nama toko sementara.
            </p>
          )}
        </div>

        {/* Bottom Actions */}
        <div className="border-t border-slate-100 bg-slate-50 p-4">
          {shareMessage && (
            <p role="status" className="mb-2 text-center text-xs text-slate-600">
              {shareMessage}
            </p>
          )}
          <div className="flex gap-2">
          <button
            onClick={handleShare}
            disabled={isSharing}
            className="flex-1 py-2 px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:cursor-wait disabled:opacity-60"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>{isSharing ? 'Menyiapkan…' : 'Bagikan struk'}</span>
          </button>

          <button
            onClick={handlePrint}
            aria-label="Cetak struk atau simpan sebagai PDF"
            className="flex-1 py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-sm"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak PDF</span>
          </button>
          </div>
        </div>
      </div>
    </div>
  );
}
