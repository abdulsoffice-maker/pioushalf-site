// GET  /api/admin/changes -> pending changes to essential profile facts (name, age, country, education, profession).
// POST /api/admin/changes { id, decision: approve | reject } -> apply or discard one.
import { json, adminGate, audit } from "../../_lib.js";
import { ageFrom } from "../profile.js";
const FIELDS = ["display_name", "dob", "country", "education", "profession", "origin_father", "origin_mother", "employer", "employer_city", "joined_on", "hr_ref"];

export async function onRequestGet({ request, env }) {
  const g = await adminGate(request, env);
  if (g.resp) return g.resp;
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.member_id, c.field, c.old_value, c.new_value, c.created_at, p.display_name AS name
     FROM profile_changes c LEFT JOIN profiles p ON p.member_id = c.member_id WHERE c.status = 'pending' ORDER BY c.id LIMIT 100`).all();
  return json({ changes: results });
}

export async function onRequestPost({ request, env }) {
  const g = await adminGate(request, env);
  if (g.resp) return g.resp;
  let b; try { b = await request.json(); } catch { return json({ error: "Invalid request" }, 400); }
  if (!["approve", "reject"].includes(b.decision)) return json({ error: "Invalid decision" }, 400);
  const row = await env.DB.prepare(`SELECT * FROM profile_changes WHERE id = ?1 AND status = 'pending'`).bind(Number(b.id)).first();
  if (!row || !FIELDS.includes(row.field)) return json({ error: "Change not found" }, 404);
  if (b.decision === "approve") {
    await env.DB.prepare(`UPDATE profiles SET ${row.field} = ?1, updated_at = datetime('now') WHERE member_id = ?2`).bind(row.new_value, row.member_id).run();
    if (row.field === "dob") await env.DB.prepare(`UPDATE profiles SET age = ?1 WHERE member_id = ?2`).bind(ageFrom(row.new_value), row.member_id).run();
  }
  await env.DB.prepare(`UPDATE profile_changes SET status = ?1, decided_at = datetime('now'), decided_by = ?2 WHERE id = ?3`)
    .bind(b.decision === "approve" ? "approved" : "rejected", `admin:${g.me.id}`, row.id).run();
  await audit(env, `admin:${g.me.id}`, `profile_change_${b.decision}`, `member ${row.member_id} ${row.field}`);
  return json({ ok: true });
}
