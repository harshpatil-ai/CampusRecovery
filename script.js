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
      const authErr = new Error(data.message || "Session expired");
      authErr.status = 401;
      throw authErr;
    }

    if (!res.ok) {
      const reqErr = new Error(data.message || "Request failed");
      reqErr.status = res.status;
      throw reqErr;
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
      const labelText = next === "dark" ? "Light Mode" : "Dark Mode";
      if (btn.hasAttribute("data-theme-labeled")) {
        btn.innerHTML = `${themeIconSvg(next)}<span>${labelText}</span>`;
      } else {
        btn.innerHTML = themeIconSvg(next);
      }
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
    initScrollReveal();
    initPWA();
    if (document.body && document.body.getAttribute("data-workspace-shell") === "true") {
      initWorkspaceShell();
    }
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

  function getDisplayName(user) {
    if (!user) return "Student";
    const first = String(user.firstName || "").trim();
    const last = String(user.lastName || "").trim();
    return [first, last].filter(Boolean).join(" ") || String(user.name || "").trim() || "Student";
  }

  function renderAvatarEl(el, user) {
    if (!el) return;
    const displayName = getDisplayName(user);
    const avatarUrl = user && user.avatarUrl ? String(user.avatarUrl).trim() : "";
    if (avatarUrl) {
      el.innerHTML = `<img src="${escapeHtml(avatarUrl)}" alt="${escapeHtml(displayName)}">`;
    } else {
      el.textContent = displayName.charAt(0).toUpperCase() || "S";
    }
  }

  function syncShellProfile(user) {
    if (!user) return;
    const displayName = getDisplayName(user);
    const nameEl = document.getElementById("profileBtnName");
    if (nameEl) nameEl.textContent = displayName;
    const dropNameEl = document.getElementById("topbarDropName");
    if (dropNameEl) dropNameEl.textContent = displayName;
    const subEl = document.getElementById("profileDropdownName");
    if (subEl) subEl.textContent = "View & edit profile ›";
    renderAvatarEl(document.getElementById("profileInitial"), user);
    renderAvatarEl(document.getElementById("topbarAvatar"), user);

    const isStrictOwner = Boolean(
      user.isOwner === true &&
      String(user.email || "").trim().toLowerCase() === "harshpatil5787@gmail.com"
    );
    if (isStrictOwner) {
      document.querySelectorAll(".sidebar-profile-name-row .status-label, .glass-dropdown-head .status-label").forEach(function (badge) {
        badge.textContent = "OWNER";
      });
      const nav = document.querySelector("#dashMenuBar .sidebar-nav");
      if (nav && !document.getElementById("sidebarOwnerLink")) {
        const currentFile = (window.location.pathname.split("/").pop() || "").toLowerCase();
        const ownerLink = document.createElement("a");
        ownerLink.href = "owner.html";
        ownerLink.id = "sidebarOwnerLink";
        ownerLink.className = "sidebar-link" + (currentFile === "owner.html" ? " active" : "");
        ownerLink.innerHTML = `
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
          <span>Owner Control</span>
        `;
        ownerLink.addEventListener("click", function () {
          const shell = document.getElementById("dashShell");
          if (shell && window.innerWidth <= 960) {
            shell.classList.remove("mobile-menu-open");
          }
        });
        const firstLink = nav.querySelector("a.sidebar-link");
        if (firstLink && firstLink.nextSibling) {
          nav.insertBefore(ownerLink, firstLink.nextSibling);
        } else {
          nav.prepend(ownerLink);
        }
      }
    } else {
      const existingOwnerLink = document.getElementById("sidebarOwnerLink");
      if (existingOwnerLink) existingOwnerLink.remove();
      document.querySelectorAll(".sidebar-profile-name-row .status-label, .glass-dropdown-head .status-label").forEach(function (badge) {
        badge.textContent = "STUDENT";
      });
    }
  }

  function mountSharedChangePwModal() {
    if (document.getElementById("changePwModal")) return;
    const wrap = document.createElement("div");
    wrap.innerHTML = `
      <div class="modal-backdrop" id="changePwModal" role="dialog" aria-modal="true" aria-labelledby="changePwTitle">
        <div class="modal-panel" style="max-width: 440px;">
          <div class="modal-header">
            <div>
              <p class="section-kicker" style="margin-bottom: 4px;">Account Security</p>
              <h2 id="changePwTitle" style="font-size: 21px;">Change Password</h2>
            </div>
            <button type="button" class="modal-close" id="closeChangePwBtn" aria-label="Close modal">&times;</button>
          </div>
          <form id="changePwForm" style="display: flex; flex-direction: column; gap: 14px;" novalidate>
            <div class="form-group">
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                <label class="form-label" for="curPwInput">Current Password</label>
                <button type="button" class="forgot-link-btn" id="switchToForgotPwBtn" style="font-size: 12px;">Forgot Password?</button>
              </div>
              <input type="password" id="curPwInput" class="form-input" placeholder="Enter your current password" required>
            </div>
            <div class="form-group">
              <label class="form-label" for="newPwInput">New Password</label>
              <input type="password" id="newPwInput" class="form-input" placeholder="Include at least 1 special character (@, #, $, !)" required>
            </div>
            <div class="form-group">
              <label class="form-label" for="confirmNewPwInput">Confirm New Password</label>
              <input type="password" id="confirmNewPwInput" class="form-input" placeholder="Re-enter new password" required>
            </div>
            <div id="changePwNotice" class="notice-banner" role="status"></div>
            <div style="display: flex; gap: 10px; justify-content: flex-end; margin-top: 6px;">
              <button type="button" class="btn btn-secondary btn-sm" id="cancelChangePwBtn">Cancel</button>
              <button type="submit" class="btn btn-primary btn-sm" id="savePwBtn">Update Password</button>
            </div>
          </form>

          <div id="forgotPwFlow" style="display: none; flex-direction: column; gap: 14px;">
            <div style="display: flex; align-items: center; justify-content: space-between;">
              <button type="button" class="forgot-link-btn" id="backToChangePwBtn">&larr; Back to Change Password</button>
              <span class="tabular-nums" id="fpStepBadge" style="font-size: 11.5px; color: var(--ink-muted);">Step 1 of 3</span>
            </div>
            <div id="fpStep1" style="display: flex; flex-direction: column; gap: 12px;">
              <div class="form-group">
                <label class="form-label" for="fpEmailInput">Email Verification &mdash; Registered Personal Email</label>
                <input type="email" id="fpEmailInput" class="form-input" placeholder="yourname@gmail.com" required>
              </div>
              <button type="button" class="btn btn-primary" id="fpSendCodeBtn">Send Verification Code</button>
            </div>
            <div id="fpStep2" style="display: none; flex-direction: column; gap: 12px;">
              <p style="font-size: 13px; color: var(--ink-secondary);">
                Enter the 6-digit verification code sent to <strong id="fpTargetEmailLabel"></strong>.
              </p>
              <div class="form-group">
                <label class="form-label" for="fpCodeInput">Email Verification Code</label>
                <input type="text" id="fpCodeInput" class="form-input tabular-nums" maxlength="6" inputmode="numeric" placeholder="Enter 6-digit code from email">
              </div>
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px;">
                <button type="button" class="forgot-link-btn" id="fpResendCodeBtn">Resend Code</button>
                <button type="button" class="btn btn-primary" id="fpVerifyCodeBtn">Verify Code</button>
              </div>
            </div>
            <div id="fpStep3" style="display: none; flex-direction: column; gap: 12px;">
              <div style="padding: 9px 12px; border-radius: var(--radius-sm); background: var(--status-found-bg); border: 1px solid var(--border-hairline); font-size: 12.5px; color: var(--status-found); font-weight: 600;">
                &#10003; Email Verified (<span id="fpVerifiedEmailText"></span>)
              </div>
              <div class="form-group">
                <label class="form-label" for="fpNewPwInput">New Password</label>
                <input type="password" id="fpNewPwInput" class="form-input" placeholder="Include at least 1 special character (@, #, $, !)">
              </div>
              <div class="form-group">
                <label class="form-label" for="fpConfirmPwInput">Confirm New Password</label>
                <input type="password" id="fpConfirmPwInput" class="form-input" placeholder="Re-enter new password">
              </div>
              <button type="button" class="btn btn-primary" id="fpResetPwBtn">Update Password</button>
            </div>
            <div id="fpNotice" class="notice-banner" role="status"></div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap.firstElementChild);
  }

  function initChangePwModalController(getUserEmail) {
    const modal = document.getElementById("changePwModal");
    if (!modal || modal.dataset.bound === "1") return;
    modal.dataset.bound = "1";

    const changePwTitle = document.getElementById("changePwTitle");
    const changePwForm = document.getElementById("changePwForm");
    const changePwNotice = document.getElementById("changePwNotice");
    const forgotPwFlow = document.getElementById("forgotPwFlow");
    const fpStepBadge = document.getElementById("fpStepBadge");
    const fpStep1 = document.getElementById("fpStep1");
    const fpStep2 = document.getElementById("fpStep2");
    const fpStep3 = document.getElementById("fpStep3");
    const fpEmailInput = document.getElementById("fpEmailInput");
    const fpTargetEmailLabel = document.getElementById("fpTargetEmailLabel");
    const fpVerifiedEmailText = document.getElementById("fpVerifiedEmailText");
    const fpCodeInput = document.getElementById("fpCodeInput");
    const fpNewPwInput = document.getElementById("fpNewPwInput");
    const fpConfirmPwInput = document.getElementById("fpConfirmPwInput");
    const fpNotice = document.getElementById("fpNotice");

    let fpResetEmail = "";
    let fpResetToken = "";

    function setFpStep(step) {
      fpStep1.style.display = step === 1 ? "flex" : "none";
      fpStep2.style.display = step === 2 ? "flex" : "none";
      fpStep3.style.display = step === 3 ? "flex" : "none";
      fpStepBadge.textContent = "Step " + step + " of 3";
      if (step === 3) {
        fpVerifiedEmailText.textContent = fpResetEmail || (typeof getUserEmail === "function" ? getUserEmail() : "") || "verified";
      }
    }

    function showChangePwMode() {
      changePwTitle.textContent = "Change Password";
      changePwForm.style.display = "flex";
      forgotPwFlow.style.display = "none";
      clearNotice(changePwNotice);
      clearNotice(fpNotice);
    }

    function showForgotPwMode() {
      changePwTitle.textContent = "Forgot Password";
      changePwForm.style.display = "none";
      forgotPwFlow.style.display = "flex";
      clearNotice(fpNotice);
      fpResetToken = "";
      fpCodeInput.value = "";
      fpNewPwInput.value = "";
      fpConfirmPwInput.value = "";
      const email = typeof getUserEmail === "function" ? getUserEmail() : "";
      if (email && !fpEmailInput.value.trim()) {
        fpEmailInput.value = email;
      }
      setFpStep(1);
    }

    function closeChangePw() {
      modal.classList.remove("open");
    }

    window.CampusPortal.openChangePasswordModal = function () {
      changePwForm.reset();
      fpResetToken = "";
      showChangePwMode();
      modal.classList.add("open");
    };

    document.getElementById("switchToForgotPwBtn").addEventListener("click", showForgotPwMode);
    document.getElementById("backToChangePwBtn").addEventListener("click", showChangePwMode);
    document.getElementById("closeChangePwBtn").addEventListener("click", closeChangePw);
    document.getElementById("cancelChangePwBtn").addEventListener("click", closeChangePw);

    changePwForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      clearNotice(changePwNotice);
      const currentPassword = document.getElementById("curPwInput").value;
      const newPassword = document.getElementById("newPwInput").value;
      const confirmNewPassword = document.getElementById("confirmNewPwInput").value;
      if (!currentPassword || !newPassword) {
        renderNotice(changePwNotice, "error", "Current password and new password are required.");
        return;
      }
      if (newPassword !== confirmNewPassword) {
        renderNotice(changePwNotice, "error", "New password and Confirm New Password do not match.");
        return;
      }
      const saveBtn = document.getElementById("savePwBtn");
      saveBtn.disabled = true;
      try {
        const res = await apiFetch("/api/auth/change-password", {
          method: "POST",
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        renderNotice(changePwNotice, "success", res.message || "Password updated successfully.");
        setTimeout(closeChangePw, 950);
      } catch (err) {
        renderNotice(changePwNotice, "error", err.message || "Could not update password.");
      } finally {
        saveBtn.disabled = false;
      }
    });

    async function requestCode() {
      clearNotice(fpNotice);
      const email = fpEmailInput.value.trim().toLowerCase();
      if (!email) {
        renderNotice(fpNotice, "error", "Please enter your Personal Email address.");
        return;
      }
      const btn = document.getElementById("fpSendCodeBtn");
      const resendBtn = document.getElementById("fpResendCodeBtn");
      btn.disabled = true;
      resendBtn.disabled = true;
      try {
        const data = await apiFetch("/api/auth/forgot-password/request", {
          method: "POST",
          skipAuthRedirect: true,
          body: JSON.stringify({ email }),
        });
        fpResetEmail = email;
        fpTargetEmailLabel.textContent = email;
        setFpStep(2);
        renderNotice(fpNotice, "success", data.message || "Verification code sent to your email.");
      } catch (err) {
        renderNotice(fpNotice, "error", err.message || "Could not send verification code.");
      } finally {
        btn.disabled = false;
        resendBtn.disabled = false;
      }
    }

    document.getElementById("fpSendCodeBtn").addEventListener("click", requestCode);
    document.getElementById("fpResendCodeBtn").addEventListener("click", requestCode);

    document.getElementById("fpVerifyCodeBtn").addEventListener("click", async function () {
      clearNotice(fpNotice);
      const code = fpCodeInput.value.trim();
      if (!code) {
        renderNotice(fpNotice, "error", "Please enter the 6-digit verification code from your email.");
        return;
      }
      const btn = document.getElementById("fpVerifyCodeBtn");
      btn.disabled = true;
      try {
        const data = await apiFetch("/api/auth/forgot-password/verify", {
          method: "POST",
          skipAuthRedirect: true,
          body: JSON.stringify({ email: fpResetEmail, code }),
        });
        fpResetToken = data.resetToken || "";
        setFpStep(3);
        renderNotice(fpNotice, "success", data.message || "Email verified! Set your new password.");
      } catch (err) {
        renderNotice(fpNotice, "error", err.message || "Invalid verification code.");
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("fpResetPwBtn").addEventListener("click", async function () {
      clearNotice(fpNotice);
      const newPassword = fpNewPwInput.value;
      const confirmPw = fpConfirmPwInput.value;
      if (!newPassword) {
        renderNotice(fpNotice, "error", "Please enter your new password.");
        return;
      }
      if (newPassword !== confirmPw) {
        renderNotice(fpNotice, "error", "New password and Confirm Password do not match.");
        return;
      }
      const btn = document.getElementById("fpResetPwBtn");
      btn.disabled = true;
      try {
        const data = await apiFetch("/api/auth/forgot-password/reset", {
          method: "POST",
          skipAuthRedirect: true,
          body: JSON.stringify({ email: fpResetEmail, resetToken: fpResetToken, newPassword }),
        });
        fpResetToken = "";
        renderNotice(fpNotice, "success", data.message || "Password updated successfully!");
        setTimeout(closeChangePw, 1000);
      } catch (err) {
        renderNotice(fpNotice, "error", err.message || "Could not update password.");
      } finally {
        btn.disabled = false;
      }
    });
  }

  function initWorkspaceShell() {
    if (document.body.dataset.shellInitialized === "1") return;
    document.body.dataset.shellInitialized = "1";

    const currentFile = (window.location.pathname.split("/").pop() || "dashboard.html").toLowerCase();
    const isActive = function (file) {
      return currentFile === file ? " active" : "";
    };

    const existingShell = document.getElementById("dashShell");
    if (!existingShell) {
      const oldHeader = document.querySelector("header.site-header, header.profile-topbar");
      if (oldHeader) oldHeader.remove();

      const shell = document.createElement("div");
      shell.className = "dash-shell";
      shell.id = "dashShell";
      shell.innerHTML = `
        <aside class="dash-sidebar" id="dashMenuBar" aria-label="Dashboard Menu Bar">
          <div>
            <div class="dash-sidebar-head">
              <a href="dashboard.html" class="brand-wordmark">
                <span class="brand-mark-svg" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 2L4 6v6c0 5.5 3.4 10.6 8 12 4.6-1.4 8-6.5 8-12V6l-8-4z"></path>
                    <circle cx="12" cy="11" r="2.5"></circle>
                  </svg>
                </span>
                <span>CampusRecovery</span>
              </a>
              <button type="button" class="mobile-menu-close-btn" id="mobileMenuCloseBtn" aria-label="Close Menu">&times;</button>
            </div>
            <nav class="sidebar-nav" aria-label="Dashboard Menu Links">
              <a href="dashboard.html" class="sidebar-link${isActive("dashboard.html")}">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1"></rect><rect x="14" y="3" width="7" height="5" rx="1"></rect><rect x="14" y="12" width="7" height="9" rx="1"></rect><rect x="3" y="16" width="7" height="5" rx="1"></rect></svg>
                <span>Dashboard</span>
              </a>
              <a href="lost.html" class="sidebar-link${isActive("lost.html")}">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                <span>Report Lost</span>
              </a>
              <a href="found.html" class="sidebar-link${isActive("found.html")}">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                <span>Report Found</span>
              </a>
              <a href="my-reports.html" class="sidebar-link${isActive("my-reports.html")}">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"></path><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>
                <span>My Reports</span>
              </a>
              <a href="search.html" class="sidebar-link${isActive("search.html")}">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"></path><path d="M3 12h18"></path><path d="M3 18h18"></path></svg>
                <span>Browse Items</span>
              </a>
              <a href="report.html" class="sidebar-link${isActive("report.html")}">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
                <span>Intake Options</span>
              </a>
              <a href="dashboard.html#feedback-queries" class="sidebar-link">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                <span>Feedback &amp; Queries</span>
              </a>
              <a href="index.html" class="sidebar-link">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path></svg>
                <span>Website Intro Page</span>
              </a>
              <button type="button" class="sidebar-link sidebar-theme-btn" id="dashThemeBtn" data-theme-toggle="true" data-theme-labeled="true" aria-label="Switch to Dark Mode">
                <span>Dark Mode</span>
              </button>
            </nav>
          </div>

          <div class="dash-sidebar-footer">
            <a href="profile.html" class="sidebar-profile-card" id="sidebarProfileLink" aria-label="Open Student Profile">
              <span class="profile-avatar" id="profileInitial" aria-hidden="true">S</span>
              <div class="sidebar-profile-meta">
                <div class="sidebar-profile-name-row">
                  <span class="sidebar-profile-name" id="profileBtnName">Student</span>
                  <span class="status-label" style="background: var(--accent-soft); border-color: var(--accent-border); color: var(--accent); font-size: 9.5px; padding: 2px 6px;">STUDENT</span>
                </div>
                <span class="sidebar-profile-sub" id="profileDropdownName">View &amp; edit profile &rsaquo;</span>
              </div>
            </a>

            <button type="button" class="sidebar-action-btn sidebar-action-logout" id="logoutBtn">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                <polyline points="16 17 21 12 16 7"></polyline>
                <line x1="21" y1="12" x2="9" y2="12"></line>
              </svg>
              <span>Logout</span>
            </button>
          </div>
        </aside>

        <div class="workspace-main" id="workspaceMainWrap">
          <header class="workspace-topbar">
            <div style="display: flex; align-items: center; gap: 12px;">
              <button type="button" class="menu-toggle-btn" id="menuToggleBtn" aria-expanded="true" aria-controls="dashMenuBar">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                  <line x1="3" y1="6" x2="21" y2="6"></line>
                  <line x1="3" y1="12" x2="21" y2="12"></line>
                  <line x1="3" y1="18" x2="21" y2="18"></line>
                </svg>
                <span>Menu</span>
              </button>
            </div>

            <div class="topbar-right">
              <div class="dropdown-anchor" id="notifAnchor">
                <button type="button" class="topbar-notif-btn" id="topbarNotifBtn" aria-label="Notifications" aria-expanded="false" title="Notifications">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"></path>
                    <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
                  </svg>
                  <span class="topbar-notif-badge" id="topbarNotifBadge">0</span>
                </button>
                <div class="glass-dropdown notif-dropdown" id="topbarNotifDropdown" role="dialog" aria-label="Notifications">
                  <div class="notif-dropdown-head">
                    <span class="notif-dropdown-title">Notifications</span>
                    <button type="button" class="notif-mark-btn" id="notifMarkAllReadBtn">Mark all read</button>
                  </div>
                  <div class="notif-list" id="topbarNotifList">
                    <div class="notif-empty">Loading notifications...</div>
                  </div>
                </div>
              </div>
              <div class="dropdown-anchor">
                <button type="button" class="topbar-avatar-btn" id="topbarProfileBtn" aria-label="Open profile menu" aria-expanded="false">
                  <span class="profile-avatar" id="topbarAvatar" aria-hidden="true">S</span>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <polyline points="6 9 12 15 18 9"></polyline>
                  </svg>
                </button>
                <div class="glass-dropdown" id="topbarProfileDropdown" role="menu">
                  <div class="glass-dropdown-head">
                    <span id="topbarDropName">Student</span>
                    <span class="status-label" style="background: var(--accent-soft); border-color: var(--accent-border); color: var(--accent); font-size: 9.5px; padding: 2px 6px;">STUDENT</span>
                  </div>
                  <a href="profile.html" class="dropdown-link" role="menuitem">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                    <span>Profile</span>
                  </a>
                  <button type="button" class="dropdown-link" data-theme-toggle="true" data-theme-labeled="true" role="menuitem">
                    <span>Dark Mode</span>
                  </button>
                  <button type="button" class="dropdown-link" id="dropdownChangePwBtn" role="menuitem">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                    <span>Change Password</span>
                  </button>
                  <button type="button" class="dropdown-link" id="dropdownLogoutBtn" style="color: var(--status-lost);" role="menuitem">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
                    <span>Logout</span>
                  </button>
                </div>
              </div>
            </div>
          </header>
        </div>
      `;

      const nodesToMove = [];
      Array.from(document.body.children).forEach(function (child) {
        if (child.tagName === "SCRIPT") return;
        if (child.classList.contains("modal-backdrop")) return;
        if (child.classList.contains("aurora-ambient")) return;
        nodesToMove.push(child);
      });

      const workspaceMain = shell.querySelector("#workspaceMainWrap");
      nodesToMove.forEach(function (el) {
        workspaceMain.appendChild(el);
      });
      document.body.prepend(shell);
    }

    initTheme();
    mountSharedChangePwModal();

    let shellUserEmail = "";
    initChangePwModalController(function () { return shellUserEmail; });

    const dashShell = document.getElementById("dashShell");
    const menuToggleBtn = document.getElementById("menuToggleBtn");
    const mobileMenuCloseBtn = document.getElementById("mobileMenuCloseBtn");

    function closeMobileMenu() {
      if (!dashShell) return;
      dashShell.classList.remove("mobile-menu-open");
      if (menuToggleBtn) menuToggleBtn.setAttribute("aria-expanded", "false");
    }

    if (menuToggleBtn && dashShell && menuToggleBtn.dataset.shellBound !== "1") {
      menuToggleBtn.dataset.shellBound = "1";
      menuToggleBtn.addEventListener("click", function () {
        if (window.innerWidth <= 960) {
          const opened = dashShell.classList.toggle("mobile-menu-open");
          menuToggleBtn.setAttribute("aria-expanded", opened ? "true" : "false");
        } else {
          const collapsed = dashShell.classList.toggle("menu-collapsed");
          menuToggleBtn.setAttribute("aria-expanded", collapsed ? "false" : "true");
        }
      });
    }

    if (mobileMenuCloseBtn) {
      mobileMenuCloseBtn.addEventListener("click", closeMobileMenu);
    }

    document.querySelectorAll("#dashMenuBar a").forEach(function (a) {
      a.addEventListener("click", function () {
        if (window.innerWidth <= 960) closeMobileMenu();
      });
    });

    const topbarProfileBtn = document.getElementById("topbarProfileBtn");
    const topbarProfileDropdown = document.getElementById("topbarProfileDropdown");
    const topbarNotifBtn = document.getElementById("topbarNotifBtn");
    const topbarNotifDropdown = document.getElementById("topbarNotifDropdown");
    const topbarNotifBadge = document.getElementById("topbarNotifBadge");
    const topbarNotifList = document.getElementById("topbarNotifList");
    const notifMarkAllReadBtn = document.getElementById("notifMarkAllReadBtn");

    function closeTopbarDropdown() {
      if (topbarProfileDropdown) topbarProfileDropdown.classList.remove("open");
      if (topbarProfileBtn) topbarProfileBtn.setAttribute("aria-expanded", "false");
    }

    function closeNotifDropdown() {
      if (topbarNotifDropdown) topbarNotifDropdown.classList.remove("open");
      if (topbarNotifBtn) topbarNotifBtn.setAttribute("aria-expanded", "false");
    }

    function formatNotifTime(iso) {
      if (!iso) return "";
      const diffMs = Date.now() - new Date(iso).getTime();
      if (!Number.isFinite(diffMs) || diffMs < 0) return "Now";
      const mins = Math.floor(diffMs / 60000);
      if (mins < 1) return "Just now";
      if (mins < 60) return `${mins}m ago`;
      const hrs = Math.floor(mins / 60);
      if (hrs < 24) return `${hrs}h ago`;
      const days = Math.floor(hrs / 24);
      if (days < 7) return `${days}d ago`;
      return new Date(iso).toLocaleDateString();
    }

    function updateNotifBadge(count) {
      if (!topbarNotifBadge) return;
      const n = Math.max(0, Number(count) || 0);
      if (n > 0) {
        topbarNotifBadge.textContent = n > 99 ? "99+" : String(n);
        topbarNotifBadge.classList.add("show");
      } else {
        topbarNotifBadge.textContent = "0";
        topbarNotifBadge.classList.remove("show");
      }
      if (notifMarkAllReadBtn) {
        notifMarkAllReadBtn.disabled = n === 0;
      }
    }

    async function loadNotifications() {
      if (!topbarNotifList) return;
      if (!getToken()) return;
      try {
        const res = await apiFetch("/api/notifications", { method: "GET", skipAuthRedirect: true });
        if (!res || !res.success) return;
        const items = Array.isArray(res.notifications) ? res.notifications : [];
        updateNotifBadge(res.unreadCount || 0);
        if (!items.length) {
          topbarNotifList.innerHTML = `<div class="notif-empty">No notifications yet.</div>`;
          return;
        }
        topbarNotifList.innerHTML = items
          .map(function (n) {
            const safeHref = String(n.href || "dashboard.html").replace(/[^a-zA-Z0-9._\-#?&=]/g, "");
            return `
              <a href="${escapeHtml(safeHref)}" class="notif-item${n.unread ? " unread" : ""}">
                <div class="notif-item-top">
                  <span class="notif-item-title">
                    ${n.unread ? `<span class="notif-unread-dot" aria-hidden="true"></span>` : ""}
                    <span>${escapeHtml(n.title || "Notification")}</span>
                  </span>
                  <span class="notif-item-time">${escapeHtml(formatNotifTime(n.createdAt))}</span>
                </div>
                <div class="notif-item-body">${escapeHtml(n.body || "")}</div>
              </a>
            `;
          })
          .join("");
      } catch {
        // leave silently when offline or unauthenticated
      }
    }

    if (topbarProfileBtn && topbarProfileDropdown) {
      topbarProfileBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        const willOpen = !topbarProfileDropdown.classList.contains("open");
        closeTopbarDropdown();
        closeNotifDropdown();
        if (willOpen) {
          topbarProfileDropdown.classList.add("open");
          topbarProfileBtn.setAttribute("aria-expanded", "true");
        }
      });
    }

    if (topbarNotifBtn && topbarNotifDropdown) {
      topbarNotifBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        const willOpen = !topbarNotifDropdown.classList.contains("open");
        closeTopbarDropdown();
        closeNotifDropdown();
        if (willOpen) {
          topbarNotifDropdown.classList.add("open");
          topbarNotifBtn.setAttribute("aria-expanded", "true");
          loadNotifications();
        }
      });

      if (notifMarkAllReadBtn) {
        notifMarkAllReadBtn.addEventListener("click", async function (e) {
          e.stopPropagation();
          notifMarkAllReadBtn.disabled = true;
          try {
            await apiFetch("/api/notifications/read", { method: "POST", skipAuthRedirect: true });
            updateNotifBadge(0);
            if (topbarNotifList) {
              topbarNotifList.querySelectorAll(".notif-item.unread").forEach(function (el) {
                el.classList.remove("unread");
              });
              topbarNotifList.querySelectorAll(".notif-unread-dot").forEach(function (el) {
                el.remove();
              });
            }
          } catch {
            notifMarkAllReadBtn.disabled = false;
          }
        });
      }

      loadNotifications();
      setInterval(loadNotifications, 60000);
    }

    document.addEventListener("click", function (e) {
      if (topbarProfileDropdown && topbarProfileBtn && !topbarProfileDropdown.contains(e.target) && !topbarProfileBtn.contains(e.target)) {
        closeTopbarDropdown();
      }
      if (topbarNotifDropdown && topbarNotifBtn && !topbarNotifDropdown.contains(e.target) && !topbarNotifBtn.contains(e.target)) {
        closeNotifDropdown();
      }
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        closeTopbarDropdown();
        closeNotifDropdown();
      }
    });

    function signOutNow() {
      clearToken();
      window.location.href = "login.html";
    }

    const logoutBtn = document.getElementById("logoutBtn");
    if (logoutBtn && logoutBtn.dataset.bound !== "1") {
      logoutBtn.dataset.bound = "1";
      logoutBtn.addEventListener("click", signOutNow);
    }

    const dropdownLogoutBtn = document.getElementById("dropdownLogoutBtn");
    if (dropdownLogoutBtn) {
      dropdownLogoutBtn.addEventListener("click", signOutNow);
    }

    const dropdownChangePwBtn = document.getElementById("dropdownChangePwBtn");
    if (dropdownChangePwBtn) {
      dropdownChangePwBtn.addEventListener("click", function () {
        closeTopbarDropdown();
        if (typeof window.CampusPortal.openChangePasswordModal === "function") {
          window.CampusPortal.openChangePasswordModal();
        }
      });
    }

    fetchMyProfile().then(function (me) {
      if (me) {
        shellUserEmail = me.email || "";
        syncShellProfile(me);
      }
    });

    mountMobileAppDock(currentFile);
    syncInstallButtons();
  }

  function mountMobileAppDock(currentFile) {
    if (document.getElementById("mobileAppDock")) return;
    const workspaceMain = document.querySelector(".workspace-main");
    if (!workspaceMain) return;
    const active = function (file) {
      return currentFile === file ? " active" : "";
    };
    const dock = document.createElement("nav");
    dock.className = "mobile-app-dock";
    dock.id = "mobileAppDock";
    dock.setAttribute("aria-label", "Mobile App Navigation");
    dock.innerHTML = `
      <a href="dashboard.html" class="mobile-dock-item${active("dashboard.html")}">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1"></rect><rect x="14" y="3" width="7" height="5" rx="1"></rect><rect x="14" y="12" width="7" height="9" rx="1"></rect><rect x="3" y="16" width="7" height="5" rx="1"></rect></svg>
        <span>Home</span>
      </a>
      <a href="lost.html" class="mobile-dock-item${active("lost.html")}">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
        <span>Lost</span>
      </a>
      <a href="found.html" class="mobile-dock-item${active("found.html")}">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
        <span>Found</span>
      </a>
      <a href="search.html" class="mobile-dock-item${active("search.html")}">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>
        <span>Browse</span>
      </a>
      <a href="my-reports.html" class="mobile-dock-item${active("my-reports.html")}">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"></path><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>
        <span>Reports</span>
      </a>
    `;
    workspaceMain.appendChild(dock);
  }

  let deferredInstallPrompt = null;
  let isAppInstalled = false;

  function checkStandaloneMode() {
    return (
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true
    );
  }

  function isIosDevice() {
    return /iphone|ipad|ipod/i.test(window.navigator.userAgent || "");
  }

  function syncInstallButtons() {
    const installed = checkStandaloneMode() || isAppInstalled;
    document.querySelectorAll("[data-pwa-install]").forEach(function (btn) {
      btn.style.display = installed ? "none" : "";
      if (btn.dataset.pwaBound !== "1") {
        btn.dataset.pwaBound = "1";
        btn.addEventListener("click", function () {
          triggerAppInstall();
        });
      }
    });
    const banner = document.getElementById("pwaInstallBanner");
    if (banner && installed) {
      banner.classList.remove("visible");
    }
  }

  function openInstallGuideModal() {
    let modal = document.getElementById("pwaInstallGuideModal");
    if (!modal) {
      const wrap = document.createElement("div");
      const ios = isIosDevice();
      const inFrame = window.self !== window.top;
      wrap.innerHTML = `
        <div class="modal-backdrop" id="pwaInstallGuideModal" role="dialog" aria-modal="true" aria-labelledby="pwaGuideTitle">
          <div class="modal-panel" style="max-width: 430px;">
            <div class="modal-header">
              <div style="display: flex; align-items: center; gap: 10px;">
                <span class="pwa-install-app-icon"><img src="/pwa-192x192.png" alt="CampusRecovery App"></span>
                <div>
                  <p class="section-kicker" style="margin-bottom: 2px;">Mobile &amp; Desktop App</p>
                  <h2 id="pwaGuideTitle" style="font-size: 19px;">Install CampusRecovery</h2>
                </div>
              </div>
              <button type="button" class="modal-close" id="closePwaGuideBtn" aria-label="Close modal">&times;</button>
            </div>
            <p style="font-size: 13px; color: var(--ink-secondary); line-height: 1.5;">
              ${ios
                ? "Add CampusRecovery to your iPhone or iPad Home Screen to launch it full-screen like a native app:"
                : "Install CampusRecovery on your phone or computer so it opens full-screen from your Home Screen or App Launcher:"}
            </p>
            <div class="pwa-guide-steps">
              ${ios ? `
                <div class="pwa-guide-step"><span class="pwa-guide-num">1</span><span>Open this portal in <strong>Safari</strong> and tap the <strong>Share</strong> icon in the bottom toolbar.</span></div>
                <div class="pwa-guide-step"><span class="pwa-guide-num">2</span><span>Scroll down and tap <strong>Add to Home Screen</strong>.</span></div>
                <div class="pwa-guide-step"><span class="pwa-guide-num">3</span><span>Tap <strong>Add</strong> — the CampusApp icon will appear on your Home Screen!</span></div>
              ` : `
                <div class="pwa-guide-step"><span class="pwa-guide-num">1</span><span>${inFrame ? "Open the app URL directly in a new browser tab (embedded preview tabs block OS install prompts)." : "Tap your browser menu (<strong>&#8942;</strong> on Android Chrome or the <strong>Install</strong> icon in the Desktop address bar)."}</span></div>
                <div class="pwa-guide-step"><span class="pwa-guide-num">2</span><span>Select <strong>Install App</strong> or <strong>Add to Home Screen</strong>.</span></div>
                <div class="pwa-guide-step"><span class="pwa-guide-num">3</span><span>Launch <strong>CampusApp</strong> directly from your Home Screen or desktop with offline support!</span></div>
              `}
            </div>
            <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px;">
              ${inFrame ? `<button type="button" class="btn btn-secondary btn-sm" id="copyAppUrlBtn">Copy App Link</button>` : ""}
              <button type="button" class="btn btn-primary btn-sm" id="donePwaGuideBtn">Got It</button>
            </div>
          </div>
        </div>
      `;
      modal = wrap.firstElementChild;
      document.body.appendChild(modal);
      document.getElementById("closePwaGuideBtn").addEventListener("click", function () {
        modal.classList.remove("open");
      });
      document.getElementById("donePwaGuideBtn").addEventListener("click", function () {
        modal.classList.remove("open");
      });
      const copyBtn = document.getElementById("copyAppUrlBtn");
      if (copyBtn) {
        copyBtn.addEventListener("click", async function () {
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              await navigator.clipboard.writeText(window.location.origin);
              copyBtn.textContent = "Copied!";
              setTimeout(function () { copyBtn.textContent = "Copy App Link"; }, 1800);
            }
          } catch {
            // ignore
          }
        });
      }
    }
    modal.classList.add("open");
  }

  async function triggerAppInstall() {
    if (deferredInstallPrompt) {
      try {
        await deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice && choice.outcome === "accepted") {
          isAppInstalled = true;
          deferredInstallPrompt = null;
          syncInstallButtons();
          return true;
        }
      } catch {
        // fallback to guide
      }
      deferredInstallPrompt = null;
      return false;
    }
    openInstallGuideModal();
    return false;
  }

  function showInstallBanner() {
    if (checkStandaloneMode() || isAppInstalled) return;
    try {
      if (localStorage.getItem("campusPwaDismissed") === "1") return;
    } catch {
      // ignore
    }
    let banner = document.getElementById("pwaInstallBanner");
    if (!banner) {
      banner = document.createElement("div");
      banner.className = "pwa-install-banner";
      banner.id = "pwaInstallBanner";
      banner.innerHTML = `
        <div style="display: flex; align-items: center; gap: 10px; min-width: 0;">
          <span class="pwa-install-app-icon"><img src="/pwa-192x192.png" alt="CampusApp"></span>
          <div style="min-width: 0;">
            <div style="font-size: 13px; font-weight: 700; color: var(--ink-primary);">Install CampusApp</div>
            <div style="font-size: 11.5px; color: var(--ink-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">Use full-screen like a mobile app</div>
          </div>
        </div>
        <div style="display: flex; align-items: center; gap: 6px; flex-shrink: 0;">
          <button type="button" class="btn btn-primary btn-sm" id="pwaBannerInstallBtn">Install</button>
          <button type="button" class="modal-close" id="pwaBannerDismissBtn" aria-label="Dismiss install banner" style="width: 30px; height: 30px;">&times;</button>
        </div>
      `;
      document.body.appendChild(banner);
      document.getElementById("pwaBannerInstallBtn").addEventListener("click", triggerAppInstall);
      document.getElementById("pwaBannerDismissBtn").addEventListener("click", function () {
        banner.classList.remove("visible");
        try { localStorage.setItem("campusPwaDismissed", "1"); } catch {}
      });
    }
    banner.classList.add("visible");
  }

  function initPWA() {
    isAppInstalled = checkStandaloneMode();

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(function () {});
    }

    // Offline Connectivity Toast
    let toast = document.getElementById("offlineToast");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "offline-toast";
      toast.id = "offlineToast";
      toast.setAttribute("role", "status");
      toast.innerHTML = `<span class="offline-toast-dot"></span><span>Offline Mode — Cached app data active</span>`;
      document.body.appendChild(toast);
    }
    function syncOnlineState() {
      toast.classList.toggle("visible", navigator.onLine === false);
    }
    window.addEventListener("online", syncOnlineState);
    window.addEventListener("offline", syncOnlineState);
    syncOnlineState();

    window.addEventListener("beforeinstallprompt", function (e) {
      e.preventDefault();
      deferredInstallPrompt = e;
      syncInstallButtons();
      showInstallBanner();
    });

    window.addEventListener("appinstalled", function () {
      isAppInstalled = true;
      deferredInstallPrompt = null;
      syncInstallButtons();
    });

    if (isIosDevice() && !checkStandaloneMode()) {
      setTimeout(showInstallBanner, 1400);
    }

    syncInstallButtons();
  }

  window.CampusPortal = {
    getToken,
    setToken,
    clearToken,
    apiFetch,
    requireSession,
    fetchMyProfile,
    getDisplayName,
    renderAvatarEl,
    syncShellProfile,
    initWorkspaceShell,
    triggerAppInstall,
    bindDropZone,
    toggleTheme,
    generateQrSvg,
    renderNotice,
    clearNotice,
    escapeHtml,
    formatTimeAgo,
  };
})();
