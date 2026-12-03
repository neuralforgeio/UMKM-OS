"use server";

// Aksi keluar sesi (v2.2.0) — dipakai tombol "Keluar" di menu profil
// navbar SEMUA halaman. Dulu tiap halaman menempel form action inline
// ({ "use server"; await signOut(...) }); kini satu berkas ini jadi
// satu-satunya definisi, dan komponen client UserMenu bisa
// mengimpornya sebagai server action biasa.

import { signOut } from "@/lib/auth";

// v1.10.0 run-16 SWITCH ACCOUNT: logout membawa email akun yang
// keluar sebagai ?email= supaya halaman login langsung mem-pra-isi
// akun itu (ganti akun = dua klik: Keluar -> Masuk).
export async function logoutAction(formData?: FormData): Promise<void> {
  const email = formData?.get("email");
  const target =
    typeof email === "string" && email.includes("@")
      ? "/login?email=" + encodeURIComponent(email.trim().toLowerCase())
      : "/login";
  await signOut({ redirectTo: target });
}
