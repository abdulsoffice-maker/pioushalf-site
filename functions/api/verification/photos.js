// POST /api/verification/photos -> asks our team to check the photos the member already uploaded. No second upload is needed.
import { json, getMember, audit } from "../../_lib.js";
import { photoSummary } from "../../_photos.js";

export async function onRequestPost({ request, env }) {
  const me = await getMember(request, env);
  if (!me) return json({ error: "Not signed in" }, 401);
  const s = await photoSummary(env, me.id);
  if (!s.ok) return json({ error: "Please add 3 to 5 recent photos, including one full-length, first." }, 422);
  const v = await env.DB.prepare(`SELECT status FROM verifications WHERE member_id = ?1 AND level = 'photo'`).bind(me.id).first();
  if (v && v.status === "verified") return json({ error: "Your photos are already verified" }, 409);
  await env.DB.prepare(
    `INSERT INTO verifications (member_id, level, status, evidence_r2_key, created_at) VALUES (?1, 'photo', 'pending', 'gallery', datetime('now'))
     ON CONFLICT(member_id, level) DO UPDATE SET status = 'pending', evidence_r2_key = 'gallery', reviewed_by = NULL, reviewed_at = NULL, created_at = datetime('now')`
  ).bind(me.id).run();
  await audit(env, `member:${me.id}`, "photo_review_requested", "gallery");
  return json({ ok: true });
}
