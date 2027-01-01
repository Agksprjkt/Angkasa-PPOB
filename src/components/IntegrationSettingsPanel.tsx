'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { ChevronDown } from 'lucide-react';
import { ConfirmationDialog } from '@/components/ui/confirmation-dialog';
import { LoadingState } from '@/components/ui/crystal-loader';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { usePPOB } from '@/context/PPOBContext';
import { digiflazzWebhookSecretMaxLength } from '@/lib/secret-generate';
import {
  productSyncIntervalLabel,
  productSyncIntervals,
  type ProductSyncInterval,
} from '@/lib/digiflazz-product-sync-schedule';
import {
  vendorStatus,
  vendorStatusLabel,
  type VendorStatus,
} from '@/lib/vendor-registry';

type IntegrationSection = 'whatsapp' | 'telegram' | 'digiflazz' | 'listener';

type SettingStatus = {
  configured: boolean;
  source: 'environment' | 'dashboard' | 'unset';
  editable: boolean;
};

type AutoSyncSettings = {
  enabled: boolean;
  interval: ProductSyncInterval;
  enabledSource: SettingStatus['source'];
  intervalSource: SettingStatus['source'];
  enabledEditable: boolean;
  intervalEditable: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastStatus: string | null;
  lastError: string | null;
  lastResult: {
    total: number;
    synced: number;
    created: number;
    updated: number;
    skipped: number;
  } | null;
};

type SettingsSnapshot = {
  whatsapp: {
    provider: string;
    providerSource: SettingStatus['source'];
    providerEditable: boolean;
    backupProvider: string;
    backupProviderSource: SettingStatus['source'];
    failoverActive: boolean;
    fonnteToken: SettingStatus;
    openwaApiUrl: string;
    openwaApiUrlSource: SettingStatus['source'];
    openwaApiUrlEditable: boolean;
    openwaApiKey: SettingStatus;
    openwaSessionId: string;
    openwaSessionIdSource: SettingStatus['source'];
    openwaSessionIdEditable: boolean;
    gowaBaseUrl: string;
    gowaBaseUrlSource: SettingStatus['source'];
    gowaBaseUrlEditable: boolean;
    gowaUsername: string;
    gowaUsernameSource: SettingStatus['source'];
    gowaUsernameEditable: boolean;
    gowaPassword: SettingStatus;
    gowaDeviceApiKey: SettingStatus;
    gowaDeviceId: string;
    gowaDeviceIdSource: SettingStatus['source'];
    gowaDeviceIdEditable: boolean;
  };
  telegram: {
    commandsEnabled: boolean;
    adminMappings: string;
    successEnabled: boolean;
    successChatId: string;
    successMessageThreadId: string;
    webhookSecret: SettingStatus;
    botToken: SettingStatus;
    chatId: string;
    chatIdSource: SettingStatus['source'];
    chatIdEditable: boolean;
  };
  digiflazz: {
    username: string;
    usernameSource: SettingStatus['source'];
    usernameEditable: boolean;
    apiKey: SettingStatus;
    mode: string;
    modeSource: SettingStatus['source'];
    modeEditable: boolean;
    enableRealTransactions: boolean;
    enableRealTransactionsSource: SettingStatus['source'];
    enableRealTransactionsEditable: boolean;
    enabled: boolean;
    enabledSource: SettingStatus['source'];
    enabledEditable: boolean;
    showProducts: boolean;
    showProductsSource: SettingStatus['source'];
    showProductsEditable: boolean;
    postpaidEnabled: boolean;
    postpaidEnabledSource: SettingStatus['source'];
    postpaidEnabledEditable: boolean;
    webhookSecret: SettingStatus;
    webhookUrl: string;
    webhookUrlReachable: boolean;
    autoSync: AutoSyncSettings;
  };
  listener: {
    origin: string;
    originStatus: SettingStatus;
    apiKey: SettingStatus;
    environment: string;
    environmentStatus: SettingStatus;
    qrisId: string;
    qrisIdStatus: SettingStatus;
    enabled: boolean;
    enabledStatus: SettingStatus;
    allowGuestOrders: boolean;
    allowGuestOrdersStatus: SettingStatus;
    webhookSecret: SettingStatus;
    webhookUrl: string;
    webhookUrlReachable: boolean;
    activePaymentGateway: string;
    activePaymentGatewaySource: SettingStatus['source'];
    activePaymentGatewayEditable: boolean;
  };

};

const sourceText = (source: SettingStatus['source']) => {
  if (source === 'environment') return 'Dari environment';
  if (source === 'dashboard') return 'Tersimpan terenkripsi';
  return 'Belum diatur';
};

// The API answers with a code; an admin needs the reason and the fix.
function integrationErrorText(code?: string) {
  const messages: Record<string, string> = {
    WEBHOOK_SECRET_TOO_SHORT: 'Secret webhook minimal 16 karakter.',
    WEBHOOK_SECRET_TOO_LONG: 'Secret webhook maksimal 100 karakter (batas panel Digiflazz).',
    WEBHOOK_SECRET_INVALID_CHARACTERS:
      'Secret webhook hanya boleh huruf dan angka. Panel Digiflazz menolak "-" dan "_", '
      + 'jadi gunakan tombol Generate yang membuat 64 karakter hex.',
    SETTING_OVERRIDDEN_BY_ENVIRONMENT:
      'Nilai ini dikunci oleh environment variable; ubah di .env lalu jalankan ulang container.',
    INVALID_SETTING_VALUE: 'Nilai pengaturan tidak valid.',
    LISTENER_REQUIRES_COMPLETE_CONFIGURATION: 'AutoMutasi membutuhkan HTTPS origin, API key sesuai environment, dan webhook secret minimal 32 byte.',
    LISTENER_REQUIRES_CREDENTIALS: 'AutoMutasi membutuhkan origin HTTPS dan API key sesuai environment.',
    TELEGRAM_COMMANDS_REQUIRE_CONFIGURATION:
      'Aktifkan perintah setelah bot token, webhook secret, dan minimal satu pemetaan admin sudah tersimpan.',
    INVALID_TELEGRAM_SECRET:
      'Webhook secret harus 32-256 karakter dan hanya boleh huruf, angka, "-" atau "_".',
    INVALID_TELEGRAM_ADMIN_MAPPING:
      'Pemetaan admin tidak valid atau akun tujuan tidak memiliki role admin.',
    TELEGRAM_SUCCESS_REQUIRES_SEPARATE_CHANNEL:
      'Channel sukses harus berbeda dari chat operasional.',
    HTTPS_AND_SECRET_REQUIRED:
      'Pendaftaran webhook membutuhkan HTTPS, perintah aktif, dan webhook secret minimal 32 karakter.',
    TELEGRAM_BOT_TOKEN_INVALID:
      'Bot token ditolak Telegram. Buat ulang token dari @BotFather lalu simpan kembali.',
  };
  return (code && messages[code]) ?? code ?? 'Pengaturan integrasi tidak dapat disimpan.';
}

function formatSyncDate(value: string | null) {
  if (!value) return 'Belum pernah';
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString('id-ID')
    : 'Waktu tidak valid';
}

const whatsappProviders = ['fonnte', 'openwa', 'gowa'] as const;
const whatsappProviderLabels = { fonnte: 'Fonnte', openwa: 'OpenWA', gowa: 'GOWA' } as const;

const sectionSettings: Record<IntegrationSection, string[]> = {
  whatsapp: [
    'whatsappProvider',
    'fonnteToken',
    'openwaApiUrl',
    'openwaApiKey',
    'openwaSessionId',
    'gowaBaseUrl',
    'gowaUsername',
    'gowaPassword',
    'gowaDeviceApiKey',
    'gowaDeviceId',
  ],
  telegram: ['telegramBotToken', 'telegramChatId', 'telegramCommandsEnabled', 'telegramAdminMappings', 'telegramSuccessEnabled', 'telegramSuccessChatId', 'telegramSuccessMessageThreadId', 'telegramWebhookSecret'],
  digiflazz: [
    'digiflazzUsername',
    'digiflazzApiKey',
    'digiflazzMode',
    'enableRealTransactions',
    'digiflazzEnabled',
    'digiflazzPostpaidEnabled',
    'digiflazzWebhookSecret',
  ],
  listener: [
    'listenerOrigin', 'listenerApiKey', 'listenerEnvironment', 'listenerQrisId',
    'listenerWebhookSecret', 'listenerEnabled', 'listenerAllowGuestOrders', 'activePaymentGateway',
  ],
};

function IntegrationSummary({
  title,
  status,
  actions,
}: {
  title: string;
  status: VendorStatus;
  // Rendered inside the summary so the switches stay reachable while the
  // accordion is collapsed. Clicks are stopped so they never open or close it.
  actions?: React.ReactNode;
}) {
  const tone = status === 'active'
    ? 'rounded-md border border-emerald-200 bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800'
    : status === 'disabled'
      ? 'rounded-md border border-amber-200 bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800'
      : 'rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600';
  return (
    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 [&::-webkit-details-marker]:hidden">
      <span className="font-semibold">{title}</span>
      <span className="flex items-center gap-3">
        {actions && (
          <span
            className="flex items-center gap-3"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
            }}
          >
            {actions}
          </span>
        )}
        <span className={tone}>{vendorStatusLabel(status)}</span>
        <ChevronDown
          aria-hidden="true"
          className="h-4 w-4 text-slate-500 transition-transform group-open:rotate-180"
        />
      </span>
    </summary>
  );
}

