// Japanese examples: JMdict first, then Tatoeba. Other languages: Tatoeba only.
// Deploy: npx supabase functions deploy example-search --project-ref tivtyjnxzbzrqqvhnnjo --yes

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
  id: string;
  text: string;
  reading: string;
  translation: string;
  translationEn: string;
  source: string;
  owner: string;
  license: string;
  url: string;
  tatoebaId: string;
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
  return raw
    .replace(/\[([^|\]]+)\|([^\]]+)\]/g, (_m, _kanji, yomi) => String(yomi).replace(/\|/g, ""))
    .replace(/[\[\]]/g, "")
    .trim();
}

function pickTranslation(list: unknown, lang: string): string {
  const arr = Array.isArray(list) ? list as Array<Record<string, unknown>> : [];
  const usable = arr.filter((t) => t && !t.is_unapproved && String(t.text || "").trim());
  const hit = usable.find((t) => t.lang === lang && t.is_direct) || usable.find((t) => t.lang === lang);
  return hit ? String(hit.text).trim() : "";
}

function meaningScore(gloss: string, meaningEn: string): number {
  const g = gloss.toLowerCase();
  const m = meaningEn.toLowerCase().trim();
  if (!m || !g) return 0;
  if (g.includes(m) || m.includes(g)) return 3;
  const words = m.split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  return words.some((w) => g.includes(w)) ? 2 : 0;
}

function admin() {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
}

async function cacheGet(key: string): Promise<unknown | null> {
  try {
    const { data } = await admin().from("api_search_cache").select("payload, expires_at").eq("cache_key", key).maybeSingle();
    if (!data) return null;
    if (new Date(data.expires_at).getTime() < Date.now()) return null;
    return data.payload;
  } catch (_) {
    return null;
  }
}

async function cacheSet(key: string, payload: unknown) {
  try {
    await admin().from("api_search_cache").upsert({
      cache_key: key,
      payload,
      expires_at: new Date(Date.now() + TTL_MS).toISOString(),
    });
  } catch (_) { /* best-effort */ }
}

