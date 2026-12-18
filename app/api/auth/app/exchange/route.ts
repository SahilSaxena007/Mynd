import { openAppCode } from "@/lib/app-sign-in";

export const dynamic = "force-dynamic";

// B2: the Android app trades the code from mynd://signed-in, plus the verifier only it holds, for
// its session token. Before sign-in, so no owner scope; it reads no vault data.
export async function POST(req: Request) {
  let input: unknown;
  try { input = await req.json(); } catch { return Response.json({ error: "Invalid JSON." }, { status: 400 }); }
  const { code, verifier } = (input && typeof input === "object" ? input : {}) as { code?: unknown; verifier?: unknown };
  if (typeof code !== "string" || typeof verifier !== "string" || code.length > 2048) {
    return Response.json({ error: "Expected code and verifier." }, { status: 400 });
  }
  const token = openAppCode(code, verifier);
  if (!token) return Response.json({ error: "Sign-in expired. Try again." }, { status: 400 });
  return Response.json({ token }, { headers: { "Cache-Control": "no-store" } });
}
