/* Shared Client Utilities & Aurora Backdrop Engine for CampusRecovery */
(function () {
  const TOKEN_KEY = "campusToken";

  function getToken() {
    try {
      return localStorage.getItem(TOKEN_KEY) || "";
    } catch {
      return "";
    }
  }

  function setToken(token) {
    localStorage.setItem(TOKEN_KEY, token);
  }

  function clearToken() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem("campusUser");
  }

  async function apiFetch(url, options = {}) {
    const token = getToken();
    const headers = Object.assign(
      { "Content-Type": "application/json" },
      options.headers || {}
    );
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(url, Object.assign({}, options, { headers }));
    const rawText = await res.text();
    let data = {};
    let parsedJson = false;
    if (rawText) {
      try {
        data = JSON.parse(rawText);
        parsedJson = true;
      } catch {
        data = {};
      }
    }

    if (res.status === 401 && !options.skipAuthRedirect) {
      clearToken();
      window.location.href = "login.html";
      throw new Error(data.message || "Session expired");
    }

    if (!res.ok) {
      throw new Error(data.message || "Request failed");
    }

    if (!parsedJson && url.indexOf("/api/") === 0) {
      throw new Error("Server returned an unexpected response. Please try again.");
    }

    return data;
  }

  async function requireSession() {
    const token = getToken();
    if (!token) {
      window.location.href = "login.html";
      return false;
    }
    try {
      await apiFetch("/api/auth/session", { method: "GET" });
      return true;
    } catch {
      clearToken();
      window.location.href = "login.html";
      return false;
    }
  }

  function initAuroraBackdrop() {
    if (document.querySelector(".aurora-backdrop")) return;
    const backdrop = document.createElement("div");
    backdrop.className = "aurora-backdrop";
    backdrop.setAttribute("aria-hidden", "true");
    backdrop.innerHTML = `
      <div class="aurora-orb aurora-orb-1"></div>
      <div class="aurora-orb aurora-orb-2"></div>
      <div class="aurora-orb aurora-orb-3"></div>
      <div class="aurora-particles"></div>
    `;
    document.body.prepend(backdrop);
  }

  function initScrollReveal() {
    const targets = document.querySelectorAll(".reveal-on-scroll");
    if (!targets.length) return;

    if (!("IntersectionObserver" in window)) {
      targets.forEach(function (el) { el.classList.add("is-visible"); });
      return;
    }

    const observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -30px 0px" }
    );

    targets.forEach(function (el) {
      observer.observe(el);
    });

    // Safety fallback so above-the-fold or fast-scrolled elements never stay invisible
    setTimeout(function () {
      targets.forEach(function (el) {
        const rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight + 120) {
          el.classList.add("is-visible");
        }
      });
    }, 550);
  }

  function initMobileNav() {
    const btn = document.getElementById("mobileMenuBtn");
    const nav = document.getElementById("primaryNav");
    if (!btn || !nav) return;
    btn.addEventListener("click", function () {
      const isOpen = nav.classList.toggle("open");
      btn.setAttribute("aria-expanded", isOpen ? "true" : "false");
    });
  }

  function renderNotice(el, type, text) {
    if (!el) return;
    el.className = `notice-banner visible notice-${type}`;
    el.textContent = text;
  }

  function clearNotice(el) {
    if (!el) return;
    el.className = "notice-banner";
    el.textContent = "";
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatTimeAgo(iso) {
    if (!iso) return "Just now";
    const diff = Math.max(0, Date.now() - new Date(iso).getTime());
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return new Date(iso).toISOString().slice(0, 10);
  }

  function getSafeUrl(url) {
    const raw = String(url || "").trim();
    if (raw.startsWith("https://") || raw.startsWith("http://")) {
      return raw;
    }
    return "";
  }

  const THEME_KEY = "campusTheme";

  function getSavedTheme() {
    try {
      return localStorage.getItem(THEME_KEY) === "light" ? "light" : "velvet";
    } catch {
      return "velvet";
    }
  }

  function themeIconSvg(theme) {
    if (theme === "velvet") {
      return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;
    }
    return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;
  }

  function applyTheme(theme) {
    const next = theme === "light" ? "light" : "velvet";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore storage errors
    }
    document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
      const icon = themeIconSvg(next);
      if (btn.classList.contains("auth-theme-btn")) {
        btn.innerHTML = icon;
      } else {
        const nextLabel = next === "velvet" ? "Light" : "Velvet";
        btn.innerHTML = `${icon}<span>${nextLabel}</span>`;
      }
      btn.setAttribute("aria-label", next === "velvet" ? "Switch to Light Design" : "Switch to Velvet Design");
      btn.setAttribute("title", next === "velvet" ? "Switch to Light Design" : "Switch to Velvet Design");
    });
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "velvet";
    applyTheme(current === "light" ? "velvet" : "light");
  }

  function initTheme() {
    const headerActions = document.querySelector(".header-actions");
    if (headerActions && !document.querySelector("[data-theme-toggle]")) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "theme-toggle-btn";
      btn.setAttribute("data-theme-toggle", "true");
      headerActions.prepend(btn);
    }
    document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
      if (!btn.dataset.themeBound) {
        btn.dataset.themeBound = "1";
        btn.addEventListener("click", toggleTheme);
      }
    });
    applyTheme(getSavedTheme());
  }

  applyTheme(getSavedTheme());

  document.addEventListener("DOMContentLoaded", function () {
    initTheme();
    initAuroraBackdrop();
    initMobileNav();
    initScrollReveal();
  });

  async function fetchMyProfile() {
    try {
      const res = await apiFetch("/api/auth/me", { method: "GET", skipAuthRedirect: true });
      return res.user || null;
    } catch {
      return null;
    }
  }

  function bindDropZone(zoneEl, inputEl, previewEl, noticeEl, onChangeDataUrl) {
    if (!zoneEl || !inputEl) return;

    function handleFile(file) {
      if (!file) {
        if (previewEl) {
          previewEl.style.display = "none";
          previewEl.src = "";
        }
        onChangeDataUrl("");
        return;
      }
      if (!file.type.startsWith("image/")) {
        if (noticeEl) renderNotice(noticeEl, "error", "Please select a JPG, PNG, or WEBP image file.");
        inputEl.value = "";
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        if (noticeEl) renderNotice(noticeEl, "error", "Image must be 5 MB or smaller.");
        inputEl.value = "";
        return;
      }
      if (noticeEl) clearNotice(noticeEl);
      const reader = new FileReader();
      reader.onload = function (e) {
        const result = e.target.result || "";
        if (previewEl) {
          previewEl.src = result;
          previewEl.style.display = "block";
        }
        onChangeDataUrl(result);
      };
      reader.readAsDataURL(file);
    }

    zoneEl.addEventListener("click", function (e) {
      if (e.target !== inputEl) inputEl.click();
    });

    inputEl.addEventListener("change", function () {
      handleFile(this.files[0]);
    });

    zoneEl.addEventListener("dragover", function (e) {
      e.preventDefault();
      zoneEl.classList.add("drag-over");
    });

    zoneEl.addEventListener("dragleave", function () {
      zoneEl.classList.remove("drag-over");
    });

    zoneEl.addEventListener("drop", function (e) {
      e.preventDefault();
      zoneEl.classList.remove("drag-over");
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleFile(file);
    });
  }

  function generateQrSvg(code, size) {
    const dim = Number(size) || 124;
    const text = String(code || "CAMPUSRECOVERY");
    const n = 21;
    let seed = 2166136261;
    for (let i = 0; i < text.length; i++) {
      seed ^= text.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }

    const cells = Array.from({ length: n }, function () {
      return new Array(n).fill(false);
    });

    function markFinder(ox, oy) {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          cells[oy + r][ox + c] = border || inner;
        }
      }
    }
    markFinder(0, 0);
    markFinder(n - 7, 0);
    markFinder(0, n - 7);

    function inFinderZone(r, c) {
      return (r < 8 && c < 8) || (r < 8 && c >= n - 8) || (r >= n - 8 && c < 8);
    }

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (inFinderZone(r, c)) continue;
        if (r === 6 || c === 6) {
          cells[r][c] = (r + c) % 2 === 0;
          continue;
        }
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        seed ^= seed << 5;
        cells[r][c] = (seed & 1) === 1;
      }
    }

    let rects = "";
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (cells[r][c]) {
          rects += `<rect x="${c + 1}" y="${r + 1}" width="1" height="1" rx="0.16"></rect>`;
        }
      }
    }
    return `<svg viewBox="0 0 ${n + 2} ${n + 2}" width="${dim}" height="${dim}" role="img" aria-label="Verification QR code for ${escapeHtml(text)}" style="display:block;background:#FFFFFF;border-radius:10px;"><g fill="#0F172A">${rects}</g></svg>`;
  }

  window.CampusPortal = {
    getToken,
    setToken,
    clearToken,
    apiFetch,
    requireSession,
    fetchMyProfile,
    bindDropZone,
    toggleTheme,
    generateQrSvg,
    renderNotice,
    clearNotice,
    escapeHtml,
    formatTimeAgo,
  };
})();
