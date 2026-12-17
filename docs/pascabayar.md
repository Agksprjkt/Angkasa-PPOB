# Pascabayar (tagihan)

Alur: pilih produk → masukkan nomor pelanggan → **Cek Tagihan** → detail tagihan
muncul → **Bayar** (PIN) → invoice.

## API Digiflazz

Inquiry menggunakan `POST /v1/transaction` dengan `commands: "inq-pasca"`;
pembayaran memakai `commands: "pay-pasca"`. Keduanya memakai `ref_id` sebagai
kunci korelasi: pembayaran wajib mengirim `ref_id` yang sama dengan saat
inquiry. Itulah sebabnya `bill_inquiries.providerRef` disimpan.

## Bentuk respons dan pemetaan

`src/lib/postpaid-protocol.ts` membaca respons pascabayar Digiflazz.

### Digiflazz
```json
{"data":{"customer_name":"…","admin":2500,"price":10000,"selling_price":11000,
 "desc":{"tarif":"R1","daya":1300,
  "detail":[{"periode":"201901","nilai_tagihan":"8000","denda":"500"}]}}}
```
- `billAmount` = Σ (`nilai_tagihan` + `denda`) — **bukan** `price`
- `adminFee` = `admin`
- `totalAmount` = `selling_price`
- `detail[]` bisa lebih dari satu (multi-periode)
- `price` hanya dipakai sebagai fallback bila `detail[]` tidak ada

## Tabel `bill_inquiries`

Satu tabel menyimpan quote pascabayar Digiflazz; kolom `vendor` mengidentifikasi
sumber quote.

| kolom | catatan |
|---|---|
| `providerRef` | `ref_id`, unik, dipakai ulang saat bayar |
| `billAmount`, `adminFee`, `totalAmount` | hasil parser |
| `lines`, `periods`, `dueDate` | untuk tampilan |
| `status` | `open` → `used` (atau `expired`/`failed`) |
| `expiresAt` | 15 menit |

`transactions.billInquiryId` menunjuk quote yang dipakai, dengan unique index
parsial `WHERE billInquiryId IS NOT NULL`, sehingga satu tagihan tidak bisa
dibayar dua kali. Quote ditandai `used` di dalam transaksi database yang sama
dengan pemotongan saldo.

## Aturan order pascabayar

- wajib `billInquiryId`; quote harus milik user, `open`, belum kedaluwarsa,
  produk dan nomor cocok;
- harga diambil dari `totalAmount` quote, bukan dari harga price-list;
- voucher dan flash sale ditolak (`PROMOTION_NOT_ALLOWED_FOR_BILL`);
- pembayaran memakai `providerRef` yang sama dengan inquiry.

## Saklar pengaman

| Env | Default | Arti |
|---|---|---|
| `DIGIFLAZZ_POSTPAID_ENABLED` | `false` | izinkan cek tagihan Digiflazz |

Atur melalui switch pascabayar Digiflazz di **Admin → Integrasi**. Jika
environment variable di atas diisi, nilainya mengesampingkan dashboard. Selama
false, `POST /api/bills/inquiry` menjawab 503
`BILL_PROVIDER_UNAVAILABLE`. Ini terpisah dari `ENABLE_REAL_TRANSACTIONS` supaya
mengaktifkan prabayar tidak otomatis mengizinkan pembayaran tagihan nyata.

## Sync produk pascabayar

Produk pascabayar Digiflazz ada di price list terpisah (`cmd: "pasca"`).
Di **Admin → Integrasi → Digiflazz**, gunakan tombol **Sinkronkan produk
pascabayar**; ini menjalankan `POST /api/admin/digiflazz/price-list?scope=pasca`
dan `syncDigiflazzPostpaidProducts()`. Sinkronisasi prabayar tidak menyertakan
daftar pascabayar. Produk pascabayar ditandai dengan `productKind = 'postpaid'`
secara terpisah dari kategori storefront; hasil sync menempatkannya di
`category = 'tagihan'` dan status `inactive` seperti hasil sync lainnya — admin
perlu mengaktifkan produk yang akan dijual dari menu Kelola Produk.

## Batasan sandbox (terverifikasi)

- Digiflazz: hanya SKU `pln` yang punya test case. `PPASCA` →
  `"Test case untuk produk PPASCA tidak ditemukan"`. Nomor uji:
  `530000000001` (1 lembar), `530000000002` (2 lembar).
- **Pembayaran sungguhan tidak bisa diverifikasi di sandbox.** Perlu kredensial
  production dan saldo.
- Rate limit price list Digiflazz ketat (`rc 83`, kadang dilaporkan sebagai `rc 41`).

## Pengujian

```
npm run typecheck
npm run lint
npm run test:payments      # termasuk tests/postpaid-protocol.test.mjs
```
