import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import Apple from "next-auth/providers/apple";
import { cookies } from "next/headers";

import { OAUTH_LINK_COOKIE, openOAuthLinkIntent } from "./oauth-link-intent";

// Backend-go jadi satu-satunya pemeriksa kredensial: hash password,
// pengecekan akun aktif, dan audit login semua dicatat di sana. Frontend
// tetap memegang sesi NextAuth seperti semula — design & alur halaman
// tidak berubah sama sekali.
const API_URL = process.env.API_URL ?? "http://localhost:8080";
const authURL = process.env.AUTH_URL ?? "http://localhost:3000";
const secureAuthCookies =
  process.env.NODE_ENV === "production" || authURL.startsWith("https://");
const oauthCheckCookieSameSite = secureAuthCookies ? "none" : "lax";

// Jwt-recheck (Task 34, versi Go): sesi diverifikasi ulang ke Go paling
// lama setiap 5 menit lewat GET /api/v1/auth/me. Akun yang dinonaktifkan
// akan berlaku efektif tanpa menunggu JWT kedaluwarsa.
const RECHECK_MS = 5 * 60_000;

// Mode maintenance developer (Task 35): developer memilih outlet lewat
// /dev/outlets/[id] -> server action menaruh cookie dev_outlet. Callback
// jwt lalu MENYUNTIKKAN outletId ke token, sehingga session.user.outletId
// terisi dan SELURUH halaman owner/kasir (yang memakai nilai itu) bisa
// dibuka developer tanpa perlu mengubah halaman satu per satu.
export const DEV_OUTLET_COOKIE = "dev_outlet";

async function syncDevOutletFromCookie(token: {
  role?: "OWNER" | "KASIR" | "DEVELOPER";
  outletId?: string | null;
}): Promise<void> {
  if (token.role !== "DEVELOPER") return;
  try {
    const store = await cookies();
    const outletId = store.get(DEV_OUTLET_COOKIE)?.value;
    token.outletId = outletId && outletId.length > 0 ? outletId : null;
  } catch {
    // Konteks tanpa cookie store — biarkan token apa adanya. Halaman dev
    // sendiri tidak membaca outletId, jadi ini tidak pernah mengganggu.
  }
}

// Format respons Go konsisten (lihat backend-go/internal/handler/respond.go):
// sukses -> {"success":true,"data":...}
type GoEnvelope<T> = {
  success: boolean;
  data?: T;
  error?: { message: string };
};

type GoOAuthUserData = {
  id?: number;
  name?: string;
  email?: string;
  role?: string;
  outlet_id?: number | null;
  photo_version?: number;
};

type GoOAuthLoginData = {
  token?: string;
  user?: GoOAuthUserData;
};

function mapGoRole(role: string | undefined): "OWNER" | "KASIR" | "DEVELOPER" {
  switch (role) {
    case "OWNER":
      return "OWNER";
    case "CASHIER":
      return "KASIR";
    case "DEVELOPER":
      return "DEVELOPER";
    default:
      throw new Error("Role dari backend tidak valid");
  }
}

function toAuthUser(user: GoOAuthUserData, goToken: string) {
  if (typeof user.id !== "number" || user.id < 1 || !goToken) {
    throw new Error("Data akun backend tidak lengkap");
  }

  return {
    id: String(user.id),
    name: user.name ?? "",
    email: user.email ?? "",
    role: mapGoRole(user.role),
    outletId:
      typeof user.outlet_id === "number" && user.outlet_id > 0
        ? String(user.outlet_id)
        : null,
    photoVersion:
      typeof user.photo_version === "number" && user.photo_version > 0
        ? user.photo_version
        : 0,
    goToken,
  };
}

async function readGoEnvelope<T>(
  response: Response,
): Promise<GoEnvelope<T> | null> {
  return response.json().catch(() => null);
}

