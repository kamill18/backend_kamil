# 🅿️ Backend API Sistem Manajemen Parkir

Backend RESTful API lengkap untuk sistem pengelolaan parkir bertingkat / area terintegrasi, dirancang secara presisi berdasarkan **Activity Diagram** (`Customer`, `Petugas`, `Sistem`, `Admin`, dan `Owner`).

---

## 📋 Fitur Utama Sesuai Peran & Activity Diagram

### 1. 🚶 Customer
- Melihat ketersediaan slot parkir secara real-time via display publik.
- Cek informasi tarif parkir yang berlaku.
- Scan/input nomor karcis untuk memeriksa estimasi biaya parkir mandiri sebelum ke kasir.

### 2. 👮 Petugas (Gate Masuk & Keluar)
- **Proses Masuk (Entry)**:
  - Mencatat nomor polisi (plat) dan jenis kendaraan.
  - Sistem otomatis mengalokasikan slot parkir yang cocok.
  - Sistem membuka palang pintu masuk (*barrier gate*).
  - Mencetak karcis parkir berformat struk thermal (58mm/80mm).
- **Proses Keluar (Exit)**:
  - Menerima dan memindai/memeriksa nomor karcis customer.
  - Sistem mencari data kendaraan dan menghitung durasi serta total tarif parkir.
  - Menerima konfirmasi pembayaran (Cash, QRIS, Kartu, E-Money) beserta perhitungan uang kembalian.
  - Sistem otomatis mengupdate slot parkir menjadi kosong kembali.
  - Membuka palang pintu keluar dan mencetak struk bukti pembayaran.
- **Kontrol Barrier Gate**: Dukungan pembukaan manual gate darurat.

### 3. 🛠️ Admin
- **Mengelola Data Petugas / Pengguna**: CRUD akun petugas, reset password, dan status aktif.
- **Mengelola Tarif Parkir**: CRUD tarif dasar, tarif per jam, batas maksimal harian, denda tiket hilang, dan durasi toleransi (*grace period*).
- **Mengelola Area & Slot Parkir**: Konfigurasi kapasitas area, lantai, dan alokasi jenis kendaraan.
- **Mengelola Transaksi**: Monitoring semua transaksi, pembatalan/void tiket bermasalah dengan audit trail.
- **Laporan & Audit**: Laporan rekapitulasi volume kendaraan, rata-rata durasi, omset, dan log aktivitas sistem.

### 4. 👑 Owner
- **Melihat Laporan Parkir**: Rekapitulasi performa parkir harian, mingguan, dan bulanan.
- **Melihat Pendapatan**: Analitik omset per metode bayar, per jenis kendaraan, dan tren grafik 7 hari terakhir.
- **Memantau Aktivitas Parkir (Live Monitoring)**: Monitoring okupansi slot per area dan log gate terkini secara real-time.

---

## 🛠️ Stack Teknologi

- **Runtime**: Node.js (v24 LTS)
- **Framework**: Express.js
- **Database**: SQLite (menggunakan `node:sqlite` bawaan Node.js yang cepat, stabil, tanpa kompilasi C++)
- **Keamanan**: JWT (JSON Web Tokens), Bcrypt password hashing, RBAC (Role-Based Access Control)
- **Dokumentasi & Tester**: Interactive Web Workbench & Dashboard bawaan di `http://localhost:5000`

---

## 📁 Struktur Direktori

```
tukang_parkir/
├── data/                      # File database SQLite (parking.db)
├── public/                    # Interactive API Workbench & Web UI
│   └── index.html
├── src/
│   ├── config/                # Konfigurasi aplikasi & environment
│   │   └── index.js
│   ├── controllers/           # Controller logika peran
│   │   ├── authController.js
│   │   ├── petugasController.js
│   │   ├── adminController.js
│   │   ├── ownerController.js
│   │   └── publicController.js
│   ├── database/              # Koneksi, skema tabel & seed data
│   │   ├── db.js
│   │   ├── schema.js
│   │   └── seed.js
│   ├── middlewares/           # JWT Auth, RBAC, Error Handler & Audit Log
│   │   ├── auth.js
│   │   ├── errorHandler.js
│   │   └── auditLogger.js
│   ├── routes/                # Router Express per modul
│   │   ├── authRoutes.js
│   │   ├── petugasRoutes.js
│   │   ├── adminRoutes.js
│   │   ├── ownerRoutes.js
│   │   ├── publicRoutes.js
│   │   └── index.js
│   ├── services/              # Logika bisnis parkir & struk thermal
│   │   ├── parkingService.js
│   │   └── receiptService.js
│   └── server.js              # Entrypoint server Express
├── tests/                     # Suite pengujian otomatis (12 test case)
│   └── api.test.js
├── .env                       # Environment variables
├── package.json
└── README.md
```

