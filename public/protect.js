// Light deterrents only: no website can fully stop a screenshot. Real protection is in the terms, the private storage and the server checks.
(() => {
  const guarded = el => el && el.closest && el.closest("img, .logo, .brand, .myphoto, .thumb");
  document.addEventListener("contextmenu", e => { if (guarded(e.target)) e.preventDefault(); });
  document.addEventListener("dragstart", e => { if (guarded(e.target)) e.preventDefault(); });
})();

// Back-to-top button: appears after scrolling down, one tap returns to the top.
(() => {
  const b = document.createElement("button");
  b.type = "button"; b.className = "totop"; b.setAttribute("aria-label", "Back to top"); b.textContent = "↑"; b.hidden = true;
  b.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  document.body.appendChild(b);
  const upd = () => { b.hidden = window.scrollY < 500; };
  window.addEventListener("scroll", upd, { passive: true }); upd();
})();
