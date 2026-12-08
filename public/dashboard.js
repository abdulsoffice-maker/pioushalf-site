let me = null;
let nextOffset = 0;

function meta(p) {
  return [p.city, p.country].filter(Boolean).join(", ") + (p.profession ? " · " + p.profession : "");
}

function renderGuardians() {
  const list = me.guardians || [];
  $("guardianList").innerHTML = list.length
    ? list.map(g => `<li><span><b>${esc(g.name)}</b> <span class="muted">(${esc(g.relationship)})</span><br><span class="muted small">${esc(g.email)}</span><br>
        <span class="pill ${g.status === "active" ? "ok" : ""}">${g.status === "active" ? "Accepted" : "Invitation sent"}</span></span>
        <button class="linkbtn" data-remove="${Number(g.id)}">Remove</button></li>`).join("")
    : `<li class="muted">No guardian yet. Add one to unlock interactions.</li>`;
  $("addGuardianBtn").hidden = list.length >= 2 || !$("inviteForm").hidden;
  if (list.length >= 2) $("inviteForm").hidden = true;
  const verified = (me.verification || []).some(v => v.level === "guardian" && v.status === "verified");
  $("trustLine").textContent = `Trust score ${me.trust_score} / 100` + (verified ? "" : ". Add a guardian to start sending interest.");
}

function renderChecklist() {
  const st = lvl => (me.verification || []).find(v => v.level === lvl)?.status || "not_started";
  const g = me.guardians || [], gActive = g.some(x => x.status === "active");
  const idv = st("identity"), pv = st("photo");
  const step = (title, text, state, href, cta) => ({ title, text, state, href, cta });
  const items = [
    step("Create your profile", "Your goals, deen and family values.", "done"),
    step("Add a guardian", "A wali or parent approves every interaction.", g.length ? "done" : "todo", "#gTitle", "Add guardian"),
    step("Guardian accepts", "They have 7 days to accept your invitation.", gActive ? "done" : g.length ? "wait" : "todo", "#gTitle", "See invitation"),
    step("Verify your identity", me.member.gender === "sister" ? "Free. Upload an ID. It is deleted once checked." : "Upload an ID. It is deleted once we decide.", idv === "verified" ? "done" : idv === "pending" ? "wait" : "todo", "/join.html#trust", "Upload ID"),
    step("Verify your photos", "We check the photos you uploaded are genuine and recent.", pv === "verified" ? "done" : pv === "pending" ? "wait" : "todo", "/join.html#trust", "Submit photos"),
    me.is_admin ? null : me.membership && me.membership.active
      ? step("Membership active", `Your plan runs until ${me.membership.ends}. Jazakallahu khairan.`, "done")
      : step("Choose a membership", "Pick a plan when you are ready to send interest.", "todo", "/plans.html", "See plans"),
  ];
  items.splice(0, items.length, ...items.filter(Boolean));
  const done = items.filter(i => i.state === "done").length, pct = Math.round(done / items.length * 100);
  $("clBar").setAttribute("aria-valuenow", pct); $("clBar").firstElementChild.style.width = pct + "%";
  const next = items.find(i => i.state !== "done");
  $("clSummary").textContent = done === items.length ? "All set. Jazakallahu khairan." : `${done} of ${items.length} done. Next: ${next.title.toLowerCase()}.`;
  $("clList").innerHTML = items.map(i => `<li><span><b>${esc(i.title)}</b><br><span class="muted">${esc(i.text)}</span></span>
    ${i.state === "done" ? '<span class="pill ok">Done</span>' : i.state === "wait" ? '<span class="pill">In review</span>' : `<a class="btn small ghost-dark" href="${i.href}">${esc(i.cta)}</a>`}</li>`).join("");
}

async function refreshMe() {
  const r = await api("/api/me");
  if (!r.ok) return goSignIn();
  if (r.data.is_admin) { location.href = "/admin.html"; return; }
  me = r.data;
  renderGuardians();
  renderChecklist();
  $("adminNote").hidden = !me.is_admin;
  photoNudge();
}

