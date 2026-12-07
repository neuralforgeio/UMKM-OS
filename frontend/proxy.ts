import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";

export default auth((req) => {
  const isLoggedIn = !!req.auth;
  const isLoginPage = req.nextUrl.pathname === "/login";

  // Halaman verifikasi struk (/verify/[code]) adalah satu-satunya
  // area publik aplikasi: pembeli membukanya dari QR / link di struk
  // TANPA akun. Kuncinya kode klaim, bukan sesi — jadi proxy tidak
  // boleh melempar pembeli ke /login (v1.3.0, backend-go
  // /api/v1/public/receipt/*). Semua rute lain tetap wajib login.
  const isPublicVerify = req.nextUrl.pathname.startsWith("/verify/");

  // v1.2.1 (laporan pemilik "klik ganti akun hanya berkedip"): aksi
  // Ganti Akun melempar pengguna yang MASIH LOGIN ke /login?email=...
  // saat sandi tersimpannya basi atau ia memilih akun tanpa sandi.
  // Dulu baris di bawah memantulkan balik sesi aktif ke "/" — klik
  // ganti akun = kedip sekejap lalu balik ke halaman semula, tanpa
  // pesan apa pun. Penanda ?ganti=1 dari gantiAkunAction/Link flyout
  // membolehkan halaman login dibuka walau sesi masih hidup, supaya
  // pengguna bisa mengetik sandi akun tujuan.
  const isGantiAkun = req.nextUrl.searchParams.get("ganti") === "1";

  if (isLoginPage && isLoggedIn && !isGantiAkun) {
    return NextResponse.redirect(new URL("/", req.nextUrl));
  }

  if (!isLoginPage && !isPublicVerify && !isLoggedIn) {
    return NextResponse.redirect(new URL("/login", req.nextUrl));
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