function WebhookField({
  id,
  url,
  headerHint,
  copied,
  onCopy,
  reachable,
}: {
  id: string;
  url: string;
  headerHint: string;
  copied: boolean;
  onCopy: () => void;
  reachable?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>URL webhook</Label>
      <div className="flex gap-2">
        <Input id={id} value={url} readOnly className="font-mono text-xs" />
        <Button type="button" variant="outline" className="shrink-0" onClick={onCopy}>
          {copied ? 'Tersalin' : 'Salin'}
        </Button>
      </div>
      <p className="text-xs text-slate-500">{headerHint}</p>
      {reachable === false && (
        <p role="status" className="text-xs text-amber-700">
          URL ini menunjuk ke alamat lokal, jadi server vendor tidak dapat menjangkaunya.
          Setel URL backend publik (BETTER_AUTH_URL) ke domain HTTPS sebelum mengaktifkan
          webhook.
        </p>
      )}
    </div>
  );
}

function WebhookLogDownload({
  provider,
  addToast,
}: {
  provider: string;
  addToast: (title: string, message: string, tone: 'success' | 'warning' | 'error') => void;
}) {
  const [downloading, setDownloading] = useState(false);
  const download = async () => {
    setDownloading(true);
    try {
      const response = await fetch(`/api/admin/webhook-logs?provider=${provider}&days=7`);
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error ?? 'WEBHOOK_LOG_FAILED');
      }
      const blob = await response.blob();
      const disposition = response.headers.get('content-disposition') ?? '';
      const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `webhook-logs-${provider}.jsonl`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      URL.revokeObjectURL(url);
      addToast(
        'Log webhook terunduh',
        blob.size === 0
          ? 'Tidak ada callback dalam 7 hari terakhir.'
          : `${name} (${(blob.size / 1024).toFixed(0)} KB).`,
        blob.size === 0 ? 'warning' : 'success',
      );
    } catch (error) {
      addToast('Gagal mengunduh log webhook', error instanceof Error ? error.message : 'WEBHOOK_LOG_FAILED', 'error');
    } finally {
      setDownloading(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" size="sm" disabled={downloading} onClick={() => void download()}>
        {downloading ? 'Menyiapkan…' : 'Unduh log webhook (.jsonl)'}
      </Button>
      <p className="text-xs text-slate-500">
        7 hari terakhir, satu baris JSON per callback. Berguna saat AutoMutasi mengaku sudah
        mengirim callback tetapi pesanan belum berubah.
      </p>
    </div>
  );
}

function SecretField({
  id,
  label,
  status,
  value,
  onChange,
  clear,
  onClearChange,
  onGenerate,
  generating,
  maxLength,
  hint,
}: {
  id: string;
  label: string;
  status: SettingStatus;
  value: string;
  onChange: (value: string) => void;
  clear: boolean;
  onClearChange: (checked: boolean) => void;
  onGenerate?: () => void;
  generating?: boolean;
  maxLength?: number;
  hint?: string;
}) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [copied, setCopied] = useState(false);

  return (
    <>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={id}>{label}</Label>
          <span className="text-xs text-slate-500">{sourceText(status.source)}</span>
        </div>
        <Input
          id={id}
          type="password"
          autoComplete="new-password"
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
            if (event.target.value) onClearChange(false);
          }}
          placeholder={
            status.configured ? 'Tersimpan; isi hanya untuk mengganti' : 'Belum diatur'
          }
          disabled={!status.editable}
          maxLength={maxLength}
        />
        {hint && <p className="text-xs text-slate-500">{hint}</p>}
        <div className="flex flex-wrap gap-2">
          {value && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(value);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 2000);
                } catch {
                  setCopied(false);
                }
              }}
            >
              {copied ? 'Tersalin' : 'Salin nilai'}
            </Button>
          )}
          {onGenerate && status.editable && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={generating}
              onClick={onGenerate}
            >
              {generating
                ? 'Membuat…'
                : status.configured ? 'Regenerate' : 'Generate'}
            </Button>
          )}
          {status.configured && status.editable && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
              onClick={() => {
                if (clear) onClearChange(false);
                else setConfirmClear(true);
              }}
            >
              {clear ? 'Batalkan penghapusan' : 'Hapus kredensial'}
            </Button>
          )}
        </div>
      </div>
      <ConfirmationDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title="Hapus kredensial?"
        description={`Kredensial ${label} akan dihapus setelah Anda menyimpan integrasi ini.`}
        confirmLabel="Hapus kredensial"
        onConfirm={() => {
          onClearChange(true);
          setConfirmClear(false);
        }}
      />
    </>
  );
}