function photoNudge() {
  const p = me.photos; if (!p || !me.profile || document.getElementById("photoNudge")) return;
  if (p.expired > 0 || p.fresh < 3 || !p.full) {
    const d = document.createElement("div"); d.className = "modal"; d.id = "photoNudge"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true");
    d.innerHTML = '<div class="modal-card"><h2>Please refresh your photos</h2><p></p><a class="btn gold big" href="/join.html#trust">Update photos now</a></div>';
    d.querySelector("p").textContent = p.expired > 0 ? "Some of your photos are older than 7 months. Please replace them so interactions stay honest." : "Please add 3 to 5 recent photos, including one full-length, to continue.";
    document.body.appendChild(d);
  }
}


$("addGuardianBtn").addEventListener("click", () => { $("inviteForm").hidden = false; $("addGuardianBtn").hidden = true; $("inviteForm").querySelector("input").focus(); });
$("inviteForm").addEventListener("submit", async e => {
  e.preventDefault();
  say("inviteStatus", "Sending…");
  const r = await api("/api/guardian/invite", "POST", Object.fromEntries(new FormData(e.target)));
  if (!r.ok) return say("inviteStatus", r.data.error || "Could not send the invitation", "err");
  e.target.reset(); e.target.hidden = true;
  say("inviteStatus", "Invitation sent. Your guardian has 7 days to accept.", "ok");
  refreshMe();
});

$("guardianList").addEventListener("click", async e => {
  const id = e.target.dataset.remove;
  if (!id || !confirm("Remove this guardian? If you have no guardian left, your pending interactions are withdrawn.")) return;
  const r = await api("/api/guardian/remove", "POST", { id: Number(id) });
  if (!r.ok) return say("inviteStatus", r.data.error || "Could not remove", "err");
  refreshMe(); loadIntros();
});

function introRow(i, kind) {
  const canWithdraw = kind === "sent" && !["declined", "withdrawn", "approved"].includes(i.status);
  const canReply = kind === "received" && i.status === "awaiting_recipient";
  return `<li><span>${i.status === "approved" && i.other_id ? `<img class="thumb" src="/api/photo/${Number(i.other_id)}" alt="Profile photo" width="64" height="64">` : ""}<b>${esc(i.display_name)}</b>, ${esc(i.age)}<br><span class="muted">${esc(meta(i))}</span>
      ${i.message ? `<br><em>“${esc(i.message)}”</em>` : ""}<br><span class="pill ${i.status === "approved" ? "ok" : ""}">${esc(STATUS_LABEL[i.status] || i.status)}</span></span>
      <span class="actions">${i.room_id ? `<a class="btn gold small" href="/rooms.html?id=${Number(i.room_id)}">Open Discussion Room</a>` : ""}
      ${canWithdraw ? `<button class="linkbtn" data-decide="withdraw" data-id="${Number(i.id)}">Withdraw</button>` : ""}
      ${canReply ? `<button class="btn gold small" data-decide="accept" data-id="${Number(i.id)}">Accept</button>
                    <button class="btn ghost-dark small" data-decide="decline" data-id="${Number(i.id)}">Decline</button>` : ""}</span></li>`;
}

async function loadIntros() {
  const r = await api("/api/interests");
  if (!r.ok) return;
  $("sentList").innerHTML = r.data.sent.length ? r.data.sent.map(i => introRow(i, "sent")).join("") : `<li class="muted">Nothing yet.</li>`;
  $("receivedList").innerHTML = r.data.received.length ? r.data.received.map(i => introRow(i, "received")).join("")
    : `<li class="muted">Nothing yet. Interactions appear here once both guardians have approved.</li>`;
}

document.querySelector("main").addEventListener("click", async e => {
  const d = e.target.dataset;
  if (d.decide) {
    const r = await api("/api/interests/decide", "POST", { id: Number(d.id), decision: d.decide });
    if (!r.ok) return say("introStatus", r.data.error || "Could not update", "err");
    say("introStatus", "");
    loadIntros(); loadBrowse(true);
  }
  if (d.wish) {
    const on = d.on === "1";
    const r = await api(on ? "/api/wishlist?id=" + Number(d.wish) : "/api/wishlist", on ? "DELETE" : "POST", on ? undefined : { id: Number(d.wish) });
    if (!r.ok) return say("browseStatus", r.data.error || "Could not update your wishlist", "err");
    e.target.dataset.on = on ? "0" : "1"; e.target.textContent = on ? "♡ Save" : "♥ Saved"; e.target.setAttribute("aria-pressed", String(!on));
    loadSide();
  }
  if (d.send) {
    const card = e.target.closest(".pcard");
    card.querySelector(".sendbox").hidden = false;
    e.target.hidden = true;
    card.querySelector("textarea").focus();
  }
  if (d.cancel) {
    const card = e.target.closest(".pcard");
    card.querySelector(".sendbox").hidden = true;
    card.querySelector("[data-send]").hidden = false;
  }
  if (d.confirm) {
    const card = e.target.closest(".pcard");
    const message = card.querySelector("textarea").value;
    const err = card.querySelector(".status");
    err.textContent = "Sending…"; err.className = "status";
    const r = await api("/api/interests", "POST", { to_member_id: Number(d.confirm), message });
    if (!r.ok) { err.textContent = r.data.error || "Could not send"; err.className = "status err"; return; }
    loadIntros(); loadBrowse(true);
  }
});

