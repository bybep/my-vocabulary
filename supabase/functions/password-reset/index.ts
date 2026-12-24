// Temporary password reset. The password is hashed by Supabase Auth.
// Deploy: npx supabase functions deploy password-reset --project-ref tivtyjnxzbzrqqvhnnjo --yes

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const TTL_MS = 30 * 60 * 1000;
const RESEND_GAP_MS = 60 * 1000;

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: cors });
}

function tempPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const all = upper + lower + digits;
  const pick = (set: string) => set[crypto.getRandomValues(new Uint32Array(1))[0] % set.length];
  const chars = [pick(upper), pick(lower), pick(digits)];
  while (chars.length < 10) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function randomPassword(): string {
  return `${tempPassword()}${tempPassword()}`;
}

function adminClient() {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
}

async function userFromRequest(req: Request) {
  const header = req.headers.get("Authorization") || "";
  const token = header.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const admin = adminClient();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}

function mailConfigured() {
  return !!(Deno.env.get("RESEND_API_KEY") || (Deno.env.get("SMTP_HOST") && Deno.env.get("SMTP_USER") && Deno.env.get("SMTP_PASS")));
}

async function sendResetMail(email: string, password: string) {
  const subject = "My Vocabulary temporary password";
  const text = [
    "Mật khẩu tạm của bạn / Your temporary password / 仮パスワード:",
    password,
    "",
    "Mật khẩu này hết hạn sau 30 phút kể từ lúc gửi mail. Hãy đăng nhập bằng email và mật khẩu tạm, rồi tạo mật khẩu mới.",
    "This password expires 30 minutes after this email was sent. Sign in with your email and the temporary password, then create a new password.",
    "このパスワードは送信から30分で無効になります。メールと仮パスワードでログインし、新しいパスワードを作成してください。",
  ].join("\n");
  const html = `<p>Mật khẩu tạm của bạn / Your temporary password / 仮パスワード:</p>
<p style="font-size:22px;font-weight:700;letter-spacing:1px">${password}</p>
<p>Mật khẩu này hết hạn sau 30 phút kể từ lúc gửi mail. Hãy đăng nhập bằng email và mật khẩu tạm, rồi tạo mật khẩu mới.</p>
<p>This password expires 30 minutes after this email was sent. Sign in with your email and the temporary password, then create a new password.</p>
<p>このパスワードは送信から30分で無効になります。メールと仮パスワードでログインし、新しいパスワードを作成してください。</p>`;

  const resendKey = Deno.env.get("RESEND_API_KEY") || "";
  if (resendKey) {
    const from = Deno.env.get("RESET_MAIL_FROM") || "My Vocabulary <beth.t@example.com>";
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [email], subject, text, html }),
    });
    if (!res.ok) throw new Error(`mail_${res.status}`);
    return;
  }

  const host = Deno.env.get("SMTP_HOST") || "";
  const user = Deno.env.get("SMTP_USER") || "";
  const pass = Deno.env.get("SMTP_PASS") || "";
  if (!host || !user || !pass) throw new Error("mail_not_configured");

  const port = Number(Deno.env.get("SMTP_PORT") || "465");
  const from = Deno.env.get("RESET_MAIL_FROM") || user;
  const client = new SMTPClient({
    connection: {
      hostname: host,
      port,
      tls: port === 465,
      auth: { username: user, password: pass },
    },
  });
  try {
    await client.send({ from, to: email, subject, content: text, html });
  } finally {
    await client.close();
  }
}

async function clearTempMetadata(admin: ReturnType<typeof adminClient>, userId: string) {
  const { data } = await admin.auth.admin.getUserById(userId);
  const meta = { ...(data.user?.user_metadata || {}) };
  delete meta.temp_password;
  delete meta.temp_password_expires_at;
  await admin.auth.admin.updateUserById(userId, { user_metadata: meta });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  let body: { action?: string; email?: string } = {};
  try {
    body = await req.json();
  } catch (_) {
    return json({ error: "bad_json" }, 400);
  }

  const action = String(body.action || "request");
  const admin = adminClient();

  try {
    if (action === "request") {
      const email = String(body.email || "").trim().toLowerCase();
      if (!email || !email.includes("@")) return json({ error: "email" }, 400);
      if (!mailConfigured()) return json({ error: "mail_not_configured", message: "Password reset email is not configured." }, 503);

      const { data: userId, error: findErr } = await admin.rpc("find_auth_user_id", { p_email: email });
      if (findErr) throw findErr;
      if (!userId) return json({ ok: true });

      const { data: existing } = await admin
        .from("password_reset_tickets")
        .select("created_at")
        .eq("user_id", userId)
        .maybeSingle();
      if (existing?.created_at && Date.now() - new Date(existing.created_at).getTime() < RESEND_GAP_MS) {
        return json({ ok: true });
      }

      const password = tempPassword();
      const expiresAt = new Date(Date.now() + TTL_MS).toISOString();
      const { data: current } = await admin.auth.admin.getUserById(userId);
      const meta = {
        ...(current.user?.user_metadata || {}),
        temp_password: password,
        temp_password_expires_at: expiresAt,
      };

      const { error: ticketErr } = await admin.from("password_reset_tickets").upsert({
        user_id: userId,
        expires_at: expiresAt,
        created_at: new Date().toISOString(),
      });
      if (ticketErr) throw ticketErr;

      const { error: pwErr } = await admin.auth.admin.updateUserById(userId, {
        password,
        user_metadata: meta,
      });
      if (pwErr) throw pwErr;

      try {
        await sendResetMail(email, password);
      } catch (mailErr) {
        await clearTempMetadata(admin, userId);
        throw mailErr;
      }
      return json({ ok: true });
    }

    const user = await userFromRequest(req);
    if (!user) return json({ error: "unauthorized" }, 401);

    if (action === "complete") {
      const { error } = await admin.from("password_reset_tickets").delete().eq("user_id", user.id);
      if (error) throw error;
      await clearTempMetadata(admin, user.id);
      return json({ ok: true });
    }

    if (action === "invalidate") {
      const { data: ticket } = await admin
        .from("password_reset_tickets")
        .select("expires_at")
        .eq("user_id", user.id)
        .maybeSingle();
      if (ticket && new Date(ticket.expires_at).getTime() <= Date.now()) {
        await admin.auth.admin.updateUserById(user.id, { password: randomPassword() });
        await admin.from("password_reset_tickets").delete().eq("user_id", user.id);
        await clearTempMetadata(admin, user.id);
      }
      return json({ ok: true });
    }

    return json({ error: "action" }, 400);
  } catch (err) {
    const message = err instanceof Error ? err.message : "reset_failed";
    return json({ error: "reset_failed", message }, 500);
  }
});
