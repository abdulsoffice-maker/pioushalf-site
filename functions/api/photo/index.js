// GET    /api/photo                              -> the member's own photo list and whether it is complete.
// POST   /api/photo (multipart: file, kind, taken_on) -> adds a photo (3 to 5, taken in the last 7 months, one full-length).
// DELETE /api/photo?id=<photo id>                -> removes one.
// The photo is never public. See [id].js for who may view it.
import { json, getMember, randomHex, audit } from "../../_lib.js";
import { MAX_PHOTOS, cutoff, photoSummary } from "../../_photos.js";
import { exifDate } from "../../_exif.js";

const MAX_BYTES = 5 * 1024 * 1024;
function sniff(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return null;
}

export async function onRequestGet({ request, env }) {
  const me = await getMember(request, env);
  if (!me) return json({ error: "Not signed in" }, 401);
  return json(await photoSummary(env, me.id));
}

async function syncPrimary(env, memberId) {
  // Changing photos after a check means the new set must be checked again.
  const sum = await photoSummary(env, memberId);
  const pv = await env.DB.prepare(`SELECT status FROM verifications WHERE member_id = ?1 AND level = 'photo'`).bind(memberId).first();
  if (pv && (pv.status === "verified" || pv.status === "pending")) {
    if (sum.ok) await env.DB.prepare(`UPDATE verifications SET status = 'pending', evidence_r2_key = 'gallery', reviewed_by = NULL, reviewed_at = NULL, created_at = datetime('now') WHERE member_id = ?1 AND level = 'photo'`).bind(memberId).run();
    else await env.DB.prepare(`DELETE FROM verifications WHERE member_id = ?1 AND level = 'photo'`).bind(memberId).run();
  }
  const first = await env.DB.prepare(`SELECT r2_key FROM photos WHERE member_id = ?1 ORDER BY (kind = 'face') DESC, id LIMIT 1`).bind(memberId).first();
  await env.DB.prepare(`UPDATE profiles SET photo_r2_key = ?1 WHERE member_id = ?2`).bind(first ? first.r2_key : null, memberId).run();
}

export async function onRequestPost({ request, env }) {
  const me = await getMember(request, env);
  if (!me) return json({ error: "Not signed in" }, 401);
  const prof = await env.DB.prepare(`SELECT 1 AS ok FROM profiles WHERE member_id = ?1`).bind(me.id).first();
  if (!prof) return json({ error: "Please save your profile first" }, 400);
  if (Number(request.headers.get("content-length") || 0) > MAX_BYTES + 100000) return json({ error: "That photo is too large. Please keep it under 5 MB." }, 413);
  let form;
  try { form = await request.formData(); } catch { return json({ error: "Invalid upload" }, 400); }
  const file = form.get("file");
  if (!file || typeof file === "string" || !file.size) return json({ error: "Please choose a photo", field: "file" }, 422);
  if (file.size > MAX_BYTES) return json({ error: "That photo is too large. Please keep it under 5 MB.", field: "file" }, 413);
  const kind = form.get("kind") === "full" ? "full" : "face";
  const have = await env.DB.prepare(`SELECT COUNT(*) AS c FROM photos WHERE member_id = ?1`).bind(me.id).first();
  if (have.c >= MAX_PHOTOS) return json({ error: "You already have 5 photos. Remove one to add another.", field: "file" }, 422);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniff(bytes);
  if (!type) return json({ error: "Please upload a JPG, PNG or WebP photo", field: "file" }, 422);

  // The date comes from the photo itself. Only if it has none (screenshots, PNG, photos sent through chat apps) do we ask for the month and year.
  const today10 = new Date().toISOString().slice(0, 10);
  let takenOn = type === "image/jpeg" ? exifDate(bytes) : null;
  let fromPhoto = !!takenOn;
  if (takenOn && takenOn > today10) { takenOn = null; fromPhoto = false; }
  if (!takenOn) {
    const mo = String(form.get("taken_month") || "");
    const m = /^(\d{4})-(\d{2})$/.exec(mo);
    if (!m || +m[2] < 1 || +m[2] > 12) return json({ error: "We could not read the date from this photo. Please tell us the month and year it was taken.", field: "taken_month", needs_date: true }, 422);
    const last = new Date(Date.UTC(+m[1], +m[2], 0)).toISOString().slice(0, 10);
    takenOn = last > today10 ? today10 : last;
    if (mo > today10.slice(0, 7)) return json({ error: "The month cannot be in the future", field: "taken_month", needs_date: true }, 422);
  }
  if (takenOn < cutoff()) return json({ error: fromPhoto ? `This photo was taken on ${takenOn.split("-").reverse().join("-")}. Photos must be from the last 7 months, so please choose a recent one.` : "Photos must be taken within the last 7 months. Please choose a recent one.", field: "file", too_old: true }, 422);

  const today = await env.DB.prepare(`SELECT COUNT(*) AS c FROM audit_log WHERE actor = ?1 AND action = 'photo_upload' AND created_at > datetime('now','-1 day')`).bind(`member:${me.id}`).first();
  if (today.c >= 12) return json({ error: "You have uploaded several times today. Please try again tomorrow." }, 429);

  const key = `photos/${me.id}/${randomHex(8)}`;
  await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: type } });
  await env.DB.prepare(`INSERT INTO photos (member_id, r2_key, kind, taken_on) VALUES (?1,?2,?3,?4)`).bind(me.id, key, kind, takenOn).run();
  await syncPrimary(env, me.id);
  await audit(env, `member:${me.id}`, "photo_upload", `${kind} photo taken ${takenOn} (${fromPhoto ? "from photo" : "member stated"})`);
  return json({ ok: true, ...(await photoSummary(env, me.id)) });
}

export async function onRequestDelete({ request, env }) {
  const me = await getMember(request, env);
  if (!me) return json({ error: "Not signed in" }, 401);
  const id = Number(new URL(request.url).searchParams.get("id"));
  const row = Number.isInteger(id) ? await env.DB.prepare(`SELECT r2_key FROM photos WHERE id = ?1 AND member_id = ?2`).bind(id, me.id).first() : null;
  if (row) {
    await env.BUCKET.delete(row.r2_key);
    await env.DB.prepare(`DELETE FROM photos WHERE id = ?1`).bind(id).run();
    await syncPrimary(env, me.id);
  }
  return json({ ok: true, ...(await photoSummary(env, me.id)) });
}
