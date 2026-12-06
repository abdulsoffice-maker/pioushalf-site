// Signed-in header: one consistent menu on every account page, and the member's name next to Sign out.
async function whoRun() {
  const out = document.getElementById("logoutBtn"); if (!out) return;
  let me; try { const r = await fetch("/api/me", { credentials: "same-origin" }); if (!r.ok) return; me = await r.json(); } catch { return; }
  if (!me || !me.member) return;
  const header = out.parentElement;
  let nav = header.querySelector("nav"); if (!nav) { nav = document.createElement("nav"); nav.setAttribute("aria-label", "Account"); out.before(nav); }
  const links = [["/", "Home"], ["/dashboard.html", "Dashboard"], ["/join.html?view=1", "My profile"], ["/rooms.html", "Discussion rooms"], ["/guardian.html", "Guardian"]];
  if (me.is_admin) links.push(["/admin.html", "Admin"]);
  const here = location.pathname.replace(/\.html$/, "");
  nav.innerHTML = "";
  for (const [href, label] of links) { const a = document.createElement("a"); a.href = href; a.textContent = label; if (here === href.replace(/\.html$/, "")) a.setAttribute("aria-current", "page"); nav.appendChild(a); }
  const name = (me.profile && me.profile.display_name) || me.member.email.split("@")[0];
  let who = document.getElementById("whoName");
  if (!who) { who = document.createElement("a"); who.id = "whoName"; who.className = "who"; who.href = "/join.html?view=1"; out.before(who); }
  who.textContent = name; who.title = "My profile";
  out.hidden = false;
}
whoRun();
window.addEventListener("who:refresh", whoRun);
