// Tatoeba sentence search via official API v1. Cache 24h. No API key required.
// Deploy: npx supabase functions deploy tatoeba-search --project-ref tivtyjnxzbzrqqvhnnjo --yes

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

const ISO3: Record<string, string> = {
  en: "eng", ja: "jpn", vi: "vie", zh: "cmn", ko: "kor", fr: "fra", de: "deu",
  es: "spa", pt: "por", it: "ita", ru: "rus", ar: "ara", th: "tha", id: "ind",
  ms: "msa", hi: "hin", tr: "tur", nl: "nld", pl: "pol", sv: "swe", no: "nob",
  da: "dan", fi: "fin", el: "ell", he: "heb", cs: "ces", ro: "ron", hu: "hun",
  uk: "ukr", tl: "tgl",
};

const TTL_MS = 24 * 60 * 60 * 1000;

type Hit = {
  id: number;
  text: string;
  reading: string;
  translation: string;
  translationLang: string;
  owner: string;
  license: string;
  url: string;
  isNative: boolean;
};

function iso3(raw: string): string | null {
  const c = String(raw || "").trim().toLowerCase().split(/[-_]/)[0];
  if (!c || c === "und") return null;
  if (ISO3[c]) return ISO3[c];
  if (/^[a-z]{3}$/.test(c)) return c;
  return null;
}

function readingFromTranscriptions(list: unknown): string {
  if (!Array.isArray(list)) return "";
  const hit = list.find((t) => t && typeof t === "object" && (t as { needsReview?: boolean }).needsReview === false)
    || list.find((t) => t && typeof t === "object");
  if (!hit || typeof hit !== "object") return "";
  const row = hit as { text?: string; needsReview?: boolean };
  if (row.needsReview === true) return "";
  const raw = String(row.text || "").trim();
  if (!raw) return "";
  // Tatoeba furigana markup: [漢字|かな] or [漢字|こ|ばん] → かな (source reading, not generated)
  return raw
    .replace(/\[([^|\]]+)\|([^\]]+)\]/g, (_m, _kanji, yomi) => String(yomi).replace(/\|/g, ""))
    .replace(/[\[\]]/g, "")
    .trim();
}

function pickTranslation(list: unknown): { text: string; lang: string } {
  const arr = Array.isArray(list) ? list as Array<Record<string, unknown>> : [];
  const usable = arr.filter((t) => t && !t.is_unapproved && String(t.text || "").trim());
  const vie = usable.find((t) => t.lang === "vie" && t.is_direct) || usable.find((t) => t.lang === "vie");
  if (vie) return { text: String(vie.text).trim(), lang: "vie" };
  return { text: "", lang: "" };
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
  } catch (_) { /* best-effort */ }
}

async function searchTatoeba(params: Record<string, string>): Promise<{ status: number; data: unknown }> {
  const u = new URL("https://api.tatoeba.org/v1/sentences");
  Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
  const res = await fetch(u.toString(), {
    headers: { Accept: "application/json", "User-Agent": "my-vocabulary-tatoeba-search/1.0" },
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

function mapHits(data: unknown, native: boolean): Hit[] {
  const rows = Array.isArray((data as { data?: unknown })?.data) ? (data as { data: Record<string, unknown>[] }).data : [];
  return rows.map((row) => {
    const tr = pickTranslation(row.translations);
    const id = Number(row.id);
    return {
      id,
      text: String(row.text || "").trim(),
      reading: readingFromTranscriptions(row.transcriptions),
      translation: tr.text,
      translationLang: tr.lang,
      owner: String(row.owner || ""),
      license: String(row.license || "CC BY 2.0 FR"),
      url: id ? `https://tatoeba.org/en/sentences/show/${id}` : "https://tatoeba.org",
      isNative: native,
    };
  }).filter((h) => h.id && h.text);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const url = new URL(req.url);
    const q = (url.searchParams.get("q") || "").trim().slice(0, 80);
    const lang3 = iso3(url.searchParams.get("lang") || "");
    if (!q) return Response.json({ error: "missing_q" }, { status: 400, headers: cors });
    if (!lang3) return Response.json({ error: "unsupported_lang", message: "Deck language is not mapped for Tatoeba" }, { status: 400, headers: cors });

    const cacheKey = `tatoeba:${lang3}:${q.toLowerCase()}`;
    const cached = await cacheGet(cacheKey);
    if (cached) return Response.json({ ok: true, cached: true, ...(cached as object) }, { headers: cors });

    const base = {
      lang: lang3,
      q,
      sort: "relevance",
      limit: "8",
      is_unapproved: "no",
      "showtrans:lang": "vie,eng",
      include: "transcriptions",
      word_count: "-16",
    };

    let native = true;
    let res = await searchTatoeba({ ...base, is_native: "yes" });
    if (res.status === 429) {
      return Response.json({ error: "rate_limited", message: "Tatoeba rate limit exceeded" }, { status: 429, headers: cors });
    }
    let hits = res.status === 200 ? mapHits(res.data, true) : [];
    if (hits.length < 3) {
      native = false;
      res = await searchTatoeba(base);
      if (res.status === 429) {
        return Response.json({ error: "rate_limited", message: "Tatoeba rate limit exceeded" }, { status: 429, headers: cors });
      }
      if (res.status !== 200) {
        return Response.json({ error: "upstream", status: res.status }, { status: 502, headers: cors });
      }
      const extra = mapHits(res.data, false);
      const seen = new Set(hits.map((h) => h.id));
      for (const h of extra) {
        if (!seen.has(h.id)) hits.push(h);
      }
    }

    hits = hits.slice(0, 5);
    const payload = { q, lang: lang3, hits, preferredNative: native && hits.some((h) => h.isNative) };
    await cacheSet(cacheKey, payload);
    return Response.json({ ok: true, cached: false, ...payload }, { headers: cors });
  } catch (e) {
    console.error("tatoeba-search error", e);
    return Response.json({ error: "server", message: String((e as Error)?.message || e) }, { status: 500, headers: cors });
  }
});
