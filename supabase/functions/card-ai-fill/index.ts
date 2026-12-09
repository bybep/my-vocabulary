// Fills meaning_vi / term_en / reading / pos.
// Prefer OpenAI if OPENAI_API_KEY is set; else free Google Translate (+ romanization).
// Deploy: npx supabase functions deploy card-ai-fill --project-ref tivtyjnxzbzrqqvhnnjo --yes

import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const POS_OK = new Set(["noun", "verb", "adjective", "adverb", "phrase", "other"]);

type Body = {
  term?: string;
  language?: string;
  reading?: string;
  englishHints?: string[];
};

function cleanSuggestion(s: string): string {
  return String(s || "")
    .trim()
    .replace(/^["'“”«»]+|["'“”«»]+$/g, "")
    .replace(/(?:\.{2,}|\u2026)+$/g, "")
    .trim();
}

function normalizePos(raw: string): string {
  const k = String(raw || "").trim().toLowerCase();
  if (POS_OK.has(k)) return k;
  if (/noun|danh/i.test(k)) return "noun";
  if (/verb|động/i.test(k)) return "verb";
  if (/adj|tính/i.test(k)) return "adjective";
  if (/adv|trạng/i.test(k)) return "adverb";
  if (/phrase|cụm|idiom/i.test(k)) return "phrase";
  if (!k) return "";
  return "other";
}

async function translateGtx(text: string, from: string, to: string): Promise<string> {
  const url =
    `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(from)}&tl=${encodeURIComponent(to)}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "Mozilla/5.0 (compatible; MyVocabulary/1.0)",
    },
  });
  if (!res.ok) {
    console.error("gtx http", res.status, await res.text().catch(() => ""));
    return "";
  }
  const data = await res.json();
  const parts = Array.isArray(data?.[0]) ? data[0] : [];
  return parts.map((p: unknown) => (Array.isArray(p) ? String(p[0] || "") : "")).join("").trim();
}

/** Romanization via Google Translate dt=rm — slot is usually [null,null,null,"Pīnyīn"]. */
async function romanizeGtx(text: string, from: string): Promise<string> {
  const url =
    `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(from)}&tl=en&dt=t&dt=rm&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "Mozilla/5.0 (compatible; MyVocabulary/1.0)",
    },
  });
  if (!res.ok) return "";
  const data = await res.json();
  const found: string[] = [];
  const walk = (node: unknown, depth = 0) => {
    if (depth > 10 || node == null) return;
    if (Array.isArray(node)) {
      // Classic rm tuple: [null, null, null, "Duìbùqǐ"]
      if (
        node.length >= 4 &&
        node[0] == null &&
        node[1] == null &&
        node[2] == null &&
        typeof node[3] === "string" &&
        /[A-Za-zÀ-öø-ÿ]/.test(node[3])
      ) {
        found.push(String(node[3]).trim());
      }
      node.forEach((n) => walk(n, depth + 1));
    }
  };
  walk(data);
  // Also try well-known indexes
  const direct = data?.[1]?.[3];
  if (typeof direct === "string" && /[A-Za-zÀ-öø-ÿ]/.test(direct)) found.unshift(direct.trim());
  return cleanSuggestion(found[0] || "");
}

