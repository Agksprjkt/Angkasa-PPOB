'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Product, ProductCategory } from '@/types/ppob';
import {
  compressImageForUpload,
  formatImageSize,
  imageCompressionProfiles,
} from '@/lib/client-image-compression';
import { vendorLabelOf } from '@/lib/vendor-registry';
import { resolveStoredVariant } from '@/lib/product-variant';
import type { VariantPricingRule } from '@/lib/product-pricing-rules';
import {
  getStorefrontGroupOptions,
  providerGroupKey,
  resolveProviderName,
  sameProviderName,
} from '@/lib/provider-alias';
import { Button } from '@/components/ui/button';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import { getPaginationTokens } from '@/lib/pagination';
import { ProviderAssetPicker } from '@/components/ProviderAssetPicker';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useConfirmDialog } from '@/components/ui/use-confirm-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { usePPOB } from '@/context/PPOBContext';
import {
  CircleDollarSign,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Gamepad2,
  ReceiptText,
  Pencil,
  ImagePlus,
  Save,
  Search,
  Smartphone,
  Ticket,
  Trash2,
  WalletCards,
  Wifi,
  X,
  Zap,
} from 'lucide-react';

export type ProductAdminView = 'all' | 'pricing' | 'active' | 'inactive';
const newStorefrontGroupOption = '__create_storefront_group__';
const newVariantOption = '__create_product_variant__';

const categoryLabels: Record<ProductCategory, string> = {
  pulsa: 'Pulsa',
  data: 'Paket data',
  voucher: 'Voucher',
  pln: 'Token listrik',
  tagihan: 'Tagihan',
  ewallet: 'E-Money',
  game: 'Top Up',
};

const categoryOrder: ProductCategory[] = [
  'game',
  'voucher',
  'pulsa',
  'pln',
  'data',
  'tagihan',
  'ewallet',
];

const categoryIcons: Record<ProductCategory, typeof Smartphone> = {
  pulsa: Smartphone,
  data: Wifi,
  voucher: Ticket,
  pln: Zap,
  tagihan: ReceiptText,
  ewallet: WalletCards,
  game: Gamepad2,
};

const formatRupiah = (value: number) =>
  `Rp ${value.toLocaleString('id-ID')}`;

const normalizeIntegerInput = (input: HTMLInputElement) => {
  input.value = input.value.replace(/^0+(?=\d)/, '');
  return Number(input.value) || 0;
};

interface ProviderGroup {
  key: string;
  category: ProductCategory;
  operator: string;
  vendors: Product['vendor'][];
  products: Product[];
  allProducts: Product[];
  activeCount: number;
}

interface ProviderSettings {
  description: string;
  iconUrl: string | null;
  coverUrl: string | null;
  pricingType: 'fixed' | 'percent';
  pricingValue: number;
  memberPricingType: 'fixed' | 'percent';
  memberPricingValue: number;
  variantPricingRules: VariantPricingRule[];
  aliasOf: string | null;
}