async function authenticateOAuth(
  provider: "google" | "apple",
  idToken: string | undefined,
) {
  if (
    typeof idToken !== "string" ||
    idToken.length === 0 ||
    idToken.length > 16 * 1024
  ) {
    throw new Error("ID token OAuth tidak tersedia atau tidak valid");
  }

  const internalKey = process.env.INTERNAL_API_KEY;

  if (!internalKey) {
    throw new Error("INTERNAL_API_KEY belum dikonfigurasi");
  }

  // Jika terdapat cookie penautan, callback ini bukan login baru.
  // Identitas provider sedang ditautkan ke akun yang sudah login.
  const cookieStore = await cookies();
  const pendingLink = cookieStore.get(OAUTH_LINK_COOKIE)?.value;

  if (pendingLink) {
    // Konsumsi cookie sebelum memanggil backend.
    cookieStore.delete(OAUTH_LINK_COOKIE);

    const intent = openOAuthLinkIntent(pendingLink);

    // Jangan pernah mengubah alur penautan menjadi login biasa
    // ketika provider callback tidak cocok.
    if (intent.provider !== provider) {
      throw new Error("Provider callback tidak cocok dengan penautan");
    }

    const linkResponse = await fetch(`${API_URL}/api/v1/auth/oauth/link`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${intent.goToken}`,
        "X-Internal-Key": internalKey,
      },
      body: JSON.stringify({
        provider,
        id_token: idToken,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

    const linkEnvelope = await readGoEnvelope<{
      linked?: boolean;
    }>(linkResponse);

    if (!linkResponse.ok || !linkEnvelope?.data?.linked) {
      throw new Error(
        linkEnvelope?.error?.message ?? "Gagal menghubungkan identitas OAuth",
      );
    }

    // Ambil ulang identitas asli pemilik sesi. Jangan menggunakan
    // identitas profil Google/Apple sebagai identitas akun internal.
    const meResponse = await fetch(`${API_URL}/api/v1/auth/me`, {
      headers: {
        Authorization: `Bearer ${intent.goToken}`,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

    const meEnvelope = await readGoEnvelope<GoOAuthUserData>(meResponse);

    if (!meResponse.ok || !meEnvelope?.data) {
      throw new Error("Gagal membaca kembali profil akun UMKM-OS");
    }

    return toAuthUser(meEnvelope.data, intent.goToken);
  }

  // Jalur login biasa: provider + subject harus sudah terhubung
  // ke akun internal UMKM-OS.
  const loginResponse = await fetch(`${API_URL}/api/v1/auth/oauth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Internal-Key": internalKey,
    },
    body: JSON.stringify({
      provider,
      id_token: idToken,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });

  const loginEnvelope = await readGoEnvelope<GoOAuthLoginData>(loginResponse);

  if (!loginResponse.ok) {
    if (loginResponse.status === 409) {
      throw new Error("OAUTH_IDENTITY_NOT_LINKED");
    }

    if (loginResponse.status === 403) {
      throw new Error("OAUTH_ACCOUNT_DISABLED");
    }

    throw new Error(loginEnvelope?.error?.message ?? "Login OAuth gagal");
  }

  const data = loginEnvelope?.data;

  if (!data?.token || !data.user) {
    throw new Error("Respons login OAuth dari backend tidak lengkap");
  }

  return toAuthUser(data.user, data.token);
}

export const {
  handlers,
  auth,
  signIn,
  signOut,
  // v2.4.1: suntik data segar ke token sesi DARI server action
  // (setelah unggah/hapus foto & simpan profil) — dipakai
  // app/account/actions.ts supaya navbar semua halaman langsung
  // mengikuti tanpa menunggu jwt-recheck 5 menit.
  unstable_update,
} = NextAuth({
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  // Apple mengirim callback lintas situs sebagai POST form_post. Cookie
  // state/nonce/PKCE harus ikut pada POST tersebut. Secure=true wajib
  // untuk SameSite=None; localhost tetap digunakan untuk pengembangan.
  cookies: {
    state: {
      name: "umkm-authjs.state",
      options: {
        httpOnly: true,
        sameSite: oauthCheckCookieSameSite,
        path: "/",
        secure: secureAuthCookies,
        maxAge: 15 * 60,
      },
    },
    nonce: {
      name: "umkm-authjs.nonce",
      options: {
        httpOnly: true,
        sameSite: oauthCheckCookieSameSite,
        path: "/",
        secure: secureAuthCookies,
      },
    },
    pkceCodeVerifier: {
      name: "umkm-authjs.pkce.code_verifier",
      options: {
        httpOnly: true,
        sameSite: oauthCheckCookieSameSite,
        path: "/",
        secure: secureAuthCookies,
        maxAge: 15 * 60,
      },
    },
  },
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      authorize: async (credentials) => {
        const email = credentials?.email;
        const password = credentials?.password;
        if (typeof email !== "string" || typeof password !== "string") {
          return null;
        }

        // Semua pemeriksaan (email terdaftar, password, akun aktif) dan
        // pencatatannya dilakukan Go — konsol backend-go adalah tempat
        // lihat gagal-berhasilnya login.
        let res: Response;
        try {
          res = await fetch(`${API_URL}/api/v1/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: email.trim(), password }),
            cache: "no-store",
          });
        } catch {
          // Backend tidak terjangkau — perlakukan seperti login gagal.
          return null;
        }
        if (!res.ok) return null;

        const json = (await res.json()) as GoEnvelope<{
          token?: string;
          user?: {
            id?: number;
            name?: string;
            email?: string;
            role?: string;
            outlet_id?: number | null;
            photo_version?: number;
          };
        }>;
        const goToken = json.data?.token;
        const user = json.data?.user;
        if (typeof goToken !== "string" || !user) return null;

        // Role dan outlet selalu berasal dari backend Go. Role yang tidak
        // dikenal ditolak, bukan diam-diam dipetakan menjadi OWNER.
        try {
          return toAuthUser(user, goToken);
        } catch {
          return null;
        }
      },
    }),

    ...(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET
      ? [
          Google({
            clientId: process.env.AUTH_GOOGLE_ID,
            clientSecret: process.env.AUTH_GOOGLE_SECRET,
            authorization: {
              params: { scope: "openid email profile" },
            },
            checks: ["pkce", "state", "nonce"],
          }),
        ]
      : []),

    ...(process.env.AUTH_APPLE_ID && process.env.AUTH_APPLE_SECRET
      ? [
          Apple({
            clientId: process.env.AUTH_APPLE_ID,
            clientSecret: process.env.AUTH_APPLE_SECRET,
            // Apple menggunakan form_post ketika scope name/email diminta.
            // Cookie pemeriksaan di bawah memakai SameSite=None + Secure.
            checks: ["state", "nonce"],
          }),
        ]
      : []),
  ],
  callbacks: {
    // Validasi identitas provider dilakukan di callback signIn, bukan di
    // provider.profile. Dengan begitu, kegagalan bisnis dari backend (mis.
    // identitas belum ditautkan / HTTP 409) bisa diarahkan ke halaman login
    // dengan pesan yang ramah, bukan menjadi OAuthProfileParseError.
    async signIn({ user, account }) {
      if (
        !account ||
        (account.provider !== "google" && account.provider !== "apple")
      ) {
        return true;
      }

      // Simpan status ini sebelum authenticateOAuth mengonsumsi cookie link.
      const pendingLink = (await cookies()).get(OAUTH_LINK_COOKIE)?.value;

      try {
        const goUser = await authenticateOAuth(
          account.provider,
          account.id_token,
        );

        // jwt() dipanggil setelah signIn() dan memakai objek user yang sama.
        // Ganti seluruh identitas OAuth sementara dengan akun yang diberikan Go.
        Object.assign(user, goUser);
        return true;
      } catch (error) {
        const reason = error instanceof Error ? error.message : "";

        if (pendingLink) {
          return "/account?oauth_link=error";
        }
        if (reason === "OAUTH_IDENTITY_NOT_LINKED") {
          return "/login?error=OAuthIdentityNotLinked";
        }
        if (reason === "OAUTH_ACCOUNT_DISABLED") {
          return "/login?error=OAuthAccountDisabled";
        }
        return "/login?error=OAuthLoginFailed";
      }
    },

    async jwt({ token, user, trigger, session }) {
      if (user) {
        // Jalur sign-in: identitas segar dari authorize().
        token.id = user.id;
        token.role = user.role;
        token.outletId = user.outletId ?? null;
        token.goToken = user.goToken;
        token.photoVersion = user.photoVersion ?? 0;
        token.checkedAt = Date.now();
        return token;
      }
      // v2.4.1 — suntikan dari server action (unstable_update): data
      // segar masuk ke token sesi INI tanpa menunggu recheck 5 menit
      // atau login ulang. Dipakai setelah unggah/hapus foto profil &
      // simpan identitas: navbar SEMUA halaman langsung mengikuti.
      if (trigger === "update" && session) {
        const perubahan = (
          session as {
            user?: { photoVersion?: number; name?: string; email?: string };
          }
        ).user;
        if (perubahan) {
          if (typeof perubahan.photoVersion === "number") {
            token.photoVersion = perubahan.photoVersion;
          }
          if (typeof perubahan.name === "string" && perubahan.name.length > 0) {
            token.name = perubahan.name;
          }
          if (
            typeof perubahan.email === "string" &&
            perubahan.email.length > 0
          ) {
            token.email = perubahan.email;
          }
        }
        await syncDevOutletFromCookie(token);
        return token;
      }
      // Jalur permintaan biasa: cukup satu panggilan /auth/me per 5 menit per sesi.
      const last = typeof token.checkedAt === "number" ? token.checkedAt : 0;
      if (Date.now() - last < RECHECK_MS) {
        // Mode maintenance harus berefek SEGERA (masuk/keluar), jadi
        // cookie dibaca di SETIAP permintaan — bukan hanya tiap 5 menit.
        await syncDevOutletFromCookie(token);
        return token;
      }
      token.checkedAt = Date.now();
      if (typeof token.goToken === "string" && token.goToken.length > 0) {
        try {
          const res = await fetch(`${API_URL}/api/v1/auth/me`, {
            headers: { Authorization: `Bearer ${token.goToken}` },
            cache: "no-store",
          });
          if (res.status === 401 || res.status === 403) {
            // Akun sudah tidak sah (dinonaktifkan / token mati):
            // putus sesi — Auth.js menghapus cookie, guard fail-closed.
            return null;
          }
          if (res.ok) {
            const json = (await res.json()) as GoEnvelope<{
              id?: number;
              name?: string;
              email?: string;
              role?: string;
              outlet_id?: number | null;
              photo_version?: number;
            }>;
            const freshRole = json.data?.role;
            if (
              freshRole === "OWNER" ||
              freshRole === "CASHIER" ||
              freshRole === "DEVELOPER"
            ) {
              token.role =
                freshRole === "CASHIER"
                  ? "KASIR"
                  : freshRole === "DEVELOPER"
                    ? "DEVELOPER"
                    : "OWNER";
            }
            // v2.2.0: nama & email ikut disinkronkan — pemilik mengubah
            // profilnya di halaman Profil Saya, navbar semua halaman
            // menyusul otomatis (maks 5 menit) tanpa login ulang.
            if (
              typeof json.data?.name === "string" &&
              json.data.name.length > 0
            ) {
              token.name = json.data.name;
            }
            if (
              typeof json.data?.email === "string" &&
              json.data.email.length > 0
            ) {
              token.email = json.data.email;
            }
            token.photoVersion =
              typeof json.data?.photo_version === "number" &&
              json.data.photo_version > 0
                ? json.data.photo_version
                : 0;
            // v2.0.0: ikatan outlet disinkronkan segar — re-bind akun di
            // konsol dev berlaku maksimal 5 menit tanpa login ulang.
            // (Developer tetap di-suntik ulang lewat cookie dev_outlet
            // setelah blok ini — mode maintenance selalu menang.)
            if (token.role !== "DEVELOPER") {
              token.outletId =
                typeof json.data?.outlet_id === "number" &&
                json.data.outlet_id > 0
                  ? String(json.data.outlet_id)
                  : null;
            }
          }
        } catch {
          // Backend tidak terjangkau: biarkan sesi tetap hidup — warung
          // harus tetap bisa jualan; recheck berikutnya menyinkronkan lagi.
        }
      }
      // Mode maintenance developer tetap disuntikkan ulang tiap
      // permintaan lewat cookie dev_outlet (kalau sedang aktif).
      await syncDevOutletFromCookie(token);
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as "OWNER" | "KASIR" | "DEVELOPER";
        session.user.outletId = token.outletId ?? null;
        // Token backend-go untuk server action / server component yang
        // memanggil API Go (produk POS, checkout, dll).
        session.user.goToken = token.goToken;
        // Versi foto profil (v2.2.0) untuk avatar navbar.
        session.user.photoVersion =
          typeof token.photoVersion === "number" ? token.photoVersion : 0;
      }
      return session;
    },
  },
});
