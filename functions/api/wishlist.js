// GET /api/wishlist -> my saved profiles.  POST { id } adds one.  DELETE ?id= removes one.
import { json, getMember } from "../_lib.js";
import { CARD_COLS, shape, loadMine, baseWhere } from "./browse.js";

export async function onRequestGet({ request, env }) {
  const me = await getMember(request, env);
  if (!me) return json({ error: "Not signed in" }, 401);
  const mine = await loadMine(env, me.id);
  if (!mine) return json({ profiles: [] });
  const want = me.gender === "brother" ? "sister" : "brother";
  const { where, args } = baseWhere(want, me.id);
  const { results } = await env.DB.prepare(
    `SELECT ${CARD_COLS}, 1 AS wished FROM profiles p JOIN members m ON m.id = p.member_id JOIN wishlist w ON w.target_id = p.member_id AND w.member_id = ?
     WHERE ${where.join(" AND ")} ORDER BY w.created_at DESC LIMIT 50`).bind(me.id, ...args).all();
  return json({ profiles: results.map(r => shape(r, mine)) });
}
export async function onRequestPost({ request, env }) {
  const me = await getMember(request, env);
  if (!me) return json({ error: "Not signed in" }, 401);
  let b; try { b = await request.json(); } catch { return json({ error: "Invalid request" }, 400); }
  const id = Number(b.id);
  const ok = Number.isInteger(id) && await env.DB.prepare(`SELECT 1 AS ok FROM members WHERE id = ?1 AND gender = ?2 AND status = 'active'`).bind(id, me.gender === "brother" ? "sister" : "brother").first();
  if (!ok) return json({ error: "Profile not found" }, 404);
  const n = await env.DB.prepare(`SELECT COUNT(*) AS c FROM wishlist WHERE member_id = ?1`).bind(me.id).first();
  if (n.c >= 100) return json({ error: "Your wishlist is full (100). Remove one to add another." }, 422);
  await env.DB.prepare(`INSERT OR IGNORE INTO wishlist (member_id, target_id) VALUES (?1, ?2)`).bind(me.id, id).run();
  return json({ ok: true });
}
export async function onRequestDelete({ request, env }) {
  const me = await getMember(request, env);
  if (!me) return json({ error: "Not signed in" }, 401);
  const id = Number(new URL(request.url).searchParams.get("id"));
  await env.DB.prepare(`DELETE FROM wishlist WHERE member_id = ?1 AND target_id = ?2`).bind(me.id, id).run();
  return json({ ok: true });
}
