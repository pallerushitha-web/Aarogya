/**
 * Aarogya — Phase 3: Doctor Portal Frontend Controller
 * Connects Doctor Login, Doctor Dashboard, Patient Records, 9-Section History Review,
 * Authorised Imaging Viewer, Complete Patient Medical Report, Notes & Verification,
 * and Access History to the authenticated FastAPI + SQLite backend.
 */

(function () {
  "use strict";

  const TEXT_SIZE_KEY = "aarogya_large_text";
  const SELECTED_PATIENT_KEY = "aarogya_doctor_selected_patient";

  async function api(url, options) {
    const opts = Object.assign({ credentials: "same-origin" }, options || {});
    const res = await fetch(url, opts);
    let data = null;
    try {
      data = await res.json();
    } catch (_) {
      data = null;
    }
    if (!res.ok) {
      const err = new Error((data && data.detail) || "Request failed (" + res.status + ")");
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function formatDateDisplay(isoStr) {
    if (!isoStr || isoStr === "Not saved yet" || isoStr === "Pending") return isoStr || "—";
    const datePart = String(isoStr).slice(0, 10);
    const parsed = new Date(datePart + "T00:00:00");
    if (Number.isNaN(parsed.getTime())) return isoStr;
    return parsed.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  }

  function formatDateTimeDisplay(isoStr) {
    if (!isoStr) return "—";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    return d.toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function formatExpiryRemaining(expiresIso) {
    const exp = new Date(expiresIso);
    const diffMs = exp.getTime() - Date.now();
    if (Number.isNaN(diffMs)) return "Active";
    if (diffMs <= 0) return "Expired";
    const hrs = Math.round(diffMs / (1000 * 60 * 60));
    if (hrs < 48) return hrs + "h remaining";
    return Math.round(hrs / 24) + "d remaining";
  }

  function getInitials(name) {
    return String(name || "DR")
      .replace(/^Dr\.\s+/i, "")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(function (p) { return p.charAt(0).toUpperCase(); })
      .join("") || "DR";
  }

  function showBanner(el, type, message) {
    if (!el) return;
    el.className = "feedback-banner is-visible is-" + type;
    el.textContent = message;
  }

  function clearBanner(el) {
    if (!el) return;
    el.className = "feedback-banner";
    el.textContent = "";
  }

  function getSelectedPatientId() {
    const params = new URLSearchParams(window.location.search);
    const pid = params.get("patient_id");
    if (pid) {
      try {
        window.sessionStorage.setItem(SELECTED_PATIENT_KEY, pid);
      } catch (_) {}
      return pid;
    }
    try {
      return window.sessionStorage.getItem(SELECTED_PATIENT_KEY) || "";
    } catch (_) {
      return "";
    }
  }

  function setSelectedPatientId(pid) {
    try {
      window.sessionStorage.setItem(SELECTED_PATIENT_KEY, pid);
    } catch (_) {}
  }

  /* ------------------------------------------------------------------------
     Shared Doctor Portal Chrome (Auth Guard, Profile Chip, Logout, Text Size)
     ------------------------------------------------------------------------ */
  function initSharedDoctorChrome(doctor, pageName) {
    const textToggle = document.getElementById("text-size-toggle");
    function applyTextSize(enabled) {
      document.documentElement.classList.toggle("large-text", enabled);
      if (textToggle) {
        textToggle.setAttribute("aria-pressed", String(enabled));
        textToggle.textContent = enabled ? "A Standard Text" : "A+ Larger Text";
      }
      try {
        window.localStorage.setItem(TEXT_SIZE_KEY, enabled ? "1" : "0");
      } catch (_) {}
    }

    try {
      if (window.localStorage.getItem(TEXT_SIZE_KEY) === "1") applyTextSize(true);
    } catch (_) {}

    if (textToggle) {
      textToggle.addEventListener("click", function () {
        applyTextSize(!document.documentElement.classList.contains("large-text"));
      });
    }

    const mobileBtn = document.getElementById("mobile-menu-btn");
    const sidebar = document.getElementById("portal-sidebar");
    if (mobileBtn && sidebar) {
      mobileBtn.addEventListener("click", function () {
        const open = sidebar.classList.toggle("is-open");
        mobileBtn.setAttribute("aria-expanded", String(open));
      });
    }

    document.querySelectorAll(".sidebar-link[data-nav-page]").forEach(function (link) {
      link.classList.toggle("is-active", link.getAttribute("data-nav-page") === pageName);
    });

    if (doctor) {
      const nameEl = document.getElementById("topbar-doctor-name");
      const regEl = document.getElementById("topbar-doctor-reg");
      const avatarEl = document.getElementById("topbar-doctor-avatar");
      if (nameEl) nameEl.textContent = doctor.full_name;
      if (regEl) regEl.textContent = "Reg: " + (doctor.registration_no || doctor.id);
      if (avatarEl) avatarEl.textContent = getInitials(doctor.full_name);

      // Profile modal trigger
      const profileBtn = document.getElementById("doctor-profile-trigger");
      const profileModal = document.getElementById("doctor-profile-modal");
      const profileClose = document.getElementById("doctor-profile-close");
      if (profileBtn && profileModal) {
        profileBtn.addEventListener("click", function () {
          document.getElementById("dp-name").textContent = doctor.full_name;
          document.getElementById("dp-email").textContent = doctor.email;
          document.getElementById("dp-spec").textContent = doctor.specialty || "General Medicine";
          document.getElementById("dp-reg").textContent = doctor.registration_no || doctor.id;
          profileModal.hidden = false;
        });
      }
      if (profileClose && profileModal) {
        profileClose.addEventListener("click", function () { profileModal.hidden = true; });
        profileModal.addEventListener("click", function (e) { if (e.target === profileModal) profileModal.hidden = true; });
      }
    }

    document.querySelectorAll("[data-doctor-logout]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        api("/api/auth/logout", { method: "POST" }).catch(function () {}).finally(function () {
          try {
            window.sessionStorage.removeItem(SELECTED_PATIENT_KEY);
          } catch (_) {}
          window.location.href = "doctor-login.html";
        });
      });
    });
  }

  /* ------------------------------------------------------------------------
     1. Doctor Login
     ------------------------------------------------------------------------ */
  function initDoctorLoginPage() {
    const form = document.getElementById("doctor-login-form");
    if (!form) return;

    const idIn = document.getElementById("doc-login-id");
    const passIn = document.getElementById("doc-login-password");
    const idErr = document.getElementById("doc-login-id-error");
    const passErr = document.getElementById("doc-login-password-error");
    const banner = document.getElementById("doc-login-feedback");

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      clearBanner(banner);

      const identifier = idIn.value.trim();
      const password = passIn.value;
      let valid = true;

      if (!identifier) {
        idErr.textContent = "Please enter your clinician email or registration ID.";
        idIn.classList.add("is-invalid");
        valid = false;
      } else {
        idErr.textContent = "";
        idIn.classList.remove("is-invalid");
      }

      if (!password) {
        passErr.textContent = "Please enter your password.";
        passIn.classList.add("is-invalid");
        valid = false;
      } else {
        passErr.textContent = "";
        passIn.classList.remove("is-invalid");
      }

      if (!valid) return;

      try {
        await api("/api/auth/doctor/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: identifier, password: password })
        });
        showBanner(banner, "success", "Authorised doctor session started. Opening Doctor Dashboard...");
        window.setTimeout(function () {
          window.location.href = "doctor-dashboard.html";
        }, 400);
      } catch (err) {
        showBanner(banner, "error", err.message || "Authentication failed.");
      }
    });
  }

  /* ------------------------------------------------------------------------
     2. Doctor Dashboard (Live SQLite Stats & Activity)
     ------------------------------------------------------------------------ */
  async function initDoctorDashboard() {
    const queueBody = document.getElementById("doc-dash-queue-body");
    if (!queueBody) return;

    const data = await api("/api/doctor/dashboard");
    const stats = data.stats;

    document.getElementById("kpi-accessible-patients").textContent = String(stats.accessible_patients);
    document.getElementById("kpi-new-shares").textContent = String(stats.new_shares);
    document.getElementById("kpi-awaiting-review").textContent = String(stats.awaiting_review);
    document.getElementById("kpi-recently-reviewed").textContent = String(stats.recently_reviewed);

    const notifEl = document.getElementById("topbar-doc-notif");
    if (notifEl) {
      notifEl.textContent =
        stats.awaiting_review > 0
          ? stats.awaiting_review + " record(s) awaiting review"
          : "All authorised records reviewed";
    }

    queueBody.textContent = "";
    if (data.patients.length === 0) {
      queueBody.innerHTML = '<tr><td colspan="5" class="form-hint">No active patient record shares assigned to your account.</td></tr>';
    } else {
      data.patients.forEach(function (p) {
        const tr = document.createElement("tr");
        const isVerified = p.verification_status === "Verified";
        tr.innerHTML =
          '<td><strong class="p-name"></strong><br /><span class="form-hint p-id"></span></td>' +
          '<td class="p-cc"></td>' +
          '<td><span class="badge badge-teal p-exp"></span></td>' +
          '<td><span class="badge p-ver"></span></td>' +
          '<td><div style="display:flex;gap:0.4rem;flex-wrap:wrap;">' +
          '  <a class="btn btn-primary btn-sm p-open-hist" href="">History</a>' +
          '  <a class="btn btn-outline btn-sm p-open-rep" href="">Complete Report</a>' +
          "</div></td>";
        tr.querySelector(".p-name").textContent = p.full_name + " (" + p.age_dob + ")";
        tr.querySelector(".p-id").textContent = p.patient_id + " • " + p.share_code;
        tr.querySelector(".p-cc").textContent = p.primary_complaint;
        tr.querySelector(".p-exp").textContent = formatExpiryRemaining(p.expires_at);
        const verBadge = tr.querySelector(".p-ver");
        verBadge.textContent = p.verification_status;
        verBadge.className = "badge " + (isVerified ? "badge-teal" : "badge-gold");
        tr.querySelector(".p-open-hist").href = "doctor-history-review.html?patient_id=" + encodeURIComponent(p.patient_id);
        tr.querySelector(".p-open-rep").href = "doctor-complete-report.html?patient_id=" + encodeURIComponent(p.patient_id);
        queueBody.appendChild(tr);
      });
    }

    const activityBody = document.getElementById("doc-dash-activity-body");
    if (activityBody) {
      activityBody.textContent = "";
      data.recent_activity.forEach(function (log) {
        const tr = document.createElement("tr");
        tr.innerHTML = "<td></td><td><strong></strong></td><td></td><td></td>";
        tr.children[0].textContent = formatDateTimeDisplay(log.accessed_at);
        tr.querySelector("strong").textContent = log.patient_name + " (" + log.patient_id + ")";
        tr.children[2].textContent = log.action;
        tr.children[3].textContent = log.permission_status;
        activityBody.appendChild(tr);
      });
    }
  }

  /* ------------------------------------------------------------------------
     3. Authorised Patient Records Directory
     ------------------------------------------------------------------------ */
  async function initDoctorRecordsPage() {
    const tbody = document.getElementById("doc-records-body");
    if (!tbody) return;

    const searchIn = document.getElementById("doc-patient-search");

    async function loadAndRender(q) {
      const patients = await api("/api/doctor/patients?q=" + encodeURIComponent(q || ""));
      tbody.textContent = "";
      if (patients.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="form-hint">No authorised patient records match your search.</td></tr>';
        return;
      }

      patients.forEach(function (p) {
        const tr = document.createElement("tr");
        const permLabel = p.permissions.allow_pdf_download ? "View & PDF" : "View Only";
        const origLabel = p.permissions.original_scans ? " • Originals Permitted" : " • Previews Only";
        tr.innerHTML =
          '<td><strong class="r-name"></strong><br /><span class="form-hint r-id"></span></td>' +
          '<td class="r-demo"></td>' +
          '<td class="r-counts"></td>' +
          '<td><span class="badge r-perm"></span><br /><span class="form-hint r-exp"></span></td>' +
          '<td><span class="badge r-ver"></span></td>' +
          '<td><div style="display:flex;gap:0.4rem;flex-wrap:wrap;">' +
          '  <a class="btn btn-primary btn-sm r-hist" href="">History</a>' +
          '  <a class="btn btn-outline btn-sm r-scan" href="">Imaging</a>' +
          '  <a class="btn btn-navy btn-sm r-rep" href="">Complete Report</a>' +
          "</div></td>";
        tr.querySelector(".r-name").textContent = p.full_name;
        tr.querySelector(".r-id").textContent = p.patient_id + " • " + p.share_code;
        tr.querySelector(".r-demo").textContent = p.age_dob + " • " + p.gender;
        tr.querySelector(".r-counts").textContent =
          p.counts.history_saved + "/9 History, " + p.counts.documents + " Docs, " + p.counts.diagnostics + " Scans";
        const pBadge = tr.querySelector(".r-perm");
        pBadge.textContent = permLabel + origLabel;
        pBadge.className = "badge " + (p.permissions.allow_pdf_download ? "badge-teal" : "badge-navy");
        tr.querySelector(".r-exp").textContent = formatExpiryRemaining(p.expires_at);
        const vBadge = tr.querySelector(".r-ver");
        vBadge.textContent = p.verification_status;
        vBadge.className = "badge " + (p.verification_status === "Verified" ? "badge-teal" : "badge-gold");

        tr.querySelector(".r-hist").href = "doctor-history-review.html?patient_id=" + encodeURIComponent(p.patient_id);
        tr.querySelector(".r-scan").href = "doctor-imaging-viewer.html?patient_id=" + encodeURIComponent(p.patient_id);
        tr.querySelector(".r-rep").href = "doctor-complete-report.html?patient_id=" + encodeURIComponent(p.patient_id);
        tbody.appendChild(tr);
      });
    }

    if (searchIn) {
      searchIn.addEventListener("input", function () {
        loadAndRender(searchIn.value);
      });
    }

    await loadAndRender("");
  }

  async function resolveAuthorisedPatientId() {
    let pid = getSelectedPatientId();
    if (pid) return pid;
    const list = await api("/api/doctor/patients");
    if (list.length > 0) {
      pid = list[0].patient_id;
      setSelectedPatientId(pid);
      return pid;
    }
    return "";
  }

  function syncDoctorPatientLinks(pid) {
    if (!pid) return;
    const suffix = "?patient_id=" + encodeURIComponent(pid);
    ["doctor-history-review.html", "doctor-imaging-viewer.html", "doctor-complete-report.html", "doctor-notes.html"].forEach(function (page) {
      document.querySelectorAll('a[href="' + page + '"]').forEach(function (link) {
        link.href = page + suffix;
      });
    });
  }

  function renderPatientSwitchSelect(selectEl, currentPid, basePage) {
    syncDoctorPatientLinks(currentPid);
    if (!selectEl) return;
    api("/api/doctor/patients").then(function (list) {
      selectEl.textContent = "";
      list.forEach(function (p) {
        const opt = document.createElement("option");
        opt.value = p.patient_id;
        opt.textContent = p.full_name + " (" + p.patient_id + ")";
        opt.selected = p.patient_id === currentPid;
        selectEl.appendChild(opt);
      });
      selectEl.addEventListener("change", function () {
        setSelectedPatientId(selectEl.value);
        window.location.href = basePage + "?patient_id=" + encodeURIComponent(selectEl.value);
      });
    }).catch(function () {});
  }

  /* ------------------------------------------------------------------------
     4. Complete Medical History Review (9 Sections + Missing/Unverified Indicators)
     ------------------------------------------------------------------------ */
  async function initDoctorHistoryReviewPage() {
    const sectionsEl = document.getElementById("doc-history-sections-list");
    if (!sectionsEl) return;

    const pid = await resolveAuthorisedPatientId();
    const banner = document.getElementById("doc-review-feedback");
    if (!pid) {
      showBanner(banner, "error", "No authorised patient records available.");
      return;
    }

    renderPatientSwitchSelect(document.getElementById("doc-patient-switcher"), pid, "doctor-history-review.html");

    let record;
    try {
      record = await api("/api/doctor/patients/" + encodeURIComponent(pid) + "?context=9-Section+History+Review");
    } catch (err) {
      showBanner(banner, "error", err.message || "Access denied.");
      return;
    }

    document.getElementById("doc-case-title").textContent =
      record.patient.full_name + " (" + record.patient.age_dob + " • " + record.patient.id + ")";
    document.getElementById("doc-case-meta").textContent =
      "Share Token: " + record.share.share_code + " • Expires: " + formatExpiryRemaining(record.share.expires_at) +
      " • Permission: " + (record.share.permissions.allow_pdf_download ? "View & PDF" : "View Only");

    document.getElementById("doc-link-imaging").href = "doctor-imaging-viewer.html?patient_id=" + encodeURIComponent(pid);
    document.getElementById("doc-link-notes").href = "doctor-notes.html?patient_id=" + encodeURIComponent(pid);
    document.getElementById("doc-link-report").href = "doctor-complete-report.html?patient_id=" + encodeURIComponent(pid);

    // Allergy Alert
    const allergySec = record.history_sections.find(function (s) { return s.section_key === "allergyHistory"; });
    const allergyBar = document.getElementById("doc-allergy-alert");
    if (allergyBar) {
      allergyBar.textContent = "Allergy History: " + (allergySec && allergySec.content ? allergySec.content : "Missing / Not recorded");
    }

    // AI Summary
    document.getElementById("doc-ai-summary-text").textContent = record.ai_summary;

    // Latest doctor verification map
    const latestNote = record.doctor_notes && record.doctor_notes.length > 0 ? record.doctor_notes[0] : null;
    const revMap = latestNote ? latestNote.section_reviews || {} : {};

    sectionsEl.textContent = "";
    if (!record.share.permissions.history || record.history_sections.length === 0) {
      sectionsEl.innerHTML = '<div class="review-section-card is-missing">Nine-section medical history was not included in this patient\'s sharing permissions.</div>';
      return;
    }
    record.history_sections.forEach(function (sec) {
      const reviewInfo = revMap[sec.section_key] || {};
      const isMissing = !sec.saved || !sec.content || Boolean(sec.special_answer);
      const isFlagged = reviewInfo.status === "flagged";

      const div = document.createElement("div");
      div.className = "review-section-card" + (isFlagged ? " is-flagged" : isMissing ? " is-missing" : "");
      div.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.35rem;">' +
        '  <strong class="sec-title"></strong>' +
        '  <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">' +
        '    <span class="badge sec-patient-badge"></span>' +
        '    <span class="badge sec-doc-badge"></span>' +
        "  </div>" +
        "</div>" +
        '<p class="sec-content" style="margin:0 0 0.35rem;"></p>' +
        '<p class="form-hint sec-meta" style="margin:0;"></p>';

      div.querySelector(".sec-title").textContent = sec.section_order + ". " + sec.section_title;
      const pBadge = div.querySelector(".sec-patient-badge");
      if (!sec.saved) {
        pBadge.className = "badge badge-gold";
        pBadge.textContent = "Missing / Unfinished";
      } else if (sec.special_answer) {
        pBadge.className = "badge badge-gold";
        pBadge.textContent = "Patient: " + sec.special_answer;
      } else {
        pBadge.className = "badge badge-teal";
        pBadge.textContent = "Patient Provided";
      }

      const dBadge = div.querySelector(".sec-doc-badge");
      if (reviewInfo.status === "reviewed") {
        dBadge.className = "badge badge-teal";
        dBadge.textContent = "Clinician Reviewed";
      } else if (reviewInfo.status === "flagged") {
        dBadge.className = "badge badge-danger";
        dBadge.textContent = "Flagged: " + (reviewInfo.note || "Unclear");
      } else {
        dBadge.className = "badge badge-navy";
        dBadge.textContent = "Unverified by Doctor";
      }

      div.querySelector(".sec-content").textContent = sec.content || "No information provided by patient yet.";
      div.querySelector(".sec-meta").textContent = "Source: " + sec.source + " • Updated: " + sec.updated_at;
      sectionsEl.appendChild(div);
    });
  }

  /* ------------------------------------------------------------------------
     5. Authorised Diagnostic Imaging Viewer
     ------------------------------------------------------------------------ */
  async function initDoctorImagingViewerPage() {
    const canvasEl = document.getElementById("viewer-canvas");
    if (!canvasEl) return;

    const pid = await resolveAuthorisedPatientId();
    const banner = document.getElementById("doc-viewer-feedback");
    if (!pid) {
      showBanner(banner, "error", "No authorised patient records available.");
      return;
    }

    renderPatientSwitchSelect(document.getElementById("doc-patient-switcher"), pid, "doctor-imaging-viewer.html");

    let record;
    try {
      record = await api("/api/doctor/patients/" + encodeURIComponent(pid) + "?context=Diagnostic+Imaging+Viewer");
    } catch (err) {
      showBanner(banner, "error", err.message || "Access denied.");
      return;
    }

    const titleEl = document.getElementById("viewer-scan-title");
    const zoomLabel = document.getElementById("viewer-zoom-level");
    const zoomInBtn = document.getElementById("viewer-zoom-in");
    const zoomOutBtn = document.getElementById("viewer-zoom-out");
    const zoomResetBtn = document.getElementById("viewer-zoom-reset");
    const prevBtn = document.getElementById("viewer-prev-btn");
    const nextBtn = document.getElementById("viewer-next-btn");
    const thumbsEl = document.getElementById("viewer-thumbs");
    const detailsEl = document.getElementById("viewer-details-list");
    const openReportBtn = document.getElementById("viewer-open-report-btn");
    const downloadOrigBtn = document.getElementById("viewer-download-original-btn");
    const reportModal = document.getElementById("viewer-report-modal");
    const reportModalClose = document.getElementById("viewer-report-close");
    const reportModalBody = document.getElementById("viewer-report-body");

    const records = record.diagnostics || [];
    const requestedDiagId = new URLSearchParams(window.location.search).get("diag_id");
    let currentIndex = Math.max(0, records.findIndex(function (r) { return r.id === requestedDiagId; }));
    let zoomLevel = 100;

    function applyZoom() {
      const img = canvasEl.querySelector("img");
      if (img) img.style.transform = "scale(" + (zoomLevel / 100).toFixed(2) + ")";
      zoomLabel.textContent = zoomLevel + "%";
      zoomInBtn.disabled = zoomLevel >= 250;
      zoomOutBtn.disabled = zoomLevel <= 50;
    }

    function renderThumbs() {
      thumbsEl.textContent = "";
      records.forEach(function (rec, idx) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "viewer-thumb-btn" + (idx === currentIndex ? " is-active" : "");
        btn.innerHTML = "<strong></strong><br /><span></span>";
        btn.querySelector("strong").textContent = rec.modality;
        btn.querySelector("span").textContent = rec.body_part + " • " + formatDateDisplay(rec.scan_date);
        btn.addEventListener("click", function () {
          currentIndex = idx;
          zoomLevel = 100;
          renderCurrent();
        });
        thumbsEl.appendChild(btn);
      });
    }

    function renderCurrent() {
      if (records.length === 0) {
        canvasEl.innerHTML = "<p>No diagnostic records shared for this patient.</p>";
        return;
      }

      const rec = records[currentIndex];
      titleEl.textContent = record.patient.full_name + " • " + rec.modality + " — " + rec.body_part;

      canvasEl.textContent = "";
      if (rec.preview_url) {
        const img = document.createElement("img");
        img.src = rec.preview_url;
        img.alt = rec.modality + " of " + rec.body_part;
        canvasEl.appendChild(img);
      } else {
        const box = document.createElement("div");
        box.style.textAlign = "center";
        box.style.maxWidth = "420px";
        box.innerHTML =
          '<p style="font-weight:700;margin:0 0 0.4rem;">Non-Image / PDF Investigation</p>' +
          '<p style="margin:0;font-size:0.9rem;color:#B8CEE0;">' +
          rec.file_name + " (" + rec.file_size + "). Click \"Open Associated Report\" to inspect findings." +
          "</p>";
        canvasEl.appendChild(box);
      }

      detailsEl.innerHTML =
        "<dt>Patient</dt><dd></dd>" +
        "<dt>Investigation Type</dt><dd></dd>" +
        "<dt>Body Part / Area</dt><dd></dd>" +
        "<dt>Scan Date</dt><dd></dd>" +
        "<dt>Report Date</dt><dd></dd>" +
        "<dt>Hospital / Centre</dt><dd></dd>" +
        "<dt>Referring Doctor</dt><dd></dd>" +
        "<dt>Original File</dt><dd></dd>" +
        "<dt>Findings</dt><dd></dd>";
      const dds = detailsEl.querySelectorAll("dd");
      dds[0].textContent = record.patient.full_name + " (" + record.patient.id + ")";
      dds[1].textContent = rec.modality;
      dds[2].textContent = rec.body_part;
      dds[3].textContent = formatDateDisplay(rec.scan_date);
      dds[4].textContent = formatDateDisplay(rec.report_date);
      dds[5].textContent = rec.hospital || "Not specified";
      dds[6].textContent = rec.referring_doctor || "Not specified";
      dds[7].textContent = rec.file_name + " (" + rec.file_size + ")";
      dds[8].textContent = rec.findings || "No findings recorded";

      if (downloadOrigBtn) {
        if (rec.original_file_url) {
          downloadOrigBtn.disabled = false;
          downloadOrigBtn.textContent = "Access Original Scan File (" + rec.file_size + ")";
        } else {
          downloadOrigBtn.disabled = true;
          downloadOrigBtn.textContent = "Original File Access Not Permitted by Patient";
        }
      }

      prevBtn.disabled = currentIndex === 0;
      nextBtn.disabled = currentIndex === records.length - 1;
      applyZoom();
      renderThumbs();
    }

    zoomInBtn.addEventListener("click", function () { if (zoomLevel < 250) { zoomLevel += 25; applyZoom(); } });
    zoomOutBtn.addEventListener("click", function () { if (zoomLevel > 50) { zoomLevel -= 25; applyZoom(); } });
    zoomResetBtn.addEventListener("click", function () { zoomLevel = 100; applyZoom(); });
    prevBtn.addEventListener("click", function () { if (currentIndex > 0) { currentIndex -= 1; zoomLevel = 100; renderCurrent(); } });
    nextBtn.addEventListener("click", function () { if (currentIndex < records.length - 1) { currentIndex += 1; zoomLevel = 100; renderCurrent(); } });

    if (downloadOrigBtn) {
      downloadOrigBtn.addEventListener("click", function () {
        const rec = records[currentIndex];
        if (rec && rec.original_file_url) {
          window.open(rec.original_file_url, "_blank", "noopener");
        }
      });
    }

    if (openReportBtn && reportModal && reportModalBody) {
      openReportBtn.addEventListener("click", async function () {
        const rec = records[currentIndex];
        if (!rec) return;
        try {
          const rep = await api(rec.report_file_url);
          reportModalBody.innerHTML =
            '<p style="margin:0 0 0.5rem;"><strong>Investigation:</strong> <span id="dr-inv"></span></p>' +
            '<p style="margin:0 0 0.5rem;"><strong>Report File:</strong> <span id="dr-file"></span></p>' +
            '<p style="margin:0 0 0.5rem;"><strong>Centre:</strong> <span id="dr-hosp"></span></p>' +
            '<p style="margin:0 0 0.75rem;"><strong>Report Date:</strong> <span id="dr-date"></span></p>' +
            '<div class="card" style="background:var(--bg);box-shadow:none;"><strong>Findings:</strong><p id="dr-find" style="margin:0.35rem 0 0;"></p></div>' +
            '<div id="dr-pdf-action" style="margin-top:0.85rem;"></div>';
          document.getElementById("dr-inv").textContent = rep.investigation;
          document.getElementById("dr-file").textContent = rep.reportName;
          document.getElementById("dr-hosp").textContent = rep.hospital;
          document.getElementById("dr-date").textContent = formatDateDisplay(rep.reportDate);
          document.getElementById("dr-find").textContent = rep.findings || "No findings recorded.";
          const pdfActionEl = document.getElementById("dr-pdf-action");
          if (rep.hasStoredPdf && rep.rawPdfUrl) {
            const link = document.createElement("a");
            link.href = rep.rawPdfUrl;
            link.target = "_blank";
            link.rel = "noopener";
            link.className = "btn btn-primary btn-sm";
            link.textContent = "Open Attached PDF Report";
            pdfActionEl.appendChild(link);
          }
          reportModal.hidden = false;
        } catch (err) {
          showBanner(banner, "error", err.message || "Could not load report.");
        }
      });
    }

    if (reportModalClose && reportModal) {
      reportModalClose.addEventListener("click", function () { reportModal.hidden = true; });
      reportModal.addEventListener("click", function (e) { if (e.target === reportModal) reportModal.hidden = true; });
    }

    renderCurrent();
  }

  /* ------------------------------------------------------------------------
     6. Complete Patient Medical Report (Authorised Clinician View + PDF)
     ------------------------------------------------------------------------ */
  async function initDoctorCompleteReportPage() {
    const sheet = document.getElementById("doc-complete-report-sheet");
    if (!sheet) return;

    const pid = await resolveAuthorisedPatientId();
    const banner = document.getElementById("doc-complete-feedback");
    if (!pid) {
      showBanner(banner, "error", "No authorised patient records available.");
      return;
    }

    renderPatientSwitchSelect(document.getElementById("doc-patient-switcher"), pid, "doctor-complete-report.html");

    let record;
    try {
      record = await api("/api/doctor/patients/" + encodeURIComponent(pid) + "?context=Complete+Patient+Medical+Report");
    } catch (err) {
      showBanner(banner, "error", err.message || "Access denied.");
      return;
    }

    document.getElementById("dcr-generated").textContent =
      "Authorised Clinician View • Generated: " + formatDateDisplay(new Date().toISOString()) + " • Token: " + record.share.share_code;

    const pdfBtn = document.getElementById("dcr-pdf-btn");
    if (pdfBtn) {
      if (!record.share.permissions.allow_pdf_download) {
        pdfBtn.disabled = true;
        pdfBtn.textContent = "PDF Download Disabled by Patient";
      } else {
        pdfBtn.addEventListener("click", async function () {
          try {
            await api("/api/doctor/patients/" + encodeURIComponent(pid) + "/log-action", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "Downloaded authorised PDF medical report" })
            });
            window.print();
          } catch (err) {
            showBanner(banner, "error", err.message || "PDF download not permitted.");
          }
        });
      }
    }

    // Patient Info
    document.getElementById("dcr-name").textContent = record.patient.full_name;
    document.getElementById("dcr-id").textContent = record.patient.id;
    document.getElementById("dcr-age").textContent = record.patient.age_dob;
    document.getElementById("dcr-gender").textContent = record.patient.gender;
    document.getElementById("dcr-blood").textContent = record.patient.blood_group;
    document.getElementById("dcr-emergency").textContent = record.patient.emergency_contact;

    // 9 Medical History Sections
    const histWrap = document.getElementById("dcr-history-sections");
    histWrap.textContent = "";
    if (!record.share.permissions.history || record.history_sections.length === 0) {
      histWrap.innerHTML = '<div class="report-section"><p class="form-hint">Nine-section medical history was not included in this patient\'s sharing permissions.</p></div>';
    } else {
      record.history_sections.forEach(function (sec) {
        const div = document.createElement("div");
        div.className = "report-section";
        div.innerHTML =
          '<h3 class="report-section-title"><span></span><span class="badge"></span></h3>' +
          '<p class="dcr-text" style="margin:0 0 0.3rem;"></p>' +
          '<p class="form-hint dcr-meta" style="margin:0;"></p>';
        div.querySelector(".report-section-title span").textContent = (sec.section_order + 1) + ". " + sec.section_title;
        const badge = div.querySelector(".badge");
        badge.textContent = sec.special_answer || (sec.saved ? "Patient Provided" : "Missing");
        badge.className = "badge " + (sec.saved && !sec.special_answer ? "badge-teal" : "badge-gold");
        div.querySelector(".dcr-text").textContent = sec.content || "No information provided.";
        div.querySelector(".dcr-meta").textContent = "Source: " + sec.source + " • Updated: " + sec.updated_at;
        histWrap.appendChild(div);
      });
    }

    // Investigation Timeline
    const tlBody = document.getElementById("dcr-timeline-body");
    tlBody.textContent = "";
    const events = [];
    record.diagnostics.forEach(function (d) {
      events.push({ date: d.scan_date, title: d.modality + " — " + d.body_part, source: d.hospital, ref: d.file_name + " (" + d.file_size + ")" });
    });
    record.documents.forEach(function (doc) {
      events.push({ date: doc.doc_date, title: doc.category + ": " + doc.file_name, source: doc.source, ref: doc.ocr_status });
    });
    events.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    events.forEach(function (ev) {
      const tr = document.createElement("tr");
      tr.innerHTML = "<td></td><td><strong></strong></td><td></td><td></td>";
      tr.children[0].textContent = formatDateDisplay(ev.date);
      tr.querySelector("strong").textContent = ev.title;
      tr.children[2].textContent = ev.source;
      tr.children[3].textContent = ev.ref;
      tlBody.appendChild(tr);
    });

    // X-Ray, CT & MRI Records
    const imgGrid = document.getElementById("dcr-imaging-grid");
    imgGrid.textContent = "";
    record.diagnostics
      .filter(function (d) { return ["X-Ray", "CT Scan", "MRI", "Ultrasound", "PET Scan", "Mammogram"].indexOf(d.modality) !== -1; })
      .forEach(function (rec) {
        const card = document.createElement("div");
        card.className = "scan-preview-card";
        card.innerHTML =
          '<div class="scan-slot"></div>' +
          '<div class="scan-preview-body">' +
          '  <strong class="sc-t"></strong>' +
          '  <span class="form-hint sc-m"></span>' +
          '  <a class="btn btn-outline btn-sm no-print" href="">Open in Viewer</a>' +
          "</div>";
        const slot = card.querySelector(".scan-slot");
        if (rec.preview_url) {
          const img = document.createElement("img");
          img.src = rec.preview_url;
          img.alt = rec.modality;
          slot.appendChild(img);
        } else {
          slot.innerHTML = '<div style="padding:1rem;background:#102437;color:#DCEAF6;text-align:center;font-size:0.8rem;">' + rec.modality + "</div>";
        }
        card.querySelector(".sc-t").textContent = rec.modality + " — " + rec.body_part;
        card.querySelector(".sc-m").textContent = formatDateDisplay(rec.scan_date) + " • " + rec.hospital;
        card.querySelector("a").href = "doctor-imaging-viewer.html?patient_id=" + encodeURIComponent(pid) + "&diag_id=" + encodeURIComponent(rec.id);
        imgGrid.appendChild(card);
      });

    // Lab Reports & Other Docs (combines uploaded documents + lab/cardiac diagnostics)
    const labsBody = document.getElementById("dcr-labs-body");
    labsBody.textContent = "";
    const combinedDocs = [];
    record.documents.forEach(function (doc) {
      combinedDocs.push({
        name: doc.file_name,
        category: doc.category,
        date: doc.doc_date,
        summary: doc.ocr_text,
        url: doc.protected_file_url
      });
    });
    record.diagnostics
      .filter(function (d) {
        return ["Blood Test Report", "Pathology Report", "ECG", "Echocardiogram", "Other Investigation"].indexOf(d.modality) !== -1;
      })
      .forEach(function (d) {
        combinedDocs.push({
          name: d.modality + " — " + d.body_part,
          category: d.hospital || "Diagnostic Lab",
          date: d.report_date || d.scan_date,
          summary: d.findings || d.file_name,
          url: "doctor-imaging-viewer.html?patient_id=" + encodeURIComponent(pid) + "&diag_id=" + encodeURIComponent(d.id)
        });
      });

    if (combinedDocs.length === 0) {
      labsBody.innerHTML = '<tr><td colspan="4" class="form-hint">No laboratory reports or documents shared for this patient.</td></tr>';
    } else {
      combinedDocs.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
      combinedDocs.forEach(function (item) {
        const tr = document.createElement("tr");
        tr.innerHTML = '<td><a class="text-link dcr-doc-link" href="" target="_blank" rel="noopener"><strong></strong></a></td><td></td><td></td><td></td>';
        const link = tr.querySelector(".dcr-doc-link");
        link.href = item.url;
        if (item.url.indexOf("doctor-imaging-viewer.html") === 0) {
          link.removeAttribute("target");
          link.removeAttribute("rel");
        }
        tr.querySelector("strong").textContent = item.name;
        tr.children[1].textContent = item.category;
        tr.children[2].textContent = formatDateDisplay(item.date);
        tr.children[3].textContent = item.summary;
        labsBody.appendChild(tr);
      });
    }

    // AI Summary
    document.getElementById("dcr-ai-summary").textContent = record.ai_summary;

    // Doctor Notes & Verification
    const notesWrap = document.getElementById("dcr-doctor-notes");
    notesWrap.textContent = "";
    if (!record.doctor_notes || record.doctor_notes.length === 0) {
      notesWrap.innerHTML = '<p class="form-hint">No clinician verification notes recorded yet.</p>';
    } else {
      record.doctor_notes.forEach(function (n) {
        const card = document.createElement("div");
        card.className = "card";
        card.style.backgroundColor = "var(--bg)";
        card.style.boxShadow = "none";
        card.innerHTML =
          '<div style="display:flex;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.35rem;">' +
          '  <strong class="dn-doc"></strong><span class="badge badge-teal dn-st"></span>' +
          '</div>' +
          '<p class="dn-txt" style="margin:0 0 0.25rem;"></p>' +
          '<span class="form-hint dn-dt"></span>';
        card.querySelector(".dn-doc").textContent = n.doctor_name;
        card.querySelector(".dn-st").textContent = n.verification_status;
        card.querySelector(".dn-txt").textContent = n.consultation_notes;
        card.querySelector(".dn-dt").textContent = "Reviewed: " + formatDateTimeDisplay(n.reviewed_at);
        notesWrap.appendChild(card);
      });
    }
  }

  /* ------------------------------------------------------------------------
     7. Doctor Notes & Verification (Preserves Original Patient History)
     ------------------------------------------------------------------------ */
  async function initDoctorNotesPage() {
    const form = document.getElementById("doctor-notes-form");
    if (!form) return;

    const pid = await resolveAuthorisedPatientId();
    const banner = document.getElementById("doc-notes-feedback");
    if (!pid) {
      showBanner(banner, "error", "No authorised patient records available.");
      return;
    }

    renderPatientSwitchSelect(document.getElementById("doc-patient-switcher"), pid, "doctor-notes.html");

    let record;
    try {
      record = await api("/api/doctor/patients/" + encodeURIComponent(pid) + "?context=Doctor+Notes+Page");
    } catch (err) {
      showBanner(banner, "error", err.message || "Access denied.");
      return;
    }

    document.getElementById("dn-patient-label").textContent =
      record.patient.full_name + " (" + record.patient.id + ")";

    const checklistEl = document.getElementById("dn-section-checklist");
    const notesIn = document.getElementById("dn-consultation-notes");
    const statusIn = document.getElementById("dn-verification-status");
    const historyLogEl = document.getElementById("dn-existing-notes");

    const latestNote = record.doctor_notes && record.doctor_notes.length > 0 ? record.doctor_notes[0] : null;
    const existingMap = latestNote ? latestNote.section_reviews || {} : {};
    if (latestNote) {
      notesIn.value = latestNote.consultation_notes || "";
      statusIn.value = latestNote.verification_status || "Verified";
    }

    checklistEl.textContent = "";
    record.history_sections.forEach(function (sec) {
      const prev = existingMap[sec.section_key] || {};
      const row = document.createElement("div");
      row.className = "card";
      row.style.backgroundColor = "var(--bg)";
      row.style.boxShadow = "none";
      row.style.padding = "0.75rem 0.9rem";
      row.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.4rem;">' +
        '  <strong class="chk-title"></strong>' +
        '  <select class="select chk-status" style="width:auto;min-height:36px;font-size:0.84rem;">' +
        '    <option value="unreviewed">Unreviewed</option>' +
        '    <option value="reviewed">Reviewed</option>' +
        '    <option value="flagged">Flag Missing / Unclear</option>' +
        "  </select>" +
        "</div>" +
        '<input class="input chk-note" style="min-height:38px;font-size:0.85rem;" placeholder="Optional clarification flag note (does not alter patient text)..." />';
      row.setAttribute("data-sec-key", sec.section_key);
      row.querySelector(".chk-title").textContent = sec.section_order + ". " + sec.section_title;
      row.querySelector(".chk-status").value = prev.status || "unreviewed";
      row.querySelector(".chk-note").value = prev.note || "";
      checklistEl.appendChild(row);
    });

    function renderExistingNotes(notes) {
      historyLogEl.textContent = "";
      if (!notes || notes.length === 0) {
        historyLogEl.innerHTML = '<p class="form-hint">No verification entries saved yet.</p>';
        return;
      }
      notes.forEach(function (n) {
        const div = document.createElement("div");
        div.className = "card";
        div.style.backgroundColor = "var(--bg)";
        div.style.boxShadow = "none";
        div.innerHTML =
          '<div style="display:flex;justify-content:space-between;gap:0.5rem;"><strong></strong><span class="badge badge-teal"></span></div>' +
          '<p style="margin:0.4rem 0 0.25rem;"></p>' +
          '<span class="form-hint"></span>';
        div.querySelector("strong").textContent = n.doctor_name;
        div.querySelector(".badge").textContent = n.verification_status;
        div.querySelector("p").textContent = n.consultation_notes;
        div.querySelector(".form-hint").textContent = "Recorded: " + formatDateTimeDisplay(n.reviewed_at);
        historyLogEl.appendChild(div);
      });
    }

    renderExistingNotes(record.doctor_notes);

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      clearBanner(banner);

      const sectionReviews = {};
      checklistEl.querySelectorAll("[data-sec-key]").forEach(function (row) {
        const key = row.getAttribute("data-sec-key");
        sectionReviews[key] = {
          status: row.querySelector(".chk-status").value,
          note: row.querySelector(".chk-note").value.trim()
        };
      });

      try {
        await api("/api/doctor/patients/" + encodeURIComponent(pid) + "/notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            consultation_notes: notesIn.value.trim(),
            section_reviews: sectionReviews,
            verification_status: statusIn.value
          })
        });
        const updated = await api("/api/doctor/patients/" + encodeURIComponent(pid) + "?context=Notes+Saved&skip_log=1");
        renderExistingNotes(updated.doctor_notes);
        showBanner(banner, "success", "Doctor notes & verification saved. Original patient-provided history remains intact.");
      } catch (err) {
        showBanner(banner, "error", err.message || "Failed to save doctor verification.");
      }
    });
  }

  /* ------------------------------------------------------------------------
     8. Access History
     ------------------------------------------------------------------------ */
  async function initDoctorAccessHistoryPage() {
    const tbody = document.getElementById("doc-access-history-body");
    if (!tbody) return;

    const logs = await api("/api/doctor/access-history");
    tbody.textContent = "";
    if (logs.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="form-hint">No access events logged yet.</td></tr>';
      return;
    }

    logs.forEach(function (log) {
      const tr = document.createElement("tr");
      tr.innerHTML =
        "<td></td><td></td><td><strong></strong></td><td></td><td></td><td><span class=\"badge\"></span></td>";
      tr.children[0].textContent = formatDateTimeDisplay(log.accessed_at);
      tr.children[1].textContent = log.doctor_name + " (" + log.doctor_id + ")";
      tr.querySelector("strong").textContent = log.patient_name + " (" + log.patient_id + ")";
      tr.children[3].textContent = log.action;
      tr.children[4].textContent = log.access_channel;
      const badge = tr.querySelector(".badge");
      badge.textContent = log.permission_status;
      badge.className = "badge " + (log.permission_status.indexOf("Revoked") !== -1 ? "badge-danger" : "badge-teal");
      tbody.appendChild(tr);
    });
  }

  /* ------------------------------------------------------------------------
     Boot Controller (Enforces Authorised Doctor Session)
     ------------------------------------------------------------------------ */
  document.addEventListener("DOMContentLoaded", async function () {
    const pageName = document.body.getAttribute("data-page") || "";

    if (pageName === "doctor-login") {
      initSharedDoctorChrome(null, pageName);
      initDoctorLoginPage();
      return;
    }

    let doctor = null;
    try {
      doctor = await api("/api/auth/me");
      if (doctor.role !== "doctor") {
        window.location.href = "doctor-login.html";
        return;
      }
    } catch (_) {
      window.location.href = "doctor-login.html";
      return;
    }

    initSharedDoctorChrome(doctor, pageName);

    try {
      switch (pageName) {
        case "doctor-dashboard":
          await initDoctorDashboard();
          break;
        case "doctor-records":
          await initDoctorRecordsPage();
          break;
        case "doctor-history-review":
          await initDoctorHistoryReviewPage();
          break;
        case "doctor-imaging-viewer":
          await initDoctorImagingViewerPage();
          break;
        case "doctor-complete-report":
          await initDoctorCompleteReportPage();
          break;
        case "doctor-notes":
          await initDoctorNotesPage();
          break;
        case "doctor-access-history":
          await initDoctorAccessHistoryPage();
          break;
        default:
          break;
      }
    } catch (err) {
      if (err && (err.status === 401 || err.status === 403)) {
        window.location.href = "doctor-login.html";
      }
    }
  });
})();
