// One member's full profile: photographs (only after both guardians approve), save to wishlist, and show interest.
const pid = Number(new URLSearchParams(location.search).get("id"));
let P = null;
const where = p => [p.city, p.state, p.country].filter(Boolean).join(", ");

function draw() {
  const p = P, A = p.answers || {};
  document.title = p.display_name + " | PiousHalf";
  $("ppName").innerHTML = paidMark(p) + esc(`${p.display_name}, ${p.age}`);
  $("ppPlace").textContent = [where(p), p.profession, p.education].filter(Boolean).join(" · ");
  $("ppBadges").innerHTML = (p.compat == null ? "" : `<span class="pill ok">${Number(p.compat)}% match</span> `) + `<span class="pill">Trust ${Number(p.trust_score)} / 100</span> ` + activePill(p);
  const ph = $("ppPhotos");
  if (p.photos.length) ph.innerHTML = p.photos.map(x => `<figure class="passport"><img src="/api/photo/${pid}?p=${Number(x.id)}" alt="Photograph of ${esc(p.display_name)}" width="210" height="270" loading="lazy" draggable="false"></figure>`).join("");
  else ph.innerHTML = `<figure class="passport locked"><div><b>Photographs</b><span>Shared only after both guardians approve an introduction, to protect modesty and privacy.</span></div></figure>`;
  const long = (t, v) => v ? `<h2>${t}</h2><p>${esc(v)}</p>` : "";
  $("ppLong").innerHTML = long("About", p.about) + long("Interests", p.lifestyle_preferences) + long("What is sought in a spouse", p.marriage_preferences) + long("Languages", p.languages) + long("Family values", p.family_values) + long("Marriage goals", p.marriage_goals);
  const rows = [["Marital status", A.marital], ["Father's family from", p.origin_father], ["Mother's family from", p.origin_mother], ["My way", A.sect], ["Would marry someone from", A.spouse_sect], ["Five daily prayers", A.prayer], ["Glorious Qur'an", A.quran], ["Reads it in Arabic", A.quran_arabic], ["Reads the translation", A.quran_trans], ["Glorious Qur'an translation and author", p.quran_translation], ["Seeking knowledge", A.knowledge], ["Looks up to", p.role_model], ["Music", A.music],
    ["Dress", A.dress], ["Income", A.earnings], ["Works at", [p.employer, p.employer_city].filter(Boolean).join(", ") + (p.employer && p.joined_on ? " (since " + p.joined_on.slice(0, 7) + ")" : "")], ["Smoking and intoxicants", A.habits], ["Cleanliness", A.hygiene], ["Temper and manners", A.manners], ["Forgiveness", A.forgiveness], ["Charity and service", A.social],
    ["Working after marriage", A.work], ["Managing a home", A.independent], ["Dowry", A.dowry]].concat(p.health ? [["Health", p.health.health], ["Disability", p.health.disability], ["Health notes", p.health.notes]] : []).filter(x => x[1]);
  $("ppRows").innerHTML = rows.map(x => `<li><span>${esc(x[0])}</span><b>${esc(x[1])}</b></li>`).join("");
  const w = $("ppWish"); w.innerHTML = p.wished ? "&#9829; Saved" : "&#9825; Save to wishlist"; w.setAttribute("aria-pressed", p.wished ? "true" : "false");
  const open = p.interest_status && !["declined", "withdrawn"].includes(p.interest_status);
  const st = $("ppState"); st.hidden = !open; if (open) st.textContent = STATUS_LABEL[p.interest_status] || p.interest_status;
  $("ppSend").hidden = open; $("ppGoSend").hidden = open;
  $("ppBody").hidden = false;
}

(async function init() {
  if (!Number.isInteger(pid) || pid < 1) { say("ppStatus", "Profile not found.", "err"); return; }
  const r = await api("/api/view?id=" + pid);
  if (r.status === 401) return goSignIn();
  if (!r.ok) { say("ppStatus", r.data.error || "This profile is not available.", "err"); return; }
  P = r.data.profile; draw();
})();

$("ppWish").addEventListener("click", async () => {
  const on = !!P.wished;
  const r = await api(on ? "/api/wishlist?id=" + pid : "/api/wishlist", on ? "DELETE" : "POST", on ? undefined : { id: pid });
  if (!r.ok) return say("ppStatus", r.data.error || "Could not update your wishlist", "err");
  P.wished = on ? 0 : 1; draw(); say("ppStatus", on ? "Removed from your wishlist." : "Saved to your wishlist.", "ok");
});
$("ppSendBtn").addEventListener("click", async () => {
  $("ppSendBtn").disabled = true;
  const r = await api("/api/interests", "POST", { to_member_id: pid, message: $("ppNote").value.trim() });
  $("ppSendBtn").disabled = false;
  if (!r.ok) return say("ppSendStatus", r.data.error || "Could not send your interest. Please try again.", "err");
  P.interest_status = "awaiting_sender_guardian"; draw();
  say("ppStatus", "Interest sent. Your guardian will review it first, insha'Allah.", "ok"); window.scrollTo({ top: 0, behavior: "smooth" });
});
$("logoutBtn").addEventListener("click", signOut);
