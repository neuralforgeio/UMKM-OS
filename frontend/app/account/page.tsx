import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { goFetch } from "@/lib/api";
import { roleLabelOf } from "@/lib/avatar";
import { AccountForm, IdentityForm, ProfilePhotoCard } from "./client";

import OAuthIdentityCard from "./oauth-identity-card";

import { AppShell } from "@/components/shell/app-shell";
import { userMenuUser } from "@/lib/session-user";
import { getOutletContext } from "@/lib/outlet-context";
import { outletLogoUrl } from "@/lib/outlet-branding";
import OAuthToastNotice from "./oauth-toast-notice";

export const instant = false;

const ROLE_LABEL: Record<string, string> = {
  OWNER: "Pemilik",
  CASHIER: "Kasir",
  DEVELOPER: "Developer",
};

type FreshProfile = {
  name: string;
  email: string;
  role: string;
  outlet_name: string | null;
  photo_version: number;
  created_at: string;
};

type OAuthIdentity = {
  provider: "google" | "apple";
  display_name: string;
  email: string;
  picture_url: string;
  email_verified: boolean;
  created_at: string;
};

type OAuthIdentityResponse = {
  identities: OAuthIdentity[];
};

type GoEnvelope<T> = {
  success?: boolean;
  data?: T;
  error?: {
    message?: string;
  };
};

async function loadLinkedOAuthIdentities(goToken: string): Promise<
  | {
      ok: true;
      identities: OAuthIdentity[];
    }
  | {
      ok: false;
    }
> {
  const internalKey = process.env.INTERNAL_API_KEY;

  if (!internalKey) {
    return { ok: false };
  }

  try {
    const response = await fetch(
      `${
        process.env.API_URL ?? "http://localhost:8080"
      }/api/v1/auth/oauth/identities`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${goToken}`,
          "X-Internal-Key": internalKey,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      },
    );

    const envelope = (await response
      .json()
      .catch(() => null)) as GoEnvelope<OAuthIdentityResponse> | null;

    const identities = envelope?.data?.identities;

    if (!response.ok || !Array.isArray(identities)) {
      return { ok: false };
    }

    return {
      ok: true,
      identities: identities as OAuthIdentity[],
    };
  } catch {
    return { ok: false };
  }
}

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{
    oauth_link?: string;
  }>;
}) {
  const params = await searchParams;

  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  if (!session.user.goToken) {
    redirect("/login");
  }

  const outlet = await getOutletContext();

  const [me, linkedOAuth] = await Promise.all([
    goFetch<FreshProfile>(session.user.goToken, "/auth/me"),
    loadLinkedOAuthIdentities(session.user.goToken),
  ]);

  const name = me.ok ? me.data.name : (session.user.name ?? "");

  const email = me.ok ? me.data.email : (session.user.email ?? "");

  const photoVersion = me.ok ? (me.data.photo_version ?? 0) : 0;

  const outletName = me.ok ? me.data.outlet_name : null;

  const role = session.user.role ?? "";
  const roleLabel = ROLE_LABEL[role] ?? roleLabelOf(role);

  const registeredAt = me.ok
    ? new Date(me.data.created_at).toLocaleDateString("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "";

  const menuUser = {
    name,
    email,
    role: session.user.role,
    photoVersion,
  };

  const googleConfigured = Boolean(
    process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET,
  );

  const googleIdentity = linkedOAuth.ok
    ? (linkedOAuth.identities.find(
        (item): item is OAuthIdentity & { provider: "google" } =>
          item.provider === "google",
      ) ?? null)
    : null;
  ``;

  const oauthLoadError = !linkedOAuth.ok;

  return (
    <AppShell
      role={
        session.user.role === "DEVELOPER"
          ? "DEVELOPER"
          : session.user.role === "KASIR"
            ? "KASIR"
            : "OWNER"
      }
      user={userMenuUser(session)}
      outlet={{
        name: outlet?.name ?? "Warung Anda",
        logoUrl: outlet ? outletLogoUrl(outlet) : null,
        address: outlet?.address ?? null,
      }}
      crumb="Profil"
      title="Profil Saya"
      subtitle={session.user.name ?? "Pengguna"}
    >
      {/* Notifikasi OAuth */}
      <OAuthToastNotice status={params.oauth_link} />
      {/* 1. Foto profil UMKM-OS */}
      <ProfilePhotoCard user={menuUser} />

      {/* 2. Akun provider yang ditautkan ke akun internal ini */}
      <div className="rounded-2xl glass-card p-5 sm:p-6">
        {params.oauth_link === "success" && (
          <p className="mb-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm text-emerald-700 dark:text-emerald-300">
            Akun Google berhasil ditautkan ke akun UMKM-OS ini.
          </p>
        )}

        {params.oauth_link === "unlinked" && (
          <p className="mb-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm text-emerald-700 dark:text-emerald-300">
            Tautan Google berhasil diputus. Akun UMKM-OS dan password tetap
            aman.
          </p>
        )}

        {params.oauth_link === "not_configured" && (
          <p className="mb-4 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-sm text-amber-700 dark:text-amber-300">
            Google OAuth belum dikonfigurasi oleh administrator.
          </p>
        )}

        {params.oauth_link === "error" && (
          <p className="mb-4 rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 text-sm text-rose-700 dark:text-rose-300">
            Google belum berhasil ditautkan. Pastikan akun Google belum
            terhubung ke akun UMKM-OS lain, lalu coba kembali.
          </p>
        )}

        <div className="mb-5 space-y-1">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Akun Terhubung
          </h2>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kelola metode login tambahan untuk akun ini. Identitas Google tidak
            mengubah nama akun, role, atau outlet UMKM-OS.
          </p>
        </div>

        <OAuthIdentityCard
          key={`${
            googleIdentity?.email ?? "unlinked"
          }:${googleIdentity?.picture_url ?? ""}`}
          identity={googleIdentity}
          configured={googleConfigured}
          loadError={oauthLoadError}
        />

        <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
          Apple belum dikonfigurasi dan sementara tidak tersedia.
        </p>
      </div>

      {/* 3. Identitas akun UMKM-OS */}
      <div className="rounded-2xl glass-card p-5 sm:p-6">
        <div className="mb-5 space-y-1">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Identitas
          </h2>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Nama dan email dipakai di navbar, struk, dan login, berlaku untuk
            semua peran.
          </p>
        </div>

        <IdentityForm initialName={name} initialEmail={email} />
      </div>

      {/* 4. Informasi akun */}
      <div className="rounded-2xl glass-card p-5 sm:p-6">
        <div className="mb-5 space-y-1">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Informasi Akun
          </h2>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Peran dan ikatan outlet dikelola pemilik/developer dari konsol
            kelola akun, bukan dari sini.
          </p>
        </div>

        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
              Peran
            </dt>

            <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
              {roleLabel}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
              Outlet
            </dt>

            <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
              {outletName ?? "Semua outlet"}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
              Email login
            </dt>

            <dd className="mt-0.5 break-all font-semibold text-slate-900 dark:text-slate-100">
              {email}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
              Terdaftar sejak
            </dt>

            <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
              {registeredAt}
            </dd>
          </div>
        </dl>
      </div>

      {/* 5. Ganti password */}
      <div className="rounded-2xl glass-card p-5 sm:p-6">
        <div className="mb-5 space-y-1">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Ganti Password
          </h2>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Password baru berlaku untuk login berikutnya. Semua peran memakai
            pintu pengelolaan password yang sama.
          </p>
        </div>

        <AccountForm />
      </div>
    </AppShell>
  );
}
