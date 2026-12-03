import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { userMenuUser } from "@/lib/session-user";
import { goFetch } from "@/lib/api";
import { AppShell } from "@/components/shell/app-shell";
import { getOutletContext } from "@/lib/outlet-context";
import { outletLogoUrl } from "@/lib/outlet-branding";
import {
  AnalitikClient,
  type AnalitikData,
  type KasData,
  type PelangganData,
  type StokData,
} from "./analitik-client";

export const instant = false;

// Halaman Analitik pemilik (v1.9.0, dipulihkan 1.10.1): satu layar untuk
// seluruh laporan inti warung — ringkasan omzet, basket size, jam ramai,
// produk terlaris/worst, metode bayar, kas di laci, dead stock, margin,
// dan pelanggan top. Data datang dari empat pintu owner backend
// (analitik/stok/kas/pelanggan) lewat goFetch server-side.
export default async function OwnerAnalitikPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "OWNER" && session.user.role !== "DEVELOPER")
    redirect("/cashier");
  if (!session.user.goToken) {
    throw new Error("Sesi tidak memiliki token backend, silakan login ulang.");
  }
  const goToken = session.user.goToken;
  const outlet = await getOutletContext();

  // Empat panggilan berjalan sejajar; kegagalan salah satu tidak boleh
  // mematikan seluruh halaman — panel terkait tampil kosong + pesan.
  const [analitikRes, stokRes, kasRes, pelangganRes] = await Promise.all([
    goFetch<AnalitikData>(goToken, "/owner/analitik?hari=7"),
    goFetch<StokData>(goToken, "/owner/stok"),
    goFetch<KasData>(goToken, "/owner/kas"),
    goFetch<PelangganData>(goToken, "/owner/pelanggan"),
  ]);

  return (
    <AppShell
      role={session.user.role === "DEVELOPER" ? "DEVELOPER" : "OWNER"}
      user={userMenuUser(session)}
      outlet={{
        name: outlet?.name ?? "Warung Anda",
        logoUrl: outlet ? outletLogoUrl(outlet) : null,
        address: outlet?.address ?? null,
      }}
      crumb="Pengelolaan"
      title="Analitik"
      subtitle={outlet?.name ?? "Potret bisnis warung Anda"}
    >
      <AnalitikClient
        analitik={analitikRes.ok ? analitikRes.data : null}
        stok={stokRes.ok ? stokRes.data : null}
        kas={kasRes.ok ? kasRes.data : null}
        pelanggan={pelangganRes.ok ? pelangganRes.data : null}
        galat={[
          analitikRes.ok ? null : analitikRes.message,
          stokRes.ok ? null : stokRes.message,
          kasRes.ok ? null : kasRes.message,
          pelangganRes.ok ? null : pelangganRes.message,
        ].filter(Boolean) as string[]}
      />
    </AppShell>
  );
}
