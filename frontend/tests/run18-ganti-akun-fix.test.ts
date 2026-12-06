import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// GUARD RUN-18 (v1.10.4 / backend 2.7.3, laporan pemilik):
// (1) "klik ganti akun di perangkat ini malah ke logout" — bug
//     signOut({redirectTo}) melempar NEXT_REDIRECT sebelum signIn
//     sempat jalan; (2) "akun utama saya tidak ada di pilihan ganti
//     akun di perangkat lain" — daftar v1.10.3 hanya localStorage
//     per perangkat; (3) permintaan: login lintas perangkat mudah
//     untuk semua role + ganti password bisa mengeluarkan semua
//     perangkat lain (opsi dicentang).

function bacaFE(rel: string): string {
  return readFileSync(join(process.cwd(), rel), "utf-8");
}
function bacaBE(rel: string): string {
  return readFileSync(join(process.cwd(), "..", rel), "utf-8");
}

describe("run-18: perbaikan ganti akun malah logout", () => {
  it("server action: signOut SENYAP (redirect:false) sebelum signIn — bukan redirectTo", () => {
    const a = bacaFE("lib/ganti-akun-action.ts");
    // pola berbahaya v1.10.3 (melempar NEXT_REDIRECT sebelum signIn):
    expect(a).not.toContain('signOut({ redirectTo: "/" })');
    // pola benar v1.10.4: buang cookie tanpa lempar, signIn yang
    // melakukan redirect.
    expect(a).toContain("signOut({ redirect: false })");
    expect(a).toContain("redirectTo: \"/\"");
    // kegagalan sandi memakai redirect() resmi next/navigation
    expect(a).toContain('redirect("/login?email=" + encodeURIComponent(surel))');
  });

  it("signIn tetap satu-satunya pintu masuk (sandi diverifikasi backend)", () => {
    const a = bacaFE("lib/ganti-akun-action.ts");
    expect(a).toContain('signIn("credentials"');
    expect(a).not.toContain("bypass");
  });
});

describe("run-18: daftar akun lintas perangkat (semua role)", () => {
  it("backend: GET /auth/switch-accounts terdaftar + handler ada", () => {
    const main = bacaBE("backend/main.go");
    expect(main).toContain('"/auth/switch-accounts"');
    expect(main).toContain("handler.SwitchAccounts");
    const auth = bacaBE("backend/internal/handler/auth.go");
    expect(auth).toContain("func SwitchAccounts(");
    // hanya akun AKTIF dan belum dihapus; login wajib (grup priv)
    expect(auth).toContain("WHERE is_active AND deleted_at IS NULL");
    // server TIDAK PERNAH mengirim sandi
    expect(auth).toContain("tidak pernah mengirim sandi");
  });

  it("server action ambilAkunServer memanggil endpoint + turun anggun", () => {
    const a = bacaFE("lib/ganti-akun-action.ts");
    expect(a).toContain("export async function ambilAkunServer");
    expect(a).toContain('"/auth/switch-accounts"');
    // gagal/Offline = daftar kosong (bukan crash)
    expect(a).toContain("return [];");
  });

  it("popover: sumber utama SERVER, fallback localStorage; dua jalur masuk", () => {
    const p = bacaFE("components/popover-ganti-akun.tsx");
    expect(p).toContain("ambilAkunServer");
    // jalur 1 klik: akun bersandi -> form gantiAkunAction
    expect(p).toContain("gantiAkunAction");
    // jalur 2 klik: tanpa sandi -> login pra-isi email (TIDAK bypass)
    expect(p).toContain("/login?email=");
    expect(p).toContain("ketik sandi");
    // fallback saat server tak terjangkau
    expect(p).toContain("Fallback: hanya akun bersandi di perangkat ini");
  });
});

describe("run-18: ganti/reset password bisa mengeluarkan semua perangkat lain", () => {
  it("backend change-password: field logout_devices + cabut sesi kecuali pemanggil", () => {
    const auth = bacaBE("backend/internal/handler/auth.go");
    expect(auth).toContain("LogoutDevices bool `json:\"logout_devices\"`");
    // sesi pemanggil dibiarkan hidup
    expect(auth).toContain("AND id <> $2");
    expect(auth).toContain("sessions_killed");
  });

  it("backend reset password konsol (PUT /users/{id}): opsi yang sama", () => {
    const user = bacaBE("backend/internal/handler/user.go");
    expect(user).toContain("logout_devices");
    expect(user).toContain("req.LogoutDevices");
  });

  it("UI profil akun: checkbox keluarkan perangkat lain + pesan jumlah sesi", () => {
    const c = bacaFE("app/account/client.tsx");
    expect(c).toContain("logout_devices");
    expect(c).toContain("Keluarkan semua perangkat lain");
    const a = bacaFE("app/account/actions.ts");
    expect(a).toContain("logout_devices: logoutDevices");
    expect(a).toContain("sessions_killed");
    expect(a).toContain("dikeluarkan");
  });

  it("UI konsol developer: modal reset password memakai opsi (default aktif)", () => {
    const u = bacaFE("app/dev/users/users-client.tsx");
    expect(u).toContain("logoutDevices");
    expect(u).toContain("Keluarkan semua perangkat yang terhubung");
    const a = bacaFE("app/dev/users/actions.ts");
    expect(a).toContain("logout_devices: input.logoutDevices === true");
  });
});

describe("run-18: versi naik serentak", () => {
  it("backend 2.7.3 + frontend 1.10.4", () => {
    const cfg = bacaBE("backend/internal/config/config.go");
    expect(cfg).toContain('const AppVersion = "2.7.3"');
    const pkg = JSON.parse(
      readFileSync(join(process.cwd(), "package.json"), "utf-8"),
    ) as { version: string };
    expect(pkg.version).toBe("1.10.4");
  });
});
