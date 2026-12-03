import { auth } from "@/lib/auth";
import { withOutletParam } from "@/lib/api";

// PROXY GO (v1.10.0 run-16, audit agen-3 #2/#4): komponen CLIENT tidak
// lagi memegang goToken mentah dan tidak lagi memanggil backend Go
// lintas-origin dari browser. Route handler server ini satu pintu:
// token diambil dari SESI NextAuth di server, header Authorization
// dibangun di sini, browser hanya melihat responsnya.
//
// Pemakaian: fetch("/api/go/v1/kasir/parkir") — path setelah /api/go
// dipetakan ke /api/v1 di backend (v1 tak perlu ditulis dua kali).
// Query string ikut diteruskan.

const API = process.env.API_URL ?? "http://localhost:8080";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  return proxyGo(req, (await params).path ?? []);
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  return proxyGo(req, (await params).path ?? []);
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  return proxyGo(req, (await params).path ?? []);
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  return proxyGo(req, (await params).path ?? []);
}

async function proxyGo(req: Request, path: string[]): Promise<Response> {
  const session = await auth();
  const token = session?.user?.goToken ?? "";
  if (!token) {
    return Response.json(
      { success: false, error: { message: "Sesi berakhir — login ulang." } },
      { status: 401 },
    );
  }
  // scope outlet developer ikut terkirim (cookie dev_outlet dibaca
  // server-side — sama seperti goFetch).
  let scoped = "/api/v1/" + path.map((s) => encodeURIComponent(s)).join("/");
  const url = new URL(req.url);
  if (url.search) {
    scoped += url.search;
  }
  try {
    const cookieStore = await import("next/headers").then((m) => m.cookies());
    scoped = withOutletParam(scoped, cookieStore.get("dev_outlet")?.value);
  } catch {
    // tanpa cookie store: teruskan apa adanya
  }
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  let body: string | undefined;
  if (req.method !== "GET" && req.method !== "HEAD") {
    body = await req.text();
    if (body) {
      headers["Content-Type"] = req.headers.get("Content-Type") ?? "application/json";
    }
  }
  try {
    const res = await fetch(`${API}${scoped}`, {
      method: req.method,
      headers,
      body,
      cache: "no-store",
    });
    const teks = await res.text();
    return new Response(teks, {
      status: res.status,
      headers: { "Content-Type": res.headers.get("Content-Type") ?? "application/json" },
    });
  } catch {
    return Response.json(
      { success: false, error: { message: "Backend tidak merespons." } },
      { status: 502 },
    );
  }
}