const where = p => [p.city, p.state, p.country].filter(Boolean).join(", ");
const compatBadge = p => p.compat == null ? "" : `<span class="pill ok" title="How closely your answers match">${Number(p.compat)}% match</span>`;
function card(p) {
  const status = p.interest_status && !["declined", "withdrawn"].includes(p.interest_status) ? STATUS_LABEL[p.interest_status] : null;
  return `<article class="mcard">
    <h3>${paidMark(p)}${esc(p.display_name)}, ${esc(p.age)}</h3>
    <p>${activePill(p)}</p>
    <p class="muted">${esc(where(p) + (p.profession ? " · " + p.profession : ""))}</p>
    <p class="small">${esc([p.marital, p.sect].filter(Boolean).join(" · "))}</p>
    <p>${compatBadge(p)} <span class="pill">Trust ${Number(p.trust_score)} / 100</span></p>
    ${p.about ? `<p class="clamp">${esc(p.about)}</p>` : ""}
    <p class="acts"><a class="btn navybtn small" href="/profile.html?id=${Number(p.id)}">View profile</a>
      <button class="btn ghost-dark small" data-wish="${Number(p.id)}" data-on="${p.wished ? 1 : 0}" aria-pressed="${p.wished ? "true" : "false"}">${p.wished ? "♥ Saved" : "♡ Save"}</button></p>
    ${status ? `<p class="pill">${esc(status)}</p>` : `
      <button class="btn gold small" data-send="${Number(p.id)}">Send interest</button>
      <div class="sendbox form" hidden>
        <label>A short, respectful note (optional)<textarea rows="3" maxlength="400"></textarea></label>
        <div><button class="btn gold small" data-confirm="${Number(p.id)}">Send</button> <button class="linkbtn" data-cancel="1">Cancel</button></div>
        <p class="status" role="status"></p>
      </div>`}
  </article>`;
}

// ---- side lists, wishlist, full profile ----
const mini = p => `<li><a class="minibtn" href="/profile.html?id=${Number(p.id)}"><b>${paidMark(p)}${esc(p.display_name)}, ${esc(p.age)}</b><span>${esc(where(p))}</span>${p.compat == null ? "" : `<i>${Number(p.compat)}%</i>`}</a></li>`;
async function loadSide() {
  const r = await api("/api/home"); if (!r.ok) return;
  const fill = (id, list, empty) => { $(id).innerHTML = list.length ? list.map(mini).join("") : `<li class="muted">${empty}</li>`; };
  fill("sideMatches", r.data.matches, "No matches yet. New members join every week, insha'Allah.");
  fill("sideRecent", r.data.recent, "Profiles you open appear here.");
  fill("sideWish", r.data.wishlist, "Tap the heart on a profile to save it.");
}
window.filtersReady = (async function fillFilters() {
  try {
    const q = await (await fetch("/api/questions")).json();
    const by = Object.fromEntries(q.questions.map(x => [x.id, x]));
    document.querySelectorAll("select[data-q]").forEach(sel => {
      const id = sel.dataset.q;
      const opts = id === "marital" ? q.marital : (by[id].o || [...new Set([...(by[id].sister || []), ...(by[id].brother || [])])]);
      for (const o of opts) sel.add(new Option(o, o));
    });
  } catch {}
})();