async function tatoebaGet(path: string): Promise<{ status: number; data: unknown }> {
  const res = await fetch(`https://api.tatoeba.org${path}`, {
    headers: { Accept: "application/json", "User-Agent": "my-vocabulary-example-search/1.0" },
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

async function tatoebaReading(id: string): Promise<string> {
  if (!id) return "";
  const cacheKey = `tatoeba-reading:${id}`;
  const cached = await cacheGet(cacheKey);
  if (cached && typeof cached === "object" && "reading" in (cached as object)) {
    return String((cached as { reading?: string }).reading || "");
  }
  const res = await tatoebaGet(`/v1/sentences/${encodeURIComponent(id)}?include=transcriptions`);
  if (res.status !== 200 || !res.data || typeof res.data !== "object") return "";
  const row = (res.data as { data?: Record<string, unknown> }).data || res.data as Record<string, unknown>;
  const reading = readingFromTranscriptions(row.transcriptions);
  await cacheSet(cacheKey, { reading });
  return reading;
}

async function searchJmdict(term: string, reading: string, pos: string, meaningEn: string): Promise<Hit[]> {
  const sb = admin();
  let q = sb.from("jmdict_examples").select("ent_seq, forms, readings, sentence, sentence_en, gloss, pos, tatoeba_id, char_len").contains("forms", [term]).limit(40);
  const { data, error } = await q;
  if (error || !Array.isArray(data)) return [];
  const rows = data.filter((row) => {
    const readings = Array.isArray(row.readings) ? row.readings.map(String) : [];
    const forms = Array.isArray(row.forms) ? row.forms.map(String) : [];
    if (reading && !readings.includes(reading) && !forms.includes(reading)) return false;
    return true;
  });
  rows.sort((a, b) => {
    const score = (row: typeof a) =>
      meaningScore(String(row.gloss || ""), meaningEn) * 10
      + (pos && String(row.pos || "") === pos ? 3 : 0)
      - Math.min(Number(row.char_len) || 0, 80) / 100;
    return score(b) - score(a);
  });
  const seen = new Set<string>();
  const picked = [];
  for (const row of rows) {
    const key = String(row.tatoeba_id || row.sentence);
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(row);
    if (picked.length >= 5) break;
  }
  const hits: Hit[] = [];
  for (const row of picked) {
    const tatoebaId = String(row.tatoeba_id || "");
    hits.push({
      id: tatoebaId || `jmdict:${row.ent_seq}:${row.sentence}`,
      text: String(row.sentence || ""),
      reading: await tatoebaReading(tatoebaId),
      translation: "",
      translationEn: String(row.sentence_en || ""),
      source: "jmdict",
      owner: "JMdict / EDRDG",
      license: "CC BY-SA 4.0",
      url: tatoebaId ? `https://tatoeba.org/en/sentences/show/${tatoebaId}` : "https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project",
      tatoebaId,
      isNative: false,
    });
  }
  return hits;
}

function mapTatoeba(data: unknown, native: boolean, term: string, reading: string): Hit[] {
  const rows = Array.isArray((data as { data?: unknown })?.data) ? (data as { data: Record<string, unknown>[] }).data : [];
  return rows.map((row) => {
    const id = String(row.id || "");
    const text = String(row.text || "").trim();
    const tr = readingFromTranscriptions(row.transcriptions);
    return {
      id,
      text,
      reading: tr,
      translation: pickTranslation(row.translations, "vie"),
      translationEn: pickTranslation(row.translations, "eng"),
      source: "tatoeba",
      owner: String(row.owner || ""),
      license: String(row.license || "CC BY 2.0 FR"),
      url: id ? `https://tatoeba.org/en/sentences/show/${id}` : "https://tatoeba.org",
      tatoebaId: id,
      isNative: native,
      _ok: (!term || text.includes(term) || (!!reading && text.includes(reading)))
        && (!reading || !tr || tr.includes(reading)),
    };
  }).filter((h) => h.id && h.text && h._ok).map(({ _ok, ...hit }) => hit);
}

async function searchTatoeba(opts: {
  lang3: string;
  q: string;
  term: string;
  reading: string;
  japanese: boolean;
}): Promise<{ status: number; hits: Hit[] }> {
  const base: Record<string, string> = {
    lang: opts.lang3,
    q: opts.q,
    sort: "relevance",
    limit: "8",
    is_unapproved: "no",
    "showtrans:lang": "vie,eng",
    include: "transcriptions",
    word_count: opts.japanese ? "-24" : "-16",
  };
  const run = async (native: boolean) => {
    const u = new URL("https://api.tatoeba.org/v1/sentences");
    const params = native ? { ...base, is_native: "yes" } : base;
    Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
    const res = await fetch(u.toString(), {
      headers: { Accept: "application/json", "User-Agent": "my-vocabulary-example-search/1.0" },
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, hits: res.status === 200 ? mapTatoeba(data, native, opts.japanese ? opts.term : "", opts.japanese ? opts.reading : "") : [] };
  };

  let native = await run(true);
  if (native.status === 429) return native;
  let hits = native.hits;
  if (hits.length < 3) {
    const any = await run(false);
    if (any.status === 429) return any;
    if (any.status !== 200 && !hits.length) return any;
    const seen = new Set(hits.map((h) => h.id));
    for (const h of any.hits) {
      if (!seen.has(h.id)) hits.push(h);
    }
  }
  hits.sort((a, b) => [...a.text].length - [...b.text].length);
  return { status: 200, hits: hits.slice(0, 5) };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = new URL(req.url);
    const term = (url.searchParams.get("q") || "").trim().slice(0, 80);
    const lang = (url.searchParams.get("lang") || "").trim().toLowerCase();
    const reading = (url.searchParams.get("reading") || "").trim().slice(0, 80);
    const pos = (url.searchParams.get("pos") || "").trim().toLowerCase().slice(0, 20);
    const meaningEn = (url.searchParams.get("meaningEn") || "").trim().slice(0, 80);
    const lang3 = iso3(lang);
    if (!term) return Response.json({ error: "missing_q" }, { status: 400, headers: cors });
    if (!lang3) return Response.json({ error: "unsupported_lang" }, { status: 400, headers: cors });

    const cacheKey = `examples:${lang3}:${term}:${reading}:${pos}:${meaningEn}`.toLowerCase();
    const cached = await cacheGet(cacheKey);
    if (cached) return Response.json({ ok: true, cached: true, ...(cached as object) }, { headers: cors });

    const japanese = lang3 === "jpn";
    let hits: Hit[] = [];
    if (japanese) hits = await searchJmdict(term, reading, pos, meaningEn);

    if (hits.length < 3) {
      const q = japanese
        ? (reading ? `@text "${term}" @transcription ${reading}` : `"${term}"`)
        : term;
      const tatoeba = await searchTatoeba({ lang3, q, term, reading, japanese });
      if (tatoeba.status === 429) {
        return Response.json({ error: "rate_limited" }, { status: 429, headers: cors });
      }
      if (tatoeba.status !== 200 && !hits.length) {
        return Response.json({ error: "upstream", status: tatoeba.status }, { status: 502, headers: cors });
      }
      const seen = new Set(hits.map((h) => h.tatoebaId || h.text));
      for (const h of tatoeba.hits) {
        if (seen.has(h.tatoebaId || h.text)) continue;
        hits.push(h);
        if (hits.length >= 5) break;
      }
    }

    const payload = { q: term, lang: lang3, hits: hits.slice(0, 5), needAi: hits.length === 0 };
    await cacheSet(cacheKey, payload);
    return Response.json({ ok: true, cached: false, ...payload }, { headers: cors });
  } catch (e) {
    console.error("example-search error", e);
    return Response.json({ error: "server", message: String((e as Error)?.message || e) }, { status: 500, headers: cors });
  }
});
