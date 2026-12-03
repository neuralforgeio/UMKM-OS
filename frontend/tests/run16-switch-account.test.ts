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

  it("login: chip akun tersimpan + checkbox ingat sandi (default mati)", () => {
    const c = bacaFE("app/login/login-client.tsx");
    expect(c).toContain("Akun di perangkat ini");
    expect(c).toContain("Ingat sandi di perangkat ini");
    expect(c).toContain("pilihAkun");
    expect(c).toContain("SimpanSetelahLogin(em, ingatSandi ? pw : undefined)");
    // prefill ?email= dari tautan ganti akun
    expect(c).toContain('searchParams.get("email")');
    // pw manager best practice
    expect(c).toContain('autoComplete="username"');
  });

  it("menu user: tombol Ganti Akun membawa email utk prefill", () => {
    const m = bacaFE("components/user-menu.tsx");
    expect(m).toContain("Ganti Akun");
    expect(m).toContain('name="email"');
    const sb = bacaFE("components/shell/sidebar-user.tsx");
    expect(sb).toContain("Ganti Akun");
    expect(sb).toContain('name="email"');
  });

  it("logout action membawa ?email= (ganti akun cepat)", () => {
    const a = bacaFE("lib/logout-action.ts");
    expect(a).toContain("encodeURIComponent");
    expect(a).toContain("/login?email=");
  });
});
