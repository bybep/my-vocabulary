// Download a Pixabay image. Only https URLs on pixabay.com / *.pixabay.com.
// Deploy: npx supabase functions deploy pixabay-image --project-ref tivtyjnxzbzrqqvhnnjo --yes

import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function allowedPixabayUrl(raw: string): URL | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return null;
    const host = u.hostname.toLowerCase();
    if (host === "pixabay.com" || host.endsWith(".pixabay.com")) return u;
    return null;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    let raw = "";
    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      raw = String(body?.url || "");
    } else {
      raw = new URL(req.url).searchParams.get("url") || "";
    }

    const target = allowedPixabayUrl(raw);
    if (!target) {
      return Response.json({ error: "bad_url", message: "URL must be https and belong to pixabay.com" }, { status: 400, headers: cors });
    }

    const res = await fetch(target.toString(), {
      headers: { Accept: "image/*", "User-Agent": "my-vocabulary-pixabay-image/1.0" },
      redirect: "follow",
    });

    const finalUrl = allowedPixabayUrl(res.url || target.toString());
    if (!finalUrl) {
      return Response.json({ error: "bad_redirect", message: "Redirect left pixabay.com" }, { status: 400, headers: cors });
    }
    if (res.status === 429) {
      return Response.json({ error: "rate_limited", message: "Pixabay rate limit exceeded" }, { status: 429, headers: cors });
    }
    if (!res.ok) {
      return Response.json({ error: "upstream", status: res.status }, { status: 502, headers: cors });
    }

    const contentType = res.headers.get("content-type") || "application/octet-stream";
    if (!/^image\//i.test(contentType)) {
      return Response.json({ error: "not_image", message: "Upstream did not return an image" }, { status: 502, headers: cors });
    }

    const buf = await res.arrayBuffer();
    return new Response(buf, {
      status: 200,
      headers: {
        ...cors,
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (e) {
    console.error("pixabay-image error", e);
    return Response.json({ error: "server", message: String((e as Error)?.message || e) }, { status: 500, headers: cors });
  }
});
