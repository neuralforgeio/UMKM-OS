"use client";

// AKUN TERSIMPAN (v1.10.0 run-16, permintaan pemilik: "switch account
// agar bisa punya lebih dari 1 akun agar bisa login lebih cepat").
// Perangkat kasir warung dipakai bergantian oleh banyak orang; daftar
// akun tersimpan di localStorage per perangkat supaya ganti akun =
// satu klik (sandi bisa opsional diingat — default TIDAK).
//
// KEAMANAN:
// - data hanya {email, sandiTersimpan?} di localStorage perangkat;
//   tidak dikirim ke mana pun selain endpoint login yang biasa.
// - sandi disimpan HANYA bila pengguna menyalakan "ingat sandi"
//   (default mati); penghapusan = satu tombol.
// - daftar di-cap maksimal 8 akun (LRU: yang terakhir dipakai naik).
// - kunci storage di-namespaced "umkm.accounts" supaya tidak bertabrakan.

export type AkunTersimpan = {
  email: string;
  sandi?: string; // hadir hanya bila pengguna memilih "ingat sandi"
  label?: string; // nama tampilan (dari /auth/me) kalau sudah pernah login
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
): void {
  const bersih = email.trim().toLowerCase();
  if (!bersih.includes("@")) return;
  const daftar = bacaDaftar().filter((a) => a.email !== bersih);
  daftar.unshift({
    email: bersih,
    sandi: sandi && sandi.length > 0 ? sandi : undefined,
    label,
    terakhirDipakai: Date.now(),
  });
  tulisDaftar(daftar.slice(0, MAKS));
}

// HapusAkun: buang satu akun dari daftar perangkat.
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