---

## 🚀 Cara Menjalankan

### 1. Menjalankan Server
```bash
npm start
```
Atau untuk mode development (auto-reload saat file berubah):
```bash
npm run dev
```

Server akan aktif di:
- **Web UI & API Tester**: [http://localhost:5000](http://localhost:5000)
- **Base API Endpoint**: [http://localhost:5000/api](http://localhost:5000/api)

### 2. Menjalankan Pengujian Otomatis (Unit/Integration Test)
```bash
npm test
```
Semua 12 skenario pengujian akan dijalankan secara otomatis (Login, Entry, Exit, Tarif, Slot Update, Owner Analytics, Admin Report).

---

## 🔐 Akun Default (Demo)

Sistem sudah dilengkapi seed data otomatis:

| Username | Password | Role | Keterangan |
|---|---|---|---|
| `admin` | `password123` | `admin` | Akses penuh CRUD petugas, tarif, laporan & audit |
| `petugas1` | `password123` | `petugas` | Operator Gate Masuk |
| `petugas2` | `password123` | `petugas` | Operator Gate Keluar & Kasir |
| `owner` | `password123` | `owner` | Akses Dashboard Omset & Monitoring Okupansi |

---

## 📡 Ringkasan Endpoint REST API

### 1. Autentikasi (`/api/auth`)
- `POST /api/auth/login` - Login pengguna (mengembalikan JWT token)
- `GET /api/auth/me` - Profil pengguna saat ini (Protected)
- `PUT /api/auth/change-password` - Ganti kata sandi (Protected)

### 2. Operasional Petugas (`/api/petugas`) - *Memerlukan Role `petugas` / `admin`*
- `POST /api/petugas/entry` - Catat kendaraan masuk, alokasi slot, buka gate masuk, cetak tiket
- `POST /api/petugas/check-ticket` - Cek tiket & kalkulasi biaya parkir real-time
- `POST /api/petugas/confirm-payment` - Konfirmasi pembayaran, kosongkan slot, buka gate keluar, cetak struk
- `GET /api/petugas/active` - Daftar kendaraan yang sedang parkir saat ini
- `POST /api/petugas/gate-control` - Buka/tutup manual barrier gate

### 3. Publik / Customer (`/api/public`) - *Tanpa Login*
- `GET /api/public/slots` - Ketersediaan slot parkir per area
- `GET /api/public/tariffs` - Daftar tarif parkir yang berlaku
- `GET /api/public/ticket/:ticketNumber` - Cek estimasi biaya parkir mandiri oleh customer

### 4. Owner (`/api/owner`) - *Memerlukan Role `owner` / `admin`*
- `GET /api/owner/overview` - Metrik pendapatan hari ini, bulan ini, & okupansi
- `GET /api/owner/revenue` - Analisis omset per metode bayar & jenis kendaraan
- `GET /api/owner/monitoring` - Live monitoring slot & gate log

### 5. Admin (`/api/admin`) - *Memerlukan Role `admin`*
- `GET /api/admin/users` & `POST /api/admin/users` - Kelola akun pengguna/petugas
- `PUT /api/admin/users/:id` & `PUT /api/admin/users/:id/reset-password`
- `GET /api/admin/tariffs` & `POST /api/admin/tariffs` & `PUT /api/admin/tariffs/:id` - Kelola tarif
- `GET /api/admin/areas` & `POST /api/admin/areas` & `PUT /api/admin/areas/:id` - Kelola area & slot
- `GET /api/admin/transactions` - Riwayat semua transaksi parkir
- `POST /api/admin/transactions/:id/void` - Pembatalan tiket bermasalah
- `GET /api/admin/report` - Rekap laporan keuangan & statistik volume kendaraan
- `GET /api/admin/audit-logs` - Riwayat audit aktivitas sistem
