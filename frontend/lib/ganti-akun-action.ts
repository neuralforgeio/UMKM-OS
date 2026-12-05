"use server";

// Aksi GANTI AKUN LANGSUNG (v1.10.3, permintaan pemilik: "ganti akun
// tidak perlu ke halaman login — hover/klik memunculkan profil akun
// yang pernah login di perangkat ini"). Dipanggil popover akun
// tersimpan di menu akun sidebar: satu klik = langsung masuk sebagai
// akun itu TANPA melewati /login.
//
// Alur:
// 1. Bila sedang login sebagai akun LAIN: signOut dulu (cookie sesi
//    lama dibuang di server) — tanpa redirect ke /login.
// 2. signIn credentials dengan sandi tersimpan di perangkat
//    (sandi hanya ada bila pengguna pernah mencentang "Ingat saya"
//    di halaman login; popover hanya menawarkan akun bersandi untuk
//    masuk instan).
// 3. Berhasil -> redirect ke "/" (middleware mengarahkan sesuai peran).
//    Gagal (sandi sudah diganti di server, akun dinonaktifkan, dll)
//    -> redirect ke /login?email=... supaya pengguna memasukkan sandi
//    baru; entri sandinya dihapus dari daftar perangkat oleh efek
//    samping login (sandu salah tidak pernah nempel — guard v2.7.0).
//
// Sandi TIDAK PERNAH dikirim ke mana pun selain endpoint login yang
// biasa (backend /auth/login via NextAuth credentials).

import { AuthError } from "next-auth";
import { signIn, signOut } from "@/lib/auth";

function isNextRedirectError(error: unknown): boolean {
  return (
    error instanceof Error &&
    "digest" in error &&
    typeof error.digest === "string" &&
    error.digest.startsWith("NEXT_REDIRECT")
  );
}

export async function gantiAkunAction(formData: FormData): Promise<void> {
  const email = formData.get("email");
  const password = formData.get("password");

  if (
    typeof email !== "string" ||
    !email.includes("@") ||
    typeof password !== "string" ||
    password.length === 0
  ) {
    // Data tidak sah (tidak mungkin dari UI) — pulang ke login biasa.
    await signOut({ redirectTo: "/login" });
    return;
  }

  const surel = email.trim().toLowerCase();

  // Akun lama dikeluarkan dulu TANPA mampir ke /login (redirectTo "/"
  // ditelan signIn di bawah — signOut tanpa redirect juga sah; kita
  // beri redirectTo "/" supaya bila signIn gagal total pengguna
  // mendarat di aplikasi, bukan di login yang justru mau dihindari).
  await signOut({ redirectTo: "/" });

  try {
    await signIn("credentials", {
      email: surel,
      password,
      redirectTo: "/",
    });
  } catch (error) {
    if (isNextRedirectError(error)) {
      throw error;
    }
    // Sandi tersimpan sudah tidak berlaku / akun nonaktif: hantar ke
    // layar login dengan email ter-pra-isi (dua klik) — sama seperti
    // perilaku lama, hanya terjadi saat sandi berubah.
    if (error instanceof AuthError) {
      await signOut({
        redirectTo: "/login?email=" + encodeURIComponent(surel),
      });
      return;
    }
    console.error("gantiAkunAction failed:", error);
    await signOut({ redirectTo: "/login?email=" + encodeURIComponent(surel) });
  }
}
