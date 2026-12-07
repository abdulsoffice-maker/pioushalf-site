// My wishlist: the profiles I saved. Open one to read it fully and show interest.
const where = p => [p.city, p.state, p.country].filter(Boolean).join(", ");
async function load() {
  const r = await api("/api/wishlist");
  if (r.status === 401) return goSignIn();
  if (!r.ok) return say("wlStatus", r.data.error || "Could not load your wishlist.", "err");
  const list = r.data.profiles;
  if (!list.length) { $("wlGrid").innerHTML = ""; return say("wlStatus", "Nothing saved yet. Tap the heart on a profile to save it here."); }
  say("wlStatus", "");
  $("wlGrid").innerHTML = list.map(p => `<article class="mcard"><h3>${paidMark(p)}${esc(p.display_name)}, ${esc(p.age)}</h3><p>${activePill(p)}</p>
    <p class="muted">${esc(where(p) + (p.profession ? " · " + p.profession : ""))}</p>
    <p>${p.compat == null ? "" : `<span class="pill ok">${Number(p.compat)}% match</span> `}<span class="pill">Trust ${Number(p.trust_score)} / 100</span></p>
    ${p.about ? `<p class="clamp">${esc(p.about)}</p>` : ""}
    <p class="acts"><a class="btn navybtn small" href="/profile.html?id=${Number(p.id)}">View and show interest</a>
    <button class="btn ghost-dark small" data-rm="${Number(p.id)}">Remove</button></p></article>`).join("");
}
$("wlGrid").addEventListener("click", async e => {
  const id = e.target.dataset.rm; if (!id) return;
  await api("/api/wishlist?id=" + Number(id), "DELETE"); load();
});
$("logoutBtn").addEventListener("click", signOut);
load();
