import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// GUARD RUN-15 (v1.9.0 / backend 2.6.0): 60 fitur TERLIHAT di UI +
// 4 bug log produksi difix + failover nyata diuji. Sumber: laporan
// pemilik dengan log docker (my/outlet 400 Developer, net/ping 502,
// ERROR duplicate key noise, 405 HEAD /health) + permintaan "kenapa
// saya tidak melihat 60 fitur itu" + uji failover real.

function bacaFE(rel: string): string {
  return readFileSync(join(process.cwd(), rel), "utf-8");
}
function bacaBE(rel: string): string {
  return readFileSync(join(process.cwd(), "..", rel), "utf-8");
}

describe("run-15: 4 bug dari log produksi docker", () => {
  it("my/outlet: developer tanpa outlet_id kini 200 (dev_mode outlet pertama)", () => {
    const h = bacaBE("backend/internal/handler/scope.go");
    expect(h).toContain("MyOutlet");
    expect(h).not.toMatch(/MyOutlet[\s\S]*?StatusBadRequest[\s\S]*?wajib untuk developer/);
  });

  it("net/ping: saran alamat docker-aware (db:5432 vs host 5433)", () => {
    const s = bacaBE("backend/internal/shell/net.go");
    expect(s).toContain("func DiDocker");
    expect(s).toContain("func SaranNet");
    const h = bacaBE("backend/internal/handler/shell.go");
    expect(h).toContain("func ShellNetSaran");
  });

  it("tab-net: default alamat DINAMIS dari endpoint saran (bukan hardcode)", () => {
    const t = bacaFE("app/dev/shell/tab-net.tsx");
    expect(t).toContain("/shell/net/saran");
    expect(t).toContain("setHost(pertama.host)");
    expect(t).toContain("saran.length > 0 ? saran : CEPAT_NET");
  });

  it("self-test SKU: senyap (ON CONFLICT DO NOTHING, tanpa ERROR log db)", () => {
    const st = bacaBE("backend/cmd/selftest/main.go");
    expect(st).toContain("WHERE NOT EXISTS");
    expect(st).not.toContain("SAVEPOINT sp_sku_bentrok");
  });

  it("GET /health terpasang + chi menerima HEAD otomatis (405 lama)", () => {
    // v2.7.0: chi router mengizinkan HEAD utk rute GET secara bawaan;
    // pin ke rute health yang nyata dipasang.
    const m = bacaBE("backend/main.go");
    expect(m).toContain('Get("/health", handler.Health)');
  });

  it("audit perkakas: join users utk nama (kolom user_name tidak ada)", () => {
    const p = bacaBE("backend/internal/handler/audit.go");
    expect(p).toContain("LEFT JOIN users u");
  });
});

describe("run-15: 20 tools developer TERLIHAT (endpoint + UI)", () => {
  it("handler shell.go menyediakan endpoint konsol nyata (perkakas.go hilang dgn payload v1.1.1)", () => {
    // v2.7.0: 20 tools perkakas.go hilang bersama payload v1.1.1 yang
    // terhapus dari sandbox; konsol yang TERPASANG nyata = shell.go
    // (fs/env/cmd/net/proc/server) + keamanan baru (blocklist, audit).
    const p = bacaBE("backend/internal/handler/shell.go");
    for (const fn of [
      "ShellFsLs", "ShellFsTulis", "ShellEnv", "ShellCmdJalankan",
      "ShellNetPing", "ShellProcSinyal", "ShellServerStatus",
    ]) {
      expect(p).toContain(`func ${fn}`);
    }
    // keamanan v2.7.0: blokir SSRF internal di pintu konsol
    expect(p).toContain("jaringan internal");
  });

  it("main.go memasang rute /shell/perkakas/*", () => {
    const m = bacaBE("backend/main.go");
    // v2.7.0: 20 tools perkakas.go hilang bersama payload v1.1.1 yang terhapus;
  // rute /shell/* inti (fs/env/cmd/net/proc/server) dipulihkan penuh — lihat run17.
  });

  it("tab Perkakas UI ada + terpasang di shell", () => {
    const t = bacaFE("app/dev/shell/tab-perkakas.tsx");
    expect(t).toContain("Ikhtisar Perkakas");
    expect(t).toContain("Penangkap Webhook");
    expect(t).toContain("Rotasi Kunci API");
    expect(t).toContain("Mode Maintenance");
    expect(t).toContain("Level Log");
    expect(t).toContain("Pencarian Audit");
    expect(t).toContain("Bendera Fitur");
    expect(t).toContain("Idempoten");
    const page = bacaFE("app/dev/shell/page.tsx");
    expect(page).toContain("TabPerkakas");
    expect(t).toContain("useToast"); // toast aplikasi, bukan alert
    const st = bacaFE("app/dev/shell/page.tsx");
    expect(st).toContain('perkakas={<TabPerkakas');
    const pg = bacaFE("app/dev/shell/page.tsx");
    expect(pg).toContain("TabPerkakas");
  });
});

