// Proxies Jisho API to avoid browser CORS blocks.
// Deploy: npx supabase functions deploy jisho-proxy --project-ref tivtyjnxzbzrqqvhnnjo

import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }

  try {
    const url = new URL(req.url);
    const q = (url.searchParams.get("q") || url.searchParams.get("keyword") || "").trim();
    if (!q) {
      return Response.json({ error: "missing_q", message: "Query q is required" }, { status: 400, headers: cors });
    }

    const jishoUrl = `https://jisho.org/api/v1/search/words?keyword=${encodeURIComponent(q)}`;
    const res = await fetch(jishoUrl, {
      headers: { Accept: "application/json", "User-Agent": "my-vocabulary-jisho-proxy/1.0" },
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.error("jisho upstream error", res.status, text.slice(0, 200));
      return Response.json(
        { error: "upstream", status: res.status, message: "Jisho request failed" },
        { status: 502, headers: cors },
      );
    }

    const data = await res.json();
    const hit = data?.data?.[0] ?? null;
    if (!hit) {
      return Response.json({ ok: true, found: false, reading: "", pos: "", english: [], raw: null }, { headers: cors });
    }

    const jp = hit.japanese?.[0] || {};
    const sense = hit.senses?.[0] || {};
    const english: string[] = Array.isArray(sense.english_definitions) ? sense.english_definitions : [];
    const posRaw = Array.isArray(sense.parts_of_speech) ? sense.parts_of_speech.join(", ") : "";

    let pos = "";
    if (/noun/i.test(posRaw)) pos = "noun";
    else if (/verb/i.test(posRaw)) pos = "verb";
    else if (/adjective/i.test(posRaw)) pos = "adjective";
    else if (/adverb/i.test(posRaw)) pos = "adverb";

    return Response.json({
      ok: true,
      found: true,
      reading: String(jp.reading || "").trim(),
      word: String(jp.word || q).trim(),
      pos,
      english,
      posRaw,
    }, { headers: cors });
  } catch (e) {
    console.error("jisho-proxy error", e);
    return Response.json(
      { error: "server", message: String((e as Error)?.message || e) },
      { status: 500, headers: cors },
    );
  }
});
