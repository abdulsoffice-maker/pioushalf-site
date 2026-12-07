// GET /api/searchprefs -> my saved "Find a spouse" search.  PUT { ...filters } saves it (an empty object clears it).
import { json, getMember } from "../_lib.js";
const KEYS = ["sort", "near", "min_age", "max_age", "marital", "min_compat", "country", "state", "city", "sect", "prayer", "quran", "dress", "habits", "work", "dowry", "music", "profession", "education", "language", "min_trust"];

export async function onRequestGet({ request, env }) {
  const me = await getMember(request, env);
  if (!me) return json({ error: "Not signed in" }, 401);
  const r = await env.DB.prepare(`SELECT saved_search FROM profiles WHERE member_id = ?1`).bind(me.id).first();
  let prefs = {}; try { prefs = r && r.saved_search ? JSON.parse(r.saved_search) : {}; } catch {}
  return json({ prefs });
}
export async function onRequestPut({ request, env }) {
  const me = await getMember(request, env);
  if (!me) return json({ error: "Not signed in" }, 401);
  let b; try { b = await request.json(); } catch { return json({ error: "Invalid request" }, 400); }
  const clean = {};
  for (const k of KEYS) { const v = String(b[k] ?? "").trim().slice(0, 60); if (v && v !== "0") clean[k] = v; }
  await env.DB.prepare(`UPDATE profiles SET saved_search = ?1 WHERE member_id = ?2`).bind(Object.keys(clean).length ? JSON.stringify(clean) : null, me.id).run();
  return json({ ok: true, prefs: clean });
}
