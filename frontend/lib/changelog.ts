// Riwayat perubahan UMKM OS (terbaru 1.12.2), murni data tanpa React
// supaya bisa diuji vitest dan dipakai tombol Changelog di topbar.
//
// Satu sumber kebenaran untuk daftar versi yang tampil ke pengguna.
// Versi produk bernomor publik sejak 1.0.0 (rilis internal sebelumnya
// ditutup); entri disusun dari TERBARU ke TERLAMA. Tanggal memakai
// format ISO supaya mudah diurut dan diterjemahkan formatTanggalId().

export type EntriChangelog = {
  versi: string;
  tanggal: string; // ISO "YYYY-MM-DD"
  judul: string;
  butir: string[];
};

export const CHANGELOG: EntriChangelog[] = [
  {
    versi: "1.12.2",
    tanggal: "2026-12-07",
    judul: "Perbaikan total: klik di dalam Ganti Akun akhirnya berfungsi di semua role",
    butir: [
      "KLIK DI DALAM FLYOUT TIDAK LAGI MATI: dulu menekan mouse pertama kali di dalam kotak Ganti Akun dianggap 'klik di luar menu' oleh menu induknya — kotak tertutup sebelum klik selesai (terasa 'gabisa click sama sekali', tanpa pesan error). Kini klik di dalam kotak Ganti Akun dikenali dan dibiarkan hidup, di menu atas maupun menu sidebar.",
      "AKUN TERSIMPAN BENAR-BENAR BERPINDAH SAAT DIKLIK: tombol akun dulu menonaktifkan dirinya sendiri di tengah klik (indikator 'sedang ganti') sehingga browser membatalkan perpindahannya. Kini indikator dipasang setelah proses masuk benar-benar berjalan — klik akun langsung pindah seperti seharusnya.",
      "DI AKUN DEVELOPER TIDAK LAGI 'DIAM DI TEMPAT': klik tombol Ganti Akun dulu justru MENUTUP kotak yang sudah terbuka oleh hover (efeknya buka-tutup sekejap). Kini klik selalu memastikan kotak terbuka dan posisinya disegarkan.",
      "KOTAK TIDAK MELUBER MELEWATI BAWAH LAYAR: dipicu dari menu akun di dasar sidebar, kotak (tinggi 352px) dulu menembus tepi bawah viewport sehingga tombol 'Masuk dengan akun ini' terpotong dan tak tersentuh. Kini tinggi penuh kotak dijamin muat di layar.",
      "FORM TAMBAH AKUN: validasi gagal (email/sandi kosong) tetap menampilkan pesan; validasi lolos langsung mengirim tanpa hambatan.",
    ],
  },
  {
    versi: "1.12.1",
    tanggal: "2026-12-06",
    judul: "Warna kembali ke biru-ungu flat + klik Ganti Akun benar-benar berfungsi",
    butir: [
      "WARNA BIRU-UNGU KEMBALI, TANPA GRADIEN: seluruh redesign hijau lime dibatalkan — palet kembali ke biru-ungu netral yang lama, dan SEMUA gradasi warna (tombol, avatar, latar aurora, gelombang halaman login) diganti warna flat; sidebar kembali terang bersih.",
      "KLIK GANTI AKUN TIDAK LAGI 'HANYA BERKEDIP': dua penyebab ditemukan dan diperbaiki. Pertama, kotak daftar akun dirender di luar layar bila dipicu dari menu kanan atas (dihitung di kanan tombol padahal sudah di tepi layar) — kini otomatis pindah ke sisi kiri bila tidak muat. Kedua, untuk akun yang perlu ketik sandi, halaman login dilempar balik oleh gerbang sesi karena Anda masih login — kini dibawa penanda khusus sehingga halaman login benar-benar terbuka dengan email sudah terisi.",
      "AKUN DENGAN SANDI TERSIMPAN tetap satu klik langsung pindah (perilaku 1.10.5 tidak berubah).",
    ],
  },
  {
    versi: "1.11.0",
    tanggal: "2026-12-06",
    judul: "Redesign total UMKM OS + ganti akun berfungsi di semua role + tambah akun dari flyout",
    butir: [
      "DESAIN BARU MENYELURUH: sistem desain ditulis ulang dari nol — palet \"warung modern\" aksen lime zaitun, sidebar panel gelap permanen, radius lebih lembut, dan seluruh warna hardcoded (slate/blue/rose) di komponen diganti token semantik; tema terang & gelap tetap tersedia.",
      "GANTI AKUN JALAN DI SEMUA ROLE: halaman owner & kasir dulu menautkan tombol Ganti Akun ke /login yang dibanting balik oleh gerbang sesi (terasa \"diam di tempat\"). Kini menu topbar memakai flyout ganti akun yang sama dengan sidebar — berfungsi untuk owner, kasir, dan developer.",
      "TAMBAH AKUN LANGSUNG DARI FLYOUT: form email + sandi + \"ingat sandi\" di dasar kotak Ganti Akun; akun yang ditambahkan langsung masuk (dan tercatat di daftar ganti akun) untuk role apa pun — tidak perlu keluar ke halaman login dulu.",
      "TOMBOL X TIDAK LAGI MENUTUP MENU: klik di dalam flyout dihentikan di root flyout (dulu menembus ke listener menu induk sehingga menekan X malah menutup seluruh menu); perpindahan kursor pemicu<->flyout diberi jeda 250 ms agar tidak tertutup tanpa sengaja.",
      "KUALITAS KODE (aislop): dipindai aislop (scanner kualitas kode open-source); import/variabel/parameter tak terpakai, dead code, dan pola spread sia-sia dibersihkan — skor naik dari 69 menjadi lebih tinggi.",
    ],
  },
  {
    versi: "1.10.5",
    tanggal: "2026-12-06",
    judul: "Perbaikan total ganti akun: flyout di samping, klik benar-benar pindah, akun logout hilang",
    butir: [
      "KLIK AKUN BENAR-BENAR PINDAH: aksi ganti akun ditulis ulang — kini satu signIn yang menimpa cookie sesi lama (tanpa signOut sama sekali), jadi klik akun langsung membawa Anda masuk sebagai akun itu; dulu kombinasi buang-cookie + pasang-cookie membuat halaman diam di tempat (\"ngebug tidak ke mana-mana\").",
      "GANTI AKUN JADI FLYOUT DI SAMPING: daftar akun tidak lagi menempel di dalam menu akun (penyebab menu menjulur jauh ke bawah melebihi layar). Cukup hover atau klik tombol \"Ganti Akun\" — kotak daftar akun muncul DI SAMPING menu, dan menutup sendiri saat mouse menjauh atau Escape ditekan.",
      "HANYA AKUN YANG MASIH \"HIDUP\" DI PERANGKAT INI: daftar kembali bersumber lokal per perangkat — bila Anda hanya pernah login 2 akun di sini, yang tampil hanya itu (dikurangi akun aktif), bukan seluruh akun warung. Tombol Keluar kini MENGHAPUS akun dari daftar: owner@umkm.local yang sudah Anda logout tidak akan muncul lagi sebagai pilihan ganti akun.",
      "KARTU AKUN LEBIH INFORMATIF + BISA DIHAPUS: tiap kartu memperlihatkan nama, peran (Owner/Kasir/Developer), dan email; tombol × menghapus akun dari daftar perangkat; akun tanpa sandi tersimpan bertanda \"ketik sandi\" (dua klik: email ter-pra-isi).",
    ],
  },
  {
    versi: "1.10.4",
    tanggal: "2026-12-05",
    judul: "Perbaikan ganti akun + daftar akun lintas perangkat + keluarkan perangkat saat ganti sandi",
    butir: [
      "PERBAIKAN \"GANTI AKUN MALAH LOGOUT\": klik ganti akun tidak lagi melempar Anda ke layar login — sesi lama kini dibuang SENYAP (signOut tanpa redirect) lalu langsung signIn akun tujuan di satu alur yang sama (dulu signOut melempar redirect lebih dulu sehingga signIn tidak pernah tereksekusi).",
      "DAFTAR AKUN LINTAS PERANGKAT: popover ganti akun kini mengambil SEMUA akun aktif warung dari server — akun utama Anda tampil di perangkat mana pun, bahkan yang belum pernah login di perangkat itu. Akun dengan sandi tersimpan (centang \"Ingat saya\") = satu klik masuk; tanpa sandi = dua klik (email ter-pra-isi, ketik sandi sekali lalu centang \"Ingat saya\" supaya kunjungan berikutnya satu klik).",
      "GANTI SANDI + KELUARKAN SEMUA PERANGKAT LAIN: halaman Profil Akun kini punya checkbox \"Keluarkan semua perangkat lain\" — dicentang = semua sesi login akun Anda di perangkat lain ditutup instan di server (perangkat yang dipakai mengganti sandi tetap aktif).",
      "Reset password dari konsol developer juga punya opsi yang sama (default aktif): reset sandi akun kasir/owner sekaligus menutup semua sesi perangkat yang terhubung, sehingga sandi lama yang bocor tidak bisa dipakai lagi di perangkat lain.",
    ],
  },
  {
    versi: "1.10.3",
    tanggal: "2026-12-04",
    judul: "Ganti akun instan + halaman login lebih sederhana + template isu GitHub",
    butir: [
      "GANTI AKUN INSTAN: fitur ganti akun tidak perlu ke halaman login lagi — saat menu akun di dasar sidebar di-hover atau diklik, muncul daftar profil akun yang pernah login di perangkat ini (yang dicentang \"Ingat saya\"); satu klik = langsung masuk sebagai akun itu tanpa melewati layar login (avatar berinisial + nama + email, gaya pemilih akun aplikasi modern).",
      "Halaman login kini SATU checkbox \"Ingat saya (tidak disarankan bila perangkat dipakai umum)\" menggantikan dua checkbox lama yang tumpang tindih (\"Ingat sandi di perangkat ini\" + \"Ingat saya\" polos yang tidak melakukan apa-apa).",
      "Tombol ganti tema DIHAPUS dari halaman login: halaman login selalu memakai tema otomatis (ikut sistem). Default tema pertama kali kini memang otomatis; pilihan manual tetap tersedia lewat Pengaturan Tampilan setelah masuk dan tersimpan per pengguna.",
      "Template isu GitHub lengkap dalam bahasa Inggris: Bug Report, Feature Request, Security Report (dengan arahan pelaporan privat untuk isu berat), Documentation Report, Report/Other (log & kesehatan database), plus template pull request dan tautan kontak terstruktur.",
    ],
  },
  {
    versi: "1.10.2",
    tanggal: "2026-12-03",
    judul: "Salinan database disegarkan berkala + sinkron balik jujur",
    butir: [
      "Salinan database kini disegarkan otomatis dari pusat tiap 5 menit (DB_REFRESH_SECONDS, murni Go lewat mesin dump+terapkan yang sama dengan cadangan) — sebelumnya salinan hanya diisi sekali saat kosong lalu menua diam-diam, sehingga failover bisa memakai data basi dan sinkron balik menimpa pusat dengan versi lama; jendela data-hilang terburuk kini dibatasi 5 menit.",
      "Log sinkron balik jujur: angka yang dilaporkan kini benar-benar menghitung baris BARU yang dipulangkan (selisih pra/pasca), bukan total baris tabel users (dulu \"5 transaksi dipulangkan\" padahal 5 = jumlah akun).",
      "Uji Gerbang E dibersihkan: baris uji zaman-salinan kini berpenanda unik per-run dan DIHAPUS dari kedua node setelah uji — sebelumnya menumpuk (10 baris di mesin Anda padahal tiap run hanya menulis 1) sehingga klaim \"data Anda bersih\" tidak akurat.",
      "Gerbang E menguji penyegaran salinan langsung: baris baru yang ditulis ke pusat terbukti tiba di salinan setelah satu putaran penyegaran.",
      "Skrip pemasangan v1.1.8: sinkronisasi password kedua node kini SENYAP (tidak lagi menampilkan FATAL/[GAGAL] palsu saat menyembuhkan volume lama), dan setelah semua gerbang lolos perubahan otomatis di-commit, di-tag v1.1.8, lalu di-push ke GitHub.",
    ],
  },
  {
    versi: "1.10.1",
    tanggal: "2026-11-27",
    judul: "Pemulihan penuh setelah payload terdegradasi",
    butir: [
      "Menu Gerbang Developer dipulihkan di sidebar developer: Operasional (/dev/ops), Konsol SQL (/dev/sql), Sesi Aktif, Bendera Fitur, Pengaturan, dan Metrik — keenam pintu admin konsol kini benar-benar terpasang di grup DEVELOPER di backend (bukan grup owner) dan dijawa tes baru tests/devconsole.test.ts.",
      "Halaman Analitik pemilik (/owner/analitik) dibangun ulang: kartu omzet + basket size + laba kotor, grafik jam ramai, produk terlaris dan yang perlu perhatian (worst seller + dead stock), kas di laci dengan tombol catat opname, dan daftar pelanggan top — data dari empat pintu owner backend yang sama-sama dipulihkan.",
      "Salinan database kembali terpasang di stack: service db-salinan + dbkeep hadir lagi di docker-compose lengkap dengan volume backups bersama dan DATABASE_REPLICA_URL, jadi failover + sinkron balik + cadangan otomatis berfungsi seperti era v1.1.1 yang dulu jalan di mesin Anda.",
      "Perbaikan keamanan yang sempat hilang turut dipulihkan: potongan teks per karakter (PotongRune) di refund/serah terima agar emoji tidak merusak UTF-8, batas baca tubuh permintaan 1 MB, dialog konfirmasi aplikasi menggantikan window.confirm terakhir, dan pembatasan detail outlet milik pemilik (IDOR).",
      "Seluruh 426 tes frontend + 12 paket tes Go lulus, TypeScript 0 error, dan next build sukses — semuanya dijalankan ulang dari nol sebelum payload v1.1.4 dibuat.",
    ],
  },
  {
    versi: "1.3.1",
    tanggal: "2026-11-07",
    judul: "Perbaikan pra-rilis: halaman Transaksi tangguh dan jujur",
    butir: [
      "Halaman Transaksi pemilik tidak lagi menampilkan halaman hitam misterius saat backend sedang bermasalah (React error #441): kegagalan kini diterjemahkan menjadi panel diagnosis berbahasa Indonesia yang menyebut penyebab nyata dan langkah pemulihannya — backend belum berjalan (dengan perintah docker compose yang perlu dijalankan), sesi login sudah berakhir (cukup keluar lalu masuk lagi), atau image backend lama masih berjalan (cara memperbaruinya).",
      "Kartu laba 7 hari dan 30 hari tidak lagi menampilkan angka NaN: bentuk data laporan laba dari backend kini diseragamkan dan dikunci lewat test, setelah sempat tidak cocok antara bentuk yang dikirim backend dan yang dibaca halaman sejak era layanan AI yang lama.",
      "Jaring pengaman error boundary baru untuk seluruh halaman pemilik: galat tak terduga lainnya menampilkan pesan ramah beserta kode galat singkat untuk laporan dan tombol Coba Lagi — bukan lagi kode error mentah yang harus diterjemahkan lewat DevTools.",
      "15 test baru mengunci perilaku halaman ini (penerjemahan tiap jenis kegagalan backend dan pemetaan data laba) supaya perbaikannya tidak mundur diam-diam.",
    ],
  },
  {
    versi: "1.3.0",
    tanggal: "2026-11-07",
    judul: "Era Go murni: satu backend untuk semuanya",
    butir: [
      "Layanan Python (FastAPI + Prophet) dihapus total: folder backend-go di-rename menjadi backend dan kini menjadi SATU-SATUNYA backend. Satu bahasa, satu image, satu perintah docker compose up — tidak ada lagi pip install atau dua API yang harus saling menunggu.",
      "OSCAR pindah rumah ke backend Go tanpa berubah perilaku: prompt dwi-mode AI Bebas, validasi angka khusus bisnis warung, riwayat obrolan, batas laju 12 pertanyaan per jam, cache jawaban 10 menit, dan tombol Tes Koneksi semuanya dijalankan kode Go (98 unittest murni baru menjaga perilakunya).",
      "OSCAR Developer AI ikut pindah: laporan lintas toko ber-PIN dan pelaporan proaktif 15 menit (stok kritis gabungan, omzet turun, toko diam) kini disusun langsung oleh Go — data toko lain tetap tidak pernah dikirim ke penyedia AI.",
      "Model AI bisa dikunci developer: saat terkunci, pengaturan model di Pengaturan - Asisten AI beku untuk pemilik dan hanya developer yang bisa membukanya, sehingga model warung tidak berubah tanpa sengaja.",
      "Jejak audit kini mencatat IP asli setiap aksi (dan kota asalnya untuk IP publik, bisa dimatikan lewat GEO_LOOKUP_ENABLED) plus SKU produk menjadi unik per outlet — dua cabang boleh sama-sama punya nomor PRD-0001.",
      "Ramalan pendapatan memakai mesin statistik Go (rata-rata bergerak + faktor hari) dengan angka MAPE jujur dari backtest; uji pemasangan kini menyertakan uji database sungguhan di dalam container (migrasi, SKU per outlet, riwayat chat, audit ber-IP) sebelum apa pun di-commit.",
    ],
  },
  {
    versi: "1.2.0",
    tanggal: "2026-11-01",
    judul: "OSCAR AI Bebas: menjawab apa saja + data warung",
    butir: [
      "OSCAR kini menjawab pertanyaan APA PUN (hitungan seperti satu tambah satu, pengetahuan umum, ide, basa-basi) memakai kecerdasan penuh model AI cloud-nya; system prompt lama yang memaksa jawaban hanya dari data warung sudah diganti prompt dwi-mode: pertanyaan bebas dijawab pengetahuan umum, pertanyaan bisnis warung tetap wajib berbasis data.",
      "Peringatan angka tidak lagi muncul untuk pertanyaan mudah: validasi angka kini hanya berjalan untuk pertanyaan bisnis warung (omzet, stok, produk, ramalan, saran, jam ramai) sehingga jawaban seperti lima tambah lima sama sepuluh tidak lagi dicap gagal validasi data.",
      "OSCAR selalu membaca data terbaru: tanggal hari ini disuntikkan ke setiap prompt dan data warung diambil langsung dari database pada setiap pertanyaan (bukan salinan basi), jadi jawaban bisnis selalu memakai kondisi terkini toko Anda.",
      "Perbaikan klasifikasi tersembunyi: kata sapaan singkat (p, hi) dan pujian singkat (top) kini hanya cocok sebagai kata utuh; dulu mereka menelan kata biasa (beraPA, HItung, lapTOP) sehingga pertanyaan bebas salah dikategorikan.",
      "Anggaran jawaban dinaikkan (maks token 400 menjadi 700) supaya jawaban pengetahuan umum tidak terpotong, dan chip contoh baru Hitung diskon 20% dari Rp 50.000 memamerkan jalur hitungan bebas di panel obrolan.",
    ],
  },
  {
    versi: "1.1.1",
    tanggal: "2026-11-01",
    judul: "Perbaikan obrolan OSCAR + pemeriksaan server tenang",
    butir: [
      "Perbaikan bug obrolan OSCAR gagal sejak pesan kedua (HTTP 502 LLM menolak HTTP 400): riwayat percakapan tersimpan dengan peran huruf besar (USER/ASSISTANT) sementara penyedia Groq hanya menerima huruf kecil - kini dinormalkan dua lapis (pembangun pesan dan klien) dan dijaga 5 test baru.",
      "Laptop tidak lagi sibuk memeriksa server: probe /health dari tiap 10 detik menjadi tiap 60 detik, dan probe itu sendiri tidak lagi menulis baris log (dulu 3 baris per probe: konsol docker, file .log, dan .csv).",
      "Boot tetap cepat: selama 30 detik pertama probe berjalan tiap 2-3 detik (start_interval), setelah itu jarang - service saling menunggu tidak lebih lama dari sebelumnya.",
      "Skrip pemasangan kini membuktikan perbaikannya langsung: uji pesan peran huruf besar (ditolak penyedia) vs pesan ternormalisasi (diterima) dicetak di konsol saat pemasangan.",
    ],
  },
  {
    versi: "1.1.0",
    tanggal: "2026-11-01",
    judul: "OSCAR murni AI + sidebar ringkas",
    butir: [
      "OSCAR kini murni obrolan AI (Groq): jawaban template buatan sendiri dimatikan; bila sambungan AI gagal, pesan galat jujur tampil beserta tombol kirim ulang.",
      "API key Groq yang baru ditanam di env dan konfigurasi layanan AI (tidak pernah masuk git).",
      "Halaman OSCAR didesain ulang seperti obrolan AI pada umumnya: kolom terpusat, gelembung pesan berpenanda waktu, tanpa panel model.",
      "Sidebar: kartu Tanya OSCAR dihapus sehingga seluruh menu terlihat tanpa harus menggulir.",
      "Tombol ringkatkan panel kini ikon di pojok kanan atas sidebar dan bisa juga dipakai lewat pintasan Ctrl+B.",
      "Topbar: tombol Changelog dan jam WIB menggantikan menu profil; profil, ganti tema, dan keluar kini ada di menu akun pada dasar sidebar.",
      "Perbaikan run-2: font Geist, Geist Mono, dan Plus Jakarta Sans kini self-host (dibundel di aplikasi) sehingga docker build tidak lagi mengunduh berkas font dari Google Fonts - inilah akar kegagalan pemasangan pertama.",
    ],
  },
  {
    versi: "1.0.0",
    tanggal: "2026-10-31",
    judul: "Shell operasional + OSCAR Groq LIVE",
    butir: [
      "Shell baru untuk seluruh halaman konsol: sidebar yang bisa diringkatkan, logo warung dirender satu komponen, topbar remah roti plus judul halaman.",
      "OSCAR berjudul panjang Online Shop Center for Assistance & Response dan tersambung ke Groq dengan tombol Tes Koneksi di Pengaturan.",
      "Kit antarmuka buatan sendiri: toast, alert, grafik SVG murni, dan jam lokal WIB.",
    ],
  },
];

const NAMA_BULAN = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

export function versiTerbaru(): string {
  return CHANGELOG[0]?.versi ?? "0.0.0";
}

export function cariEntri(versi: string): EntriChangelog | null {
  return CHANGELOG.find((e) => e.versi === versi) ?? null;
}

export function formatTanggalId(iso: string): string {
  const cocok = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!cocok) return iso;
  const bulan = NAMA_BULAN[Number(cocok[2]) - 1] ?? cocok[2];
  return `${Number(cocok[3])} ${bulan} ${cocok[1]}`;
}
