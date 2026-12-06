"use client";

// AKUN TERSIMPAN (v1.10.0 run-16, permintaan pemilik: "switch account
// agar bisa punya lebih dari 1 akun agar bisa login lebih cepat").
// Perangkat kasir warung dipakai bergantian oleh banyak orang; daftar
// akun tersimpan di localStorage per perangkat supaya ganti akun =
// satu klik (sandi bisa opsional diingat — default TIDAK).
//
// v1.10.5 (laporan pemilik run v1.1.9): daftar ini adalah SATU-SATUNYA
// sumber popover "Ganti Akun" — akun yang di-logout dari perangkat ini
// DIHAPUS dari daftar (lihat CatatKeluar) sehingga tidak pernah tampil
// lagi sebagai pilihan ganti akun. Daftar akun server era v1.10.4
// (/auth/switch-accounts) dicabut: pengguna hanya melihat akun yang
// memang masih "hidup" di perangkat ini, bukan seluruh akun warung.
//
// KEAMANAN:
// - data hanya {email, nama, peran, sandiTersimpan?} di localStorage
//   per perangkat; tidak dikirim ke mana pun selain endpoint login
//   yang biasa.
// - sandi disimpan HANYA bila pengguna menyalakan "ingat sandi"
//   (default mati); penghapusan = satu tombol / satu logout.
// - daftar di-cap maksimal 8 akun (LRU: yang terakhir dipakai naik).
// - kunci storage di-namespaced "umkm.accounts" supaya tidak bertabrakan.

export type AkunTersimpan = {
  email: string;
  sandi?: string; // hadir hanya bila pengguna memilih "ingat sandi"
  label?: string; // nama tampilan (dari /auth/me) kalau sudah pernah login
  peran?: "OWNER" | "KASIR" | "DEVELOPER"; // untuk avatar + kartu akun
  terakhirDipakai?: number; // epoch ms — untuk urutan LRU
};

const KUNCI = "umkm.accounts";
const MAKS = 8;

function bacaDaftar(): AkunTersimpan[] {
  if (typeof window === "undefined") return [];
  try {
    const mentah = window.localStorage.getItem(KUNCI);
    if (!mentah) return [];
    const hasil = JSON.parse(mentah) as AkunTersimpan[];
    if (!Array.isArray(hasil)) return [];
    // hanya entri ber-format sah; sandi opsional string
    return hasil
      .filter((a) => typeof a?.email === "string" && a.email.includes("@"))
      .map((a) => ({
        email: a.email,
        sandi: typeof a.sandi === "string" ? a.sandi : undefined,
        label: typeof a.label === "string" ? a.label : undefined,
        peran:
          a.peran === "OWNER" || a.peran === "KASIR" || a.peran === "DEVELOPER"
            ? a.peran
            : undefined,
        terakhirDipakai: typeof a.terakhirDipakai === "number" ? a.terakhirDipakai : undefined,
      }));
  } catch {
    return [];
  }
}

function tulisDaftar(daftar: AkunTersimpan[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KUNCI, JSON.stringify(daftar));
  } catch {
    // storage penuh/diblokir: fitur turun anggun ke tanpa-daftar
  }
}

// AmbilDaftar: akun tersimpan, terbaru dipakai duluan.
export function AmbilDaftar(): AkunTersimpan[] {
  return bacaDaftar().sort(
    (a, b) => (b.terakhirDipakai ?? 0) - (a.terakhirDipakai ?? 0),
  );
}

// SimpanSetelahLogin: catat/naikkan akun ke puncak daftar.
// simpanSandi=true hanya bila pengguna mencentang "ingat sandi".
export function SimpanSetelahLogin(
  email: string,
  sandi: string | undefined,
  label?: string,
  peran?: AkunTersimpan["peran"],
): void {
  const bersih = email.trim().toLowerCase();
  if (!bersih.includes("@")) return;
  const daftar = bacaDaftar().filter((a) => a.email !== bersih);
  daftar.unshift({
    email: bersih,
    sandi: sandi && sandi.length > 0 ? sandi : undefined,
    label,
    peran,
    terakhirDipakai: Date.now(),
  });
  tulisDaftar(daftar.slice(0, MAKS));
}

// PerbaruiLabel (v1.10.5): isi/perbarui nama + peran sebuah akun
// TANPA menyentuh sandi dan tanpa mengubah urutan LRU — dipakai
// setelah /auth/me kembali supaya kartu akun di popover ganti akun
// memperlihatkan nama & peran sebenarnya (bukan email saja).
export function PerbaruiLabel(
  email: string,
  label: string | null | undefined,
  peran?: AkunTersimpan["peran"] | null,
): void {
  const bersih = email.trim().toLowerCase();
  if (!bersih.includes("@")) return;
  const daftar = bacaDaftar();
  const i = daftar.findIndex((a) => a.email === bersih);
  if (i < 0) return;
  if (typeof label === "string" && label.length > 0) {
    daftar[i].label = label;
  }
  if (peran) {
    daftar[i].peran = peran;
  }
  tulisDaftar(daftar);
}

// CatatKeluar (v1.10.5, laporan pemilik: "owner@umkm.local sudah saya
// logout, seharusnya tidak terdaftar pada Ganti Akun"): logout dari
// perangkat ini = akun itu DIHAPUS dari daftar ganti akun. Sandi
// tersimpannya ikut dibuang — perangkat umum tidak menyimpan jejak
// akun yang sudah keluar.
export function CatatKeluar(email: string): void {
  const bersih = email.trim().toLowerCase();
  tulisDaftar(bacaDaftar().filter((a) => a.email !== bersih));
}

// HapusAkun: buang satu akun dari daftar perangkat (tombol ×).
export function HapusAkun(email: string): void {
  const bersih = email.trim().toLowerCase();
  tulisDaftar(bacaDaftar().filter((a) => a.email !== bersih));
}

// Kosongkan: buang seluruh akun dari perangkat ini.
export function Kosongkan(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(KUNCI);
  } catch {
    /* anggun */
  }
}

// SandiAkun: sandi tersimpan untuk satu email (undefined bila tidak).
export function SandiAkun(email: string): string | undefined {
  const bersih = email.trim().toLowerCase();
  return bacaDaftar().find((a) => a.email === bersih)?.sandi;
}

// ValidEmail (v1.11.0): validasi longgar untuk form "Tambah Akun"
// di flyout ganti akun — cukup menangkap salah ketik mencolok
// (tanpa @, domain terlalu pendek, ada spasi); bukan validator
// RFC penuh, kebenaran akhir tetap di tangan endpoint login.
export function ValidEmail(email: string): boolean {
  const bersih = email.trim().toLowerCase();
  const at = bersih.indexOf("@");
  return (
    at > 0 &&
    bersih.length - at > 3 &&
    bersih.endsWith(".") === false &&
    /\S/.test(bersih)
  );
}