async function translateMyMemory(text: string, from: string, to: string): Promise<string> {
  const url =
    `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(from)}|${encodeURIComponent(to)}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) return "";
  const data = await res.json();
  const matches = Array.isArray(data?.matches) ? data.matches : [];
  for (const m of matches) {
    const t = cleanSuggestion(String(m?.translation || ""));
    if (t && t.toLowerCase() !== text.toLowerCase() && !/MYMEMORY WARNING/i.test(t)) return t;
  }
  const top = cleanSuggestion(String(data?.responseData?.translatedText || ""));
  if (top && top.toLowerCase() !== text.toLowerCase() && !/MYMEMORY WARNING/i.test(top)) return top;
  return "";
}

async function translateFree(text: string, from: string, to = "vi"): Promise<string> {
  const q = text.trim();
  if (!q) return "";
  try {
    const gtx = await translateGtx(q, from, to);
    if (gtx && gtx.toLowerCase() !== q.toLowerCase()) return cleanSuggestion(gtx);
  } catch (e) {
    console.warn("gtx failed", e);
  }
  try {
    const mm = await translateMyMemory(q, from, to);
    if (mm) return mm;
  } catch (e) {
    console.warn("mymemory failed", e);
  }
  return "";
}

async function freeFill(term: string, language: string, hints: string[]) {
  const lang = String(language || "en").toLowerCase().split(/[-_]/)[0] || "en";
  const from = lang === "und" || lang === "auto" ? "auto" : lang;
  let termEn = hints[0] || (lang === "en" ? term : "");
  let meaningVi = "";
  let reading = "";
  let pos = "";

  const enPhrase = hints.filter(Boolean).slice(0, 3).join("; ");
  if (enPhrase) meaningVi = await translateFree(enPhrase, "en", "vi");
  if (!meaningVi) meaningVi = await translateFree(term, from, "vi");
  if (!termEn && lang !== "en") termEn = await translateFree(term, from, "en");
  if (!termEn && lang === "en") termEn = term;

  // Reading: pinyin / kana via romanization; IPA left to dictionary path on client
  if (lang === "zh" || lang === "ja" || from === "auto") {
    const rmFrom = lang === "zh" ? "zh-CN" : lang === "ja" ? "ja" : from;
    reading = await romanizeGtx(term, rmFrom);
  }

  // Lightweight POS guess for common short phrases — leave empty if unsure
  if (lang === "zh" || lang === "ja") {
    // idioms / set phrases often map to phrase
    if (term.length >= 2 && term.length <= 4) pos = "phrase";
  }

  return {
    meaning_vi: cleanSuggestion(meaningVi),
    term_en: cleanSuggestion(termEn),
    reading: cleanSuggestion(reading),
    pos: normalizePos(pos),
    example_vi: "",
    source: meaningVi || termEn || reading ? "free_mt" : "fallback",
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }

  try {
    if (req.method !== "POST") {
      return Response.json({ error: "method" }, { status: 405, headers: cors });
    }

    const body = (await req.json().catch(() => ({}))) as Body;
    const term = String(body.term || "").trim();
    if (!term) {
      return Response.json({ error: "missing_term" }, { status: 400, headers: cors });
    }

    const language = String(body.language || "ja").toLowerCase();
    const readingIn = String(body.reading || "").trim();
    const hints = Array.isArray(body.englishHints) ? body.englishHints.filter(Boolean).slice(0, 5) : [];
    const apiKey = Deno.env.get("OPENAI_API_KEY") || "";

    const empty = {
      meaning_vi: "",
      term_en: "",
      reading: "",
      pos: "",
      example_vi: "",
      source: "none" as string,
    };

    if (!apiKey) {
      const free = await freeFill(term, language, hints);
      if (readingIn && !free.reading) free.reading = readingIn;
      return Response.json(free, { headers: cors });
    }

    const sys = `You help build vocabulary flashcards. Reply with ONLY compact JSON:
{"meaning_vi":"...","term_en":"...","reading":"...","pos":"noun|verb|adjective|adverb|phrase|other|","example_vi":""}
Rules:
- meaning_vi: natural Vietnamese gloss (no wrapping quotes, no trailing ...)
- term_en: short English equivalent
- reading: pinyin (zh), hiragana (ja), IPA without slashes (en), else empty
- pos: one of noun, verb, adjective, adverb, phrase, other, or empty
- No markdown, no extra keys.`;

    const user = `Term: ${term}\nLanguage: ${language}${readingIn ? `\nExisting reading: ${readingIn}` : ""}${hints.length ? `\nEnglish hints: ${hints.join("; ")}` : ""}`;

    const aiRes = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: sys },
          { role: "user", content: user },
        ],
      }),
    });

    if (!aiRes.ok) {
      const free = await freeFill(term, language, hints);
      return Response.json({ ...free, error: aiRes.status === 429 ? "quota" : "ai_upstream" }, { headers: cors });
    }

    const aiJson = await aiRes.json();
    const raw = aiJson?.choices?.[0]?.message?.content || "{}";
    let parsed: Record<string, string> = {};
    try {
      parsed = JSON.parse(raw);
    } catch {
      const free = await freeFill(term, language, hints);
      return Response.json({ ...free, error: "parse" }, { headers: cors });
    }

    let meaningVi = cleanSuggestion(parsed.meaning_vi || "");
    let termEn = cleanSuggestion(parsed.term_en || hints[0] || "");
    let reading = cleanSuggestion(parsed.reading || "");
    let pos = normalizePos(parsed.pos || "");

    if (!meaningVi || !termEn || !reading) {
      const free = await freeFill(term, language, hints);
      if (!meaningVi) meaningVi = free.meaning_vi;
      if (!termEn) termEn = free.term_en;
      if (!reading) reading = free.reading;
      if (!pos) pos = free.pos;
    }

    return Response.json({
      meaning_vi: meaningVi,
      term_en: termEn,
      reading,
      pos,
      example_vi: cleanSuggestion(parsed.example_vi || ""),
      source: "ai",
    }, { headers: cors });
  } catch (e) {
    console.error("card-ai-fill error", e);
    return Response.json(
      { error: "server", message: String((e as Error)?.message || e), meaning_vi: "", term_en: "", reading: "", pos: "", example_vi: "", source: "none" },
      { status: 500, headers: cors },
    );
  }
});
