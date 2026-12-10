# Firestore Lock & Service Account Setup

Semua akses Firestore di aplikasi ini sekarang berjalan di server melalui `src/lib/firestoreAdmin.js` menggunakan OAuth2 Service Account (Firestore REST v1). Browser tetap memakai Firebase Auth untuk login, tetapi tidak mengakses Firestore secara langsung sehingga `firestore.rules` dapat dikunci total (`allow read, write: if false;`).

## 1. Siapkan Service Account JSON (Firebase / GCP)

1. Buka Firebase Console -> Project Settings (`dearadoredb`) -> **Service accounts** -> **Generate new private key** (atau buat Service Account di GCP IAM dengan role `Cloud Datastore User` / `roles/datastore.user`).
2. Simpan file JSON di luar repo (misalnya `~/secrets/dearadoredb-sa.json`). **Jangan pernah commit file JSON ini ke Git.**

## 2. Pasang Secret di Cloudflare Workers

Upload isi file JSON sebagai Wrangler secret untuk Worker `dearadore`:

```bash
npx wrangler secret put FIREBASE_SERVICE_ACCOUNT < ~/secrets/dearadoredb-sa.json
```

Verifikasi secret sudah terdaftar:

```bash
npx wrangler secret list
```

> Untuk pengujian lokal (`npm run dev` / `npm run preview`), set `FIREBASE_SERVICE_ACCOUNT` di `.env.local` (single-line JSON) atau `.dev.vars` (keduanya sudah di-ignore oleh `.gitignore`). Jika `FIREBASE_SERVICE_ACCOUNT` tidak ada, server akan melempar error eksplisit dan tidak melakukan fallback akses tanpa autentikasi.

## 3. Deploy Worker Terlebih Dahulu

Pastikan kode server yang sudah memakai `firestoreAdmin.js` dan secret `FIREBASE_SERVICE_ACCOUNT` sudah ter-deploy dan berfungsi di produksi **sebelum** mengunci rules Firestore, agar website tidak mengalami error akses selama transisi:

```bash
npm run deploy
```

Uji halaman katalog (`/` dan `/katalog`), login (`/akun`), dan dashboard admin/sales sebelum lanjut ke langkah berikutnya.

## 4. Deploy `firestore.rules` (Lock / Deny All)

Setelah Worker produksi terverifikasi mengambil data via Service Account, kunci Firestore untuk semua client SDK:

```bash
firebase deploy --only firestore:rules --project dearadoredb
```

Isi `firestore.rules` yang di-deploy:

```
rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

## 5. Rollback Rules (Jika Terjadi Masalah)

Jika perlu membuka kembali rules sementara saat investigasi insiden:

1. Kembalikan `firestore.rules` ke versi commit sebelumnya:

   ```bash
   git show HEAD~1:firestore.rules > firestore.rules
   ```

   *(atau edit sementara ke `allow read, write: if true;` hanya selama troubleshooting darurat).*

2. Deploy ulang rules ke project `dearadoredb`:

   ```bash
   firebase deploy --only firestore:rules --project dearadoredb
   ```

3. Setelah akar masalah selesai diperbaiki, segera kembalikan `firestore.rules` ke `allow read, write: if false;` dan deploy ulang.
