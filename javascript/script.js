/**
 * Landing page behaviour.
 * All server-specific values live in /config.json (same schema as before).
 */
(() => {
  "use strict";

  const STATUS_POLL_MS = 5 * 60 * 1000;
  const REQUEST_TIMEOUT_MS = 8000;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  let config = null;

  /* ------------------------------------------------------------------ */
  /* Config                                                              */
  /* ------------------------------------------------------------------ */
  async function loadConfig() {
    const res = await fetch("./config.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(`config.json: HTTP ${res.status}`);
    return res.json();
  }

  function applyConfig(cfg) {
    if (cfg.serverName) {
      $$('[data-config="serverName"]').forEach((el) => (el.textContent = cfg.serverName));
    }
    if (cfg.serverIP) {
      $$('[data-config="serverIP"]').forEach((el) => (el.textContent = cfg.serverIP));
    }

    const links = { discord: cfg.discordLink, store: cfg.storeLink };
    $$("[data-link]").forEach((a) => {
      const href = links[a.dataset.link];
      if (href) a.href = href;
    });

    const images = cfg.images ?? {};
    $$("[data-img]").forEach((img) => {
      const src = images[img.dataset.img];
      if (src) img.src = src;
    });
    if (images.hero) {
      $("[data-hero]")?.style.setProperty("--hero-img", `url("${images.hero.replace(/"/g, "%22")}")`);
    }

    renderGameModes(cfg.gameModes ?? []);
  }

  function renderGameModes(modes) {
    const list = $("[data-games]");
    const tpl = $("#game-card");
    if (!list || !tpl) return;

    if (!modes.length) {
      list.innerHTML = "";
      return;
    }

    const frag = document.createDocumentFragment();
    for (const mode of modes) {
      const card = tpl.content.firstElementChild.cloneNode(true);
      const img = $("img", card);
      img.src = mode.imageUrl ?? "";
      img.alt = mode.name ?? "";
      $("h3", card).textContent = mode.name ?? "";
      $("p", card).textContent = mode.description ?? "";
      frag.append(card);
    }
    list.replaceChildren(frag);
  }

  function showConfigError() {
    const list = $("[data-games]");
    if (list && !list.children.length) {
      const li = document.createElement("li");
      li.className = "games-empty";
      li.textContent = "Server list unavailable";
      list.append(li);
    }
    setStatus("offline", "Offline", "Unable to load server config");
  }

  /* ------------------------------------------------------------------ */
  /* Player count                                                        */
  /* ------------------------------------------------------------------ */
  const statusEl = $("[data-status]");
  const countEl = $("[data-player-count]");

  function setStatus(state, label, title) {
    if (!statusEl) return;
    statusEl.classList.toggle("is-offline", state === "offline");
    statusEl.classList.toggle("is-loading", state === "loading");
    countEl.textContent = label;
    statusEl.title = title;
  }

  async function updatePlayerCount() {
    if (!config?.playerAPIUrl || !config?.serverIP) return;
    try {
      const res = await fetch(config.playerAPIUrl + encodeURIComponent(config.serverIP), {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const data = await res.json();
      if (data.online) {
        const n = Number(data.players?.online ?? 0);
        setStatus("online", `${n.toLocaleString()} Online`, `${n} player${n === 1 ? "" : "s"} online · click to copy IP`);
      } else {
        setStatus("offline", "Offline", "Server is offline");
      }
    } catch (err) {
      console.error("Error fetching player count:", err);
      setStatus("offline", "Offline", "Unable to fetch server status");
    }
  }

  function startStatusPolling() {
    setStatus("loading", "...", "Checking server status");
    updatePlayerCount();
    setInterval(() => {
      if (!document.hidden) updatePlayerCount();
    }, STATUS_POLL_MS);
  }

  /* ------------------------------------------------------------------ */
  /* Copy IP + toast                                                     */
  /* ------------------------------------------------------------------ */
  const toast = $("[data-toast]");
  const toastText = $("[data-toast-text]");
  let toastTimer;

  function showToast(message) {
    toastText.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 3000);
  }

  async function copyIP() {
    const ip = config?.serverIP;
    if (!ip) return;
    try {
      await navigator.clipboard.writeText(ip);
    } catch {
      // Fallback for non-secure contexts (http:// or file://)
      const ta = Object.assign(document.createElement("textarea"), { value: ip });
      ta.style.cssText = "position:fixed;opacity:0";
      document.body.append(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    showToast(`IP copied: ${ip}`);
  }

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-copy-ip]")) copyIP();
  });

  /* ------------------------------------------------------------------ */
  /* Header + mobile menu                                                */
  /* ------------------------------------------------------------------ */
  const header = $("[data-header]");
  const onScroll = () => header.classList.toggle("is-scrolled", window.scrollY > 24);
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  const toggle = $("[data-menu-toggle]");
  const nav = $("[data-nav]");

  function setMenu(open) {
    nav.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  }

  toggle.addEventListener("click", () => setMenu(!nav.classList.contains("is-open")));
  nav.addEventListener("click", (e) => e.target.closest("a") && setMenu(false));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && nav.classList.contains("is-open")) {
      setMenu(false);
      toggle.focus();
    }
  });
  matchMedia("(min-width: 761px)").addEventListener("change", (e) => e.matches && setMenu(false));

  const year = $("[data-year]");
  if (year) year.textContent = new Date().getFullYear();

  /* ------------------------------------------------------------------ */
  /* Particles: tiny canvas replacement for particles.js                 */
  /* ------------------------------------------------------------------ */
  function initParticles({ amount = 60, color = "#ffffff" } = {}) {
    const canvas = $("#particles");
    if (!canvas || reducedMotion.matches) return;

    const ctx = canvas.getContext("2d");
    const dpr = Math.min(devicePixelRatio || 1, 2);
    let w = 0, h = 0, particles = [], raf = 0, last = 0;

    const rand = (min, max) => min + Math.random() * (max - min);
    const spawn = (anywhere) => ({
      x: rand(0, w),
      y: anywhere ? rand(0, h) : rand(-20, -4),
      r: rand(0.6, 3),
      vy: rand(20, 70),           // px per second, drifting down
      vx: rand(-12, 12),
      a: rand(0.15, 0.55),
    });

    function resize() {
      w = innerWidth;
      h = innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Scale count with viewport area (like particles.js density, 800px area base)
      const target = Math.round(amount * Math.min((w * h) / (1280 * 800), 1.5));
      while (particles.length < target) particles.push(spawn(true));
      particles.length = target;
    }

    function frame(t) {
      const dt = Math.min((t - (last || t)) / 1000, 0.05);
      last = t;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = color;
      for (const p of particles) {
        p.y += p.vy * dt;
        p.x += p.vx * dt;
        if (p.y > h + 8 || p.x < -8 || p.x > w + 8) Object.assign(p, spawn(false));
        ctx.globalAlpha = p.a;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    }

    const start = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };

    resize();
    addEventListener("resize", resize, { passive: true });
    document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
    reducedMotion.addEventListener("change", (e) => (e.matches ? (stop(), ctx.clearRect(0, 0, w, h)) : start()));
    start();
  }

  /* ------------------------------------------------------------------ */
  /* Boot                                                                */
  /* ------------------------------------------------------------------ */
  loadConfig()
    .then((cfg) => {
      config = cfg;
      applyConfig(cfg);
      if (cfg.particles?.enabled) initParticles(cfg.particles);
      startStatusPolling();
    })
    .catch((err) => {
      console.error("Failed to load config.json:", err);
      showConfigError();
    });
})();
