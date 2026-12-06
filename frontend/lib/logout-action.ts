"use server";

// Aksi keluar sesi (v2.2.0) — dipakai tombol "Keluar" di menu profil
// navbar SEMUA halaman. Dulu tiap halaman menempel form action inline
// ({ "use server"; await signOut(...) }); kini satu berkas ini jadi
// satu-satunya definisi, dan komponen client bisa mengimpornya
// sebagai server action biasa.

import { signOut } from "@/lib/auth";

// v1.10.0 run-16: logout membawa email akun yang keluar sebagai
// parameter pra-isi di halaman login.
// v1.10.5 (laporan pemilik: "owner@umkm.local sudah saya logout,
// seharusnya tidak terdaftar pada Ganti Akun"): pra-isi itu DIHAPUS
// — akun yang logout justru harus HILANG dari pilihan ganti akun.
// Penghapusan dari daftar perangkat (CatatKeluar) dilakukan di
// client oleh komponen pemanggil SEBELUM submit (server action tidak
// bisa menyentuh localStorage); halaman login terbuka bersih tanpa
// pra-isi. formData tetap diterima supaya semua pemanggil lama
// (<form action={logoutAction}>) kompatibel tanpa perubahan.
export async function logoutAction(formData?: FormData): Promise<void> {
  void formData;
  await signOut({ redirectTo: "/login" });
}