function ProviderDetailPanel({
  group,
  allProducts,
  onBack,
  onToggleStatus,
}: {
  group: ProviderGroup;
  allProducts: Product[];
  onBack: () => void;
  onToggleStatus: (product: Product, status: Product['status']) => Promise<boolean>;
}) {
  const { refreshProducts, addToast, updateProduct, bulkUpdateProductStatus } = usePPOB();
  const [customCategories, setCustomCategories] = useState<{ id: string; slug: string; name: string }[]>([]);
  const [selectedAssignmentCategory, setSelectedAssignmentCategory] = useState('');
  useEffect(() => {
    void fetch('/api/admin/custom-categories').then((response) => response.json()).then((body: { categories?: { id: string; slug: string; name: string }[] }) => setCustomCategories(body.categories ?? [])).catch(() => {});
  }, []);
  const { confirm, dialog: providerConfirmDialog } = useConfirmDialog();
  const sourceOperators = useMemo(() => {
    const sources = new Map<string, {
      operator: string;
      vendors: Product['vendor'][];
      products: Product[];
    }>();
    for (const product of group.allProducts) {
      const operator = product.operator.trim();
      const key = operator.toLocaleLowerCase('id-ID');
      const source = sources.get(key);
      if (source) {
        source.products.push(product);
        if (!source.vendors.includes(product.vendor)) source.vendors.push(product.vendor);
      } else {
        sources.set(key, {
          operator,
          vendors: [product.vendor],
          products: [product],
        });
      }
    }
    return [...sources.values()].sort((a, b) => a.operator.localeCompare(b.operator, 'id'));
  }, [group.allProducts]);
  const defaultSourceOperator =
    sourceOperators.find((source) => sameProviderName(source.operator, group.operator))?.operator ??
    sourceOperators[0]?.operator ??
    group.operator;
  const [selectedSourceOperator] = useState(defaultSourceOperator);
  const [selectedVendor, setSelectedVendor] = useState<'all' | Product['vendor']>('all');
  const sourceProducts = useMemo(
    () => group.allProducts.filter((product) =>
      sameProviderName(product.operator, selectedSourceOperator),
    ),
    [group.allProducts, selectedSourceOperator],
  );
  const statusProducts = useMemo(
    () => sourceProducts.filter((product) =>
      selectedVendor === 'all' || product.vendor === selectedVendor,
    ),
    [selectedVendor, sourceProducts],
  );
  const selectedSource = sourceOperators.find((source) =>
    sameProviderName(source.operator, selectedSourceOperator),
  );
  const setSourceVendorFilter = (value: string) => {
    if (value === 'all') {
      setSelectedVendor('all');
    } else {
      const vendor = selectedSource?.vendors.find((option) => option === value);
      if (vendor) setSelectedVendor(vendor);
    }
    setProductPage(0);
  };
  const [settings, setSettings] = useState<ProviderSettings>({
    description: '',
    iconUrl: null,
    coverUrl: null,
    pricingType: 'fixed',
    pricingValue: 0,
    memberPricingType: 'fixed',
    memberPricingValue: 0,
    variantPricingRules: [],
    aliasOf: null,
  });
  const [variantRuleDraft, setVariantRuleDraft] = useState<VariantPricingRule>({
    variant: '',
    pricingType: 'fixed',
    pricingValue: 0,
    memberPricingType: 'fixed',
    memberPricingValue: 0,
  });
  const [query, setQuery] = useState('');
  const [productPage, setProductPage] = useState(0);
  const [sortBy, setSortBy] = useState<'name' | 'price'>('name');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [loadedSettingsKey, setLoadedSettingsKey] = useState('');
  const [settingsError, setSettingsError] = useState<{ key: string; message: string } | null>(null);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [isUploading, setIsUploading] = useState<'icon' | 'cover' | null>(null);
  const [assetPickerKind, setAssetPickerKind] = useState<'icon' | 'cover' | null>(null);
  const [pendingProductIds, setPendingProductIds] = useState<Set<string>>(() => new Set());
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [productDraft, setProductDraft] = useState<{
    variant: string;
    variantMode: 'saved' | 'new';
    vendorLabel: string;
    storefrontGroup: string;
    storefrontGroupMode: 'saved' | 'new';
    promoBadge: string;
    description: string;
    sellPriceUser: number;
    sellPriceAgent: number;
    compareAtPrice: number | null;
    status: Product['status'];
  } | null>(null);

  const currentSettingsKey = `${group.category}:${selectedSourceOperator}`;
  const isLoadingSettings = loadedSettingsKey !== currentSettingsKey;
  const settingsLoadError = settingsError?.key === currentSettingsKey ? settingsError.message : '';

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({
      category: group.category,
      operator: selectedSourceOperator,
    });
    void fetch(`/api/admin/product-providers?${params}`)
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? 'Pengaturan provider gagal dimuat.');
        return body.settings as ProviderSettings;
      })
      .then((result) => {
        if (active) {
          setSettings(result);
          setSettingsError(null);
          setLoadedSettingsKey(currentSettingsKey);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          const message = error instanceof Error ? error.message : 'Silakan coba lagi.';
          setSettingsError({ key: currentSettingsKey, message });
          setLoadedSettingsKey(currentSettingsKey);
          addToast('Pengaturan provider gagal dimuat', message, 'error');
        }
      });
    return () => {
      active = false;
    };
  }, [addToast, currentSettingsKey, group.category, selectedSourceOperator]);

  const filteredProducts = useMemo(() => {
    const search = query.trim().toLocaleLowerCase('id-ID');
    const matched = statusProducts.filter((product) =>
      !search ||
      product.name.toLocaleLowerCase('id-ID').includes(search) ||
      product.vendorCode.toLocaleLowerCase('id-ID').includes(search) ||
      (product.variant ?? '').toLocaleLowerCase('id-ID').includes(search),
    );
    const direction = sortDirection === 'desc' ? -1 : 1;
    return [...matched].sort((a, b) => {
      if (sortBy === 'price') {
        const diff = a.sellPriceUser - b.sellPriceUser;
        if (diff !== 0) return diff * direction;
        return a.name.localeCompare(b.name, 'id');
      }
      return a.name.localeCompare(b.name, 'id') * direction;
    });
  }, [statusProducts, query, sortBy, sortDirection]);
  const allActive = statusProducts.length > 0 &&
    statusProducts.every((product) => product.status === 'active');
  const activeCount = statusProducts.filter((product) => product.status === 'active').length;
  const statusTotalCount = statusProducts.length;
  const totalCount = sourceProducts.length;

  // Only names from this category can be selected as storefront merge targets.
  const aliasOptions = useMemo(() => {
    const names = new Set<string>();
    for (const product of allProducts) {
      if (product.category !== group.category) continue;
      const name = product.operator.trim();
      if (name && !sameProviderName(name, selectedSourceOperator)) {
        names.add(name);
      }
    }
    if (group.operator && !sameProviderName(group.operator, selectedSourceOperator)) {
      names.add(group.operator);
    }
    if (settings.aliasOf && !sameProviderName(settings.aliasOf, selectedSourceOperator)) {
      names.add(settings.aliasOf.trim());
    }
    return [...names].sort((a, b) => a.localeCompare(b, 'id'));
  }, [allProducts, group.category, group.operator, selectedSourceOperator, settings.aliasOf]);

  const storefrontGroupOptions = useMemo(
    () => getStorefrontGroupOptions(allProducts, group.category),
    [allProducts, group.category],
  );

  // Types already used by this provider, so an admin picks an existing one
  // instead of retyping it ("Combo Lite" vs "Combo lite" splits the storefront
  // filter into two pills). Includes types the storefront derives from the
  // product name, otherwise a pill visible in the shop would be unselectable
  // here. Case-insensitive de-duplication keeps the first spelling seen.
  const variantOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const product of sourceProducts) {
      const variant = resolveStoredVariant(product);
      if (!variant) continue;
      const key = variant.toLocaleLowerCase('id-ID');
      if (!seen.has(key)) seen.set(key, variant);
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b, 'id'));
  }, [sourceProducts]);

  // Large providers use bounded table pages to keep the dashboard responsive.
  const productsPerPage = 50;
  const productPageCount = Math.max(1, Math.ceil(filteredProducts.length / productsPerPage));
  const currentProductPage = Math.min(productPage, productPageCount - 1);
  const pagedProducts = filteredProducts.slice(
    currentProductPage * productsPerPage,
    currentProductPage * productsPerPage + productsPerPage,
  );
  const storefrontOperator = !isLoadingSettings && !settingsLoadError && settings.aliasOf?.trim()
    ? settings.aliasOf.trim()
    : selectedSourceOperator;

  const saveSettings = async (
    applyPrices: boolean,
    settingsOverride?: ProviderSettings,
  ) => {
    const settingsToSave = settingsOverride ?? settings;
    setIsSavingSettings(true);
    try {
      const response = await fetch('/api/admin/product-providers', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: group.category,
          operator: selectedSourceOperator,
          ...settingsToSave,
          applyPrices,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? 'Pengaturan provider gagal disimpan.');
      addToast(
        applyPrices ? 'Harga otomatis diterapkan' : 'Informasi provider disimpan',
        applyPrices
          ? `Harga jual ${totalCount} produk ${selectedSourceOperator} telah diperbarui.`
          : `Informasi ${(categoryLabels[group.category] ?? group.category)} ${selectedSourceOperator} berhasil disimpan.`,
        'success',
      );
      try {
        await refreshProducts();
      } catch (error) {
        addToast(
          'Katalog belum diperbarui',
          error instanceof Error ? error.message : 'Muat ulang dashboard untuk melihat perubahan etalase.',
          'warning',
        );
      }
    } catch (error) {
      addToast(
        'Pengaturan provider gagal disimpan',
        error instanceof Error ? error.message : 'Silakan coba lagi.',
        'error',
      );
    } finally {
      setIsSavingSettings(false);
    }
  };

  const selectVariantRule = (variant: string) => {
    const existing = settings.variantPricingRules.find((rule) =>
      rule.variant.toLocaleLowerCase('id-ID') === variant.toLocaleLowerCase('id-ID'),
    );
    setVariantRuleDraft(existing ?? {
      variant,
      pricingType: 'fixed',
      pricingValue: 0,
      memberPricingType: 'fixed',
      memberPricingValue: 0,
    });
  };

  const saveVariantRule = async () => {
    const variant = variantRuleDraft.variant.trim();
    if (!variant) {
      addToast('Tipe produk diperlukan', 'Pilih tipe produk sebelum menyimpan aturan.', 'error');
      return;
    }
    const nextRules = settings.variantPricingRules.filter((rule) =>
      rule.variant.toLocaleLowerCase('id-ID') !== variant.toLocaleLowerCase('id-ID'),
    );
    nextRules.push({ ...variantRuleDraft, variant });
    const nextSettings = { ...settings, variantPricingRules: nextRules };
    setSettings(nextSettings);
    await saveSettings(false, nextSettings);
  };

  const removeVariantRule = async (variant: string) => {
    const nextSettings = {
      ...settings,
      variantPricingRules: settings.variantPricingRules.filter((rule) =>
        rule.variant.toLocaleLowerCase('id-ID') !== variant.toLocaleLowerCase('id-ID'),
      ),
    };
    setSettings(nextSettings);
    await saveSettings(false, nextSettings);
  };

  const uploadAsset = async (kind: 'icon' | 'cover', file?: File) => {
    if (!file) return;
    setIsUploading(kind);
    try {
      const profile = kind === 'icon'
        ? imageCompressionProfiles.providerIcon
        : imageCompressionProfiles.providerCover;
      const compression = await compressImageForUpload(file, profile);
      if (compression.file.size > profile.maxBytes) {
        throw new Error(
          `Gambar masih terlalu besar setelah optimasi. Maksimum ${formatImageSize(profile.maxBytes)}.`,
        );
      }
      const form = new FormData();
      form.set('category', group.category);
      form.set('operator', selectedSourceOperator);
      form.set('kind', kind);
      form.set('file', compression.file);
      const response = await fetch('/api/admin/product-providers/assets', {
        method: 'POST',
        body: form,
      });
      const body = await response.json();
      if (!response.ok || typeof body.assetUrl !== 'string') {
        throw new Error(body.error ?? 'Gambar provider gagal diunggah.');
      }
      setSettings((current) => ({
        ...current,
        [kind === 'icon' ? 'iconUrl' : 'coverUrl']: body.assetUrl,
      }));
      try {
        await refreshProducts();
      } catch (error) {
        addToast(
          'Gambar diunggah, katalog belum diperbarui',
          error instanceof Error ? error.message : 'Muat ulang dashboard untuk melihat ikon terbaru.',
          'warning',
        );
      }
      const compressionNote = compression.status === 'compressed'
        ? ` Ukuran ${formatImageSize(compression.originalBytes)} menjadi ${formatImageSize(compression.uploadedBytes)}.`
        : compression.status === 'fallback'
          ? ' File asli dipertahankan karena browser tidak dapat mengoptimalkannya.'
          : '';
      addToast(
        'Gambar diunggah',
        `${kind === 'icon'
          ? 'Ikon provider diperbarui untuk semua produknya.'
          : 'Cover provider berhasil diperbarui.'}${compressionNote}`,
        'success',
      );
    } catch (error) {
      addToast('Gambar gagal diunggah', error instanceof Error ? error.message : 'Silakan coba lagi.', 'error');
    } finally {
      setIsUploading(null);
    }
  };

  const selectExistingAsset = async (kind: 'icon' | 'cover', assetUrl: string) => {
    setIsUploading(kind);
    try {
      const response = await fetch('/api/admin/product-providers/assets', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: group.category,
          operator: selectedSourceOperator,
          kind,
          assetUrl,
        }),
      });
      const body = await response.json();
      if (!response.ok || typeof body.assetUrl !== 'string') {
        throw new Error(body.error ?? 'Gambar tersimpan gagal diterapkan.');
      }
      setSettings((current) => ({
        ...current,
        [kind === 'icon' ? 'iconUrl' : 'coverUrl']: body.assetUrl,
      }));
      try {
        await refreshProducts();
      } catch (error) {
        addToast(
          'Gambar dipilih, katalog belum diperbarui',
          error instanceof Error ? error.message : 'Muat ulang dashboard untuk melihat gambar terbaru.',
          'warning',
        );
      }
      addToast('Gambar diterapkan', 'Gambar tersimpan digunakan kembali untuk provider ini.', 'success');
    } catch (error) {
      addToast(
        'Gambar gagal diterapkan',
        error instanceof Error ? error.message : 'Silakan coba lagi.',
        'error',
      );
    } finally {
      setIsUploading(null);
    }
  };

  const removeAsset = async (kind: 'icon' | 'cover') => {
    const approved = await confirm({
      title: `Hapus ${kind === 'icon' ? 'ikon' : 'cover'} provider ini?`,
      description: 'Katalog kembali memakai tampilan bawaan sampai Anda mengunggah berkas baru.',
      confirmLabel: 'Hapus berkas',
    });
    if (!approved) return;
    setIsUploading(kind);
    try {
      const params = new URLSearchParams({
        category: group.category,
        operator: selectedSourceOperator,
        kind,
      });
      const response = await fetch(`/api/admin/product-providers/assets?${params}`, {
        method: 'DELETE',
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? 'Gambar provider gagal dihapus.');
      setSettings((current) => ({
        ...current,
        [kind === 'icon' ? 'iconUrl' : 'coverUrl']: null,
      }));
      try {
        await refreshProducts();
      } catch {
        // catalog refresh is best-effort
      }
      addToast('Gambar dihapus', 'Provider kembali memakai ikon bawaan.', 'success');
    } catch (error) {
      addToast('Gambar gagal dihapus', error instanceof Error ? error.message : 'Silakan coba lagi.', 'error');
    } finally {
      setIsUploading(null);
    }
  };

  const beginProductEdit = (product: Product) => {
    setSelectedAssignmentCategory(product.customCategoryId ?? '');
    setEditingProductId(product.id);
    setProductDraft({
      variant: product.variant ?? '',
      variantMode: 'saved',
      vendorLabel: product.vendorLabel ?? '',
      storefrontGroup: product.storefrontGroup ?? '',
      storefrontGroupMode: 'saved',
      promoBadge: product.promoBadge ?? '',
      description: product.description ?? '',
      sellPriceUser: product.sellPriceUser,
      sellPriceAgent: product.sellPriceAgent,
      compareAtPrice: product.compareAtPrice ?? null,
      status: product.status,
    });
  };

  const saveProductEdit = async (product: Product) => {
    if (!productDraft) return;
    if (productDraft.storefrontGroupMode === 'new' && !productDraft.storefrontGroup.trim()) {
      addToast('Nama kelompok diperlukan', 'Isi nama kelompok baru sebelum menyimpan produk.', 'error');
      return;
    }
    setPendingProductIds((current) => new Set(current).add(product.id));
    try {
      // An empty type hands the product back to the vendor sync.
      const variant = productDraft.variant.trim();
      const vendorLabel = productDraft.vendorLabel.trim();
      const saved = await updateProduct(product.id, {
        variant: variant || null,
        vendorLabel: vendorLabel || null,
        storefrontGroup: productDraft.storefrontGroup.trim() || null,
        promoBadge: productDraft.promoBadge.trim() || null,
        description: productDraft.description.trim(),
        sellPriceUser: productDraft.sellPriceUser,
        sellPriceAgent: productDraft.sellPriceAgent,
        compareAtPrice: productDraft.compareAtPrice,
        status: productDraft.status,
        customCategoryId: selectedAssignmentCategory || null,
      });
      if (saved) {
        setEditingProductId(null);
        setProductDraft(null);
      }
    } finally {
      setPendingProductIds((current) => {
        const next = new Set(current);
        next.delete(product.id);
        return next;
      });
    }
  };

  const toggleGroupStatus = async () => {
    const nextStatus = allActive ? 'inactive' : 'active';
    const pendingIds = statusProducts
      .filter((product) => product.status !== nextStatus)
      .map((product) => product.id);
    if (pendingIds.length === 0) return;
    setPendingProductIds(new Set(statusProducts.map((product) => product.id)));
    try {
      await bulkUpdateProductStatus(pendingIds, nextStatus);
    } finally {
      setPendingProductIds(new Set());
    }
  };

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-lg font-semibold text-slate-900 hover:text-sky-700"
      >
        <ArrowLeft aria-hidden="true" className="h-5 w-5" />
        Kembali ke {(categoryLabels[group.category] ?? group.category)} {group.operator}
      </button>

      <details open className="rounded-xl border border-slate-200 bg-white">
        <summary className="cursor-pointer list-none border-b border-slate-200 px-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">
          Informasi Produk
        </summary>
        <div className="space-y-4 p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {([
              ['icon', 'Ikon', 'Rekomendasi: 256×256 px, PNG transparan.'],
              ['cover', 'Cover', 'Rekomendasi: 1280×720 px, maks. 1 MB.'],
            ] as const).map(([kind, label, recommendation]) => {
              const imageUrl = kind === 'icon' ? settings.iconUrl : settings.coverUrl;
              return (
                <div key={kind} className="space-y-2">
                  <label className="text-sm font-medium text-slate-700">{label}</label>
                  <label className={`flex h-28 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-500 hover:border-sky-400 ${
                    kind === 'cover' ? 'sm:h-28' : ''
                  }`}>
                    {imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={imageUrl} alt={`${label} ${group.operator}`} className={kind === 'icon' ? 'h-full w-full object-contain' : 'h-full w-full object-cover'} />
                    ) : (
                      <span className="flex items-center gap-2"><ImagePlus className="h-5 w-5" />Ganti media</span>
                    )}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={(event) => {
                        void uploadAsset(kind, event.target.files?.[0]);
                        event.currentTarget.value = '';
                      }}
                    />
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isUploading !== null || isLoadingSettings}
                    onClick={() => setAssetPickerKind(kind)}
                  >
                    Pilih gambar tersimpan
                  </Button>
                  <p className="text-xs text-slate-500">
                    {isUploading === kind ? 'Mengunggah…' : recommendation}
                  </p>
                  {imageUrl && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isUploading !== null}
                      onClick={() => void removeAsset(kind)}
                    >
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Hapus {kind === 'icon' ? 'ikon' : 'cover'}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-xs text-slate-500">
            Ikon provider diterapkan otomatis ke seluruh produk provider ini di katalog, jadi tidak perlu mengunggah ikon per produk.
          </p>
          <div className="space-y-1.5">
            <label htmlFor="provider-description" className="text-sm font-medium text-slate-700">Deskripsi</label>
            <textarea
              id="provider-description"
              rows={3}
              maxLength={2000}
              value={settings.description}
              onChange={(event) => setSettings((current) => ({ ...current, description: event.target.value }))}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="provider-alias" className="text-sm font-medium text-slate-700">
              Nama operator di etalase
            </label>
            <select
              id="provider-alias"
              value={storefrontOperator}
              disabled={isLoadingSettings || isSavingSettings || Boolean(settingsLoadError)}
              onChange={(event) => setSettings((current) => ({
                ...current,
                aliasOf: sameProviderName(event.target.value, selectedSourceOperator)
                  ? null
                  : event.target.value,
              }))}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 sm:max-w-md"
            >
              <option value={selectedSourceOperator}>
                {selectedSourceOperator} (nama asli)
              </option>
              {aliasOptions.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
            <p className="text-xs text-slate-500">
              Sumber: <span className="font-medium text-slate-700">{selectedSourceOperator}</span>
              {selectedSource && ` · ${selectedSource.vendors.join(' / ')}`}. Pilih nama yang sama
              untuk menggabungkan operator hanya di kategori ini. Nama kelompok manual per produk
              akan selalu diutamakan; produk tiap vendor tetap terpisah.
            </p>
          </div>
          {settingsLoadError && (
            <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              Pengaturan sumber ini tidak tersedia. Coba muat ulang sebelum menyimpan perubahan.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium text-slate-700">
                Tampil di etalase{selectedVendor !== 'all' ? ` · ${selectedVendor}` : ''}
              </span>
              {selectedSource && selectedSource.vendors.length > 1 && (
                <select
                  aria-label="Pilih vendor untuk status etalase"
                  value={selectedVendor}
                  onChange={(event) => setSourceVendorFilter(event.target.value)}
                  className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs"
                >
                  <option value="all">Semua vendor</option>
                  {selectedSource.vendors.map((vendor) => (
                    <option key={vendor} value={vendor}>{vendor}</option>
                  ))}
                </select>
              )}
              <button
                type="button"
                role="switch"
                aria-checked={allActive}
                aria-label={`${allActive ? 'Sembunyikan' : 'Tampilkan'} semua produk ${selectedSourceOperator}${selectedVendor !== 'all' ? ` dari ${selectedVendor}` : ''} di etalase`}
                disabled={pendingProductIds.size > 0}
                onClick={() => void toggleGroupStatus()}
                className={`inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors ${
                  activeCount ? 'bg-amber-500' : 'bg-slate-300'
                }`}
              >
                <span className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  activeCount ? 'translate-x-5' : ''
                }`} />
              </button>
              <span className="text-sm text-slate-700">{allActive ? 'Semua tampil' : activeCount ? `Sebagian tampil (${activeCount}/${statusTotalCount})` : 'Tidak tampil'}</span>
            </div>
            <Button
              type="button"
              onClick={() => void saveSettings(false)}
              disabled={isLoadingSettings || isSavingSettings || Boolean(settingsLoadError)}
            >
              {isSavingSettings ? 'Menyimpan…' : 'Simpan Informasi'}
            </Button>
          </div>
        </div>
      </details>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-slate-900">Daftar Produk ({statusProducts.length})</h2>
            <p className="text-xs text-slate-500">Pilih Edit untuk mengubah ikon, harga, markup, harga coret, status, kelompok etalase, dan badge produk langsung di baris.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="Cari produk provider"
              placeholder="Cari produk…"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setProductPage(0);
              }}
              className="h-9 w-full sm:w-48"
            />
            <select
              aria-label="Urutkan produk provider"
              className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm"
              value={sortBy}
              onChange={(event) => {
                setSortBy(event.target.value as 'name' | 'price');
                setProductPage(0);
              }}
            >
              <option value="name">Urutkan: Nama</option>
              <option value="price">Urutkan: Harga</option>
            </select>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label={sortDirection === 'asc' ? 'Urutan menaik' : 'Urutan menurun'}
              title={sortDirection === 'asc' ? 'Naik' : 'Turun'}
              onClick={() => {
                setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
                setProductPage(0);
              }}
            >
              {sortDirection === 'asc' ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void saveSettings(true)}
              disabled={isLoadingSettings || isSavingSettings || Boolean(settingsLoadError)}
            >
              Set Harga Otomatis
            </Button>
          </div>
        </div>
        <div className="grid gap-4 border-b border-slate-100 bg-slate-50/60 p-4 lg:grid-cols-2">
          {([
            {
              key: 'public',
              title: 'Harga jual',
              type: settings.pricingType,
              value: settings.pricingValue,
            },
            {
              key: 'member',
              title: 'Harga member',
              type: settings.memberPricingType,
              value: settings.memberPricingValue,
            },
          ] as const).map((pricing) => {
            const isMember = pricing.key === 'member';
            return (
              <div key={pricing.key} className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-2">
                <label className="space-y-1.5 text-xs font-medium text-slate-600">
                  Aturan {pricing.title.toLocaleLowerCase('id-ID')}
                  <select
                    value={pricing.type}
                    onChange={(event) => setSettings((current) => isMember
                      ? { ...current, memberPricingType: event.target.value as ProviderSettings['memberPricingType'] }
                      : { ...current, pricingType: event.target.value as ProviderSettings['pricingType'] })}
                    className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm"
                  >
                    <option value="fixed">Markup nominal rupiah</option>
                    <option value="percent">Markup persentase</option>
                  </select>
                </label>
                <label className="space-y-1.5 text-xs font-medium text-slate-600">
                  Nilai markup
                  <Input
                    type="number"
                    min={0}
                    max={pricing.type === 'percent' ? 100 : 1000000}
                    step={1}
                    value={pricing.value}
                    onChange={(event) => {
                      const value = normalizeIntegerInput(event.currentTarget);
                      setSettings((current) => isMember
                        ? { ...current, memberPricingValue: value }
                        : { ...current, pricingValue: value });
                    }}
                    className="h-9"
                  />
                </label>
                <p className="text-xs text-slate-500 sm:col-span-2">
                  {pricing.type === 'percent'
                    ? `${pricing.title} = modal + ${pricing.value}%`
                    : `${pricing.title} = modal + Rp ${pricing.value.toLocaleString('id-ID')}`}
                </p>
              </div>
            );
          })}
        </div>
        <div className="grid gap-4 border-b border-slate-100 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="space-y-3">
            <div>
              <h3 className="font-semibold text-slate-900">Aturan per tipe produk</h3>
              <p className="text-xs text-slate-500">
                Pilih tipe untuk memberi margin berbeda. Tipe tanpa aturan memakai aturan provider di atas.
              </p>
            </div>
            <label className="space-y-1.5 text-xs font-medium text-slate-600">
              Tipe produk
              <select
                value={variantRuleDraft.variant}
                onChange={(event) => selectVariantRule(event.target.value)}
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm"
              >
                <option value="">Pilih tipe produk</option>
                {variantOptions.map((variant) => (
                  <option key={variant} value={variant}>{variant}</option>
                ))}
              </select>
            </label>
            {variantRuleDraft.variant && (
              <div className="grid gap-3 sm:grid-cols-2">
                {([
                  {
                    key: 'public',
                    title: 'Harga jual',
                    type: variantRuleDraft.pricingType,
                    value: variantRuleDraft.pricingValue,
                  },
                  {
                    key: 'member',
                    title: 'Harga member',
                    type: variantRuleDraft.memberPricingType,
                    value: variantRuleDraft.memberPricingValue,
                  },
                ] as const).map((pricing) => {
                  const isMember = pricing.key === 'member';
                  return (
                    <div key={pricing.key} className="grid gap-2">
                      <label className="space-y-1 text-xs font-medium text-slate-600">
                        {pricing.title}
                        <select
                          value={pricing.type}
                          onChange={(event) => setVariantRuleDraft((current) => isMember
                            ? { ...current, memberPricingType: event.target.value as VariantPricingRule['memberPricingType'] }
                            : { ...current, pricingType: event.target.value as VariantPricingRule['pricingType'] })}
                          className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm"
                        >
                          <option value="fixed">Markup nominal rupiah</option>
                          <option value="percent">Markup persentase</option>
                        </select>
                      </label>
                      <label className="space-y-1 text-xs font-medium text-slate-600">
                        Nilai
                        <Input
                          type="number"
                          min={0}
                          max={pricing.type === 'percent' ? 100 : 1000000}
                          step={1}
                          value={pricing.value}
                          onChange={(event) => {
                            const value = normalizeIntegerInput(event.currentTarget);
                            setVariantRuleDraft((current) => isMember
                              ? { ...current, memberPricingValue: value }
                              : { ...current, pricingValue: value });
                          }}
                          className="h-9"
                        />
                      </label>
                    </div>
                  );
                })}
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void saveVariantRule()}
                  disabled={isSavingSettings}
                  className="sm:col-span-2"
                >
                  Simpan Aturan Tipe
                </Button>
              </div>
            )}
          </div>
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-600">Aturan tersimpan</p>
            {settings.variantPricingRules.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 p-3 text-xs text-slate-500">
                Belum ada aturan tipe. Semua produk memakai aturan provider.
              </p>
            ) : (
              <div className="space-y-2">
                {settings.variantPricingRules.map((rule) => (
                  <div key={rule.variant} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3">
                    <div>
                      <p className="text-sm font-medium text-slate-900">{rule.variant}</p>
                      <p className="text-xs text-slate-500">
                        Publik: {rule.pricingType === 'percent'
                          ? `${rule.pricingValue}%`
                          : `Rp ${rule.pricingValue.toLocaleString('id-ID')}`}
                        {' · '}Member: {rule.memberPricingType === 'percent'
                          ? `${rule.memberPricingValue}%`
                          : `Rp ${rule.memberPricingValue.toLocaleString('id-ID')}`}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => selectVariantRule(rule.variant)}>
                        Edit
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => void removeVariantRule(rule.variant)}>
                        Hapus
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1050px] text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3">Produk</th>
                <th className="px-4 py-3 text-right">Modal</th>
                <th className="px-4 py-3 text-right">Harga jual</th>
                <th className="px-4 py-3 text-right">Harga coret</th>
                <th className="px-4 py-3 text-right">Harga member</th>
                <th className="px-4 py-3 text-center">Tampil di etalase</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedProducts.map((product) => {
                const active = product.status === 'active';
                const pending = pendingProductIds.has(product.id);
                const editing = editingProductId === product.id && productDraft !== null;
                const iconUrl = settings.iconUrl ?? product.providerIconUrl ?? null;
                const invalidCompareAtPrice = Boolean(
                  editing &&
                  productDraft.compareAtPrice !== null &&
                  productDraft.compareAtPrice <= productDraft.sellPriceUser,
                );
                const invalidPrice = Boolean(
                  editing &&
                  (!Number.isSafeInteger(productDraft.sellPriceUser) ||
                    productDraft.sellPriceUser < product.basePrice ||
                    !Number.isSafeInteger(productDraft.sellPriceAgent) ||
                    productDraft.sellPriceAgent < product.basePrice),
                );
                return (
                  <tr key={product.id} className={editing ? 'bg-slate-50/80' : ''}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <label className={`group relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-slate-50 ${
                          editing ? 'cursor-pointer hover:border-blue-400' : ''
                        }`} title={editing ? 'Klik untuk mengganti ikon provider' : undefined}>
                          {iconUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={iconUrl} alt="" className="h-full w-full object-contain" />
                          ) : (
                            <span className="text-xs font-bold uppercase text-slate-500">
                              {product.operator.slice(0, 2)}
                            </span>
                          )}
                          {editing && (
                            <>
                              <span className="absolute inset-0 flex items-center justify-center bg-slate-950/50 text-white opacity-0 transition-opacity group-hover:opacity-100">
                                <ImagePlus className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="sr-only"
                                aria-label={`Ganti ikon ${product.name}`}
                                disabled={isUploading === 'icon'}
                                onChange={(event) => {
                                  void uploadAsset('icon', event.target.files?.[0]);
                                  event.currentTarget.value = '';
                                }}
                              />
                            </>
                          )}
                        </label>
                        <div className="min-w-0">
                          <span className="block font-medium text-slate-900">{product.name}</span>
                          <span className="font-mono text-xs text-slate-500">{product.vendorCode}</span>
                          {editing ? (
                            <div className="mt-1 space-y-1">
                              <Input
                                aria-label={`Sumber produk ${product.name}`}
                                placeholder="Sumber (mis. Server 1)"
                                maxLength={40}
                                value={productDraft.vendorLabel}
                                onChange={(event) => setProductDraft((current) => current
                                  ? { ...current, vendorLabel: event.target.value }
                                  : current)}
                                className="h-8 w-44 text-xs"
                              />
                              <span className="block text-[11px] text-slate-500">
                                Tampil sebagai penanda di toko. Kosongkan untuk memakai nama vendor.
                              </span>
                              <select
                                aria-label={`Tipe produk ${product.name}`}
                                value={productDraft.variantMode === 'new'
                                  ? newVariantOption
                                  : (() => {
                                    const current = productDraft.variant.trim().toLocaleLowerCase('id-ID');
                                    const match = variantOptions.find(
                                      (option) => option.toLocaleLowerCase('id-ID') === current,
                                    );
                                    if (match) return `saved:${match}`;
                                    return productDraft.variant.trim()
                                      ? `saved:${productDraft.variant.trim()}`
                                      : '';
                                  })()}
                                onChange={(event) => {
                                  const value = event.currentTarget.value;
                                  if (value === newVariantOption) {
                                    setProductDraft((current) => current
                                      ? { ...current, variantMode: 'new', variant: '' }
                                      : current);
                                    return;
                                  }
                                  setProductDraft((current) => current
                                    ? {
                                        ...current,
                                        variantMode: 'saved',
                                        variant: value.startsWith('saved:')
                                          ? value.slice('saved:'.length)
                                          : '',
                                      }
                                    : current);
                                }}
                                className="h-8 w-44 rounded-md border border-slate-200 bg-white px-2 text-xs"
                              >
                                <option value="">Ikuti sync vendor</option>
                                {productDraft.variant.trim() &&
                                  !variantOptions.some((option) =>
                                    option.toLocaleLowerCase('id-ID') ===
                                    productDraft.variant.trim().toLocaleLowerCase('id-ID')) && (
                                    <option value={`saved:${productDraft.variant.trim()}`}>
                                      {productDraft.variant.trim()} (tidak terpakai)
                                    </option>
                                  )}
                                {variantOptions.map((label) => (
                                  <option key={label} value={`saved:${label}`}>{label}</option>
                                ))}
                                <option value={newVariantOption}>+ Tipe baru</option>
                              </select>
                              {productDraft.variantMode === 'new' && (
                                <Input
                                  aria-label={`Tipe baru untuk ${product.name}`}
                                  placeholder="Tipe baru (mis. Combo Lite)"
                                  maxLength={60}
                                  value={productDraft.variant}
                                  onChange={(event) => setProductDraft((current) => current
                                    ? { ...current, variant: event.target.value }
                                    : current)}
                                  className="h-8 w-44 text-xs"
                                />
                              )}
                              <span className="block max-w-56 text-[11px] text-slate-500">
                                Pilih tipe yang sudah ada agar tidak terpecah jadi dua. Kosongkan agar tipe diambil ulang dari sync vendor.
                              </span>
                              <select
                                aria-label={`Kelompok etalase ${product.name}`}
                                value={productDraft.storefrontGroupMode === 'new'
                                  ? newStorefrontGroupOption
                                  : productDraft.storefrontGroup
                                    ? `saved:${productDraft.storefrontGroup}`
                                    : ''}
                                onChange={(event) => {
                                  const value = event.currentTarget.value;
                                  if (value === newStorefrontGroupOption) {
                                    setProductDraft((current) => current
                                      ? { ...current, storefrontGroupMode: 'new', storefrontGroup: '' }
                                      : current);
                                    return;
                                  }
                                  setProductDraft((current) => current
                                    ? {
                                        ...current,
                                        storefrontGroupMode: 'saved',
                                        storefrontGroup: value.startsWith('saved:')
                                          ? value.slice('saved:'.length)
                                          : '',
                                      }
                                    : current);
                                }}
                                className="h-8 w-56 rounded-md border border-slate-200 bg-white px-2 text-xs"
                              >
                                <option value="">Default (operator/alias)</option>
                                {storefrontGroupOptions.map((label) => (
                                  <option key={label} value={`saved:${label}`}>{label}</option>
                                ))}
                                <option value={newStorefrontGroupOption}>+ Buat kelompok baru</option>
                              </select>
                              {productDraft.storefrontGroupMode === 'new' ? (
                                <Input
                                  aria-label={`Nama kelompok baru untuk ${product.name}`}
                                  placeholder="Nama kelompok baru (mis. PLN Promo)"
                                  maxLength={60}
                                  value={productDraft.storefrontGroup}
                                  onChange={(event) => setProductDraft((current) => current
                                    ? { ...current, storefrontGroup: event.target.value }
                                    : current)}
                                  className="h-8 w-56 text-xs"
                                />
                              ) : (
                                <span className="block max-w-56 text-[11px] text-slate-500">
                                  Pilih grup tersimpan atau buat grup baru. Produk tanpa grup kustom tetap pada grup default.
                                </span>
                              )}
                              <label className="block space-y-1">
                                <span className="text-xs font-medium text-slate-700">Instruksi transaksi / deskripsi</span>
                                <textarea
                                  aria-label={`Instruksi transaksi ${product.name}`}
                                  maxLength={2000}
                                  rows={4}
                                  value={productDraft.description}
                                  onChange={(event) => setProductDraft((current) => current
                                    ? { ...current, description: event.target.value }
                                    : current)}
                                  className="w-full rounded-md border border-slate-200 bg-white px-2 py-2 text-xs"
                                />
                                <span className="block text-[11px] text-slate-500">Tampil pada detail produk. URL eksternal dapat dicantumkan sebagai teks.</span>
                              </label>
                              <Input
                                aria-label={`Badge promo ${product.name}`}
                                placeholder="Badge di kartu (mis. PROMO)"
                                maxLength={24}
                                value={productDraft.promoBadge}
                                onChange={(event) => setProductDraft((current) => current
                                  ? { ...current, promoBadge: event.target.value }
                                  : current)}
                                className="h-8 w-44 text-xs"
                              />
                              <span className="block text-[11px] text-slate-500">
                                Hanya tampilan; tidak mengubah harga. Kosongkan untuk menyembunyikan badge.
                              </span>
                            </div>
                          ) : (
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                                {vendorLabelOf(product)}
                              </span>
                              {product.variant && (
                                <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                  product.variantSource === 'manual'
                                    ? 'bg-sky-50 text-sky-700'
                                    : 'bg-slate-100 text-slate-600'
                                }`}>
                                  {product.variant}
                                  {product.variantSource === 'manual' ? ' · manual' : ''}
                                </span>
                              )}
                              {product.storefrontGroup && (
                                <span className="inline-flex rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                                  Grup: {product.storefrontGroup}
                                </span>
                              )}
                              {product.promoBadge && (
                                <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold uppercase text-amber-800">
                                  Badge: {product.promoBadge}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-500">{formatRupiah(product.basePrice)}</td>
                    <td className="px-4 py-3 text-right">
                      {editing ? (
                        <div className="ml-auto w-32 space-y-1">
                          <Input
                            aria-label={`Harga jual ${product.name}`}
                            type="number"
                            min={product.basePrice}
                            step={1}
                            value={productDraft.sellPriceUser}
                            onChange={(event) => {
                              const value = normalizeIntegerInput(event.currentTarget);
                              setProductDraft((current) => current
                                ? { ...current, sellPriceUser: value }
                                : current);
                            }}
                            className="h-9 text-right"
                          />
                          <Input
                              aria-label={`Markup jual ${product.name}`}
                              type="number"
                              min={0}
                              step={1}
                              value={productDraft.sellPriceUser - product.basePrice}
                              onChange={(event) => {
                                const value = normalizeIntegerInput(event.currentTarget);
                                setProductDraft((current) => current
                                  ? {
                                      ...current,
                                      sellPriceUser: product.basePrice + value,
                                    }
                                  : current);
                              }}
                              className="h-8 text-right text-xs"
                          />
                          <span className="block text-right text-[11px] text-slate-500">Markup jual</span>
                        </div>
                      ) : (
                        <>
                          <span className="block font-semibold text-slate-900">{formatRupiah(product.sellPriceUser)}</span>
                          <span className="text-xs text-emerald-600">
                            Markup {formatRupiah(product.sellPriceUser - product.basePrice)}
                          </span>
                        </>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-500">
                      {editing ? (
                        <Input
                          aria-label={`Harga coret ${product.name}`}
                          type="number"
                          min={productDraft.sellPriceUser + 1}
                          step={1}
                          value={productDraft.compareAtPrice ?? ''}
                          onChange={(event) => {
                            const value = normalizeIntegerInput(event.currentTarget);
                            setProductDraft((current) => current
                              ? { ...current, compareAtPrice: event.target.value ? value : null }
                              : current);
                          }}
                          className="ml-auto h-9 w-32 text-right"
                        />
                      ) : (
                        product.compareAtPrice ? formatRupiah(product.compareAtPrice) : '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900">
                      {editing ? (
                        <div className="ml-auto w-32 space-y-1">
                          <Input
                            aria-label={`Harga member ${product.name}`}
                            type="number"
                            min={product.basePrice}
                            step={1}
                            value={productDraft.sellPriceAgent}
                            onChange={(event) => {
                              const value = normalizeIntegerInput(event.currentTarget);
                              setProductDraft((current) => current
                                ? { ...current, sellPriceAgent: value }
                                : current);
                            }}
                            className="h-9 text-right"
                          />
                          <Input
                              aria-label={`Markup member ${product.name}`}
                              type="number"
                              min={0}
                              step={1}
                              value={productDraft.sellPriceAgent - product.basePrice}
                              onChange={(event) => {
                                const value = normalizeIntegerInput(event.currentTarget);
                                setProductDraft((current) => current
                                  ? {
                                      ...current,
                                      sellPriceAgent: product.basePrice + value,
                                    }
                                  : current);
                              }}
                              className="h-8 text-right text-xs"
                          />
                          <span className="block text-right text-[11px] font-normal text-slate-500">Markup member</span>
                        </div>
                      ) : (
                        <>
                          <span className="block">{formatRupiah(product.sellPriceAgent)}</span>
                          <span className="text-xs font-normal text-emerald-600">
                            Markup {formatRupiah(product.sellPriceAgent - product.basePrice)}
                          </span>
                        </>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {editing ? (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={productDraft.status === 'active'}
                          aria-label={`${productDraft.status === 'active' ? 'Sembunyikan' : 'Tampilkan'} ${product.name} di etalase`}
                          disabled={pending}
                          onClick={() => setProductDraft((current) => current
                            ? { ...current, status: current.status === 'active' ? 'inactive' : 'active' }
                            : current)}
                          className={`inline-flex h-6 w-11 items-center rounded-full p-0.5 ${
                            productDraft.status === 'active' ? 'bg-amber-500' : 'bg-slate-300'
                          }`}
                        >
                          <span className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
                            productDraft.status === 'active' ? 'translate-x-5' : ''
                          }`} />
                        </button>
                      ) : (
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                            active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                          }`}
                          title={!active && product.disabledReason ? product.disabledReason : undefined}
                        >
                          {active ? 'Aktif' : product.disabledBy === 'system' ? 'Nonaktif otomatis' : 'Nonaktif'}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {editing ? (
                        <div className="flex flex-col items-end gap-1.5">
                          <select aria-label={`Kategori custom ${product.name}`} value={selectedAssignmentCategory} onChange={(event) => setSelectedAssignmentCategory(event.target.value)} className="h-8 max-w-44 rounded-md border border-slate-200 bg-white px-2 text-xs">
                            <option value="">Kategori bawaan: {categoryLabels[product.category] ?? product.category}</option>
                            {customCategories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                          </select>
                          <div className="flex justify-end gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditingProductId(null);
                              setProductDraft(null);
                            }}
                            disabled={pending}
                          >
                            <X aria-hidden="true" className="mr-1 h-3.5 w-3.5" />
                            Batal
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => void saveProductEdit(product)}
                            disabled={pending || invalidCompareAtPrice || invalidPrice}
                          >
                            <Save aria-hidden="true" className="mr-1 h-3.5 w-3.5" />
                            {pending ? 'Menyimpan…' : 'Simpan'}
                          </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex justify-end gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => beginProductEdit(product)}
                          >
                            <Pencil aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
                            Edit
                          </Button>
                          {product.status === 'active' && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={pending}
                              onClick={() => {
                                void (async () => {
                                  const approved = await confirm({
                                    title: `Nonaktifkan "${product.name}"?`,
                                    description: 'Produk disembunyikan dari katalog, riwayat transaksi tetap tersimpan.',
                                    confirmLabel: 'Nonaktifkan produk',
                                  });
                                  if (approved) void onToggleStatus(product, 'inactive');
                                })();
                              }}
                            >
                              <Trash2 aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
                              Hapus
                            </Button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredProducts.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">Produk tidak ditemukan.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {productPageCount > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
            <span className="text-xs text-slate-500">
              Produk {currentProductPage * productsPerPage + 1}–
              {Math.min(filteredProducts.length, (currentProductPage + 1) * productsPerPage)} dari{' '}
              {filteredProducts.length.toLocaleString('id-ID')}
            </span>
            <Pagination className="mx-0 w-auto justify-end" aria-label="Halaman produk">
              <PaginationContent>
                <PaginationItem>
                  <PaginationPrevious
                    disabled={currentProductPage === 0}
                    onClick={() => setProductPage(currentProductPage - 1)}
                  />
                </PaginationItem>
                {getPaginationTokens(currentProductPage + 1, productPageCount).map((token) => (
                  <PaginationItem key={token}>
                    {typeof token === 'number' ? (
                      <PaginationLink
                        isActive={token === currentProductPage + 1}
                        aria-label={`Halaman ${token}`}
                        onClick={() => setProductPage(token - 1)}
                      >
                        {token}
                      </PaginationLink>
                    ) : (
                      <PaginationEllipsis />
                    )}
                  </PaginationItem>
                ))}
                <PaginationItem>
                  <PaginationNext
                    disabled={currentProductPage >= productPageCount - 1}
                    onClick={() => setProductPage(currentProductPage + 1)}
                  />
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          </div>
        )}
      </section>
      <ProviderAssetPicker
        open={assetPickerKind !== null}
        onOpenChange={(open) => {
          if (!open && isUploading === null) setAssetPickerKind(null);
        }}
        onSelect={(assetUrl) => {
          if (assetPickerKind) void selectExistingAsset(assetPickerKind, assetUrl);
        }}
        disabled={isUploading !== null}
      />
      {providerConfirmDialog}
    </div>
  );
}

export default function ProductManagementPanel({
  products,
  view,
  onAdd,
  onToggleStatus,
}: {
  products: Product[];
  view: ProductAdminView;
  onAdd: () => void;
  onToggleStatus: (
    product: Product,
    status: Product['status'],
  ) => Promise<boolean>;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ProductCategory | 'all'>('all');
  const [customCategories, setCustomCategories] = useState<{ id: string; slug: string; name: string }[]>([]);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [vendor, setVendor] = useState<'all' | Product['vendor']>('all');
  const [sortBy, setSortBy] = useState<'name' | 'price'>('name');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [groupPage, setGroupPage] = useState(0);
  const [pricingPage, setPricingPage] = useState(0);
  const [pendingProductIds, setPendingProductIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  const { bulkUpdateProductStatus, addToast, refreshProducts } = usePPOB();
  const { confirm, dialog: categoryConfirmDialog } = useConfirmDialog();
  const [groupIconTarget, setGroupIconTarget] = useState<ProviderGroup | null>(null);
  const [isUploadingGroupIcon, setIsUploadingGroupIcon] = useState(false);
  const [isGroupAssetPickerOpen, setIsGroupAssetPickerOpen] = useState(false);
  const groupIconFileInput = useRef<HTMLInputElement>(null);
  // Everything below counts only the selected vendor.
  const vendorProducts = useMemo(
    () => products.filter((product) => {
      if (vendor !== 'all' && product.vendor !== vendor) return false;
      if (view === 'active' && product.status !== 'active') return false;
      if (view === 'inactive' && product.status !== 'inactive') return false;
      return true;
    }),
    [products, vendor, view],
  );

  const counts = useMemo(() => {
    let active = 0;
    for (const product of vendorProducts) {
      if (product.status === 'active') active += 1;
    }
    return {
      all: vendorProducts.length,
      active,
      inactive: vendorProducts.length - active,
    };
  }, [vendorProducts]);

  const categoryCounts = useMemo(() => {
    const tally = new Map<ProductCategory, number>();
    for (const product of vendorProducts) {
      tally.set(product.category, (tally.get(product.category) ?? 0) + 1);
    }
    return tally;
  }, [vendorProducts]);

  const availableCategories = useMemo(
    () => [...new Set([...categoryOrder.filter((item) => categoryCounts.has(item)), ...vendorProducts.map((product) => product.category)])],
    [categoryCounts, vendorProducts],
  );

  const visibleProducts = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('id-ID');
    const filtered = vendorProducts.filter((product) => {
      if (category !== 'all' && product.category !== category) return false;
      if (!normalizedQuery) return true;
      return [
        product.name,
        product.vendorCode,
        product.operator,
        product.variant ?? '',
        product.category,
      ].some((value) => value.toLocaleLowerCase('id-ID').includes(normalizedQuery));
    });
    const direction = sortDirection === 'desc' ? -1 : 1;
    return [...filtered].sort((a, b) => {
      if (sortBy === 'price') {
        const diff = a.sellPriceUser - b.sellPriceUser;
        if (diff !== 0) return diff * direction;
        return a.name.localeCompare(b.name, 'id');
      }
      return a.name.localeCompare(b.name, 'id') * direction;
    });
  }, [category, query, sortBy, sortDirection, vendorProducts]);

  // One pass over the visible products; the provider's full member list is
  // grouped from the same map instead of re-filtering 10k rows per group.
  // providerAlias lets two vendors selling the same brand share one row.
  const { providerGroups, groupTotal } = useMemo(() => {
    const membersByKey = new Map<string, Product[]>();
    for (const product of vendorProducts) {
      const key = providerGroupKey(
        product.category,
        product.operator,
        product.providerAlias,
        product.storefrontGroup,
      );
      const members = membersByKey.get(key);
      if (members) members.push(product);
      else membersByKey.set(key, [product]);
    }

    const groups = new Map<string, ProviderGroup>();
    for (const product of visibleProducts) {
      const key = providerGroupKey(
        product.category,
        product.operator,
        product.providerAlias,
        product.storefrontGroup,
      );
      const existing = groups.get(key);
      if (existing) {
        existing.products.push(product);
        if (!existing.vendors.includes(product.vendor)) existing.vendors.push(product.vendor);
        continue;
      }
      const allProducts = membersByKey.get(key) ?? [product];
      groups.set(key, {
        key,
        category: product.category,
        operator: resolveProviderName(
          product.operator,
          product.providerAlias,
          product.storefrontGroup,
        ),
        vendors: [product.vendor],
        products: [product],
        allProducts,
        activeCount: allProducts.filter((item) => item.status === 'active').length,
      });
    }

    const priceOf = (group: ProviderGroup) => {
      let cheapest = Number.POSITIVE_INFINITY;
      for (const product of group.allProducts) {
        if (product.sellPriceUser < cheapest) cheapest = product.sellPriceUser;
      }
      return Number.isFinite(cheapest) ? cheapest : 0;
    };
    const sorted = [...groups.values()].sort((a, b) => {
      const byCategory = (categoryOrder.indexOf(a.category) < 0 ? Number.MAX_SAFE_INTEGER : categoryOrder.indexOf(a.category)) - (categoryOrder.indexOf(b.category) < 0 ? Number.MAX_SAFE_INTEGER : categoryOrder.indexOf(b.category));
      if (byCategory !== 0) return byCategory;
      const direction = sortDirection === 'desc' ? -1 : 1;
      if (sortBy === 'price') {
        const diff = priceOf(a) - priceOf(b);
        if (diff !== 0) return diff * direction;
        return a.operator.localeCompare(b.operator, 'id');
      }
      return a.operator.localeCompare(b.operator, 'id') * direction;
    });
    return { providerGroups: sorted, groupTotal: sorted.length };
  }, [sortBy, sortDirection, vendorProducts, visibleProducts]);

  const groupsPerPage = 25;
  const groupPageCount = Math.max(1, Math.ceil(groupTotal / groupsPerPage));
  const currentGroupPage = Math.min(groupPage, groupPageCount - 1);
  const pagedGroups = providerGroups.slice(
    currentGroupPage * groupsPerPage,
    currentGroupPage * groupsPerPage + groupsPerPage,
  );
  // The price table is a flat list, so it pages on its own.
  const pricingPerPage = 100;
  const pricingPageCount = Math.max(1, Math.ceil(visibleProducts.length / pricingPerPage));
  const currentPricingPage = Math.min(pricingPage, pricingPageCount - 1);
  const pagedVisibleProducts = visibleProducts.slice(
    currentPricingPage * pricingPerPage,
    currentPricingPage * pricingPerPage + pricingPerPage,
  );

  const viewDetails: Record<ProductAdminView, { title: string; description: string }> = {
    all: {
      title: 'Semua produk',
      description: 'Kelola katalog, harga, dan status produk.',
    },
    pricing: {
      title: 'Daftar harga & markup',
      description: 'Pengecekan harga modal, harga jual, dan markup produk. Perubahan dilakukan dari menu Kelola Produk.',
    },
    active: {
      title: 'Produk aktif',
      description: 'Produk aktif tersedia di katalog dan dapat dibeli pelanggan.',
    },
    inactive: {
      title: 'Produk nonaktif',
      description: 'Produk nonaktif disimpan, tetapi tidak ditampilkan di katalog publik.',
    },
  };

  const toggleProviderStatus = async (group: ProviderGroup) => {
    const shouldActivate = group.allProducts.some((product) => product.status !== 'active');
    const nextStatus = shouldActivate ? 'active' : 'inactive';
    const pendingIds = group.allProducts
      .filter((product) => product.status !== nextStatus)
      .map((product) => product.id);
    if (pendingIds.length === 0) return;
    setPendingProductIds((current) => new Set([...current, ...pendingIds]));
    try {
      await bulkUpdateProductStatus(pendingIds, nextStatus);
    } finally {
      setPendingProductIds((current) => {
        const next = new Set(current);
        pendingIds.forEach((id) => next.delete(id));
        return next;
      });
    }
  };

  const uploadGroupIcon = async (file?: File) => {
    if (!file || !groupIconTarget) return;
    const operators = [...new Set(
      groupIconTarget.allProducts.map((product) => product.operator.trim()).filter(Boolean),
    )];
    if (operators.length === 0) {
      addToast('Ikon gagal diunggah', 'Grup provider tidak memiliki sumber operator.', 'error');
      return;
    }

    setIsUploadingGroupIcon(true);
    try {
      const compression = await compressImageForUpload(
        file,
        imageCompressionProfiles.providerIcon,
      );
      if (compression.file.size > imageCompressionProfiles.providerIcon.maxBytes) {
        throw new Error(
          `Gambar masih terlalu besar setelah optimasi. Maksimum ${formatImageSize(imageCompressionProfiles.providerIcon.maxBytes)}.`,
        );
      }
      const form = new FormData();
      form.set('category', groupIconTarget.category);
      form.set('operators', JSON.stringify(operators));
      form.set('kind', 'icon');
      form.set('file', compression.file);
      const response = await fetch('/api/admin/product-providers/assets', {
        method: 'POST',
        body: form,
      });
      const body = await response.json();
      if (!response.ok || typeof body.assetUrl !== 'string') {
        throw new Error(body.error ?? 'Ikon provider gagal diunggah.');
      }
      setGroupIconTarget(null);
      try {
        await refreshProducts();
      } catch (error) {
        addToast(
          'Ikon tersimpan, katalog belum diperbarui',
          error instanceof Error ? error.message : 'Muat ulang dashboard untuk melihat ikon terbaru.',
          'warning',
        );
      }
      addToast(
        'Ikon provider diperbarui',
        `Ikon diterapkan ke ${operators.length} sumber produk di etalase.${compression.status === 'compressed'
          ? ` Ukuran ${formatImageSize(compression.originalBytes)} menjadi ${formatImageSize(compression.uploadedBytes)}.`
          : compression.status === 'fallback'
            ? ' File asli dipertahankan karena browser tidak dapat mengoptimalkannya.'
            : ''}`,
        'success',
      );
    } catch (error) {
      addToast(
        'Ikon gagal diunggah',
        error instanceof Error ? error.message : 'Silakan coba lagi.',
        'error',
      );
    } finally {
      setIsUploadingGroupIcon(false);
    }
  };

  const selectExistingGroupIcon = async (assetUrl: string) => {
    if (!groupIconTarget) return;
    const operators = [...new Set(
      groupIconTarget.allProducts.map((product) => product.operator.trim()).filter(Boolean),
    )];
    if (operators.length === 0) {
      addToast('Ikon gagal diterapkan', 'Grup provider tidak memiliki sumber operator.', 'error');
      return;
    }

    setIsUploadingGroupIcon(true);
    try {
      const response = await fetch('/api/admin/product-providers/assets', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: groupIconTarget.category,
          operators,
          kind: 'icon',
          assetUrl,
        }),
      });
      const body = await response.json();
      if (!response.ok || typeof body.assetUrl !== 'string') {
        throw new Error(body.error ?? 'Gambar tersimpan gagal diterapkan.');
      }
      setGroupIconTarget(null);
      try {
        await refreshProducts();
      } catch (error) {
        addToast(
          'Ikon tersimpan, katalog belum diperbarui',
          error instanceof Error ? error.message : 'Muat ulang dashboard untuk melihat ikon terbaru.',
          'warning',
        );
      }
      addToast(
        'Ikon provider diperbarui',
        `Ikon diterapkan ke ${operators.length} sumber produk di etalase.`,
        'success',
      );
    } catch (error) {
      addToast(
        'Ikon gagal diterapkan',
        error instanceof Error ? error.message : 'Silakan coba lagi.',
        'error',
      );
    } finally {
      setIsUploadingGroupIcon(false);
    }
  };

  const details = viewDetails[view];
  const selectedGroup = providerGroups.find((group) => group.key === selectedGroupKey);
  const selectedGroupSourceKey = selectedGroup
    ? `${selectedGroup.key}:${[...new Set(
      selectedGroup.allProducts.map((product) => product.operator.toLocaleLowerCase('id-ID')),
    )].sort().join('|')}`
    : null;

  if (selectedGroup && view !== 'pricing') {
    return (
      <ProviderDetailPanel
        key={selectedGroupSourceKey}
        group={selectedGroup}
        allProducts={products}
        onBack={() => setSelectedGroupKey(null)}
        onToggleStatus={onToggleStatus}
      />
    );
  }

  return (
    <div className="space-y-5">
      {categoryConfirmDialog}
      <div className="grid gap-3 sm:grid-cols-3">
        {([
          ['Total produk', counts.all, 'text-slate-950'],
          ['Aktif', counts.active, 'text-emerald-700'],
          ['Nonaktif', counts.inactive, 'text-slate-500'],
        ] as const).map(([label, count, color]) => (
          <Card key={label}>
            <CardContent className="flex items-center justify-between p-4">
              <span className="text-sm text-slate-500">{label}</span>
              <span className={`text-xl font-semibold ${color}`}>
                {count.toLocaleString('id-ID')}
              </span>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">{details.title}</CardTitle>
              <CardDescription className="mt-1">{details.description}</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="vendor-filter" className="sr-only">Vendor</label>
              <select
                id="vendor-filter"
                aria-label="Filter vendor"
                className="h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
                value={vendor}
                onChange={(event) => {
                  setVendor(event.target.value as 'all' | Product['vendor']);
                  // A category that exists only under the previous vendor would
                  // otherwise leave the list empty with no way back.
                  setCategory('all');
                  setGroupPage(0);
                }}
              >
                <option value="all">Semua vendor</option>
                <option value="Digiflazz">Digiflazz</option>
                <option value="Manual">Manual</option>
              </select>
              {view !== 'pricing' && (
                <div className="flex items-center gap-2">
                  <Input aria-label="Nama kategori custom" placeholder="Nama kategori baru" value={newCategoryName} onChange={(event) => setNewCategoryName(event.target.value)} className="h-9 w-44" />
                  <Button size="sm" onClick={() => {
                    void fetch('/api/admin/custom-categories', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: newCategoryName }) }).then(async (response) => {
                      const result = await response.json() as { category?: { id: string; slug: string; name: string }; error?: string };
                      if (!response.ok || !result.category) throw new Error(result.error ?? 'Kategori gagal dibuat.');
                      setCustomCategories((current) => [...current, result.category!]); setNewCategoryName(''); addToast('Kategori dibuat', result.category.name, 'success');
                    }).catch((error: unknown) => addToast('Gagal membuat kategori', error instanceof Error ? error.message : 'Coba lagi.', 'error'));
                  }}>Tambah kategori</Button>
                  {customCategories.map((item) => (
                    <Button key={item.id} size="sm" variant="outline" aria-label={`Hapus kategori ${item.name}`} onClick={async () => {
                      const accepted = await confirm({
                        title: `Hapus kategori ${item.name}?`,
                        description: 'Produk kembali ke kategori vendor. Riwayat transaksi tetap tersimpan.',
                        confirmLabel: 'Hapus kategori',
                      });
                      if (!accepted) return;
                      try {
                        const response = await fetch(`/api/admin/custom-categories?id=${encodeURIComponent(item.id)}`, { method: 'DELETE' });
                        const result = await response.json() as { error?: string };
                        if (!response.ok) throw new Error(result.error ?? 'Kategori gagal dihapus.');
                        setCustomCategories((current) => current.filter((category) => category.id !== item.id));
                        await refreshProducts();
                        addToast('Kategori dihapus', `${item.name}; produk kembali ke kategori vendor.`, 'success');
                      } catch (error) { addToast('Kategori gagal dihapus', error instanceof Error ? error.message : 'Coba lagi.', 'error'); }
                    }}>Hapus {item.name}</Button>
                  ))}
                  <Button size="sm" onClick={onAdd}>Tambah produk</Button>
                </div>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="-mx-6 overflow-x-auto px-6 pb-1">
            <div className="flex min-w-max gap-2" role="group" aria-label="Kategori produk">
              {(['all', ...availableCategories] as const).map((item) => {
                const selected = category === item;
                const Icon = item === 'all' ? CircleDollarSign : (categoryIcons[item] ?? CircleDollarSign);
                const count = item === 'all'
                  ? vendorProducts.length
                  : categoryCounts.get(item) ?? 0;
                return (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setCategory(item)}
                    className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                      selected
                        ? 'border-amber-400/40 bg-amber-500/10 text-amber-300'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <Icon aria-hidden="true" className="h-4 w-4" />
                    <span>{item === 'all' ? 'Semua' : (categoryLabels[item] ?? item)}</span>
                    <span className={`text-xs ${selected ? 'text-amber-200/80' : 'text-slate-400'}`}>
                      {count.toLocaleString('id-ID')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-[minmax(12rem,1fr)_auto]">
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <Input
                aria-label="Cari produk"
                className="pl-9"
                placeholder="Cari nama, kode vendor, operator, tipe…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <div className="flex gap-2">
              <select
                aria-label="Urutkan produk"
                className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                value={sortBy}
                onChange={(event) => {
                  setSortBy(event.target.value as 'name' | 'price');
                  setGroupPage(0);
                  setPricingPage(0);
                }}
              >
                <option value="name">Urutkan: Nama</option>
                <option value="price">Urutkan: Harga</option>
              </select>
              <Button
                type="button"
                variant="outline"
                aria-label={sortDirection === 'asc' ? 'Urutan menaik' : 'Urutan menurun'}
                title={sortDirection === 'asc' ? 'Naik' : 'Turun'}
                onClick={() => {
                  setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
                  setGroupPage(0);
                  setPricingPage(0);
                }}
              >
                {sortDirection === 'asc' ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
              </Button>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              Menampilkan {visibleProducts.length.toLocaleString('id-ID')} dari{' '}
              {vendorProducts.length.toLocaleString('id-ID')} produk
              {vendor !== 'all' && ` (${vendor})`}
            </span>
            <span className="hidden items-center gap-1 sm:inline-flex">
              <CircleDollarSign className="h-3.5 w-3.5" />
              {view === 'pricing' ? 'Mode lihat saja' : 'Markup per produk'}
            </span>
          </div>

          {view === 'pricing' ? (
            visibleProducts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center">
                <p className="text-sm font-medium text-slate-700">Tidak ada produk yang cocok</p>
                <p className="mt-1 text-xs text-slate-500">
                  Ubah kata pencarian atau filter kategori/vendor.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[1180px] text-left text-sm">
                  <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Produk</th>
                      <th className="px-4 py-3">Provider</th>
                      <th className="px-4 py-3 text-right">Modal</th>
                      <th className="px-4 py-3 text-right">Harga Jual</th>
                      <th className="px-4 py-3 text-right">Markup Jual</th>
                      <th className="px-4 py-3 text-right">Harga Member</th>
                      <th className="px-4 py-3 text-right">Markup Member</th>
                      <th className="px-4 py-3 text-right">Harga Coret</th>
                      <th className="px-4 py-3 text-center">Etalase</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedVisibleProducts.map((product) => (
                      <tr key={product.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <span className="block font-medium text-slate-900">{product.name}</span>
                          <span className="font-mono text-xs text-slate-500">{product.vendorCode}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="block text-slate-700">{product.operator}</span>
                          <span className="text-xs text-slate-500">{categoryLabels[product.category] ?? product.category}</span>
                        </td>
                        <td className="px-4 py-3 text-right text-slate-600">
                          {formatRupiah(product.basePrice)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-900">
                          {formatRupiah(product.sellPriceUser)}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-emerald-700">
                          {formatRupiah(product.sellPriceUser - product.basePrice)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-900">
                          {formatRupiah(product.sellPriceAgent)}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-emerald-700">
                          {formatRupiah(product.sellPriceAgent - product.basePrice)}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-600">
                          {product.compareAtPrice
                            ? formatRupiah(product.compareAtPrice)
                            : '—'}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                            product.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}>
                            {product.status === 'active' ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {pricingPageCount > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
                    <span className="text-xs text-slate-500">
                      Produk {currentPricingPage * pricingPerPage + 1}–
                      {Math.min(visibleProducts.length, (currentPricingPage + 1) * pricingPerPage)} dari{' '}
                      {visibleProducts.length.toLocaleString('id-ID')}
                    </span>
                    <Pagination className="mx-0 w-auto justify-end" aria-label="Halaman harga produk">
                      <PaginationContent>
                        <PaginationItem>
                          <PaginationPrevious
                            disabled={currentPricingPage === 0}
                            onClick={() => setPricingPage(currentPricingPage - 1)}
                          />
                        </PaginationItem>
                        {getPaginationTokens(currentPricingPage + 1, pricingPageCount).map((token) => (
                          <PaginationItem key={token}>
                            {typeof token === 'number' ? (
                              <PaginationLink
                                isActive={token === currentPricingPage + 1}
                                aria-label={`Halaman ${token}`}
                                onClick={() => setPricingPage(token - 1)}
                              >
                                {token}
                              </PaginationLink>
                            ) : (
                              <PaginationEllipsis />
                            )}
                          </PaginationItem>
                        ))}
                        <PaginationItem>
                          <PaginationNext
                            disabled={currentPricingPage >= pricingPageCount - 1}
                            onClick={() => setPricingPage(currentPricingPage + 1)}
                          />
                        </PaginationItem>
                      </PaginationContent>
                    </Pagination>
                  </div>
                )}
              </div>
            )
          ) : providerGroups.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center">
              <p className="text-sm font-medium text-slate-700">
                Tidak ada produk yang cocok
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Ubah kata pencarian atau filter kategori/vendor.
              </p>
            </div>
          ) : (
            <>
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <div className="grid grid-cols-[minmax(0,1fr)_5rem_4rem] items-center gap-3 bg-slate-50 px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:grid-cols-[3rem_minmax(0,1fr)_7rem_5rem]">
                  <span>#</span>
                  <span>Produk / Provider</span>
                  <span className="text-center">Tampil</span>
                  <span className="text-center">Aksi</span>
                </div>
                {pagedGroups.map((group, index) => {
                  const activeCount = group.activeCount;
                  const allActive = activeCount === group.allProducts.length;
                  const someActive = activeCount > 0;
                  const pending = group.allProducts.some((product) => pendingProductIds.has(product.id));
                  const groupIconUrl = group.allProducts.find(
                    (product) => product.providerIconUrl,
                  )?.providerIconUrl;
                  return (
                    <section key={group.key} className="border-t border-slate-200 first:border-t-0">
                      <div className="grid min-h-14 grid-cols-[minmax(0,1fr)_5rem_4rem] items-center gap-3 px-4 py-2 sm:grid-cols-[3rem_minmax(0,1fr)_7rem_5rem]">
                        <span className="text-xs text-slate-500">
                          {currentGroupPage * groupsPerPage + index + 1}
                        </span>
                        <div className="flex min-w-0 items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setGroupIconTarget(group)}
                            disabled={isUploadingGroupIcon}
                            aria-label={`Ganti ikon ${(categoryLabels[group.category] ?? group.category)} ${group.operator}`}
                            title="Ganti ikon sumber operator; perubahan berlaku pada semua kelompok etalase"
                            className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-md bg-sky-50 text-[11px] font-bold uppercase text-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 disabled:opacity-60"
                          >
                            {groupIconUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={groupIconUrl}
                                alt=""
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              group.operator.slice(0, 2)
                            )}
                          </button>
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-semibold text-slate-900">
                              {(categoryLabels[group.category] ?? group.category)} {group.operator}
                            </h3>
                            <p className="text-xs text-slate-500">
                              {group.allProducts.length} produk
                              {activeCount > 0 && activeCount < group.allProducts.length
                                ? ` · ${activeCount} aktif`
                                : ''}
                              {group.vendors.map((vendor) => {
                                const vendorProducts = group.allProducts.filter((product) => product.vendor === vendor);
                                const vendorActiveCount = vendorProducts.filter((product) => product.status === 'active').length;
                                return ` · ${vendor} ${vendorActiveCount}/${vendorProducts.length} tampil`;
                              }).join('')}
                            </p>
                          </div>
                        </div>
                        <div className="flex justify-center">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={allActive}
                            aria-label={`${allActive ? 'Sembunyikan' : 'Tampilkan'} semua produk ${(categoryLabels[group.category] ?? group.category)} ${group.operator}`}
                            disabled={pending}
                            onClick={() => void toggleProviderStatus(group)}
                            className={`inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-60 ${
                              someActive ? 'bg-emerald-600' : 'bg-slate-300'
                            }`}
                          >
                            <span className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
                              someActive ? 'translate-x-5' : 'translate-x-0'
                            }`} />
                          </button>
                        </div>
                        <div className="flex justify-center">
                          <button
                            type="button"
                            aria-label={`Edit ${(categoryLabels[group.category] ?? group.category)} ${group.operator}`}
                            onClick={() => setSelectedGroupKey(group.key)}
                            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                          >
                            <Pencil aria-hidden="true" className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </section>
                  );
                })}
              </div>
              {groupPageCount > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
                  <span className="text-xs text-slate-500">
                    Provider {currentGroupPage * groupsPerPage + 1}–
                    {Math.min(groupTotal, (currentGroupPage + 1) * groupsPerPage)} dari{' '}
                    {groupTotal.toLocaleString('id-ID')}
                  </span>
                  <Pagination className="mx-0 w-auto justify-end" aria-label="Halaman provider">
                    <PaginationContent>
                      <PaginationItem>
                        <PaginationPrevious
                          disabled={currentGroupPage === 0}
                          onClick={() => setGroupPage(currentGroupPage - 1)}
                        />
                      </PaginationItem>
                      {getPaginationTokens(currentGroupPage + 1, groupPageCount).map((token) => (
                        <PaginationItem key={token}>
                          {typeof token === 'number' ? (
                            <PaginationLink
                              isActive={token === currentGroupPage + 1}
                              aria-label={`Halaman ${token}`}
                              onClick={() => setGroupPage(token - 1)}
                            >
                              {token}
                            </PaginationLink>
                          ) : (
                            <PaginationEllipsis />
                          )}
                        </PaginationItem>
                      ))}
                      <PaginationItem>
                        <PaginationNext
                          disabled={currentGroupPage >= groupPageCount - 1}
                          onClick={() => setGroupPage(currentGroupPage + 1)}
                        />
                      </PaginationItem>
                    </PaginationContent>
                  </Pagination>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
      <Dialog
        open={groupIconTarget !== null}
        onOpenChange={(open) => {
          if (!open && !isUploadingGroupIcon) setGroupIconTarget(null);
        }}
      >
        <DialogContent onClose={() => {
          if (!isUploadingGroupIcon) setGroupIconTarget(null);
        }} role="dialog" aria-modal="true" aria-labelledby="provider-group-icon-title">
          <DialogHeader>
            <DialogTitle id="provider-group-icon-title">Ganti ikon provider?</DialogTitle>
            <DialogDescription id="provider-group-icon-description">
              Ikon disimpan per sumber operator dan berlaku untuk seluruh produk dari sumber itu,
              termasuk produk yang ditempatkan di kelompok etalase lain. Grup terpilih:{' '}
              {groupIconTarget
                ? `${categoryLabels[groupIconTarget.category]} ${groupIconTarget.operator}`
                : ''}{' '}
              Pilih gambar PNG, JPEG, atau WebP dengan ukuran maksimal 1 MB.
            </DialogDescription>
          </DialogHeader>
          <input
            ref={groupIconFileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            aria-label="Pilih file ikon provider"
            onChange={(event) => {
              void uploadGroupIcon(event.target.files?.[0]);
              event.currentTarget.value = '';
            }}
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isUploadingGroupIcon}
              onClick={() => setGroupIconTarget(null)}
            >
              Batal
            </Button>
            <Button
              type="button"
              disabled={isUploadingGroupIcon}
              onClick={() => groupIconFileInput.current?.click()}
            >
              {isUploadingGroupIcon ? 'Mengoptimalkan & mengunggah…' : 'Ya, pilih ikon'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isUploadingGroupIcon}
              onClick={() => setIsGroupAssetPickerOpen(true)}
            >
              Pilih gambar tersimpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ProviderAssetPicker
        open={isGroupAssetPickerOpen}
        onOpenChange={setIsGroupAssetPickerOpen}
        onSelect={(assetUrl) => void selectExistingGroupIcon(assetUrl)}
        disabled={isUploadingGroupIcon}
      />
    </div>
  );
}





