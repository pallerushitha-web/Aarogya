/**
 * Aarogya — Complete UI Visual Design Preview Controller (22 Screens)
 * Handles switching between all 22 visual layouts, sidebar navigation,
 * the 9-section history stepper preview, and accessibility toggles.
 * No backend, authentication, or clinical storage is performed.
 */

(function () {
  "use strict";

  const SCREENS = [
    { id: "patient-login", num: 1, title: "Patient Login", subtitle: "A. Patient Authentication" },
    { id: "patient-register", num: 2, title: "Patient Registration", subtitle: "A. Patient Authentication" },
    { id: "patient-forgot", num: 3, title: "Forgot Password", subtitle: "A. Patient Authentication" },

    { id: "patient-dashboard", num: 4, title: "Patient Dashboard", subtitle: "Welcome back, Meera Nair • Visual Preview", shell: "patient" },
    { id: "patient-profile", num: 5, title: "My Profile", subtitle: "Personal details, language & accessibility preferences", shell: "patient" },
    { id: "patient-history", num: 6, title: "My Medical History (9 Sections)", subtitle: "Step-by-step clinical history entry", shell: "patient" },
    { id: "patient-voice", num: 7, title: "Voice-Assisted Case Taking", subtitle: "Guided voice prompts with editable transcript", shell: "patient" },
    { id: "patient-documents", num: 8, title: "Medical Documents Upload", subtitle: "Prescriptions, lab reports, discharge summaries & OCR review", shell: "patient" },
    { id: "patient-diagnostics", num: 9, title: "Diagnostic Records", subtitle: "MRI, CT, X-ray, ultrasound & ECG records", shell: "patient" },
    { id: "patient-timeline", num: 10, title: "Diagnostic Investigation Timeline", subtitle: "Chronological scan & test timeline", shell: "patient" },
    { id: "patient-ai-summary", num: 11, title: "AI-Assisted Medical Summary Review", subtitle: "Patient-verified structured summary", shell: "patient" },
    { id: "patient-reports", num: 12, title: "My Medical Reports", subtitle: "Downloadable & printable PDF medical summaries", shell: "patient" },
    { id: "patient-sharing", num: 13, title: "Secure Record Sharing", subtitle: "Record selection, expiry, permissions & QR code", shell: "patient" },
    { id: "patient-consent", num: 14, title: "Consent and Privacy Settings", subtitle: "Granular consent, audit logs & safety notices", shell: "patient" },

    { id: "doctor-login", num: 15, title: "Doctor Login", subtitle: "C. Doctor Portal" },
    { id: "doctor-dashboard", num: 16, title: "Doctor Dashboard", subtitle: "Dr. Arvind Kulkarni, MD • Authorised overview", shell: "doctor" },
    { id: "doctor-records", num: 17, title: "Patient Records", subtitle: "Authorised patients & consent windows", shell: "doctor" },
    { id: "doctor-history-review", num: 18, title: "Patient Medical History Review", subtitle: "9-section clinical history & source-cited AI brief", shell: "doctor" },
    { id: "doctor-diagnostic-viewer", num: 19, title: "Diagnostic Records Viewer", subtitle: "Original scans & linked radiologist reports", shell: "doctor" },
    { id: "doctor-notes", num: 20, title: "Doctor Notes and Verification", subtitle: "Clinician assessment notes & verification checklist", shell: "doctor" },
    { id: "doctor-access-history", num: 21, title: "Access History", subtitle: "Clinician record access audit log", shell: "doctor" },

    { id: "external-shared-report", num: 22, title: "Secure Shared Medical Report Page", subtitle: "D. External Doctor Access" }
  ];

  const selector = document.getElementById("screen-selector");
  const currentLabel = document.getElementById("preview-current-label");
  const prevBtn = document.getElementById("prev-screen-btn");
  const nextBtn = document.getElementById("next-screen-btn");
  const openDirBtn = document.getElementById("open-directory-btn");
  const closeDirBtn = document.getElementById("close-directory-btn");
  const dirModal = document.getElementById("directory-modal");
  const textToggleBtn = document.getElementById("preview-text-toggle");

  const patientShell = document.getElementById("patient-portal-shell");
  const doctorShell = document.getElementById("doctor-portal-shell");
  const patientTopTitle = document.getElementById("patient-topbar-title");
  const patientTopSubtitle = document.getElementById("patient-topbar-subtitle");
  const doctorTopTitle = document.getElementById("doctor-topbar-title");
  const doctorTopSubtitle = document.getElementById("doctor-topbar-subtitle");

  let activeIndex = 0;

  function showScreen(screenId, updateHash) {
    const idx = SCREENS.findIndex(function (s) {
      return s.id === screenId;
    });
    if (idx === -1) return;

    activeIndex = idx;
    const screen = SCREENS[idx];

    // Hide all top-level views and portal sub-pages
    document.querySelectorAll(".screen-view").forEach(function (el) {
      el.classList.remove("is-active");
    });
    document.querySelectorAll(".portal-page").forEach(function (el) {
      el.classList.remove("is-active");
    });

    if (screen.shell === "patient" && patientShell) {
      patientShell.classList.add("is-active");
      const pageEl = patientShell.querySelector('.portal-page[data-screen="' + screen.id + '"]');
      if (pageEl) pageEl.classList.add("is-active");
      if (patientTopTitle) patientTopTitle.textContent = screen.title;
      if (patientTopSubtitle) patientTopSubtitle.textContent = screen.subtitle;
    } else if (screen.shell === "doctor" && doctorShell) {
      doctorShell.classList.add("is-active");
      const pageEl = doctorShell.querySelector('.portal-page[data-screen="' + screen.id + '"]');
      if (pageEl) pageEl.classList.add("is-active");
      if (doctorTopTitle) doctorTopTitle.textContent = screen.title;
      if (doctorTopSubtitle) doctorTopSubtitle.textContent = screen.subtitle;
    } else {
      const standalone = document.querySelector('.screen-view[data-screen="' + screen.id + '"]');
      if (standalone) standalone.classList.add("is-active");
    }

    // Update sidebar active states & directory active states
    document.querySelectorAll(".sidebar-link, .directory-item").forEach(function (btn) {
      btn.classList.toggle("is-active", btn.getAttribute("data-go-screen") === screen.id);
    });

    if (selector) selector.value = screen.id;
    if (currentLabel) {
      currentLabel.textContent = "Page " + screen.num + " of " + SCREENS.length + " — " + screen.title;
    }

    if (prevBtn) prevBtn.disabled = activeIndex === 0;
    if (nextBtn) nextBtn.disabled = activeIndex === SCREENS.length - 1;

    if (updateHash !== false) {
      try {
        window.history.replaceState(null, "", "#" + screen.id);
      } catch (_) {
        // Ignore history restrictions
      }
    }

    window.scrollTo({ top: 0, behavior: "instant" });
  }

  /* ------------------------------------------------------------------------
     Toolbar & Directory Navigation
     ------------------------------------------------------------------------ */
  if (selector) {
    selector.addEventListener("change", function () {
      showScreen(selector.value);
    });
  }

  if (prevBtn) {
    prevBtn.addEventListener("click", function () {
      if (activeIndex > 0) showScreen(SCREENS[activeIndex - 1].id);
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener("click", function () {
      if (activeIndex < SCREENS.length - 1) showScreen(SCREENS[activeIndex + 1].id);
    });
  }

  function closeDirectory() {
    if (dirModal) dirModal.hidden = true;
  }

  if (openDirBtn && dirModal) {
    openDirBtn.addEventListener("click", function () {
      dirModal.hidden = false;
    });
  }
  if (closeDirBtn) {
    closeDirBtn.addEventListener("click", closeDirectory);
  }
  if (dirModal) {
    dirModal.addEventListener("click", function (event) {
      if (event.target === dirModal) closeDirectory();
    });
  }

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") closeDirectory();
  });

  // Delegate clicks on any [data-go-screen] button across all 22 screens
  document.addEventListener("click", function (event) {
    const trigger = event.target.closest("[data-go-screen]");
    if (!trigger) return;
    const targetId = trigger.getAttribute("data-go-screen");
    closeDirectory();
    showScreen(targetId);
  });

  /* ------------------------------------------------------------------------
     Accessible Larger Text Toggle
     ------------------------------------------------------------------------ */
  if (textToggleBtn) {
    textToggleBtn.addEventListener("click", function () {
      const enabled = document.documentElement.classList.toggle("large-text");
      textToggleBtn.setAttribute("aria-pressed", String(enabled));
      textToggleBtn.textContent = enabled ? "A Standard" : "A+ Text";
    });
  }

  /* ------------------------------------------------------------------------
     Interactive Visual Demo: 9-Section Medical History Stepper
     ------------------------------------------------------------------------ */
  const stepTabs = document.querySelectorAll("[data-history-step]");
  const stepPanels = document.querySelectorAll("[data-history-panel]");
  const progressBadge = document.getElementById("history-progress-badge");
  const progressFill = document.getElementById("history-progress-fill");
  const historyPrevBtn = document.getElementById("history-prev-btn");
  const historyNextBtn = document.getElementById("history-next-btn");
  let currentHistoryStep = 1;

  function setHistoryStep(stepNum) {
    if (stepNum < 1 || stepNum > 9) return;
    currentHistoryStep = stepNum;

    stepTabs.forEach(function (tab) {
      tab.classList.toggle("is-active", Number(tab.getAttribute("data-history-step")) === stepNum);
    });
    stepPanels.forEach(function (panel) {
      panel.classList.toggle("is-active", Number(panel.getAttribute("data-history-panel")) === stepNum);
    });

    if (progressBadge) progressBadge.textContent = "Section " + stepNum + " of 9";
    if (progressFill) progressFill.style.width = ((stepNum / 9) * 100).toFixed(1) + "%";
    if (historyPrevBtn) historyPrevBtn.disabled = stepNum === 1;
    if (historyNextBtn) historyNextBtn.disabled = stepNum === 9;
  }

  stepTabs.forEach(function (tab) {
    tab.addEventListener("click", function () {
      setHistoryStep(Number(tab.getAttribute("data-history-step")));
    });
  });

  if (historyPrevBtn) {
    historyPrevBtn.addEventListener("click", function () {
      setHistoryStep(currentHistoryStep - 1);
    });
  }
  if (historyNextBtn) {
    historyNextBtn.addEventListener("click", function () {
      setHistoryStep(currentHistoryStep + 1);
    });
  }

  // Interactive visual demo for pill choices & switch toggles
  document.addEventListener("click", function (event) {
    const pill = event.target.closest(".pill-choice");
    if (pill) {
      const row = pill.parentElement;
      if (row) {
        row.querySelectorAll(".pill-choice").forEach(function (btn) {
          btn.classList.remove("is-selected");
        });
      }
      pill.classList.add("is-selected");
      return;
    }

    const toggle = event.target.closest(".switch-pill");
    if (toggle) {
      const checked = toggle.getAttribute("aria-checked") === "true";
      toggle.setAttribute("aria-checked", String(!checked));
    }
  });

  /* ------------------------------------------------------------------------
     Initial Screen Load (Supports #hash deep link)
     ------------------------------------------------------------------------ */
  const initialHash = window.location.hash ? window.location.hash.slice(1) : "";
  const validInitial = SCREENS.some(function (s) {
    return s.id === initialHash;
  })
    ? initialHash
    : "patient-login";

  showScreen(validInitial, false);
  setHistoryStep(1);
})();
