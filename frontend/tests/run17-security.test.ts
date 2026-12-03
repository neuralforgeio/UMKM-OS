import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function bacaFE(rel: string): string {
  return readFileSync(join(process.cwd(), rel), "utf-8");
}
function bacaBE(rel: string): string {
  return readFileSync(join(process.cwd(), "..", rel), "utf-8");
}

describe("run-17: keamanan backend (audit 4 agen)", () => {
  it("login limiter aktif di handler Login", () => {
    const l = bacaBE("backend/internal/auth/loginlimiter.go");
    expect(l).toContain("maksGagal = 5");
    const a = bacaBE("backend/internal/handler/auth.go");
    expect(a).toContain("penjagaLogin.Izinkan");
    expect(a).toContain("StatusTooManyRequests");
    expect(a).toContain("penjagaLogin.CatatSukses");
  });
  it("RequireAuth memeriksa tabel sessions (kolom id) + cache", () => {
    const m = bacaBE("backend/internal/middleware/middleware.go");
    expect(m).toContain("sesiHidup");
    expect(m).toContain("FROM sessions WHERE id = $1");
    expect(m).toContain("BuangSesiCache");
    const rd = bacaBE("backend/internal/handler/respond.go");
    expect(rd).toContain("http.MaxBytesReader");
  });
  it("struk publik readonly tanpa claim_code", () => {
    const h = bacaBE("backend/internal/handler/handover.go");
    expect(h).toContain('if mode == "interactive"');
    expect(h).toContain('kirim["claim_code"]');
  });
  it("IDOR user + outlet dibatasi outlet pemanggil", () => {
    const u = bacaBE("backend/internal/handler/user.go");
    expect(u).toContain("guardOutletTarget");
    expect(u).toContain("di luar jangkauan");
    const o = bacaBE("backend/internal/handler/outlet.go");
    expect(o).toContain("Outlet itu di luar jangkauan");
  });
  it("SSRF blocklist konsol (curl/wget/ping/http)", () => {
    const c = bacaBE("backend/internal/shell/cmd.go");
    expect(c).toContain("func AlamatDilarang");
    expect(c).toContain("jaringan internal");
    const n = bacaBE("backend/internal/shell/net.go");
    expect(n).toContain("AlamatDilarang");
    const sh = bacaBE("backend/internal/handler/shell.go");
    expect(sh).toContain("jaringan internal");
  });
  it("sinyal proses hanya anak konsol + cmdline dimask", () => {
    const p = bacaBE("backend/internal/shell/proc.go");
    expect(p).toContain("AnakKonsol");
    expect(p).toContain("MaskNilai(");
    const c = bacaBE("backend/internal/shell/cmd.go");
    expect(c).toContain("func AnakKonsol");
  });
  it("backup download khusus DEVELOPER", () => {
    const b = bacaBE("backend/internal/handler/backup.go");
    expect(b).toContain('c.Role != "DEVELOPER"');
  });
  it("JWT_SECRET tanpa default lunak + bcrypt 12", () => {
    const cfg = bacaBE("backend/internal/config/config.go");
    expect(cfg).not.toContain('Get("JWT_SECRET", "umkm-os-dev-secret")');
    const pw = bacaBE("backend/internal/auth/password.go");
    expect(pw).toContain("GenerateFromPassword([]byte(plain), 12)");
  });
  it("analitik owner dibatasi outlet pemanggil", () => {
    const ok = bacaBE("backend/internal/handler/ownerkasir.go");
    expect(ok).toContain("syaratOutlet");
    expect(ok).toContain("parkirKunci");
  });
});

describe("run-17: keamanan frontend", () => {
  it("sandi tersimpan dihapus bila login gagal", () => {
    const c = bacaFE("app/login/login-client.tsx");
    expect(c).toContain("state?.error");
    expect(c).toContain("SimpanSetelahLogin(em, undefined)");
  });
  it("proxy /api/go tanpa token di browser (panel kasir + perkakas + net)", () => {
    const r = readFileSync(join(process.cwd(), "app/api/go/[...path]/route.ts"), "utf-8");
    expect(r).toContain("goToken");
    expect(r).toContain("Bearer ${token}");
    const pk = bacaFE("app/cashier/pos/panel-kasir.tsx");
    expect(pk).toContain('const API = "/api/go"');
    expect(pk).not.toContain("Authorization");
    const tp = bacaFE("app/dev/shell/tab-perkakas.tsx");
    expect(tp).toContain('"/api/go"');
    expect(tp).not.toContain("Bearer ${goToken}");
    const tn = bacaFE("app/dev/shell/tab-net.tsx");
    expect(tn).toContain('"/api/go"');
    expect(tn).not.toContain("Bearer");
  });
});
