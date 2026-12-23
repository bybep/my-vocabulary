// Gemini example generation / Vietnamese translation. Key stays in secrets.
// Deploy: npx supabase functions deploy example-ai --project-ref tivtyjnxzbzrqqvhnnjo --yes

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MODEL = "gemini-3.5-flash-lite";
const GLOBAL_LIMIT = 400;

type Body = {
  mode?: string;
  term?: string;
  reading?: string;
  pos?: string;
  meaningVi?: string;
  meaningEn?: string;
  sentence?: string;
};

function admin() {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

async function actorId(req: Request): Promise<{ signedIn: boolean; id: string }> {
  const auth = req.headers.get("Authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || "";
  if (token && token !== anon) {
    try {
      const sb = createClient(Deno.env.get("SUPABASE_URL")!, anon);
      const { data } = await sb.auth.getUser(token);
      if (data?.user?.id) return { signedIn: true, id: `user:${data.user.id}` };
    } catch (_) { /* guest fallback */ }
  }
  const ip = (req.headers.get("x-forwarded-for") || req.headers.get("cf-connecting-ip") || "unknown").split(",")[0].trim();
  return { signedIn: false, id: `guest:${await sha256(ip)}` };
}

async function consume(bucket: string, limit: number): Promise<boolean> {
  const { data, error } = await admin().rpc("consume_ai_example", { p_bucket: bucket, p_limit: limit });
  if (error) {
    console.error("consume_ai_example", error);
    return false;
  }
  return data === true;
}

async function refund(bucket: string) {
  try {
    const sb = admin();
    const { data } = await sb.from("ai_example_usage").select("used").eq("bucket", bucket).maybeSingle();
    if (data && data.used > 0) await sb.from("ai_example_usage").update({ used: data.used - 1 }).eq("bucket", bucket);
  } catch (_) { /* best-effort */ }
}

function parseJson(raw: string): Record<string, unknown> {
  const text = String(raw || "").trim().replace(/^```json\s*|\s*```$/g, "");
  return JSON.parse(text);
}

async function gemini(prompt: string): Promise<string> {
  const key = Deno.env.get("GEMINI_API_KEY") || "";
  if (!key) {
    const err = new Error("missing_key");
    (err as Error & { code?: string }).code = "ai_not_configured";
    throw err;
  }
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.3, responseMimeType: "application/json" },
      }),
    },
  );
  if (res.status === 429) {
    const err = new Error("rate_limited");
    (err as Error & { code?: string }).code = "rate_limited";
    throw err;
  }
  if (!res.ok) {
    console.error("gemini http", res.status, await res.text().catch(() => ""));
    throw new Error("ai_upstream");
  }
  const data = await res.json();
  return String(data?.candidates?.[0]?.content?.parts?.[0]?.text || "");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const day = new Date().toISOString().slice(0, 10);
  let actorBucket = "";
  let globalBucket = "";
  let consumed = false;
  try {
    if (req.method !== "POST") return Response.json({ error: "method" }, { status: 405, headers: cors });
    const body = await req.json().catch(() => ({})) as Body;
    const mode = body.mode === "translate" ? "translate" : "generate";
    const term = String(body.term || "").trim().slice(0, 80);
    const reading = String(body.reading || "").trim().slice(0, 80);
    const pos = String(body.pos || "").trim().slice(0, 40);
    const meaningVi = String(body.meaningVi || "").trim().slice(0, 120);
    const meaningEn = String(body.meaningEn || "").trim().slice(0, 120);
    const sentence = String(body.sentence || "").trim().slice(0, 200);
    if (mode === "generate" && !term) return Response.json({ error: "missing_term" }, { status: 400, headers: cors });
    if (mode === "translate" && !sentence) return Response.json({ error: "missing_sentence" }, { status: 400, headers: cors });

    const actor = await actorId(req);
    const actorLimit = actor.signedIn ? 20 : 5;
    actorBucket = `${actor.id}:${day}`;
    globalBucket = `global:${day}`;
    if (!await consume(globalBucket, GLOBAL_LIMIT)) {
      return Response.json({ error: "rate_limited" }, { status: 429, headers: cors });
    }
    if (!await consume(actorBucket, actorLimit)) {
      await refund(globalBucket);
      return Response.json({ error: "rate_limited" }, { status: 429, headers: cors });
    }
    consumed = true;

    if (mode === "translate") {
      const raw = await gemini(`Translate this Japanese sentence into natural Vietnamese.
Return ONLY JSON: {"translation":"..."}
Sentence: ${sentence}
Do not add notes.`);
      const parsed = parseJson(raw);
      const translation = String(parsed.translation || "").trim();
      if (!translation) throw new Error("empty_ai");
      return Response.json({
        ok: true,
        mode,
        translation,
        source: "ai",
        aiGenerated: true,
        label: "AI tạo, cần kiểm tra",
      }, { headers: cors });
    }

    const raw = await gemini(`Create 3 to 5 short, natural Japanese example sentences for a vocabulary card.
Use the exact word, reading, part of speech, and meaning.
Return ONLY JSON:
{"sentences":[{"text":"...","reading":"...","translation":"..."}]}
Rules:
- text: Japanese sentence containing the word or a natural inflection of it
- reading: hiragana reading of the whole sentence
- translation: natural Vietnamese
- Keep each sentence short
- Do not add romaji or notes
Word: ${term}
Reading: ${reading || "(unknown)"}
Part of speech: ${pos || "(unknown)"}
Vietnamese meaning: ${meaningVi || "(unknown)"}
English meaning: ${meaningEn || "(unknown)"}`);
    const parsed = parseJson(raw);
    const list = Array.isArray(parsed.sentences) ? parsed.sentences as Array<Record<string, unknown>> : [];
    const hits = list.map((row, i) => ({
      id: `ai:${i + 1}`,
      text: String(row.text || "").trim(),
      reading: String(row.reading || "").trim(),
      translation: String(row.translation || "").trim(),
      source: "ai",
      aiGenerated: true,
      owner: "Gemini",
      license: "",
      url: "",
      tatoebaId: "",
    })).filter((h) => h.text).slice(0, 5);
    if (!hits.length) throw new Error("empty_ai");
    return Response.json({ ok: true, mode, hits, label: "AI tạo, cần kiểm tra" }, { headers: cors });
  } catch (e) {
    if (consumed) {
      await refund(actorBucket);
      await refund(globalBucket);
    }
    const code = (e as Error & { code?: string }).code || "";
    const status = code === "rate_limited" ? 429 : code === "ai_not_configured" ? 503 : 500;
    console.error("example-ai error", e);
    return Response.json({ error: code || "server", message: String((e as Error)?.message || e) }, { status, headers: cors });
  }
});
