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
    let data = {};
    try {
      data = await res.json();
    } catch {
      data = {};
    }

    if (res.status === 401 && !options.skipAuthRedirect) {
      clearToken();
      window.location.href = "login.html";
      throw new Error(data.message || "Session expired");
    }

    if (!res.ok) {
      throw new Error(data.message || "Request failed");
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

  function initAiAssistant() {
    if (document.getElementById("campusAiLauncher")) return;

    const STORAGE_KEY = "campusAiHistory";
    let history = [];
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) history = JSON.parse(saved);
      if (!Array.isArray(history)) history = [];
    } catch {
      history = [];
    }

    if (history.length === 0) {
      history = [
        {
          role: "model",
          text: "Hi! I am your CampusRecovery AI Assistant. Ask me anything about creating an account, reporting a lost or found item, privacy rules, or web recovery tips (like blocking a lost SIM or ID card).",
          sources: [],
        },
      ];
    }

    const launcher = document.createElement("button");
    launcher.type = "button";
    launcher.id = "campusAiLauncher";
    launcher.className = "ai-launcher";
    launcher.setAttribute("aria-expanded", "false");
    launcher.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 3l1.9 4.5L18.5 9l-4.6 1.5L12 15l-1.9-4.5L5.5 9l4.6-1.5L12 3z"></path>
        <path d="M5 18l.9 2.1L8 21l-2.1.9L5 24l-.9-2.1L2 21l2.1-.9L5 18z"></path>
      </svg>
      <span>AI Assistant</span>
    `;

    const drawer = document.createElement("section");
    drawer.id = "campusAiDrawer";
    drawer.className = "ai-drawer";
    drawer.setAttribute("aria-label", "Beginner AI Assistant");
    drawer.innerHTML = `
      <div class="ai-drawer-head">
        <div>
          <div class="ai-drawer-title">Campus AI Assistant</div>
          <div class="ai-drawer-sub">Beginner Guide &amp; Google Search Helper</div>
        </div>
        <div class="ai-drawer-actions">
          <button type="button" class="ai-head-btn" id="aiClearBtn" title="Reset chat">Reset</button>
          <button type="button" class="ai-head-btn" id="aiCloseBtn" aria-label="Close AI Assistant">&times;</button>
        </div>
      </div>

      <div class="ai-quick-bar">
        <button type="button" class="ai-quick-btn" data-ai-prompt="How do I use this app step by step as a beginner?">How to use app?</button>
        <button type="button" class="ai-quick-btn" data-ai-prompt="How do I create an account and what are the password rules?">Account &amp; Password</button>
        <button type="button" class="ai-quick-btn" data-ai-prompt="Is my personal profile hidden from other students?">Privacy check</button>
        <button type="button" class="ai-quick-btn" data-ai-prompt="I lost my mobile phone on campus. What steps should I follow immediately?">Lost phone tips</button>
      </div>

      <div class="ai-messages" id="aiMessagesFeed" aria-live="polite"></div>

      <div class="ai-drawer-foot">
        <label class="ai-search-opt">
          <input type="checkbox" id="aiUseSearchCheck">
          <span>Use Google Search for live recovery advice</span>
        </label>
        <div id="aiDrawerNotice" class="notice-banner" role="status"></div>
        <form id="aiDrawerForm" class="ai-input-row" novalidate>
          <input type="text" id="aiPromptInput" class="form-input" placeholder="Ask anything in English or Hinglish..." maxlength="1500">
          <button type="submit" class="btn btn-primary btn-sm" id="aiSendBtn">Ask</button>
        </form>
      </div>
    `;

    document.body.appendChild(launcher);
    document.body.appendChild(drawer);

    const feedEl = document.getElementById("aiMessagesFeed");
    const noticeEl = document.getElementById("aiDrawerNotice");
    const inputEl = document.getElementById("aiPromptInput");
    const sendBtn = document.getElementById("aiSendBtn");
    const useSearchCheck = document.getElementById("aiUseSearchCheck");

    function saveHistory() {
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(history.slice(-16)));
      } catch {
        // ignore storage quota errors
      }
    }

    function renderMessages() {
      feedEl.innerHTML = history
        .map(function (item) {
          const isUser = item.role === "user";
          const sources = Array.isArray(item.sources) ? item.sources : [];
          const sourcesHtml =
            !isUser && sources.length > 0
              ? `<div class="ai-sources">
                   <strong style="color: var(--ink-muted);">Google Search Sources:</strong>
                   ${sources
                     .slice(0, 4)
                     .map(function (s) {
                       const safe = getSafeUrl(s.uri);
                       if (!safe) return "";
                       return `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.title || safe)}</a>`;
                     })
                     .join("")}
                 </div>`
              : "";
          return `
            <div class="ai-msg ${isUser ? "ai-msg-user" : "ai-msg-model"}">
              <div>${escapeHtml(item.text)}</div>
              ${sourcesHtml}
            </div>
          `;
        })
        .join("");
      feedEl.scrollTop = feedEl.scrollHeight;
    }

    function toggleDrawer(forceOpen) {
      const open = typeof forceOpen === "boolean" ? forceOpen : !drawer.classList.contains("open");
      drawer.classList.toggle("open", open);
      launcher.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) {
        renderMessages();
        setTimeout(function () { inputEl.focus(); }, 60);
      }
    }

    async function askAssistant(questionText) {
      const clean = String(questionText || "").trim();
      if (!clean) return;
      clearNotice(noticeEl);

      const priorHistory = history.slice(1).map(function (m) {
        return { role: m.role, text: m.text };
      });
      history.push({ role: "user", text: clean, sources: [] });
      saveHistory();
      renderMessages();

      inputEl.value = "";
      sendBtn.disabled = true;
      sendBtn.textContent = "...";

      try {
        const res = await apiFetch("/api/ai/assistant", {
          method: "POST",
          skipAuthRedirect: true,
          body: JSON.stringify({
            message: clean,
            history: priorHistory,
            useSearch: useSearchCheck.checked,
            page: window.location.pathname.split("/").pop() || "index.html",
          }),
        });
        history.push({
          role: "model",
          text: res.reply,
          sources: Array.isArray(res.sources) ? res.sources : [],
        });
        saveHistory();
        renderMessages();
      } catch (err) {
        renderNotice(noticeEl, "error", err.message || "Could not reach AI Assistant.");
      } finally {
        sendBtn.disabled = false;
        sendBtn.textContent = "Ask";
      }
    }

    launcher.addEventListener("click", function () { toggleDrawer(); });
    document.getElementById("aiCloseBtn").addEventListener("click", function () { toggleDrawer(false); });
    document.getElementById("aiClearBtn").addEventListener("click", function () {
      history = [
        {
          role: "model",
          text: "Chat cleared! Ask me anything about CampusRecovery or recovery help.",
          sources: [],
        },
      ];
      saveHistory();
      clearNotice(noticeEl);
      renderMessages();
    });

    drawer.querySelectorAll("[data-ai-prompt]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        askAssistant(btn.getAttribute("data-ai-prompt"));
      });
    });

    document.getElementById("aiDrawerForm").addEventListener("submit", function (e) {
      e.preventDefault();
      askAssistant(inputEl.value);
    });

    window.CampusPortal.openAssistant = function (prefillPrompt) {
      toggleDrawer(true);
      if (prefillPrompt) {
        askAssistant(prefillPrompt);
      }
    };
  }

  const THEME_KEY = "campusTheme";

  function getSavedTheme() {
    try {
      return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  }

  function themeIconSvg(theme) {
    if (theme === "dark") {
      return `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;
    }
    return `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;
  }

  function applyTheme(theme) {
    const next = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore storage errors
    }
    document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
      btn.innerHTML = themeIconSvg(next);
      btn.setAttribute("aria-label", next === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode");
      btn.setAttribute("title", next === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode");
    });
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    applyTheme(current === "dark" ? "light" : "dark");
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
    initAiAssistant();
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

  window.CampusPortal = {
    getToken,
    setToken,
    clearToken,
    apiFetch,
    requireSession,
    fetchMyProfile,
    bindDropZone,
    toggleTheme,
    renderNotice,
    clearNotice,
    escapeHtml,
    formatTimeAgo,
    openAssistant: function () {},
  };
})();