async function loadBrowse(reset) {
  if (reset) nextOffset = 0;
  if (nextOffset == null) return;
  const q = new URLSearchParams(new FormData($("filterForm")));
  for (const [k, v] of [...q]) if (!v) q.delete(k);
  q.set("offset", nextOffset);
  const r = await api("/api/browse?" + q);
  if (!r.ok) { $("results").innerHTML = ""; return say("browseStatus", r.data.error || "Could not load profiles", "err"); }
  say("browseStatus", "");
  const html = r.data.profiles.map(card).join("");
  if (reset || nextOffset === 0) $("results").innerHTML = html || "";
  else $("results").insertAdjacentHTML("beforeend", html);
  if (nextOffset === 0 && !r.data.profiles.length) say("browseStatus", "No profiles match yet. New members join every week, insha'Allah.");
  nextOffset = r.data.next_offset;
  $("moreBtn").hidden = nextOffset == null;
}

const prefsOf = () => Object.fromEntries([...new FormData($("filterForm"))].filter(([, v]) => v && v !== "0"));
$("filterForm").addEventListener("submit", e => { e.preventDefault(); loadBrowse(true); api("/api/searchprefs", "PUT", prefsOf()); say("browseStatus", "Search saved. It will be here next time.", "ok"); });
$("filterForm").addEventListener("reset", () => setTimeout(() => { api("/api/searchprefs", "PUT", {}); loadBrowse(true); }, 0));
$("moreBtn").addEventListener("click", () => loadBrowse(false));
$("deleteForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!e.target.elements.reason.value) return say("deleteStatus", "Please choose why you are leaving.", "err");
  if (e.target.elements.confirm.value !== "DELETE") return say("deleteStatus", "Please type DELETE exactly to confirm.", "err");
  if (!confirm("This closes your account and erases your personal data. It cannot be undone. Continue?")) return;
  const r = await api("/api/account", "POST", { action: "delete", confirm: "DELETE", reason: e.target.elements.reason.value });
  if (r.ok) location.href = "/"; else say("deleteStatus", r.data.error || "Could not close the account", "err");
});
$("logoutBtn").addEventListener("click", signOut);

(async function init() {
  const r = await api("/api/me");
  if (!r.ok) return goSignIn();
  me = r.data;
  if (!me.profile || !me.member.gender) { location.href = "/join.html"; return; }
  $("hello").textContent = `Assalamu'alaykum, ${me.profile.display_name}`;
  if (me.profile_incomplete && !$("incompleteNote")) { const n = document.createElement("p"); n.id = "incompleteNote"; n.className = "banner"; n.innerHTML = 'We added a few new details (date of birth and some questions). <a href="/join.html?view=1">Please complete your profile</a> so your profile stays trusted.'; $("hello").after(n); }
  if (!$("greetLine")) { const g = document.createElement("p"); g.id = "greetLine"; g.className = "greet"; g.textContent = "May Allah make your search easy and bless you with your righteous half."; $("hello").after(g); }
  renderGuardians();
  renderChecklist();
  loadIntros();
  try {
    await window.filtersReady;
    if (me.member.gender === "brother") { const d = document.querySelector('select[name="dowry"]'); if (d) d.closest("label").hidden = true; }
    const sp = await api("/api/searchprefs");
    if (sp.ok) for (const [k, v] of Object.entries(sp.data.prefs || {})) { const el = $("filterForm").elements[k]; if (el) el.value = v; }
    if (sp.ok && Object.keys(sp.data.prefs || {}).length) { const adv = document.querySelector(".adv"); if (adv && ["country","state","city","sect","prayer","quran","dress","habits","work","dowry","profession","education","language","min_trust"].some(k => sp.data.prefs[k])) adv.open = true; }
  } catch {}
  loadBrowse(true); loadSide();
})();

$("reviewForm").addEventListener("submit", async e => {
  e.preventDefault();
  const f = e.target.elements;
  say("reviewStatus", "Sending…");
  const r = await api("/api/reviews", "POST", { rating: +f.rating.value, body: f.body.value, show_name: f.show_name.value, show_city: f.show_city.value, consent: f.consent.checked });
  if (!r.ok) return say("reviewStatus", r.data.error || "Could not send your review", "err");
  e.target.reset(); say("reviewStatus", "Jazakallahu khairan. Your review will appear after our team approves it.", "ok");
});

document.addEventListener("error", e => { if (e.target.classList && e.target.classList.contains("thumb")) e.target.remove(); }, true);

$("showDelete").addEventListener("click", () => { $("deleteForm").hidden = !$("deleteForm").hidden; if (!$("deleteForm").hidden) $("deleteForm").querySelector("select").focus(); });
