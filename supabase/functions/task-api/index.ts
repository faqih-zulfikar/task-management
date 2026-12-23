/**
 * Supabase Edge Function "task-api": pengganti backend Google Apps Script.
 * Halaman di GitHub Pages memanggil POST https://<ref>.supabase.co/functions/v1/task-api/<fungsi>
 * dengan body { args: [...] } dan header X-Session (token login).
 *
 * app.js adalah hasil bundel src/ (npm run build). Jangan diedit langsung.
 * Variabel yang dipakai:
 *   SUPABASE_DB_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  disediakan otomatis oleh Supabase
 *   ALLOWED_ORIGINS  asal halaman yang diizinkan, dipisah koma (diisi npm run deploy)
*   TASK_STORAGE_KEY secret key untuk unggah ke Storage (diisi npm run deploy dari SUPABASE_SECRET_KEY)
 *   SUPER_ADMINS     username tambahan yang mendapat akses Super Admin, dipisah koma (opsional)
 */
import { Buffer } from "node:buffer";
(globalThis as Record<string, unknown>).Buffer ??= Buffer;
import pg from "pg";
import app from "./app.js";

const { store, api } = app as {
  store: { connect: (Pool: unknown, config: Record<string, unknown>) => void };
  api: {
    call: (name: string, args: unknown[], token: string) => Promise<unknown>;
    configure: (c: Record<string, unknown>) => void;
    names: string[];
  };
};

const ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") || "")
  .split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
const MAX_BODY = 12 * 1024 * 1024;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";

store.connect(pg.Pool, { connectionString: Deno.env.get("SUPABASE_DB_URL"), max: 3, idleTimeoutMillis: 20000 });
api.configure({
  storageUrl: SUPABASE_URL,
  storageKey: Deno.env.get("TASK_STORAGE_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "",
  projectRef: (SUPABASE_URL.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/) || [])[1] || "",
  googleClientId: Deno.env.get("GOOGLE_CLIENT_ID") || "",
  vapidPublicKey: Deno.env.get("VAPID_PUBLIC_KEY") || "",
  vapidPrivateKey: Deno.env.get("VAPID_PRIVATE_KEY") || "",
  vapidSubject: Deno.env.get("VAPID_SUBJECT") || "",
  superAdmins: (Deno.env.get("SUPER_ADMINS") || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
});

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") || "";
  const allowed = ORIGINS.includes(origin);
  const cors: Record<string, string> = allowed
    ? {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "content-type, x-session",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin",
    }
    : { "Vary": "Origin" };
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });

  if (req.method === "OPTIONS") return new Response(null, { status: allowed ? 204 : 403, headers: cors });
  if (!allowed) return json(403, { error: "Asal halaman tidak diizinkan." });
  if (req.method !== "POST") return json(405, { error: "Metode tidak didukung." });

  const fn = decodeURIComponent(new URL(req.url).pathname.split("/").pop() || "");
  if (!api.names.includes(fn)) return json(404, { error: "Fungsi tidak dikenal." });

  const raw = await req.text();
  if (raw.length > MAX_BODY) return json(413, { error: "Data terlalu besar (maksimal sekitar 8 MB per file)." });
  let args: unknown;
  try { args = JSON.parse(raw).args; } catch { args = null; }
  if (!Array.isArray(args)) return json(400, { error: "Permintaan tidak valid." });

  try {
    return json(200, await api.call(fn, args, req.headers.get("x-session") || ""));
  } catch (err) {
    const e = err as { expose?: boolean; message?: string };
    if (e && e.expose) return json(400, { error: e.message });
    console.error(err);
    if (Deno.env.get("DEBUG_ERRORS") === "1") return json(500, { error: String(e && e.message || err) });
    return json(500, { error: "Permintaan gagal diproses." });
  }
});
