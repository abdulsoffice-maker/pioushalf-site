// Photo rules: 3 to 5 recent photos (taken in the last 7 months), at least one full-length.
export const MIN_PHOTOS = 3, MAX_PHOTOS = 5, MAX_MONTHS = 7;
export function cutoff(now = new Date()) { const d = new Date(now); d.setUTCMonth(d.getUTCMonth() - MAX_MONTHS); return d.toISOString().slice(0, 10); }
export const isExpired = (takenOn, now) => takenOn < cutoff(now);
export async function photoSummary(env, memberId, now) {
  const { results } = await env.DB.prepare(`SELECT id, kind, taken_on FROM photos WHERE member_id = ?1 ORDER BY id`).bind(memberId).all();
  const list = results.map(p => ({ id: p.id, kind: p.kind, taken_on: p.taken_on, expired: isExpired(p.taken_on, now) }));
  const fresh = list.filter(p => !p.expired);
  return { list, count: list.length, fresh: fresh.length, full: fresh.some(p => p.kind === "full"), expired: list.length - fresh.length, ok: fresh.length >= MIN_PHOTOS && fresh.some(p => p.kind === "full"), cutoff: cutoff(now) };
}
