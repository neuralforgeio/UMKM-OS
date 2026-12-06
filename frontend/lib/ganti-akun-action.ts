"use server";

// Aksi GANTI AKUN LANGSUNG (v1.10.4 — perbaikan bug lapangan pemilik:
// "klik ganti akun malah ke logout"). Alur v1.10.3 memakai
// signOut({redirectTo:"/"}) SEBELUM signIn — di Auth.js v5 server
// action, signOut dengan redirectTo SELALU melempar NEXT_REDIRECT;
// lemparan itu menghentikan action sebelum signIn sempat jalan,
// jadi pengguna jatuh ke "/" tanpa sesi -> middleware lempar ke
// /login. Tampak seperti "ganti akun = logout".
//
// Alur v1.10.4:
// 1. signOut({ redirect: false }) — cookie sesi lama dibuang TANPA
//    melempar; eksekusi lanjut ke signIn di frame yang sama.
// 2. signIn credentials (redirect: true) — melempar NEXT_REDIRECT
//    yang ditelan framework -> cookie sesi baru terpasang -> mendarat
//    di "/" sesuai peran. Sandi diambil dari perangkat ("Ingat saya")
//    atau diketik pengguna di halaman login bila tidak tersimpan.
// 3. Sandi salah/akun nonaktif -> redirect ke /login?email=... yang
//    pra-isi (dua klik) — entri sandi salah juga dibuang dari
//    perangkat oleh efek samping halaman login (guard v2.7.0).
//
// Sandi TIDAK PERNAH dikirim ke mana pun selain endpoint login yang
// biasa (backend /auth/login via NextAuth credentials).

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { goFetch } from "@/lib/api";
import { signIn, signOut } from "@/lib/auth";

function isNextRedirectError(error: unknown): boolean {
  return (
    error instanceof Error &&
    "digest" in error &&
    typeof error.digest === "string" &&
    error.digest.startsWith("NEXT_REDIRECT")
  );
}

// ambilAkunServer (v1.10.4): daftar SEMUA akun aktif dari backend
// (GET /auth/switch-accounts) — sumber lintas perangkat untuk
// popover ganti akun. Gagal (offline/sesi mati) = daftar kosong;
// pemanggil turun anggun ke localStorage perangkat.
export async function ambilAkunServer(): Promise<
  { id: number; nama: string; email: string; role: "OWNER" | "KASIR" | "DEVELOPER" }[]
> {
  try {
    const session = await auth();
    const token = session?.user?.goToken;
    if (!token) return [];
    const res = await goFetch<{
      accounts?: {
        id?: number;
        name?: string;
        email?: string;
        role?: string;
      }[];
    }>(token, "/auth/switch-accounts");
    if (!res.ok || !res.data?.accounts) return [];
    const peran = (r: string | undefined): "OWNER" | "KASIR" | "DEVELOPER" =>
      r === "DEVELOPER" ? "DEVELOPER" : r === "KASIR" || r === "CASHIER" ? "KASIR" : "OWNER";
    return res.data.accounts
      .filter((a) => typeof a?.email === "string" && a.email.includes("@"))
      .map((a) => ({
        id: typeof a.id === "number" ? a.id : 0,
        nama: typeof a.name === "string" ? a.name : "",
        email: (a.email as string).trim().toLowerCase(),
        role: peran(a.role),
      }));
  } catch {
    return [];
  }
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

  // v1.10.4 FIX: redirect:false — cookie sesi lama dibuang SENYAP
  // tanpa melempar NEXT_REDIRECT, sehingga signIn di bawah benar-benar
  // tereksekusi. (v1.10.3 melempar di sini -> signIn tak pernah jalan
  // -> pengguna ter-logout.)
  await signOut({ redirect: false });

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
    // perilaku lama, hanya terjadi saat sandi berubah. redirect()
    // adalah mekanisme sah server action (melempar NEXT_REDIRECT yang
    // ditelan framework — bukan error).
    if (error instanceof AuthError) {
      redirect("/login?email=" + encodeURIComponent(surel));
    }
    console.error("gantiAkunAction failed:", error);
    redirect("/login?email=" + encodeURIComponent(surel));
  }
}
