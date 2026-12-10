"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { auth, signIn } from "@/lib/auth";
import {
  OAUTH_LINK_COOKIE,
  sealOAuthLinkIntent,
  type OAuthProviderId,
} from "@/lib/oauth-link-intent";

const API_URL = process.env.API_URL ?? "http://localhost:8080";

async function startOAuthLink(provider: OAuthProviderId): Promise<void> {
  const session = await auth();

  if (!session?.user?.goToken) {
    redirect("/login");
  }

  const configured =
    provider === "google"
      ? Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET)
      : Boolean(process.env.AUTH_APPLE_ID && process.env.AUTH_APPLE_SECRET);

  if (!configured) {
    redirect("/account?oauth_link=not_configured");
  }

  // Token Go disimpan sementara dalam cookie AES-256-GCM.
  // Browser tidak dapat membaca isinya karena HttpOnly.
  const value = sealOAuthLinkIntent({
    version: 1,
    provider,
    goToken: session.user.goToken,
    expiresAt: Date.now() + 5 * 60 * 1000,
  });

  const store = await cookies();

  const secureCookie =
    provider === "apple" ||
    process.env.NODE_ENV === "production" ||
    (process.env.AUTH_URL ?? "").startsWith("https://");

  store.set(OAUTH_LINK_COOKIE, value, {
    httpOnly: true,
    secure: secureCookie,
    sameSite: secureCookie ? "none" : "lax",
    path: "/",
    maxAge: 5 * 60,
  });

  // Callback signIn membaca cookie ini, memanggil endpoint Go
  // /oauth/link, lalu mempertahankan akun UMKM-OS yang sedang aktif.
  await signIn(provider, {
    redirectTo: "/account?oauth_link=success",
  });
}

export async function linkGoogleOAuthAction(): Promise<void> {
  await startOAuthLink("google");
}

export async function linkAppleOAuthAction(): Promise<void> {
  await startOAuthLink("apple");
}

// Pemutusan tautan berjalan di server agar Go JWT dan
// INTERNAL_API_KEY tidak pernah diekspos ke browser.
export async function unlinkGoogleOAuthAction(): Promise<{
  ok: boolean;
  message?: string;
}> {
  const session = await auth();

  if (!session?.user?.goToken) {
    return {
      ok: false,
      message: "Sesi UMKM-OS berakhir. Silakan login kembali.",
    };
  }

  const internalKey = process.env.INTERNAL_API_KEY;

  if (!internalKey) {
    return {
      ok: false,
      message: "INTERNAL_API_KEY belum dikonfigurasi.",
    };
  }

  let response: Response;

  try {
    response = await fetch(`${API_URL}/api/v1/auth/oauth/link`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.user.goToken}`,
        "X-Internal-Key": internalKey,
      },
      body: JSON.stringify({
        provider: "google",
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return {
      ok: false,
      message: "Backend tidak dapat dihubungi. Coba lagi.",
    };
  }

  const envelope = (await response.json().catch(() => null)) as {
    error?: { message?: string };
    data?: { unlinked?: boolean };
  } | null;

  if (!response.ok || !envelope?.data?.unlinked) {
    return {
      ok: false,
      message:
        envelope?.error?.message ?? "Gagal memutus tautan Google. Coba lagi.",
    };
  }

  revalidatePath("/account");

  return { ok: true };
}