export default function IntegrationSettingsPanel({
  section = 'integrations',
}: {
  section?: 'integrations' | 'payments';
}) {
  const { addToast, refreshProducts } = usePPOB();
  const [snapshot, setSnapshot] = useState<SettingsSnapshot | null>(null);
  const [pendingPrimary, setPendingPrimary] = useState<string | null>(null);
  const [fonnteToken, setFonnteToken] = useState('');
  const [openwaApiUrl, setOpenwaApiUrl] = useState('');
  const [openwaApiKey, setOpenwaApiKey] = useState('');
  const [openwaSessionId, setOpenwaSessionId] = useState('');
  const [testingWhatsApp, setTestingWhatsApp] = useState<string | null>(null);
  const [whatsAppTestResult, setWhatsAppTestResult] = useState<Record<string, string>>({});
  const [gowaBaseUrl, setGowaBaseUrl] = useState('');
  const [gowaUsername, setGowaUsername] = useState('');
  const [gowaPassword, setGowaPassword] = useState('');
  const [gowaDeviceApiKey, setGowaDeviceApiKey] = useState('');
  const [gowaDeviceId, setGowaDeviceId] = useState('');
  const [telegramBotToken, setTelegramBotToken] = useState('');
  const [telegramChatId, setTelegramChatId] = useState('');
  const [telegramCommandsEnabled, setTelegramCommandsEnabled] = useState(false);
  const [telegramAdminMappings, setTelegramAdminMappings] = useState('{}');
  const [telegramSuccessEnabled, setTelegramSuccessEnabled] = useState(false);
  const [telegramSuccessChatId, setTelegramSuccessChatId] = useState('');
  const [telegramSuccessMessageThreadId, setTelegramSuccessMessageThreadId] = useState('');
  const [telegramDestinationLookup, setTelegramDestinationLookup] = useState('');
  const [telegramLookupResult, setTelegramLookupResult] = useState('');
  const [telegramWebhookSecret, setTelegramWebhookSecret] = useState('');
  const [telegramWebhookUrl, setTelegramWebhookUrl] = useState('');
  const [telegramActionResult, setTelegramActionResult] = useState('');
  const [telegramActionBusy, setTelegramActionBusy] = useState(false);
  async function lookupTelegramDestination() {
    setTelegramActionBusy(true);
    setTelegramLookupResult('');
    try {
      const response = await fetch('/api/admin/settings/telegram', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'discover-destination', chatId: telegramDestinationLookup.trim() }) });
      const result = await response.json();
      if (!response.ok) {
        const messages: Record<string, string> = {
          INVALID_TELEGRAM_CHAT_ID: 'Gunakan @username, ID grup, atau tautan pesan t.me. Tautan undangan tidak bisa digunakan.',
          TELEGRAM_TOKEN_REQUIRED: 'Simpan token bot Telegram terlebih dahulu.',
          TELEGRAM_BOT_TOKEN_INVALID: 'Token bot tidak valid. Periksa token yang tersimpan.',
          TELEGRAM_CHAT_NOT_FOUND: 'Grup atau channel tidak ditemukan. Periksa nama grup dan pastikan bot sudah ditambahkan.',
          TELEGRAM_GROUP_REQUIRED: 'Gunakan grup atau channel, bukan percakapan pribadi.',
        };
        throw new Error(messages[result.error] ?? 'Pencarian tujuan Telegram gagal. Silakan coba lagi.');
      }
      const found = result.chats[0];
      setTelegramSuccessChatId(found.id);
      const topic = found.threadIds.length === 1 ? String(found.threadIds[0]) : '';
      setTelegramSuccessMessageThreadId(topic);
      const detail = topic ? 'ID topik: ' + topic + '.' : found.threadIds.length
        ? 'Pilih salah satu ID topik untuk diisi manual: ' + found.threadIds.join(', ') + '.'
        : 'ID topik dikosongkan. Isi manual jika ingin mengirim ke topik tertentu.';
      setTelegramLookupResult(`Ditemukan ${found.title} (${found.type}), ID grup ${found.id}. ${detail} Simpan pengaturan sebelum mengirim tes.`);
    } catch (error) {
      setTelegramLookupResult(error instanceof Error ? error.message : 'Pencarian tujuan Telegram gagal.');
    } finally {
      setTelegramActionBusy(false);
    }
  }
  async function telegramAction(action: string) {
    setTelegramActionBusy(true);
    try {
      const response = await fetch('/api/admin/settings/telegram', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
      const result = await response.json();
      if (typeof result.webhookUrl === 'string') setTelegramWebhookUrl(result.webhookUrl);
      setTelegramActionResult(response.ok ? action === 'status' ? 'Webhook: ' + (result.url || 'belum terdaftar') + '; antrean: ' + result.pending : 'Berhasil.' : result.error || 'Permintaan gagal.');
    } catch { setTelegramActionResult('Koneksi gagal.'); }
    finally { setTelegramActionBusy(false); }
  }
  const [digiflazzUsername, setDigiflazzUsername] = useState('');
  const [digiflazzApiKey, setDigiflazzApiKey] = useState('');
  const [digiflazzWebhookSecret, setDigiflazzWebhookSecret] = useState('');
  const [digiflazzMode, setDigiflazzMode] = useState('sandbox');
  const [enableRealTransactions, setEnableRealTransactions] = useState(false);
  const [digiflazzPostpaidEnabled, setDigiflazzPostpaidEnabled] = useState(false);
  const [autoSyncInterval, setAutoSyncInterval] = useState<ProductSyncInterval>('1d');
  const [isAutoSyncDialogOpen, setIsAutoSyncDialogOpen] = useState(false);
  const [isSavingAutoSync, setIsSavingAutoSync] = useState(false);
  const [autoSyncDialogError, setAutoSyncDialogError] = useState('');
  const [listenerOrigin, setListenerOrigin] = useState('');
  const [listenerApiKey, setListenerApiKey] = useState('');
  const [listenerEnvironment, setListenerEnvironment] = useState('sandbox');
  const [listenerQrisId, setListenerQrisId] = useState('');
  const [listenerWebhookSecret, setListenerWebhookSecret] = useState('');
  const [listenerEnabled, setListenerEnabled] = useState(false);
  const [listenerAllowGuestOrders, setListenerAllowGuestOrders] = useState(false);
  const [activePaymentGateway, setActivePaymentGateway] = useState('none');
  const [digiflazzEnabled, setDigiflazzEnabled] = useState(true);
  const [digiflazzShowProducts, setDigiflazzShowProducts] = useState(true);
  const [pendingDisable, setPendingDisable] = useState<IntegrationSection | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState<string | null>(null);

  const [priceListData, setPriceListData] = useState<{
    total: number;
    synced: number;
    created: number;
    updated: number;
    skipped: number;
  } | null>(null);
  const [isLoadingPriceList, setIsLoadingPriceList] = useState(false);
  const [isLoadingPostpaidPriceList, setIsLoadingPostpaidPriceList] = useState(false);
  const [clearSettings, setClearSettings] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [savingSections, setSavingSections] = useState<IntegrationSection[]>([]);

  // Re-reads the snapshot after a server-side change, so the status badges and
  // the "configured" labels reflect the new secret immediately.
  const refreshSnapshot = async () => {
    const response = await fetch('/api/admin/settings', { cache: 'no-store' });
    if (!response.ok) return;
    setSnapshot((await response.json()) as SettingsSnapshot);
  };

  useEffect(() => {
    let active = true;
    void fetch('/api/admin/settings')
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) {
          throw new Error(body.error ?? 'Pengaturan integrasi tidak dapat dimuat.');
        }
        return body as SettingsSnapshot;
      })
      .then((body) => {
        if (!active) return;
        setSnapshot(body);
        setOpenwaApiUrl(body.whatsapp.openwaApiUrl);
        setOpenwaSessionId(body.whatsapp.openwaSessionId);
        setGowaBaseUrl(body.whatsapp.gowaBaseUrl);
        setGowaUsername(body.whatsapp.gowaUsername);
        setGowaDeviceId(body.whatsapp.gowaDeviceId);
        setTelegramChatId(body.telegram.chatId);
        setTelegramCommandsEnabled(body.telegram.commandsEnabled);
        setTelegramAdminMappings(body.telegram.adminMappings);
        setTelegramSuccessEnabled(body.telegram.successEnabled);
        setTelegramSuccessChatId(body.telegram.successChatId);
        setTelegramSuccessMessageThreadId(body.telegram.successMessageThreadId);
        setDigiflazzUsername(body.digiflazz.username);
        setDigiflazzMode(body.digiflazz.mode || 'sandbox');
        setEnableRealTransactions(body.digiflazz.enableRealTransactions);
        setDigiflazzPostpaidEnabled(body.digiflazz.postpaidEnabled);
        setAutoSyncInterval(body.digiflazz.autoSync.interval);
        setListenerOrigin(body.listener.origin);
        setListenerEnvironment(body.listener.environment || 'sandbox');
        setListenerQrisId(body.listener.qrisId);
        setListenerEnabled(body.listener.enabled);
        setListenerAllowGuestOrders(body.listener.allowGuestOrders);
        setActivePaymentGateway(body.listener.activePaymentGateway);
        setDigiflazzEnabled(body.digiflazz.enabled);
        setDigiflazzShowProducts(body.digiflazz.showProducts);
      })
      .catch((error: unknown) => {
        if (active) {
          addToast(
            'Pengaturan integrasi gagal dimuat',
            error instanceof Error ? error.message : 'Silakan muat ulang halaman.',
            'error',
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [addToast]);

  const toggleClear = (name: string, checked: boolean) => {
    setClearSettings((current) =>
      checked
        ? [...new Set([...current, name])]
        : current.filter((value) => value !== name),
    );
  };

  // A generated secret is returned once. Stored targets are saved immediately;
  // the auth secret only comes back for the admin to paste into .env.
  const [generatingSecret, setGeneratingSecret] = useState<string | null>(null);
  const persistShowProducts = async (vendor: 'digiflazz', value: boolean) => {
    setDigiflazzShowProducts(value);
    try {
      const response = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values: { digiflazzShowProducts: String(value) } }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? 'Preferensi tampil gagal disimpan.');
      addToast(value ? 'Produk ditampilkan' : 'Produk disembunyikan',
        value ? 'Produk Digiflazz muncul di daftar produk dashboard.' : 'Produk Digiflazz disembunyikan dari daftar produk dashboard.', 'success');
    } catch (error) {
      setDigiflazzShowProducts(!value);
      addToast('Preferensi gagal disimpan', error instanceof Error ? error.message : 'Silakan coba kembali.', 'error');
    }
  };

  const generateSecretFor = async (target: string) => {
    setGeneratingSecret(target);
    try {
      const response = await fetch('/api/admin/integration-secrets/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target }),
      });
      const body = await response.json() as { value?: string; saved?: boolean; error?: string };
      if (!response.ok || typeof body.value !== 'string') {
        throw new Error(body.error ?? 'Secret baru tidak dapat dibuat.');
      }
      if (body.saved) {
        await refreshSnapshot();
        addToast(
          'Secret baru aktif',
          'Tempel nilai ini ke panel vendor sekarang; nilainya tidak ditampilkan lagi.',
          'success',
        );
      } else {
        addToast(
          'Secret dibuat',
          'Salin ke BETTER_AUTH_SECRET di .env lalu jalankan ulang container. Semua sesi akan logout.',
          'warning',
        );
      }
      return body.value;
    } catch (error) {
      addToast(
        'Secret gagal dibuat',
        error instanceof Error ? error.message : 'Silakan coba kembali.',
        'error',
      );
      return null;
    } finally {
      setGeneratingSecret(null);
    }
  };

  const copyWebhookUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedWebhook(url);
      window.setTimeout(() => setCopiedWebhook((current) => current === url ? null : current), 2000);
    } catch {
      addToast(
        'Clipboard ditolak',
        'Browser menolak akses clipboard. Salin URL-nya manual.',
        'warning',
      );
    }
  };

  const requestVendorToggle = (section: 'digiflazz', next: boolean) => {
    if (!next) {
      setPendingDisable(section);
      return;
    }
    setDigiflazzEnabled(true);
    void persistVendorEnabled('digiflazz', true);
  };

  const persistVendorEnabled = async (vendor: 'digiflazz', value: boolean) => {
    try {
      const response = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values: { digiflazzEnabled: String(value) } }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? 'Status Digiflazz gagal disimpan.');
      await refreshSnapshot();
      addToast(value ? 'Vendor diaktifkan' : 'Vendor dinonaktifkan', value
        ? 'Pesanan baru ke Digiflazz diterima lagi.'
        : 'Pesanan baru ditolak; pesanan berjalan tetap diselesaikan.', 'success');
    } catch (error) {
      setDigiflazzEnabled(!value);
      addToast('Status vendor gagal disimpan', error instanceof Error ? error.message : 'Silakan coba kembali.', 'error');
    }
  };

  const confirmVendorDisable = () => {
    if (pendingDisable === 'digiflazz') {
      setDigiflazzEnabled(false);
      void persistVendorEnabled('digiflazz', false);
    }
    setPendingDisable(null);
  };
  const handleSave = (section: IntegrationSection) =>
    async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!snapshot || savingSections.includes(section)) return;
    setSavingSections((current) => [...current, section]);

    const values: Record<string, string> = {};
    if (section === 'whatsapp') {
      if (fonnteToken) values.fonnteToken = fonnteToken;
      if (snapshot.whatsapp.openwaApiUrlEditable) values.openwaApiUrl = openwaApiUrl;
      if (openwaApiKey) values.openwaApiKey = openwaApiKey;
      if (snapshot.whatsapp.openwaSessionIdEditable) values.openwaSessionId = openwaSessionId;
      if (snapshot.whatsapp.gowaBaseUrlEditable) values.gowaBaseUrl = gowaBaseUrl;
      if (snapshot.whatsapp.gowaUsernameEditable) values.gowaUsername = gowaUsername;
      if (gowaPassword) values.gowaPassword = gowaPassword;
      if (gowaDeviceApiKey) values.gowaDeviceApiKey = gowaDeviceApiKey;
      if (snapshot.whatsapp.gowaDeviceIdEditable) values.gowaDeviceId = gowaDeviceId;
      if (snapshot.whatsapp.providerEditable) values.whatsappBackupProvider = snapshot.whatsapp.backupProvider;
    } else if (section === 'telegram') {
      if (telegramBotToken) values.telegramBotToken = telegramBotToken;
      values.telegramChatId = telegramChatId;
      values.telegramCommandsEnabled = String(telegramCommandsEnabled);
      values.telegramAdminMappings = telegramAdminMappings;
      values.telegramSuccessEnabled = String(telegramSuccessEnabled);
      values.telegramSuccessChatId = telegramSuccessChatId;
      values.telegramSuccessMessageThreadId = telegramSuccessMessageThreadId;
      if (telegramWebhookSecret) values.telegramWebhookSecret = telegramWebhookSecret;
    } else if (section === 'digiflazz') {
      if (snapshot.digiflazz.usernameEditable) {
        values.digiflazzUsername = digiflazzUsername;
      }
      if (digiflazzApiKey) values.digiflazzApiKey = digiflazzApiKey;
      if (snapshot.digiflazz.modeEditable) values.digiflazzMode = digiflazzMode;
      if (snapshot.digiflazz.enableRealTransactionsEditable) {
        values.enableRealTransactions = String(enableRealTransactions);
      }
      if (snapshot.digiflazz.postpaidEnabledEditable) {
        values.digiflazzPostpaidEnabled = String(digiflazzPostpaidEnabled);
      }
      if (snapshot.digiflazz.enabledEditable) {
        values.digiflazzEnabled = String(digiflazzEnabled);
      }
      if (snapshot.digiflazz.showProductsEditable) {
        values.digiflazzShowProducts = String(digiflazzShowProducts);
      }
      if (digiflazzWebhookSecret) {
        values.digiflazzWebhookSecret = digiflazzWebhookSecret;
      }
    } else if (section === 'listener') {
      if (snapshot.listener.originStatus.editable) values.listenerOrigin = listenerOrigin;
      if (listenerApiKey) values.listenerApiKey = listenerApiKey;
      if (snapshot.listener.environmentStatus.editable) values.listenerEnvironment = listenerEnvironment;
      if (snapshot.listener.qrisIdStatus.editable) values.listenerQrisId = listenerQrisId;
      if (listenerWebhookSecret) values.listenerWebhookSecret = listenerWebhookSecret;
      if (snapshot.listener.enabledStatus.editable) values.listenerEnabled = String(listenerEnabled);
      if (snapshot.listener.allowGuestOrdersStatus.editable) values.listenerAllowGuestOrders = String(listenerAllowGuestOrders);
      if (snapshot.listener.activePaymentGatewayEditable) values.activePaymentGateway = activePaymentGateway;
    }

    const sectionNames = sectionSettings[section];
    try {
      const response = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          values,
          clear: clearSettings.filter(
            (name) => sectionNames.includes(name) && !(name in values),
          ),
        }),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(integrationErrorText(body.error));
      }
      const updatedSnapshot = body as SettingsSnapshot;
      setSnapshot((current) =>
        current ? { ...current, [section]: updatedSnapshot[section] } : updatedSnapshot,
      );
      setClearSettings((current) =>
        current.filter((name) => !sectionNames.includes(name)),
      );
      if (section === 'listener') {
        setListenerApiKey('');
        setListenerWebhookSecret('');
      }
      if (section === 'whatsapp') {
        setFonnteToken('');
        setOpenwaApiKey('');
        setGowaPassword('');
        setGowaDeviceApiKey('');
      } else if (section === 'telegram') {
        setTelegramBotToken('');
      } else if (section === 'digiflazz') {
        setDigiflazzApiKey('');
        setDigiflazzWebhookSecret('');
      }
      const sectionLabel = section === 'whatsapp'
        ? 'WhatsApp OTP'
        : section === 'telegram'
          ? 'Telegram'
          : section === 'digiflazz' ? 'Digiflazz' : 'AutoMutasi';
      addToast(
        'Pengaturan tersimpan',
        `${sectionLabel} berhasil diperbarui.`,
        'success',
      );
    } catch (error) {
      addToast(
        'Pengaturan gagal disimpan',
        error instanceof Error ? error.message : 'Silakan coba kembali.',
        'error',
      );
    } finally {
      setSavingSections((current) => current.filter((value) => value !== section));
    }
  };

  const handleDigiflazzPriceList = async () => {
    setIsLoadingPriceList(true);
    setPriceListData(null);
    try {
      const response = await fetch('/api/admin/digiflazz/price-list', {
        method: 'POST',
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.detail ?? body.error ?? 'Daftar harga Digiflazz gagal dimuat.');
      }
      const result = body as {
        total: number;
        synced: number;
        created: number;
        updated: number;
        skipped: number;
      };
      setPriceListData(result);
      addToast(
        'Produk Digiflazz tersinkron',
        `${result.created} produk baru, ${result.updated} diperbarui, ${result.skipped} dilewati. Produk baru berstatus nonaktif sampai Anda mengaturnya.`,
        'success',
      );
      try {
        await refreshProducts();
      } catch (error) {
        addToast(
          'Katalog belum diperbarui',
          error instanceof Error ? error.message : 'Muat ulang dashboard untuk melihat produk.',
          'warning',
        );
      }
      try {
        const settingsResponse = await fetch('/api/admin/settings');
        const settingsBody = await settingsResponse.json();
        if (settingsResponse.ok) setSnapshot(settingsBody as SettingsSnapshot);
      } catch {
        addToast(
          'Status sync belum diperbarui',
          'Muat ulang pengaturan integrasi untuk melihat status terakhir.',
          'warning',
        );
      }
    } catch (error) {
      addToast(
        'Daftar harga gagal dimuat',
        error instanceof Error ? error.message : 'Silakan coba kembali.',
        'error',
      );
    } finally {
      setIsLoadingPriceList(false);
    }
  };

  const handleDigiflazzPostpaidPriceList = async () => {
    setIsLoadingPostpaidPriceList(true);
    try {
      const response = await fetch('/api/admin/digiflazz/price-list?scope=pasca', {
        method: 'POST',
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.detail ?? body.error ?? 'Sinkronisasi produk pascabayar gagal.');
      }
      const result = body as {
        total: number;
        synced: number;
        created: number;
        updated: number;
        skipped: number;
      };
      addToast(
        'Produk pascabayar Digiflazz tersinkron',
        `${result.created} produk baru, ${result.updated} diperbarui, ${result.skipped} dilewati. Produk baru berstatus nonaktif.`,
        'success',
      );
      try {
        await refreshProducts();
      } catch (error) {
        addToast(
          'Katalog belum diperbarui',
          error instanceof Error ? error.message : 'Muat ulang dashboard untuk melihat produk.',
          'warning',
        );
      }
    } catch (error) {
      addToast(
        'Sync pascabayar gagal',
        error instanceof Error ? error.message : 'Silakan coba kembali.',
        'error',
      );
    } finally {
      setIsLoadingPostpaidPriceList(false);
    }
  };

  const persistAutoSync = async (enabled: boolean, interval: ProductSyncInterval) => {
    const response = await fetch('/api/admin/digiflazz/auto-sync', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled, interval }),
    });
    const body = await response.json();
    if (!response.ok || !body.autoSync) {
      throw new Error(body.error ?? 'Jadwal sinkronisasi gagal disimpan.');
    }
    setSnapshot((current) =>
      current
        ? {
            ...current,
            digiflazz: { ...current.digiflazz, autoSync: body.autoSync },
          }
        : current,
    );
    return body.autoSync as AutoSyncSettings;
  };

  const handleAutoSyncToggle = async (enabled: boolean) => {
    if (!snapshot) return;
    if (enabled) {
      setAutoSyncInterval(snapshot.digiflazz.autoSync.interval);
      setAutoSyncDialogError('');
      setIsAutoSyncDialogOpen(true);
      return;
    }
    setIsSavingAutoSync(true);
    try {
      await persistAutoSync(false, snapshot.digiflazz.autoSync.interval);
      addToast('Sync otomatis dinonaktifkan', 'Sinkronisasi manual tetap tersedia.', 'success');
    } catch (error) {
      addToast(
        'Jadwal sync gagal diubah',
        error instanceof Error ? error.message : 'Silakan coba lagi.',
        'error',
      );
    } finally {
      setIsSavingAutoSync(false);
    }
  };

  const handleConfirmAutoSync = async () => {
    setIsSavingAutoSync(true);
    setAutoSyncDialogError('');
    try {
      await persistAutoSync(true, autoSyncInterval);
      setIsAutoSyncDialogOpen(false);
      addToast(
        'Sync otomatis diaktifkan',
        `Produk dan harga akan disinkronkan setiap ${productSyncIntervalLabel(autoSyncInterval)}.`,
        'success',
      );
    } catch (error) {
      setAutoSyncDialogError(
        error instanceof Error ? error.message : 'Jadwal sync gagal disimpan.',
      );
    } finally {
      setIsSavingAutoSync(false);
    }
  };

  const canFetchDigiflazz = Boolean(
    snapshot &&
      snapshot.digiflazz.username.trim() &&
      snapshot.digiflazz.apiKey.configured &&
      digiflazzUsername === snapshot.digiflazz.username &&
      !digiflazzApiKey &&
    !savingSections.includes('digiflazz'),
  );

  const configuredProviders = snapshot ? {
    fonnte: snapshot.whatsapp.fonnteToken.configured,
    openwa: Boolean(snapshot.whatsapp.openwaApiUrl.trim() && snapshot.whatsapp.openwaApiKey.configured && snapshot.whatsapp.openwaSessionId.trim()),
    gowa: Boolean(snapshot.whatsapp.gowaBaseUrl.trim() && (snapshot.whatsapp.gowaDeviceApiKey.configured || (snapshot.whatsapp.gowaUsername.trim() && snapshot.whatsapp.gowaPassword.configured)) && snapshot.whatsapp.gowaDeviceId.trim()),
  } : { fonnte: false, openwa: false, gowa: false };
  const isWhatsAppActive = Boolean(snapshot && configuredProviders[snapshot.whatsapp.provider as keyof typeof configuredProviders]);
  const digiflazzStatus = vendorStatus({
    enabled: snapshot?.digiflazz.enabled ?? true,
    configured: Boolean(
      snapshot?.digiflazz.username.trim() &&
      snapshot?.digiflazz.apiKey.configured &&
      (snapshot.digiflazz.mode !== 'production' ||
        snapshot.digiflazz.enableRealTransactions),
    ),
  });
  if (isLoading) {
    return (
      <LoadingState
        message={section === 'payments' ? 'Memuat pengaturan pembayaran…' : 'Memuat pengaturan integrasi…'}
      />
    );
  }
  if (!snapshot) {
    return null;
  }

  return (
    <div className="space-y-4">
      {section === 'integrations' && (
      <>
      <Card>
        <div className="space-y-2 p-5">
          <h3 className="font-semibold text-slate-900">Webhook H2H</h3>
          <p className="text-sm text-slate-600">
            Digiflazz mengirim hasil transaksi ke endpoint webhook. Status tetap
            diverifikasi dari data vendor dan event duplikat diabaikan.
          </p>
          <code className="font-mono text-xs">/api/digiflazz/webhook</code>
        </div>
      </Card>
      <Card>
        <details className="group">
          <IntegrationSummary
            title="WhatsApp OTP"
            status={vendorStatus({ enabled: true, configured: isWhatsAppActive })}
          />
          <form onSubmit={handleSave('whatsapp')} className="space-y-5 border-t border-slate-200 p-5">
            <p className="text-sm text-slate-500">Konfigurasi setiap provider terpisah. Token dan password disimpan terenkripsi, tidak dikirim kembali ke browser. Uji memakai konfigurasi tersimpan, bukan perubahan yang belum disimpan.</p>
            {snapshot.whatsapp.failoverActive && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Failover aktif: pengiriman memakai {whatsappProviderLabels[snapshot.whatsapp.backupProvider as keyof typeof whatsappProviderLabels] ?? 'backup'}.</p>}
            <div className="space-y-5 rounded-xl border border-slate-200 p-4">
              <Label htmlFor="whatsapp-backup">Provider backup</Label>
              <select id="whatsapp-backup" value={snapshot.whatsapp.backupProvider} disabled={!snapshot.whatsapp.providerEditable} onChange={(event) => setSnapshot((current) => current ? { ...current, whatsapp: { ...current.whatsapp, backupProvider: event.target.value } } : current)} className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm">
                <option value="">Tidak ada backup</option>
                {whatsappProviders.filter((item) => item !== snapshot.whatsapp.provider).map((item) => <option key={item} value={item}>{whatsappProviderLabels[item]}</option>)}
              </select>
            </div>
            <CardContent className="space-y-5 p-0">
              {whatsappProviders.map((name) => {
                const isPrimary = snapshot.whatsapp.provider === name;
                const editable = snapshot.whatsapp.providerEditable;
                return (
                  <section key={name} className="space-y-4 rounded-xl border border-slate-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h4 className="font-semibold text-slate-900">{whatsappProviderLabels[name]}</h4>
                        <p className="text-xs text-slate-500">{configuredProviders[name] ? 'Konfigurasi tersedia' : 'Belum dikonfigurasi'}</p>
                      </div>
                      <Button type="button" size="sm" variant={isPrimary ? 'secondary' : 'outline'} disabled={isPrimary || !editable || !configuredProviders[name]} onClick={() => setPendingPrimary(name)}>
                        {isPrimary ? 'Provider utama' : 'Jadikan utama'}
                      </Button>
                    </div>
                    <Button type="button" variant="outline" size="sm" disabled={testingWhatsApp !== null || !configuredProviders[name]} onClick={async () => {
                      setTestingWhatsApp(name);
                      try {
                        const response = await fetch('/api/admin/settings/whatsapp-test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider: name }) });
                        const result = await response.json();
                        if (!response.ok) throw new Error();
                        setWhatsAppTestResult((current) => ({ ...current, [name]: result.scope === 'configuration' ? 'Konfigurasi valid; koneksi belum diuji. Tidak mengirim pesan.' : result.connected ? 'API dan device/session terhubung.' : 'Device/session belum siap, dibatasi, atau status tidak terkonfirmasi.' }));
                      } catch { setWhatsAppTestResult((current) => ({ ...current, [name]: 'Pemeriksaan gagal. Periksa konfigurasi tersimpan dan layanan provider.' })); }
                      finally { setTestingWhatsApp(null); }
                    }}>{testingWhatsApp === name ? 'Memeriksa?' : 'Uji konfigurasi tersimpan'}</Button>
                    {whatsAppTestResult[name] && <p role="status" className="text-sm text-slate-600">{whatsAppTestResult[name]}</p>}
                    {name === 'fonnte' && <SecretField id="fonnte-token" label="Fonnte API token" status={snapshot.whatsapp.fonnteToken} value={fonnteToken} onChange={setFonnteToken} clear={clearSettings.includes('fonnteToken')} onClearChange={(checked) => toggleClear('fonnteToken', checked)} />}
                    {name === 'openwa' && <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5"><div className="flex items-center justify-between gap-2"><Label htmlFor="openwa-url">OpenWA base URL</Label><span className="text-xs text-slate-500">{sourceText(snapshot.whatsapp.openwaApiUrlSource)}</span></div><Input id="openwa-url" type="url" placeholder="http://localhost:2785" value={openwaApiUrl} onChange={(event) => setOpenwaApiUrl(event.target.value)} disabled={!snapshot.whatsapp.openwaApiUrlEditable} /></div>
                      <SecretField id="openwa-api-key" label="OpenWA API key" status={snapshot.whatsapp.openwaApiKey} value={openwaApiKey} onChange={setOpenwaApiKey} clear={clearSettings.includes('openwaApiKey')} onClearChange={(checked) => toggleClear('openwaApiKey', checked)} />
                      <div className="space-y-1.5 sm:col-span-2"><div className="flex items-center justify-between gap-2"><Label htmlFor="openwa-session-id">OpenWA session ID</Label><span className="text-xs text-slate-500">{sourceText(snapshot.whatsapp.openwaSessionIdSource)}</span></div><Input id="openwa-session-id" value={openwaSessionId} onChange={(event) => setOpenwaSessionId(event.target.value)} disabled={!snapshot.whatsapp.openwaSessionIdEditable} /></div>
                    </div>}
                    {name === 'gowa' && <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5 sm:col-span-2"><div className="flex items-center justify-between"><Label htmlFor="gowa-url">GOWA Base URL</Label><span className="text-xs text-slate-500">{sourceText(snapshot.whatsapp.gowaBaseUrlSource)}</span></div><Input id="gowa-url" type="url" placeholder="https://gowa.example.com" value={gowaBaseUrl} onChange={(event) => setGowaBaseUrl(event.target.value)} disabled={!snapshot.whatsapp.gowaBaseUrlEditable} /></div>
                      <div className="space-y-1.5"><div className="flex items-center justify-between"><Label htmlFor="gowa-username">Basic Auth username</Label><span className="text-xs text-slate-500">{sourceText(snapshot.whatsapp.gowaUsernameSource)}</span></div><Input id="gowa-username" autoComplete="off" value={gowaUsername} onChange={(event) => setGowaUsername(event.target.value)} disabled={!snapshot.whatsapp.gowaUsernameEditable} /></div>
                      <SecretField id="gowa-password" label="Basic Auth password" status={snapshot.whatsapp.gowaPassword} value={gowaPassword} onChange={setGowaPassword} clear={clearSettings.includes('gowaPassword')} onClearChange={(checked) => toggleClear('gowaPassword', checked)} />
                      <SecretField id="gowa-device-api-key" label="Device API key (opsional)" status={snapshot.whatsapp.gowaDeviceApiKey} value={gowaDeviceApiKey} onChange={setGowaDeviceApiKey} clear={clearSettings.includes('gowaDeviceApiKey')} onClearChange={(checked) => toggleClear('gowaDeviceApiKey', checked)} />
                      <p className="text-xs text-slate-500 sm:col-span-2">v10.8.0 tetap memakai Basic Auth. Untuk server yang mendukung Device API key, key menggantikan Basic Auth tanpa fallback; perlu scope whatsapp:read dan whatsapp:send serta device ID yang sama.</p>
                      <div className="space-y-1.5 sm:col-span-2"><div className="flex items-center justify-between"><Label htmlFor="gowa-device-id">GOWA device ID</Label><span className="text-xs text-slate-500">{sourceText(snapshot.whatsapp.gowaDeviceIdSource)}</span></div><Input id="gowa-device-id" value={gowaDeviceId} onChange={(event) => setGowaDeviceId(event.target.value)} disabled={!snapshot.whatsapp.gowaDeviceIdEditable} /></div>
                      <p className="text-xs text-amber-700 sm:col-span-2">GOWA merupakan klien WhatsApp tidak resmi; penggunaan dapat menyebabkan nomor dibatasi.</p>
                    </div>}
                  </section>
                );
              })}
            </CardContent>
            <p className="text-xs text-slate-500">Setelah dua penolakan aman, backup digunakan. Timeout dan hasil ambigu tidak dicoba ulang. Setelah 60 detik, GOWA/OpenWA dicek lewat status device/session; Fonnte dicoba sebagai kandidat pada pesan berikutnya, bukan dianggap sehat.</p>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center"><Button type="submit" disabled={savingSections.includes('whatsapp')}>{savingSections.includes('whatsapp') ? 'Menyimpan…' : 'Simpan konfigurasi WhatsApp'}</Button></div>
          </form>
          <ConfirmationDialog open={pendingPrimary !== null} onOpenChange={(open) => { if (!open) setPendingPrimary(null); }} title="Ubah provider utama?" description={pendingPrimary ? `${whatsappProviderLabels[pendingPrimary as keyof typeof whatsappProviderLabels]} menjadi provider utama. Provider utama sebelumnya akan menjadi backup.` : ''} confirmLabel="Ubah jadi utama" onConfirm={() => {
            if (!pendingPrimary || !snapshot.whatsapp.providerEditable) return;
            void (async () => {
              try {
                const response = await fetch('/api/admin/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: { whatsappProvider: pendingPrimary } }) });
                const body = await response.json();
                if (!response.ok) throw new Error(integrationErrorText(body.error));
                const updatedSnapshot = body as SettingsSnapshot;
                setSnapshot((current) => current ? { ...current, whatsapp: updatedSnapshot.whatsapp } : updatedSnapshot);
                setPendingPrimary(null);
                addToast('Provider utama diperbarui', `${whatsappProviderLabels[pendingPrimary as keyof typeof whatsappProviderLabels]} menjadi provider utama.`, 'success');
              } catch (error) {
                addToast('Provider utama gagal diubah', error instanceof Error ? error.message : 'Silakan coba kembali.', 'error');
              }
            })();
          }} />
        </details>
      </Card>

      <Card>
        <details className="group">
          <IntegrationSummary
            title="Telegram operasional dan channel sukses"
            status={vendorStatus({ enabled: true, configured: snapshot.telegram.botToken.configured && Boolean(snapshot.telegram.chatId.trim()) })}
          />
          <form onSubmit={handleSave('telegram')} className="space-y-5 border-t border-slate-200 p-5">
            <p className="text-sm text-slate-500">Kirim peringatan saat sync menemukan produk aktif yang ditutup seller. Token bot disimpan terenkripsi.</p>
            <SecretField
              id="telegram-bot-token"
              label="Telegram bot token"
              status={snapshot.telegram.botToken}
              value={telegramBotToken}
              onChange={setTelegramBotToken}
              clear={clearSettings.includes('telegramBotToken')}
              onClearChange={(checked) => toggleClear('telegramBotToken', checked)}
            />
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="telegram-chat-id">Chat ID</Label>
                <span className="text-xs text-slate-500">{sourceText(snapshot.telegram.chatIdSource)}</span>
              </div>
              <Input id="telegram-chat-id" value={telegramChatId} onChange={(event) => setTelegramChatId(event.target.value)} disabled={!snapshot.telegram.chatIdEditable} maxLength={200} />
            </div>
            <div className="flex items-center justify-between gap-3"><Label htmlFor="telegram-commands">Perintah admin di chat pribadi</Label><Switch id="telegram-commands" checked={telegramCommandsEnabled} onCheckedChange={setTelegramCommandsEnabled} /></div>
            <div className="space-y-1.5"><Label htmlFor="telegram-admins">Pemetaan admin (JSON: ID Telegram ke ID akun admin)</Label><Input id="telegram-admins" value={telegramAdminMappings} onChange={(event) => setTelegramAdminMappings(event.target.value)} maxLength={4096} /><p className="text-xs text-slate-500">Contoh: {'{"123456789":"id-akun-admin"}'}. Akun harus memiliki role admin.</p></div>
            <div className="space-y-2">
              <SecretField id="telegram-webhook-secret" label="Webhook secret (32-256 karakter)" status={snapshot.telegram.webhookSecret} value={telegramWebhookSecret} onChange={setTelegramWebhookSecret} clear={clearSettings.includes('telegramWebhookSecret')} onClearChange={(checked) => toggleClear('telegramWebhookSecret', checked)} />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={generatingSecret === 'telegramWebhookSecret'}
                onClick={async () => {
                  const value = await generateSecretFor('telegramWebhookSecret');
                  if (value) setTelegramWebhookSecret(value);
                }}
              >
                {generatingSecret === 'telegramWebhookSecret' ? 'Membuat...' : 'Generate webhook secret'}
              </Button>
            </div>
            {telegramWebhookUrl && (
              <div className="space-y-1.5">
                <Label htmlFor="telegram-webhook-url">URL webhook dinamis</Label>
                <Input id="telegram-webhook-url" value={telegramWebhookUrl} readOnly onFocus={(event) => event.currentTarget.select()} />
                <p className="text-xs text-slate-500">URL ini mengikuti domain/BASE_URL aplikasi dan digunakan saat tombol Daftarkan webhook ditekan.</p>
              </div>
            )}
            <div className="flex items-center justify-between gap-3"><Label htmlFor="telegram-success">Publikasikan sukses baru</Label><Switch id="telegram-success" checked={telegramSuccessEnabled} onCheckedChange={setTelegramSuccessEnabled} /></div>
            <div className="space-y-1.5"><Label htmlFor="telegram-success-channel">Grup tujuan notifikasi sukses (-100...)</Label><Input id="telegram-success-channel" value={telegramSuccessChatId} onChange={(event) => setTelegramSuccessChatId(event.target.value)} maxLength={100} /><p className="text-xs text-slate-500">Masukkan ID grup seperti -1001234567890. Bot harus sudah menjadi anggota grup.</p></div>
            <div className="space-y-1.5"><Label htmlFor="telegram-success-topic">ID topik (opsional)</Label><Input id="telegram-success-topic" type="number" min="1" step="1" value={telegramSuccessMessageThreadId} onChange={(event) => setTelegramSuccessMessageThreadId(event.target.value)} maxLength={20} placeholder="Contoh: 42" /><p className="text-xs text-slate-500">Isi ID message_thread_id topik agar notifikasi dikirim ke topik itu. Kosongkan untuk grup umum. Kode pesanan ditampilkan penuh, tujuan dan SN disamarkan.</p></div>
            <div className="space-y-2 rounded-lg border border-slate-200 p-3">
              <Label htmlFor="telegram-destination-lookup">Cari ID grup atau channel Telegram</Label>
              <div className="flex flex-wrap gap-2">
                <Input id="telegram-destination-lookup" value={telegramDestinationLookup}
                  onChange={(event) => { setTelegramDestinationLookup(event.target.value); setTelegramLookupResult(''); }}
                  placeholder="@namagrup, https://t.me/namagrup/6 atau -100..." className="min-w-56 flex-1" />
                <Button type="button" variant="outline" disabled={telegramActionBusy || !telegramDestinationLookup.trim()} onClick={() => void lookupTelegramDestination()}>Lihat ID grup/topik</Button>
              </div>
              <p className="text-xs text-slate-500">Tambahkan bot ke grup atau channel dan simpan tokennya. Tempel tautan pesan, bukan tautan undangan. Untuk grup privat, gunakan ID atau tautan t.me/c/...</p>
              {telegramLookupResult && <p role="status" className="text-sm text-slate-600">{telegramLookupResult}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" disabled={telegramActionBusy} onClick={() => telegramAction('status')}>Cek webhook</Button>
              <Button type="button" variant="outline" disabled={telegramActionBusy} onClick={() => telegramAction('register')}>Daftarkan webhook tersimpan</Button>
              <Button type="button" variant="outline" disabled={telegramActionBusy} onClick={() => telegramAction('test-operations')}>Kirim tes operasional</Button>
              <Button type="button" variant="outline" disabled={telegramActionBusy} onClick={() => telegramAction('test-success')}>Kirim tes channel sukses</Button>
            </div>
            <p role="status" className="text-sm text-slate-500">{telegramActionResult}</p>
            <Button type="submit" disabled={savingSections.includes('telegram')}>
              {savingSections.includes('telegram') ? 'Menyimpan…' : 'Simpan Telegram'}
            </Button>
          </form>
        </details>
      </Card>

      <Card>
        <details className="group">
          <IntegrationSummary
            title="Digiflazz"
            status={digiflazzStatus}
            actions={
              <>
                <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                  <span>Aktif</span>
                  <Switch
                    checked={digiflazzEnabled}
                    disabled={!snapshot.digiflazz.enabledEditable}
                    onCheckedChange={(value) => requestVendorToggle('digiflazz', value)}
                    aria-label="Aktifkan vendor Digiflazz"
                  />
                </label>
                <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                  <span>Tampil</span>
                  <Switch
                    checked={digiflazzShowProducts}
                    disabled={!snapshot.digiflazz.showProductsEditable}
                    onCheckedChange={(value) => void persistShowProducts('digiflazz', value)}
                    aria-label="Tampilkan produk Digiflazz di dashboard"
                  />
                </label>
              </>
            }
          />
          <form
            onSubmit={handleSave('digiflazz')}
            className="space-y-5 border-t border-slate-200 p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-slate-500">
                Isi kredensial untuk mode terpilih, lalu ambil daftar produk langsung dari Digiflazz.
              </p>
            <Badge variant={digiflazzMode === 'production' ? 'warning' : 'outline'}>
              {digiflazzMode === 'production' ? 'PRODUKSI' : 'SANDBOX'}
            </Badge>
          </div>
        <CardContent className="space-y-4 p-0">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="digiflazz-username">Username</Label>
                <span className="text-xs text-slate-500">
                  {sourceText(snapshot.digiflazz.usernameSource)}
                </span>
              </div>
              <Input
                id="digiflazz-username"
                autoComplete="off"
                value={digiflazzUsername}
                onChange={(event) => setDigiflazzUsername(event.target.value)}
                disabled={!snapshot.digiflazz.usernameEditable}
              />
            </div>
            <SecretField
              id="digiflazz-api-key"
              label={`API key ${digiflazzMode === 'production' ? 'produksi' : 'development'}`}
              status={snapshot.digiflazz.apiKey}
              value={digiflazzApiKey}
              onChange={setDigiflazzApiKey}
              clear={clearSettings.includes('digiflazzApiKey')}
              onClearChange={(checked) =>
                toggleClear('digiflazzApiKey', checked)
              }
            />
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="digiflazz-mode">Mode</Label>
                <span className="text-xs text-slate-500">
                  {sourceText(snapshot.digiflazz.modeSource)}
                </span>
              </div>
              <select
                id="digiflazz-mode"
                className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                value={digiflazzMode}
                onChange={(event) => setDigiflazzMode(event.target.value)}
                disabled={!snapshot.digiflazz.modeEditable}
              >
                <option value="sandbox">Sandbox</option>
                <option value="production">Produksi</option>
              </select>
              <p className="text-xs text-slate-500">
                Gunakan API key yang sesuai dengan mode. Cukup simpan key untuk mode aktif; ganti key saat berpindah mode.
              </p>
            </div>
          </div>

          <div className="flex items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
            <div>
              <p className="font-medium">Izinkan transaksi produksi</p>
              <p className="mt-0.5 text-xs">Pesanan dapat memicu transaksi vendor nyata.</p>
              <p className="mt-1 text-xs text-slate-600">
                {sourceText(snapshot.digiflazz.enableRealTransactionsSource)}
              </p>
            </div>
            <Switch
              checked={enableRealTransactions}
              onCheckedChange={setEnableRealTransactions}
              disabled={!snapshot.digiflazz.enableRealTransactionsEditable}
              aria-label="Izinkan transaksi produksi Digiflazz"
            />
          </div>

          <div className="flex items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
            <div>
              <p className="font-medium">Izinkan pembayaran tagihan (pascabayar)</p>
              <p className="mt-0.5 text-xs">
                Sakelar terpisah dari prabayar; aktifkan hanya jika akun Digiflazz Anda mendukung pascabayar.
              </p>
              <p className="mt-1 text-xs text-slate-600">
                {sourceText(snapshot.digiflazz.postpaidEnabledSource)}
              </p>
            </div>
            <Switch
              checked={digiflazzPostpaidEnabled}
              onCheckedChange={setDigiflazzPostpaidEnabled}
              disabled={!snapshot.digiflazz.postpaidEnabledEditable}
              aria-label="Izinkan pembayaran tagihan Digiflazz"
            />
          </div>

          <div className="space-y-3 rounded-lg border border-slate-200 p-4">
            <div>
              <h4 className="text-sm font-semibold">Daftar produk Digiflazz</h4>
              <p className="mt-1 text-xs text-slate-500">
                Sinkronisasi prepaid dan pascabayar terpisah. Produk baru masuk nonaktif agar dapat diatur sebelum dijual.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleDigiflazzPriceList}
                disabled={isLoadingPriceList || isLoadingPostpaidPriceList || !canFetchDigiflazz}
              >
                {isLoadingPriceList ? 'Menyinkronkan…' : 'Sinkronkan produk prepaid'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleDigiflazzPostpaidPriceList}
                disabled={isLoadingPriceList || isLoadingPostpaidPriceList || !canFetchDigiflazz}
              >
                {isLoadingPostpaidPriceList ? 'Menyinkronkan…' : 'Sinkronkan produk pascabayar'}
              </Button>
            </div>
            {!canFetchDigiflazz && (
              <p className="text-xs text-amber-700">
                Simpan username dan API key untuk mode terpilih terlebih dahulu.
              </p>
            )}
            {priceListData && (
              <div role="status" className="space-y-2">
                <p className="text-sm font-medium">
                  {priceListData.synced} dari {priceListData.total} produk tersinkron.
                </p>
                <p className="text-xs text-slate-500">
                  Baru: {priceListData.created} · Diperbarui: {priceListData.updated} · Dilewati: {priceListData.skipped}
                </p>
              </div>
            )}
          </div>
          <div className="space-y-3 rounded-lg border border-slate-200 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="text-sm">
                <p className="font-medium">Sync produk otomatis</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Memperbarui produk, harga jual, dan harga Member dari Digiflazz.
                  Pascabayar dijadwalkan 6 menit setelah sync prabayar berhasil, lalu dijalankan pada pemeriksaan worker berikutnya dalam jam operasional.
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {sourceText(snapshot.digiflazz.autoSync.enabledSource)}
                </p>
              </div>
              <Switch
                checked={snapshot.digiflazz.autoSync.enabled}
                onCheckedChange={(value) => void handleAutoSyncToggle(value)}
                disabled={
                  isSavingAutoSync ||
                  !snapshot.digiflazz.autoSync.enabledEditable ||
                  !snapshot.digiflazz.autoSync.intervalEditable
                }
                aria-label="Sync produk otomatis Digiflazz"
              />
              {snapshot.digiflazz.autoSync.enabled &&
                snapshot.digiflazz.autoSync.intervalEditable && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setAutoSyncInterval(snapshot.digiflazz.autoSync.interval);
                      setAutoSyncDialogError('');
                      setIsAutoSyncDialogOpen(true);
                    }}
                    disabled={isSavingAutoSync}
                  >
                    Ubah interval
                  </Button>
                )}
            </div>
            <p className="text-xs text-slate-600">
              {snapshot.digiflazz.autoSync.enabled
                ? `Berjalan setiap ${productSyncIntervalLabel(snapshot.digiflazz.autoSync.interval)}. Sync berikutnya: ${formatSyncDate(snapshot.digiflazz.autoSync.nextRunAt)}.`
                : 'Jadwal nonaktif. Sync manual tetap tersedia.'}
            </p>
            <p className="text-xs text-slate-500">
              Sync terakhir: {formatSyncDate(snapshot.digiflazz.autoSync.lastRunAt)}
              {snapshot.digiflazz.autoSync.lastStatus &&
                ` · Status: ${
                  snapshot.digiflazz.autoSync.lastStatus === 'success'
                    ? 'berhasil'
                    : snapshot.digiflazz.autoSync.lastStatus === 'failed'
                      ? 'gagal'
                      : snapshot.digiflazz.autoSync.lastStatus
                }`}
            </p>
            {snapshot.digiflazz.autoSync.lastResult && (
              <p className="text-xs text-slate-500">
                {snapshot.digiflazz.autoSync.lastResult.synced} tersinkron ·{' '}
                {snapshot.digiflazz.autoSync.lastResult.created} baru ·{' '}
                {snapshot.digiflazz.autoSync.lastResult.updated} diperbarui ·{' '}
                {snapshot.digiflazz.autoSync.lastResult.skipped} dilewati
              </p>
            )}
            {snapshot.digiflazz.autoSync.lastError && (
              <p role="status" className="text-xs text-rose-700">
                Sync terakhir gagal: {snapshot.digiflazz.autoSync.lastError}
              </p>
            )}
          </div>
        </CardContent>
        <CardContent className="space-y-4 p-0">
          <div className="rounded-lg border border-slate-200 p-3">
            <p className="text-sm font-medium text-slate-800">Aktifkan vendor</p>
            <p className="text-xs text-slate-500">
              Saat dimatikan, pesanan baru ditolak. Pesanan yang sudah berjalan tetap
              diselesaikan. Sakelarnya ada di judul kartu ini.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3">
            <p className="text-sm font-medium text-slate-800">Tampilkan produk di dashboard</p>
            <p className="text-xs text-slate-500">
              Mematikan ini hanya menyembunyikan produk Digiflazz dari daftar produk di
              dashboard. Katalog toko dan pesanan tidak terpengaruh.
            </p>
          </div>
          <WebhookField
            id="digiflazz-webhook"
            url={snapshot.digiflazz.webhookUrl}
            headerHint="Header: X-Hub-Signature (HMAC-SHA1 dari body)"
            reachable={snapshot.digiflazz.webhookUrlReachable}
            copied={copiedWebhook === snapshot.digiflazz.webhookUrl}
            onCopy={() => void copyWebhookUrl(snapshot.digiflazz.webhookUrl)}
          />
          <SecretField
            id="digiflazz-webhook-secret"
            label="Webhook secret"
            status={snapshot.digiflazz.webhookSecret}
            value={digiflazzWebhookSecret}
            onChange={setDigiflazzWebhookSecret}
            clear={clearSettings.includes('digiflazzWebhookSecret')}
            onClearChange={(checked) => toggleClear('digiflazzWebhookSecret', checked)}
            generating={generatingSecret === 'digiflazzWebhookSecret'}
            maxLength={digiflazzWebhookSecretMaxLength}
            hint="Huruf dan angka saja, 16–100 karakter. Panel Digiflazz menolak karakter '-' dan '_', jadi pakai tombol Generate (64 karakter hex)."
            onGenerate={async () => {
              const value = await generateSecretFor('digiflazzWebhookSecret');
              if (value) setDigiflazzWebhookSecret(value);
            }}
          />
        </CardContent>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button type="submit" disabled={savingSections.includes('digiflazz')}>
            {savingSections.includes('digiflazz') ? 'Menyimpan…' : 'Simpan Digiflazz'}
          </Button>
        </div>
          </form>
        </details>
      </Card>

      <Dialog
        open={isAutoSyncDialogOpen}
        onOpenChange={(open) => {
          if (!isSavingAutoSync) setIsAutoSyncDialogOpen(open);
        }}
      >
        <DialogContent role="dialog" aria-modal="true">
          <DialogHeader>
            <DialogTitle>Konfirmasi jadwal sync otomatis</DialogTitle>
            <DialogDescription>
              Pilih frekuensi pembaruan produk dan harga Digiflazz, termasuk harga Member.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="digiflazz-auto-sync-interval">Sinkronkan setiap</Label>
            <select
              id="digiflazz-auto-sync-interval"
              className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              value={autoSyncInterval}
              onChange={(event) => setAutoSyncInterval(event.target.value as ProductSyncInterval)}
            >
              {productSyncIntervals.map((interval) => (
                <option key={interval} value={interval}>
                  {productSyncIntervalLabel(interval)}
                </option>
              ))}
            </select>
            {autoSyncDialogError && (
              <p role="alert" className="text-sm text-rose-700">
                {autoSyncDialogError}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsAutoSyncDialogOpen(false)}
              disabled={isSavingAutoSync}
            >
              Batal
            </Button>
            <Button
              type="button"
              onClick={() => void handleConfirmAutoSync()}
              disabled={isSavingAutoSync}
            >
              {isSavingAutoSync ? 'Menyimpan…' : 'Konfirmasi jadwal'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={pendingDisable !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDisable(null);
        }}
      >
        <DialogContent role="dialog" aria-modal="true">
          <DialogHeader>
            <DialogTitle>Nonaktifkan vendor ini?</DialogTitle>
            <DialogDescription>
              Pesanan baru ke vendor ini akan ditolak. Pesanan yang sudah berjalan tetap
              diselesaikan lewat webhook dan reconciler, dan kredensial tidak dihapus.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPendingDisable(null)}
            >
              Batal
            </Button>
            <Button type="button" onClick={confirmVendorDisable}>
              Ya, nonaktifkan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </>
      )}

      {section === 'payments' && (
        <Card>
          <details className="group">
            <IntegrationSummary title="AutoMutasi" status={vendorStatus({ enabled: snapshot.listener.enabled, configured: snapshot.listener.originStatus.configured && snapshot.listener.apiKey.configured })} />
            <form onSubmit={handleSave('listener')} className="space-y-5 border-t border-slate-200 p-5">
              <div className="space-y-1.5">
                <Label htmlFor="listener-environment">Environment AutoMutasi</Label>
                <p className="text-xs text-slate-500">{sourceText(snapshot.listener.environmentStatus.source)}</p>
                <select id="listener-environment" className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm" value={listenerEnvironment} onChange={(event) => setListenerEnvironment(event.target.value)} disabled={!snapshot.listener.environmentStatus.editable}>
                  <option value="sandbox">Sandbox</option><option value="production">Produksi</option>
                </select>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="listener-origin">AutoMutasi origin</Label>
                    <span className="text-xs text-slate-500">{sourceText(snapshot.listener.originStatus.source)}</span>
                  </div>
                  <Input id="listener-origin" value={listenerOrigin} onChange={(event) => setListenerOrigin(event.target.value)} maxLength={2048} disabled={!snapshot.listener.originStatus.editable} />
                  <p className="text-xs text-slate-500">Origin base API server, misalnya https://qris.angkasaproject.web.id (tanpa path /api).</p>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="listener-qris-id">QRIS ID</Label>
                    <span className="text-xs text-slate-500">{sourceText(snapshot.listener.qrisIdStatus.source)}</span>
                  </div>
                  <Input id="listener-qris-id" value={listenerQrisId} onChange={(event) => setListenerQrisId(event.target.value)} maxLength={200} disabled={!snapshot.listener.qrisIdStatus.editable} />
                </div>
                <SecretField id="listener-api-key" label="AutoMutasi API key" status={snapshot.listener.apiKey} value={listenerApiKey} onChange={setListenerApiKey} clear={clearSettings.includes('listenerApiKey')} onClearChange={(checked) => toggleClear('listenerApiKey', checked)} />
                <div className="space-y-1.5">
                  <SecretField id="listener-webhook-secret" label="AutoMutasi webhook secret" status={snapshot.listener.webhookSecret} value={listenerWebhookSecret} onChange={setListenerWebhookSecret} clear={clearSettings.includes('listenerWebhookSecret')} onClearChange={(checked) => toggleClear('listenerWebhookSecret', checked)} />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={generatingSecret === 'listenerWebhookSecret' || !snapshot.listener.webhookSecret.editable}
                    onClick={async () => {
                      const value = await generateSecretFor('listenerWebhookSecret');
                      if (value) setListenerWebhookSecret(value);
                    }}
                  >
                    {generatingSecret === 'listenerWebhookSecret' ? 'Membuat…' : 'Generate & simpan secret'}
                  </Button>
                  <p className="text-xs text-slate-500">Secret dibuat dan langsung disimpan di PPOB. Salin nilainya saat diminta, lalu masukkan secret yang sama di pengaturan Webhook AutoMutasi.</p>
                </div>
              </div>
              <WebhookField id="listener-webhook" url={snapshot.listener.webhookUrl} headerHint="Daftarkan URL ini sebagai webhook AutoMutasi. AutoMutasi harus mengirim header x-signature (HMAC-SHA256 hex dari body mentah memakai webhook secret di atas) dan x-event-id yang sama dengan field id di body." reachable={snapshot.listener.webhookUrlReachable} copied={copiedWebhook === snapshot.listener.webhookUrl} onCopy={() => void copyWebhookUrl(snapshot.listener.webhookUrl)} />
              <WebhookLogDownload provider="listener" addToast={addToast} />
              <div className="flex flex-wrap gap-6">
                <label className="flex items-center gap-3 text-sm">Aktifkan AutoMutasi<Switch checked={listenerEnabled} onCheckedChange={setListenerEnabled} disabled={!snapshot.listener.enabledStatus.editable} /></label>
                <label className="flex items-center gap-3 text-sm">Izinkan pesanan tanpa akun<Switch checked={listenerAllowGuestOrders} onCheckedChange={setListenerAllowGuestOrders} disabled={!snapshot.listener.allowGuestOrdersStatus.editable} /></label>
              </div>
              <div className="space-y-1.5"><Label htmlFor="listener-payment-gateway">Gateway deposit otomatis</Label><select id="listener-payment-gateway" className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm" value={activePaymentGateway} onChange={(event) => setActivePaymentGateway(event.target.value)} disabled={!snapshot.listener.activePaymentGatewayEditable}><option value="none">Tidak ada</option><option value="listener">AutoMutasi</option></select><p className="text-xs text-slate-500">{sourceText(snapshot.listener.activePaymentGatewaySource)}</p></div>
              <Button type="submit" disabled={savingSections.includes('listener')}>{savingSections.includes('listener') ? 'Menyimpan…' : 'Simpan AutoMutasi'}</Button>
            </form>
          </details>
        </Card>
      )}
      {section === 'integrations' && (
        <p className="text-xs text-slate-500">
          Nilai environment server selalu mengalahkan nilai dashboard. Database
          menyimpan rahasia dengan enkripsi AES-256-GCM yang kuncinya diturunkan
          dari BETTER_AUTH_SECRET; jaga dan pertahankan secret tersebut agar
          konfigurasi tersimpan tetap dapat dibaca.
        </p>
      )}
    </div>
  );
}





