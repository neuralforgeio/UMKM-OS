// Test GERBANG DEVELOPER (frontend 1.6.0 era; ditulis ulang 1.10.1
// setelah berkasnya hilang bersama payload yang terdegradasi).
//
// Yang dikunci — pelajaran v1.1.3 yang gagal di mesin pemilik:
//  1. keenam pintu admin konsol developer ada di backend/main.go
//     DALAM GRUP dev (RequireRoleIn DEVELOPER) — bukan grup owner/mgr;
//  2. menu navigasi shell memuat "Gerbang Developer" + rute /dev/ops
//     dan /dev/sql persis (string kutip ganda);
//  3. halaman /dev/* memanggil pintu admin yang benar;
//  4. parser SQL konsol menolak pernyataan tulis.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function bacaFE(rel: string): string {
  return readFileSync(join(process.cwd(), rel), "utf-8");
}
function bacaBE(rel: string): string {
  return readFileSync(join(process.cwd(), "..", rel), "utf-8");
}

// Daftar rute admin konsol developer — HARUS sama persis dengan yang
// dipanggil halaman /dev/* (goFetch + proxy /api/go).
const RUTE_ADMIN = [
  "/admin/sessions",
  "/admin/flags",
  "/admin/settings",
  "/admin/sql",
  "/admin/health",
  "/admin/metrics",
] as const;

describe("Gerbang Developer: rute backend", () => {
  it("keenam pintu admin terpasang di main.go SETELAH penanda grup dev", () => {
    const m = bacaBE("backend/main.go");
    // penanda grup dev: middleware RequireRoleIn DEVELOPER dipasang
    // tepat sebelum blok rute dev.
    const idxDev = m.indexOf('RequireRoleIn("DEVELOPER")');
    expect(idxDev).toBeGreaterThan(-1);
    for (const rute of RUTE_ADMIN) {
      const i = m.indexOf(`"${rute}"`);
      expect(i).toBeGreaterThan(-1);
      // rute harus berada SETELAH penanda grup dev (di dalam grup itu),
      // bukan di grup owner/mgr yang terpasang lebih awal.
      expect(i).toBeGreaterThan(idxDev);
    }
  });

  it("rute admin bukan milik grup owner/mgr (ditolak untuk OWNER)", () => {
    const m = bacaBE("backend/main.go");
    const idxDev = m.indexOf('RequireRoleIn("DEVELOPER")');
    // grup mgr terpasang sebelum dev; tidak boleh ada literal rute admin
    // di bagian mana pun sebelum grup dev.
    const sebelum = m.slice(0, idxDev);
    for (const rute of RUTE_ADMIN) {
      expect(sebelum).not.toContain(`"${rute}"`);
    }
  });

  it("handler devconsole.go menyediakan keenam pintu", () => {
    const h = bacaBE("backend/internal/handler/devconsole.go");
    for (const fn of [
      "ListSessions",
      "RevokeSession",
      "ListFlags",
      "PutFlag",
      "ListSettings",
      "PutSetting",
      "SqlConsole",
      "SystemHealth",
      "SystemMetrics",
    ]) {
      expect(h).toContain(`func ${fn}`);
    }
  });

  it("konsol SQL hanya-baca: parser menolak tulis/ubah skema", () => {
    const h = bacaBE("backend/internal/handler/devconsole.go");
    expect(h).toContain("ValidasiKueriKonsol");
    expect(h).toContain("var JAM_TULIS");
    // kata tulis dicek sebagai kata utuh (lowercase) di daftar jam.
    for (const kata of [
      '"insert"', '"update"', '"delete"', '"drop"', '"alter"', '"create"',
    ]) {
      expect(h).toContain(kata);
    }
    // LIMIT dipasang otomatis supaya kueri liar tidak membanjiri UI.
    expect(h).toContain("LIMIT 100");
  });
});

describe("Gerbang Developer: navigasi shell", () => {
  it("nav memuat judul Gerbang Developer + rute /dev/ops dan /dev/sql", () => {
    const nav = bacaFE("lib/shell-nav.ts");
    expect(nav).toContain('"Gerbang Developer"');
    expect(nav).toContain('"/dev/ops"');
    expect(nav).toContain('"/dev/sql"');
    expect(nav).toContain('"/dev/sessions"');
    expect(nav).toContain('"/dev/flags"');
    expect(nav).toContain('"/dev/settings"');
    expect(nav).toContain('"/dev/metrics"');
  });

  it("halaman /dev/* memanggil pintu admin yang benar", () => {
    expect(bacaFE("app/dev/sessions/page.tsx")).toContain('"/admin/sessions"');
    expect(bacaFE("app/dev/flags/page.tsx")).toContain('"/admin/flags"');
    expect(bacaFE("app/dev/settings/page.tsx")).toContain('"/admin/settings"');
    expect(bacaFE("app/dev/ops/page.tsx")).toContain('"/admin/health"');
    expect(bacaFE("app/dev/metrics/page.tsx")).toContain('"/admin/metrics"');
    expect(bacaFE("app/dev/sql/sql-client.tsx")).toContain("/admin/sql");
  });

  it("menu Analitik pemilik pulih + memanggil endpoint owner", () => {
    const nav = bacaFE("lib/shell-nav.ts");
    expect(nav).toContain('"/owner/analitik"');
    const m = bacaBE("backend/main.go");
    expect(m).toContain('ow.Get("/analitik"');
    expect(m).toContain('ow.Get("/stok"');
    expect(m).toContain('ow.Get("/kas"');
    expect(m).toContain('ow.Post("/opname"');
  });
});
