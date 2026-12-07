"use server";

// Aksi GANTI AKUN LANGSUNG (v1.10.5 — dua laporan lapangan pemilik:
// "klik ganti akun malah ke logout" era v1.1.8, dan "ketika klik
// salah satu akunnya malah ngebug tidak ke mana-mana" era v1.1.9).
//
// Mengapa dulu macet total (akar masalah, dua lapis):
// 1. v1.10.3 memanggil signOut({redirectTo:"/"}) sebelum signIn —
//    signOut dengan redirect SELALU melempar NEXT_REDIRECT sehingga
//    signIn tidak pernah tereksekusi -> pengguna ter-logout.
// 2. v1.10.4 mengubahnya ke signOut({redirect:false}). Masalah baru:
//    signOut redirect:false membuang cookie sesi lama, lalu signIn
//    melempar NEXT_REDIRECT — pada sebagian alur submit form React
//    kombinasi hapus-cookie + pasang-cookie itu berakhir halaman
//    TIDAK berpindah sama sekali -> "tidak ke mana-mana".
//
// Solusi v1.10.5 — SATU signIn, TANPA signOut sama sekali:
// signIn("credentials") menulis cookie sesi BARU yang MENIMPA cookie
// lama (satu nama cookie authjs.session-token) lalu melempar
// NEXT_REDIRECT ke "/" -> framework melakukan navigasi sungguhan.
// Sesi Go lama dibiarkan menolak sendiri saat token tertimpa
// (tabel sessions era v2.2.0; barisnya hangus saat kadaluarsa).
//
// Semua jalur PASTI berakhir navigasi:
// - sukses -> NEXT_REDIRECT ke "/" -> middleware mengarahkan sesuai
//   peran (owner/kasir/developer);
// - sandi salah / akun nonaktif -> redirect("/login?email=...")
//   (pra-isi; entri sandi salah juga dibuang halaman login v2.7.0).
//
// Sandi TIDAK PERNAH dikirim ke mana pun selain endpoint login yang
// biasa (backend /auth/login via NextAuth credentials).

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn } from "@/lib/auth";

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
    redirect("/login");
  }

  const surel = email.trim().toLowerCase();

  try {
    // SATU-satunya langkah: cookie sesi baru MENIMPA cookie lama,
    // lalu NEXT_REDIRECT ke "/" (navigasi oleh framework).
    await signIn("credentials", {
      email: surel,
      password,
      redirectTo: "/",
    });
  } catch (error) {
    if (isNextRedirectError(error)) {
      // Navigasi sah dari signIn — biarkan framework yang melempar.
      throw error;
    }
    // Sandi tersimpan sudah tidak berlaku / akun nonaktif: hantar ke
    // layar login dengan email ter-pra-isi (dua klik) — hanya terjadi
    // saat sandi berubah. redirect() melempar NEXT_REDIRECT resmi.
    // v1.2.1: ?ganti=1 memberi tahu proxy bahwa ini bagian alur ganti
    // akun — tanpa itu proxy memantulkan balik sesi aktif ke "/" dan
    // klik terasa "tidak terjadi apa apa" (laporan pemilik).
    if (!(error instanceof AuthError)) {
      console.error("gantiAkunAction failed:", error);
    }
    redirect(
      "/login?ganti=1&email=" + encodeURIComponent(surel),
    );
  }
}
