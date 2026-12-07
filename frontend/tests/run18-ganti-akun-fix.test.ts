import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// GUARD RUN-18 (ditulis ulang untuk v1.10.5 / backend 2.7.4).
// Sejarah: run v1.1.8 "ganti akun malah logout" -> v1.10.4 memakai
// signOut({redirect:false}) + daftar akun server. Laporan pemilik
// v1.1.9: (a) klik akun TIDAK berpindah halaman; (b) menu akun
// menjulur ke bawah; (c) akun yang sudah logout masih tampil.
// v1.10.5 menulis ulang seluruh alur — guard ini mengunci bentuk
// BARU (dan sengaja melarang pola lama yang terbukti bocor).

function bacaFE(rel: string): string {
  return readFileSync(join(process.cwd(), rel), "utf-8");
}
function bacaBE(rel: string): string {
  return readFileSync(join(process.cwd(), "..", rel), "utf-8");
}

describe("run-18 (v1.10.5): aksi ganti akun — satu signIn, pasti navigasi", () => {
  it("TANPA signOut di jalur sukses: cookie sesi baru menimpa yang lama", () => {
    const a = bacaFE("lib/ganti-akun-action.ts");
    // pola berbahaya v1.10.3 (melempar sebelum signIn) dan v1.10.4
    // (buang cookie senyap -> halaman diam) sama-sama dilarang:
    expect(a).not.toContain('signOut({ redirectTo: "/" })');
    expect(a).not.toContain("signOut({ redirect: false })");
    // satu-satunya keluar sesi = signIn menimpa cookie
    expect(a).toContain('signIn("credentials"');
    expect(a).toContain('redirectTo: "/"');
    // import signOut tidak boleh tersisa (tidak ada pemakaian sah)
    expect(a).not.toMatch(/import[^;]*signOut/);
  });

  it("semua jalur kegagalan berakhir redirect() resmi (tidak ada return kosong)", () => {
    const a = bacaFE("lib/ganti-akun-action.ts");
    expect(a).toContain('redirect("/login")');
    // v1.2.1: penanda ganti=1 agar proxy tidak memantul balik sesi
    // aktif ke "/" (laporan pemilik: klik ganti akun hanya berkedip).
    expect(a).toContain('"/login?ganti=1&email=" + encodeURIComponent(surel)');
    expect(a).toContain("NEXT_REDIRECT");
  });
});

describe("run-18 (v1.10.5): daftar server switch-accounts dicabut", () => {
  it("backend: handler + route /auth/switch-accounts TIDAK ada lagi", () => {
    const main = bacaBE("backend/main.go");
    expect(main).not.toContain('"/auth/switch-accounts"');
    expect(main).not.toContain("handler.SwitchAccounts");
    const auth = bacaBE("backend/internal/handler/auth.go");
    expect(auth).not.toContain("func SwitchAccounts(");
  });

  it("frontend: ambilAkunServer TIDAK ada lagi (sumber = localStorage)", () => {
    const a = bacaFE("lib/ganti-akun-action.ts");
    expect(a).not.toContain("ambilAkunServer");
    expect(a).not.toContain("switch-accounts");
  });

  it("logout_devices di change-password + PUT /users tetap utuh (fitur 2.7.3 dipertahankan)", () => {
    const auth = bacaBE("backend/internal/handler/auth.go");
    expect(auth).toContain("LogoutDevices bool `json:\"logout_devices\"`");
    expect(auth).toContain("sessions_killed");
    const user = bacaBE("backend/internal/handler/user.go");
    expect(user).toContain("req.LogoutDevices");
  });
});

describe("run-18 (v1.10.5): versi naik serentak", () => {
  it("backend 2.7.4 + frontend 1.10.5", () => {
    const cfg = bacaBE("backend/internal/config/config.go");
    expect(cfg).toContain('const AppVersion = "2.7.4"');
    const pkg = JSON.parse(
      readFileSync(join(process.cwd(), "package.json"), "utf-8"),
    ) as { version: string };
    expect(pkg.version).toBe("1.12.1");
  });
});
