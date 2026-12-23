// Pixabay image search. API key stays in Supabase secrets (PIXABAY_API_KEY).
// Cache 24h. Deploy: npx supabase functions deploy pixabay-search --project-ref tivtyjnxzbzrqqvhnnjo --yes

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

const PIXABAY_LANGS = new Set([
  "cs", "da", "de", "en", "es", "fr", "id", "it", "hu", "nl", "no", "pl", "pt", "ro",
  "sk", "fi", "sv", "tr", "vi", "th", "bg", "ru", "el", "ja", "ko", "zh",
]);

const TTL_MS = 24 * 60 * 60 * 1000;

function pixabayLang(raw: string): string {
  const c = String(raw || "").trim().toLowerCase().split(/[-_]/)[0];
  return PIXABAY_LANGS.has(c) ? c : "en";
}

function to340(url: string): string {
  return String(url || "").replace(/_640(\.[a-zA-Z]+)?(\?.*)?$/, "_340$1$2");
}

async function cacheGet(key: string): Promise<unknown | null> {
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data } = await sb.from("api_search_cache").select("payload, expires_at").eq("cache_key", key).maybeSingle();
    if (!data) return null;
    if (new Date(data.expires_at).getTime() < Date.now()) return null;
    return data.payload;
  } catch (_) {
    return null;
  }
}

async function cacheSet(key: string, payload: unknown) {
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    await sb.from("api_search_cache").upsert({
      cache_key: key,
      payload,
      expires_at: new Date(Date.now() + TTL_MS).toISOString(),
    });
  } catch (_) { /* cache is best-effort */ }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const apiKey = Deno.env.get("PIXABAY_API_KEY") || "";
    if (!apiKey) {
      return Response.json({ error: "missing_key", message: "PIXABAY_API_KEY is not set" }, { status: 500, headers: cors });
    }

    const url = new URL(req.url);
    const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
    const lang = pixabayLang(url.searchParams.get("lang") || "en");
    if (!q) {
      return Response.json({ error: "missing_q", message: "Query q is required" }, { status: 400, headers: cors });
    }

    const cacheKey = `pixabay:${lang}:${q.toLowerCase()}`;
    const cached = await cacheGet(cacheKey);
    if (cached) {
      return Response.json({ ok: true, cached: true, ...(cached as object) }, { headers: cors });
    }

    const pix = new URL("https://pixabay.com/api/");
    pix.searchParams.set("key", apiKey);
    pix.searchParams.set("q", q);
    pix.searchParams.set("lang", lang);
    pix.searchParams.set("safesearch", "true");
    pix.searchParams.set("image_type", "photo");
    pix.searchParams.set("per_page", "8");
    pix.searchParams.set("page", "1");

    const res = await fetch(pix.toString(), { headers: { Accept: "application/json" } });
    if (res.status === 429) {
      return Response.json(
        { error: "rate_limited", message: "Pixabay rate limit exceeded" },
        { status: 429, headers: cors },
      );
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.error("pixabay upstream", res.status, text.slice(0, 200));
      return Response.json({ error: "upstream", status: res.status }, { status: 502, headers: cors });
    }

    const data = await res.json();
    const hits = (Array.isArray(data?.hits) ? data.hits : []).slice(0, 8).map((h: Record<string, unknown>) => ({
      id: h.id,
      tags: h.tags || "",
      user: h.user || "",
      pageURL: h.pageURL || "",
      previewURL: h.previewURL || "",
      downloadURL: to340(String(h.webformatURL || h.previewURL || "")),
      width: h.webformatWidth || h.previewWidth || 0,
      height: h.webformatHeight || h.previewHeight || 0,
    }));

    const payload = { q, lang, total: data?.totalHits || hits.length, hits };
    await cacheSet(cacheKey, payload);
    return Response.json({ ok: true, cached: false, ...payload }, { headers: cors });
  } catch (e) {
    console.error("pixabay-search error", e);
    return Response.json({ error: "server", message: String((e as Error)?.message || e) }, { status: 500, headers: cors });
  }
});
