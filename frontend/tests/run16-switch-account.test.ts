import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// GUARD RUN-16 (v1.10.0 / backend 2.7.0): bug bloker Gerbang E
// (selftest SKU mati karena pg_constraint kosong — keunikan berbentuk
// UNIQUE INDEX partial) + SWITCH ACCOUNT (multi-akun per perangkat)
// + masking dbkeep + prefill ganti akun. Sumber: log pemilik
// "GAGAL: gagal membaca daftar constraint products: no rows in
// result set" + permintaan fitur switch account.

function bacaFE(rel: string): string {
  return readFileSync(join(process.cwd(), rel), "utf-8");
}
function bacaBE(rel: string): string {
  return readFileSync(join(process.cwd(), "..", rel), "utf-8");
}
function bacaRoot(rel: string): string {
  // dbkeep/ dan docker-compose.yml hidup di AKAR pohon (frontend/..)
  return readFileSync(join(process.cwd(), "..", rel), "utf-8");
}

describe("run-16: bug bloker Gerbang E (selftest SKU)", () => {
  it("selftest membaca keunikan dari pg_index (bukan pg_constraint)", () => {
    const st = bacaBE("backend/cmd/selftest/main.go");
    expect(st).toContain("pg_index");
    expect(st).toContain("i.indisunique");
    // query nyata tidak lagi membaca FROM pg_constraint (komentar
    // penjelasan boleh menyebutnya):
    expect(st).not.toMatch(/FROM pg_constraint/);
  });

  it("uji SKU senyap kompatibel dengan partial index (WHERE NOT EXISTS)", () => {
    const st = bacaBE("backend/cmd/selftest/main.go");
    // ON CONFLICT (outlet_id, sku) ditolak PG utk partial index (42P10)
    expect(st).not.toContain("ON CONFLICT (outlet_id, sku) DO NOTHING");
    expect(st).toContain("WHERE NOT EXISTS");
    expect(st).toContain("sku IS NOT NULL");
  });

  it("dbkeep: URL ber-sandi tidak lagi tercetak utuh ke log", () => {
    const sh = bacaRoot("dbkeep/node.sh");
    expect(sh).toContain("mask_url");
    expect(sh).toMatch(/mask_url "\$PUSAT_URL"/);
  });

  it("pesan developer env tidak menyebut folder usang backend-go", () => {
    const db = bacaBE("backend/internal/db/db.go");
    expect(db).not.toContain("backend-go/.env");
    expect(db).toContain("backend/.env");
  });
});

describe("run-16: switch account (multi-akun per perangkat)", () => {
  it("lib akun-tersimpan: daftar LRU 8, sandi opt-in, hapus/kosongkan", () => {
    const lib = bacaFE("lib/akun-tersimpan.ts");
    expect(lib).toContain("export function AmbilDaftar");
    expect(lib).toContain("export function SimpanSetelahLogin");
    expect(lib).toContain("export function HapusAkun");
    expect(lib).toContain("export function Kosongkan");
    expect(lib).toContain("export function SandiAkun");
    expect(lib).toContain("const MAKS = 8");
    expect(lib).toContain("umkm.accounts");
    // turun anggun saat storage diblokir
    expect(lib).toContain("catch");
  });

  it("login: chip akun tersimpan + checkbox Ingat saya (default mati)", () => {
    const c = bacaFE("app/login/login-client.tsx");
    expect(c).toContain("Akun di perangkat ini");
    // v1.10.3: SATU checkbox "Ingat saya (tidak disarankan bila
    // perangkat dipakai umum)" menggantikan dua checkbox lama
    // ("Ingat sandi di perangkat ini" + "Ingat saya" polos).
    expect(c).toContain("Ingat saya");
    expect(c).toContain("(tidak disarankan bila perangkat dipakai umum)");
    expect(c).not.toContain("Ingat sandi di perangkat ini");
    expect(c).toContain("pilihAkun");
    expect(c).toContain("SimpanSetelahLogin(em, ingatSandi ? pw : undefined)");
    // prefill ?email= dari tautan ganti akun
    expect(c).toContain('searchParams.get("email")');
    // pw manager best practice
    expect(c).toContain('autoComplete="username"');
  });

  it("v1.10.3: tombol ganti tema DIHAPUS dari halaman login (tema auto)", () => {
    const c = bacaFE("app/login/login-client.tsx");
    expect(c).not.toContain("ThemeToggle");
    // halaman login tetap bahasa kaca (guard theme-consistency)
    expect(c).toContain("AuroraBackground");
    // provider: halaman tanpa sesi memaksa default system (auto)
    const p = bacaFE("components/theme-provider.tsx");
    expect(p).toContain("LoginAutoTheme");
    expect(p).toContain('defaultTheme="system"');
  });

  it("menu user: tombol Ganti Akun membawa email utk prefill", () => {
    const m = bacaFE("components/user-menu.tsx");
    expect(m).toContain("Ganti Akun");
    expect(m).toContain('name="email"');
    const sb = bacaFE("components/shell/sidebar-user.tsx");
    // v1.10.3: tombol klasik jadi "Ganti Akun Lain" (jalur fallback
    // akun tanpa sandi) — popover instan mengambil alih jalur cepat.
    expect(sb).toContain("Ganti Akun Lain");
    expect(sb).toContain('name="email"');
  });

  it("logout action membawa ?email= (ganti akun cepat)", () => {
    const a = bacaFE("lib/logout-action.ts");
    expect(a).toContain("encodeURIComponent");
    expect(a).toContain("/login?email=");
  });

  it("v1.10.3: popover ganti akun instan — tanpa lewat halaman login", () => {
    // server action: keluar sesi lama + langsung signIn akun baru
    const a = bacaFE("lib/ganti-akun-action.ts");
    expect(a).toContain("gantiAkunAction");
    expect(a).toContain("signIn");
    expect(a).toContain("signOut");
    expect(a).toContain("/login?email=");
    // popover: daftar akun (v1.10.4: sumber utama SERVER lintas
    // perangkat — judul "Ganti akun" tanpa "di perangkat ini"),
    // satu klik masuk untuk akun bersandi
    const po = bacaFE("components/popover-ganti-akun.tsx");
    expect(po).toContain("Ganti akun");
    expect(po).not.toContain("Ganti akun di perangkat ini");
    expect(po).toContain("AmbilDaftar");
    expect(po).toContain("gantiAkunAction");
    expect(po).toContain('name="password"');
    // hanya akun BERSANDI yang ditawarkan masuk instan
    expect(po).toMatch(/a\.sandi === "string"/);
    // sidebar: hover pemicu membuka popover + bagian instan terpasang
    // (PopoverGantiAkun dipasang lewat GantiAkunSection di dalamnya)
    const sb = bacaFE("components/shell/sidebar-user.tsx");
    expect(sb).toContain("onMouseEnter");
    expect(sb).toContain("GantiAkunSection");
    expect(sb).toContain("popover-ganti-akun");
    // popover sendiri mengeksport kedua komponen itu
    expect(po).toContain("export function PopoverGantiAkun");
    expect(po).toContain("export function GantiAkunSection");
  });
});
