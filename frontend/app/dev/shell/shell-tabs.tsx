"use client";

// SHELL-TABS (v2.7.0 ditulis ulang — berkas asli hilang bersama payload
// v1.1.1 yang terhapus dari sandbox): wadah tab konsol UMKM2Shell.
// Tujuh panel datang sebagai ReactNode dari page.tsx server (token
// dibaca server-side), tab aktif disimpan di localStorage supaya
// developer kembali ke tab terakhir yang dibuka.

import { useEffect, useState, type ReactNode } from "react";

const TAB: { id: string; label: string }[] = [
  { id: "berkas", label: "Berkas" },
  { id: "proses", label: "Proses" },
  { id: "terminal", label: "Terminal" },
  { id: "env", label: "Env" },
  { id: "net", label: "Jaringan" },
  { id: "perkakas", label: "Perkakas" },
  { id: "server", label: "Server" },
];

const KUNCI_TAB = "umkm.shell.tab";

export function ShellTabs({
  berkas,
  proses,
  terminal,
  env,
  net,
  perkakas,
  server,
}: {
  berkas: ReactNode;
  proses: ReactNode;
  terminal: ReactNode;
  env: ReactNode;
  net: ReactNode;
  perkakas: ReactNode;
  server: ReactNode;
}) {
  const [aktif, setAktif] = useState<string>("terminal");

  useEffect(() => {
    const t = window.localStorage.getItem(KUNCI_TAB);
    if (t && TAB.some((x) => x.id === t)) setAktif(t);
  }, []);

  const pilih = (id: string) => {
    setAktif(id);
    try {
      window.localStorage.setItem(KUNCI_TAB, id);
    } catch {
      /* storage penuh/diblokir — tab tetap berfungsi */
    }
  };

  const panel: Record<string, ReactNode> = {
    berkas,
    proses,
    terminal,
    env,
    net,
    perkakas,
    server,
  };

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Tab konsol UMKM2Shell"
        className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white/70 p-1.5 dark:border-slate-800 dark:bg-slate-900/60"
      >
        {TAB.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={aktif === t.id}
            onClick={() => pilih(t.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              aktif === t.id
                ? "bg-blue-600 text-white shadow"
                : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="min-h-[24rem]">
        {panel[aktif]}
      </div>
    </div>
  );
}
