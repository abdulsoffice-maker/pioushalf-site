// pioushalf-cron: keeps the site tidy and catches what could slip through.
//   every 30 minutes  reconcile: an order paid at Razorpay but never confirmed here (closed tab and missed webhook) is confirmed now.
//   daily 03:00 IST   cleanup of expired codes and sessions, and an email if the site recorded errors.
import { markPaid } from "../../functions/api/verify.js";
import { sendMail } from "../../functions/_lib.js";

export async function reconcile(env, fetchFn = fetch) {
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return { skipped: true };
  const { results } = await env.DB.prepare(
    `SELECT razorpay_order_id AS id FROM orders WHERE status = 'created' AND provider = 'razorpay' AND created_at < datetime('now','-10 minutes') AND created_at > datetime('now','-3 days') ORDER BY id LIMIT 20`
  ).all();
  let confirmed = 0;
  const auth = "Basic " + btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`);
  for (const o of results) {
    try {
      const r = await fetchFn(`https://api.razorpay.com/v1/orders/${encodeURIComponent(o.id)}/payments`, { headers: { authorization: auth } });
      if (!r.ok) continue;
      const pay = ((await r.json()).items || []).find(p => p.status === "captured");
      if (pay) { await markPaid(env, o.id, pay.id); confirmed++; }
    } catch (err) {
      try { await env.DB.prepare(`INSERT INTO error_log (method, path, status, message) VALUES ('CRON', 'reconcile', 500, ?1)`).bind(`${o.id}: ${String((err && err.message) || err).slice(0, 250)}`).run(); } catch {}
    }
  }
  return { checked: results.length, confirmed };
}

// A profile with no sign-in for 6 months gets a reminder; with still none a month later (7 months) it is hidden until the member signs in again.
export async function inactivity(env) {
  const stale = `m.role = 'member' AND m.status = 'active' AND COALESCE(m.last_login_at, m.created_at) < datetime('now','-6 months')`;
  const { results: warn } = await env.DB.prepare(`SELECT m.id, m.email FROM members m WHERE ${stale} AND m.inactive_warned_at IS NULL AND m.inactive_at IS NULL LIMIT 200`).all();
  for (const m of warn) {
    await sendMail(env, { to: m.email, subject: "Your PiousHalf profile will be hidden soon", text: "Assalamu alaikum,\n\nYou have not signed in to PiousHalf for six months. To keep every profile active and genuine, we will hide your profile in 30 days unless you sign in.\n\nSign in any time at https://pioushalf.com/join.html to keep it visible. Nothing is deleted, and signing in later brings it back.\n\nPiousHalf by Salaamify™ Group\npeace@pioushalf.com" });
    await env.DB.prepare(`UPDATE members SET inactive_warned_at = datetime('now') WHERE id = ?1`).bind(m.id).run();
  }
  const { results: hide } = await env.DB.prepare(`SELECT m.id, m.email FROM members m WHERE ${stale} AND m.inactive_warned_at < datetime('now','-30 days') AND m.inactive_at IS NULL LIMIT 200`).all();
  for (const m of hide) {
    await env.DB.prepare(`UPDATE members SET inactive_at = datetime('now') WHERE id = ?1`).bind(m.id).run();
    await sendMail(env, { to: m.email, subject: "Your PiousHalf profile is now inactive", text: "Assalamu alaikum,\n\nBecause you have not signed in for seven months, your profile is now hidden from browsing. Your information is safe and nothing was deleted.\n\nSign in at https://pioushalf.com/join.html to make it active again.\n\nPiousHalf by Salaamify™ Group\npeace@pioushalf.com" });
  }
  return { warned: warn.length, hidden: hide.length };
}

export async function cleanup(env) {
  await env.DB.prepare(`DELETE FROM login_codes WHERE created_at < datetime('now','-1 day')`).run();
  await env.DB.prepare(`DELETE FROM rate_hits WHERE created_at < datetime('now','-1 day')`).run();
  await env.DB.prepare(`DELETE FROM sessions WHERE expires_at < datetime('now')`).run();
  await env.DB.prepare(`DELETE FROM error_log WHERE status_flag = 'resolved' AND created_at < datetime('now','-90 days')`).run();
  const e = await env.DB.prepare(`SELECT COUNT(*) AS c FROM error_log WHERE status_flag = 'open'`).first();
  if (e.c > 0) {
    await sendMail(env, { to: env.SUPPORT_NOTIFY || "peace@pioushalf.com", subject: `PiousHalf: ${e.c} site error(s) need a look`,
      text: `The site recorded ${e.c} open error(s). Open the admin Errors tab: ${env.SITE_URL || "https://pioushalf.com"}/admin.html` });
  }
  return { open_errors: e.c };
}

// Daily copy of the database into the private bucket (backups/YYYY-MM-DD.json); copies older than 30 days are deleted.
// Login codes, sessions and rate counters are left out because they are short-lived secrets.
export async function backup(env) {
  const skip = new Set(["sessions", "login_codes", "rate_hits"]);
  const { results: tables } = await env.DB.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'`).all();
  const dump = { taken_at: new Date().toISOString(), tables: {} };
  for (const t of tables) {
    if (skip.has(t.name) || !/^[A-Za-z0-9_]+$/.test(t.name)) continue;
    const { results } = await env.DB.prepare(`SELECT * FROM ${t.name} LIMIT 100000`).all();
    dump.tables[t.name] = results;
  }
  const day = new Date().toISOString().slice(0, 10);
  await env.BUCKET.put(`backups/${day}.json`, JSON.stringify(dump), { httpMetadata: { contentType: "application/json" } });
  const cutoff = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const list = await env.BUCKET.list({ prefix: "backups/" });
  let removed = 0;
  for (const o of list.objects) {
    const d = o.key.slice(8, 18);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d < cutoff) { await env.BUCKET.delete(o.key); removed++; }
  }
  return { tables: Object.keys(dump.tables).length, removed };
}

export default {
  async scheduled(event, env) {
    if (event.cron === "*/30 * * * *") await reconcile(env);
    else {
      await cleanup(env);
      try { await inactivity(env); } catch (err) { try { await env.DB.prepare(`INSERT INTO error_log (method, path, status, message) VALUES ('CRON', 'inactivity', 500, ?1)`).bind(String((err && err.message) || err).slice(0, 300)).run(); } catch {} }
      try { await backup(env); } catch (err) {
        try { await env.DB.prepare(`INSERT INTO error_log (method, path, status, message) VALUES ('CRON', 'backup', 500, ?1)`).bind(String((err && err.message) || err).slice(0, 300)).run(); } catch {}
      }
    }
  },
};
