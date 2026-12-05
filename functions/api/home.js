// GET /api/home -> the side panels of the dashboard: best matches, recently viewed, wishlist.
import { json, getMember } from "../_lib.js";
import { CARD_COLS, shape, loadMine, baseWhere } from "./browse.js";

export async function onRequestGet({ request, env }) {
  const me = await getMember(request, env);
  if (!me || !me.gender) return json({ error: "Not signed in" }, 401);
  const mine = await loadMine(env, me.id);
  if (!mine) return json({ matches: [], recent: [], wishlist: [] });
  const { where, args } = baseWhere(me.gender === "brother" ? "sister" : "brother", me.id);
  const sel = `SELECT ${CARD_COLS}, EXISTS (SELECT 1 FROM wishlist w WHERE w.member_id = ? AND w.target_id = p.member_id) AS wished FROM profiles p JOIN members m ON m.id = p.member_id`;
  const all = async (join, order, limit) => (await env.DB.prepare(`${sel} ${join} WHERE ${where.join(" AND ")} ${order} LIMIT ${limit}`).bind(me.id, ...(join ? [me.id] : []), ...args).all()).results.map(r => shape(r, mine));
  const matches = (await all("", "ORDER BY p.updated_at DESC", 150)).sort((a, b) => (b.compat ?? -1) - (a.compat ?? -1)).slice(0, 5);
  const recent = await all("JOIN profile_views v ON v.target_id = p.member_id AND v.member_id = ?", "ORDER BY v.viewed_at DESC", 5);
  const wishlist = await all("JOIN wishlist w2 ON w2.target_id = p.member_id AND w2.member_id = ?", "ORDER BY w2.created_at DESC", 5);
  return json({ matches, recent, wishlist });
}