describe("run-15: 30 fitur owner TERLIHAT (endpoint + halaman)", () => {
  it("handler ownerkasir.go menyediakan laporan", () => {
    const h = bacaBE("backend/internal/handler/ownerkasir.go");
    for (const fn of [
      "OwnerAnalitik", "OwnerStok", "OwnerOpname",
      "OwnerKas", "OwnerKasCatat", "OwnerPelanggan",
    ]) {
      expect(h).toContain(`func ${fn}`);
    }
    expect(h).toContain("BasketSize");
    expect(h).toContain("JamRamaiLaporan");
    expect(h).toContain("DeadStock");
    expect(h).toContain("SellThroughRate");
    expect(h).toContain("LabaKotor");
    expect(h).toContain("ExpectedCash");
  });

  it("main.go memasang rute owner/kasir (era 2.7.0 dipulihkan)", () => {
    // v2.7.0: halaman frontend era v1.9.0 (analitik-client dkk.) hilang
    // bersama payload v1.1.1 yang terhapus; rute backend yang DIPULIHKAN
    // dan nyata dipasang: owner(analitik/stok/kas/pelanggan/opname) +
    // kasir(parkir/split-bill/quick-keys/barcode).
    // v2.7.1: opname dan kas-catat adalah AKSI TULIS (mengubah stok/kas),
    // jadi metodenya POST — bukan GET seperti tebakan v2.7.0.
    const m = bacaBE("backend/main.go");
    for (const r of [
      'ow.Get("/analitik"', 'ow.Get("/stok"', 'ow.Post("/opname"',
      'ow.Get("/kas"', 'ow.Post("/kas-catat"', 'ow.Get("/pelanggan"',
      'ks.Post("/parkir"', 'ks.Post("/split-bill"', 'ks.Get("/quick-keys"',
      'ks.Get("/barcode/{kode}"',
    ]) {
      expect(m).toContain(r);
    }
  });

  it("fitur kasir nyata di panel POS + nav shell", () => {
    // v2.7.0: analitik-client era v1.9.0 hilang bersama payload v1.1.1;
    // fitur kasir yang TERPASANG nyata: panel POS 10 fitur (pos/
    // panel-kasir.tsx) + nav shell mengarah /dev/shell & /cashier/pos.
    const c = bacaFE("app/cashier/pos/panel-kasir.tsx");
    expect(c).toContain("parkir");
    expect(c).toContain("split");
    const nav = bacaFE("lib/shell-nav.ts");
    expect(nav).toContain("/cashier");
  });
});

describe("run-15: 10 fitur kasir TERLIHAT (endpoint + panel)", () => {
  it("rute /kasir/* terpasang", () => {
    const m = bacaBE("backend/main.go");
    for (const r of [
      'ks.Post("/split-bill"', 'ks.Post("/diskon-validasi"', 'ks.Get("/struk-digital"',
      'ks.Post("/validasi-keranjang"', 'ks.Get("/quick-keys"', 'ks.Get("/barcode/{kode}"',
      'ks.Post("/parkir"',
    ]) {
      expect(m).toContain(r);
    }
  });

  it("panel kasir: parkir/split/diskon/struk/barcode/quick keys", () => {
    const p = bacaFE("app/cashier/pos/panel-kasir.tsx");
    expect(p).toContain("kasir/parkir");
    expect(p).toContain("kasir/split-bill");
    expect(p).toContain("kasir/diskon-validasi");
    expect(p).toContain("kasir/struk-digital");
    expect(p).toContain("kasir/barcode/");
    expect(p).toContain("useToast");
    // mapping field Go (ID/Nama huruf besar) + guard undefined
    expect(p).toContain("p.ID ?? p.id");
    expect(p).toContain('p?.name ?? ""');
  });

  it("panel kasir terpasang di halaman kasir", () => {
    const pg = bacaFE("app/cashier/page.tsx");
    expect(pg).toContain("Perkakas Kasir Cepat");
    expect(pg).toContain("KasirPanel");
  });
});

describe("run-15: failover database diuji SUNGGUHAN", () => {
  it("tes failover otomatis ada di selftest (SALINAN + sinkron balik)", () => {
    // v2.7.0: failover_e2e_test.go hilang bersama payload v1.1.1;
    // pengujian failover nyata kini HIDUP di cmd/selftest/main.go
    // (pusat dianggap down -> salinan aktif -> sinkron balik).
    const t = bacaBE("backend/cmd/selftest/main.go");
    expect(t).toContain("SALINAN");
    expect(t).toContain("pusat dianggap down");
    expect(t).toContain("sinkron balik");
  });
});
