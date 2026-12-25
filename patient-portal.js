/**
 * Aarogya — Patient Portal Frontend Controller
 * Powers navigation state, form validation, 9-section history saving,
 * document/diagnostic uploads, timeline filtering, summary review, and
 * both Aarogya Doctor Portal & External Doctor QR/token sharing via FastAPI.
 *
 * When served over HTTP(S), state hydrates from the authenticated FastAPI/SQLite
 * backend (localStorage acts only as offline/file-preview fallback).
 */

(function () {
  "use strict";

  const STORAGE_KEY = "aarogya_patient_portal_demo_v2";
  const TEXT_SIZE_KEY = "aarogya_large_text";

  const HISTORY_SECTIONS = [
    {
      id: 1,
      key: "presentingComplaints",
      title: "Presenting Complaints",
      prompt: "What brings you to see the doctor today, and for how long?",
      placeholder: "Describe your main symptom(s) and duration..."
    },
    {
      id: 2,
      key: "presentIllness",
      title: "History of Present Illness",
      prompt: "How did the symptoms start, change over time, and what relieves or worsens them?",
      placeholder: "Describe onset, progression, triggers, or relieving factors..."
    },
    {
      id: 3,
      key: "pastMedical",
      title: "Past Medical History",
      prompt: "Do you have any long-term or previous medical conditions (e.g., diabetes, blood pressure, asthma)?",
      placeholder: "List known medical conditions and approximate year of diagnosis..."
    },
    {
      id: 4,
      key: "pastSurgical",
      title: "Past Surgical History",
      prompt: "Have you had any operations or hospital procedures in the past?",
      placeholder: "List surgeries/procedures and approximate year..."
    },
    {
      id: 5,
      key: "drugHistory",
      title: "Drug History",
      prompt: "What prescription medicines, over-the-counter tablets, or supplements are you currently taking?",
      placeholder: "Include medicine name, strength, and how often taken..."
    },
    {
      id: 6,
      key: "allergyHistory",
      title: "Allergy History",
      prompt: "Do you have any allergies to medicines, foods, latex, or contrast dyes?",
      placeholder: "List any known allergies and the reaction experienced..."
    },
    {
      id: 7,
      key: "familyHistory",
      title: "Family History",
      prompt: "Are there any recurring health conditions in your parents, siblings, or children?",
      placeholder: "Mention relevant conditions in close blood relatives..."
    },
    {
      id: 8,
      key: "personalHistory",
      title: "Personal History",
      prompt: "Share relevant daily routine details (sleep, diet, walking/mobility, tobacco or alcohol use).",
      placeholder: "Describe diet, sleep, mobility, occupation, or lifestyle habits..."
    },
    {
      id: 9,
      key: "reviewOfSystems",
      title: "Review of Systems",
      prompt: "Any other symptoms across breathing, digestion, vision, urination, or joints?",
      placeholder: "Note any additional symptoms or state 'No other symptoms'..."
    }
  ];

  function getDefaultState() {
    return {
      profile: {
        name: "Meera Nair",
        patientId: "ARG-P-1042",
        ageDob: "62 yrs (18 May 1964)",
        gender: "Female",
        bloodGroup: "O Positive (O+)",
        phone: "+91 98XXX XXX42",
        email: "meera.nair@example.com",
        emergencyContact: "Rohan Nair (Son) • +91 98XXX XXX19",
        language: "English",
        setupMode: "Self-managed by patient",
        assistedMode: true,
        offlineDrafts: true
      },
      history: {
        presentingComplaints: {
          text: "Pain and stiffness in left knee for the past 3 weeks, especially while climbing stairs. Mild morning fatigue.",
          specialAnswer: "",
          source: "Patient Entry",
          updatedAt: "12 Oct 2026",
          saved: true
        },
        presentIllness: {
          text: "Started gradually after a long walk last month. Pain increases in the evening and eases slightly with rest and warm compress.",
          specialAnswer: "",
          source: "Voice Transcript (Edited)",
          updatedAt: "12 Oct 2026",
          saved: true
        },
        pastMedical: {
          text: "Type 2 Diabetes Mellitus (diagnosed 2018), mild hypertension (controlled on medication).",
          specialAnswer: "",
          source: "Patient + Lab Report",
          updatedAt: "14 Oct 2026",
          saved: true
        },
        pastSurgical: {
          text: "Right eye cataract surgery (2022, uneventful recovery).",
          specialAnswer: "",
          source: "Discharge Summary",
          updatedAt: "10 Oct 2026",
          saved: true
        },
        drugHistory: {
          text: "Metformin 500 mg once daily after breakfast; Amlodipine 5 mg once daily in the morning; Vitamin D3 weekly.",
          specialAnswer: "",
          source: "Prescription (Reviewed)",
          updatedAt: "11 Oct 2026",
          saved: true
        },
        allergyHistory: {
          text: "Sulfa antibiotics (developed skin rash in 2015). No known food allergies.",
          specialAnswer: "",
          source: "Patient Entry",
          updatedAt: "12 Oct 2026",
          saved: true
        },
        familyHistory: {
          text: "Mother had arthritis. Father's cardiac history: I don't know.",
          specialAnswer: "I don't know",
          source: "Patient Entry",
          updatedAt: "12 Oct 2026",
          saved: true
        },
        personalHistory: {
          text: "",
          specialAnswer: "",
          source: "Draft",
          updatedAt: "Not saved yet",
          saved: false
        },
        reviewOfSystems: {
          text: "",
          specialAnswer: "",
          source: "Pending",
          updatedAt: "Not saved yet",
          saved: false
        }
      },
      documents: [
        {
          id: "doc-1",
          fileName: "HbA1c_Blood_Report_Oct2026.pdf",
          fileSize: "420 KB",
          category: "Laboratory Report",
          date: "2026-10-14",
          ocrStatus: "Needs Review",
          ocrText: "HbA1c: 6.9% | Fasting Glucose: 118 mg/dL | Lab: City Diagnostics (Fictional)",
          source: "Patient Upload"
        },
        {
          id: "doc-2",
          fileName: "Cardiology_Rx_Sep2026.jpg",
          fileSize: "1.2 MB",
          category: "Prescription",
          date: "2026-09-18",
          ocrStatus: "Patient Verified",
          ocrText: "Tab. Metformin 500mg OD after breakfast; Tab. Amlodipine 5mg OD morning.",
          source: "Patient Upload"
        },
        {
          id: "doc-3",
          fileName: "Eye_Cataract_Discharge_2022.pdf",
          fileSize: "880 KB",
          category: "Discharge Summary",
          date: "2022-04-08",
          ocrStatus: "Patient Verified",
          ocrText: "Right eye phacoemulsification with IOL implantation (2022). Uneventful postoperative recovery. (Fictional)",
          source: "Patient Upload"
        }
      ],
      diagnostics: [
        {
          id: "diag-1",
          modality: "X-Ray",
          bodyPart: "Left Knee (AP & Lateral)",
          scanDate: "2026-09-02",
          reportDate: "2026-09-03",
          hospital: "City Imaging & Diagnostics Centre (Fictional)",
          referringDoctor: "Dr. Arvind Kulkarni (Fictional)",
          findings: "Radiologist report (fictional demo): Mild medial joint-space narrowing noted; no acute fracture seen.",
          fileName: "Left_Knee_XRay_Sep2026.dcm",
          fileSize: "18.4 MB",
          associatedReportName: "Left_Knee_XRay_Radiology_Report.pdf",
          isLargeArchive: true,
          previewUrl: "assets/demo-xray-knee.svg",
          isDemo: true
        },
        {
          id: "diag-2",
          modality: "MRI",
          bodyPart: "Brain (T2 Axial Screening)",
          scanDate: "2026-08-14",
          reportDate: "2026-08-15",
          hospital: "Metro Neuro Scan Centre (Fictional)",
          referringDoctor: "Dr. S. Rao (Fictional)",
          findings: "Radiologist report (fictional demo): Age-appropriate brain parenchyma; no acute intracranial lesion.",
          fileName: "Brain_MRI_Axial_Aug2026_Archive.zip",
          fileSize: "245.0 MB",
          associatedReportName: "Brain_MRI_Summary_Report.pdf",
          isLargeArchive: true,
          previewUrl: "assets/demo-mri-brain.svg",
          isDemo: true
        },
        {
          id: "diag-3",
          modality: "CT Scan",
          bodyPart: "Chest / Thorax (Low-Dose)",
          scanDate: "2026-05-10",
          reportDate: "2026-05-11",
          hospital: "Sunrise Medical Diagnostics (Fictional)",
          referringDoctor: "",
          findings: "Radiologist report (fictional demo): Clear lung fields bilaterally; normal mediastinal contour.",
          fileName: "Chest_CT_Thorax_May2026.dcm",
          fileSize: "162.5 MB",
          associatedReportName: "Chest_CT_Radiology_Report.pdf",
          isLargeArchive: true,
          previewUrl: "assets/demo-ct-chest.svg",
          isDemo: true
        },
        {
          id: "diag-4",
          modality: "ECG",
          bodyPart: "12-Lead Resting ECG",
          scanDate: "2026-06-19",
          reportDate: "2026-06-19",
          hospital: "Greenfield Clinic (Fictional)",
          referringDoctor: "Dr. Arvind Kulkarni (Fictional)",
          findings: "Normal sinus rhythm, rate 74 bpm (fictional demo).",
          fileName: "Resting_ECG_Jun2026.pdf",
          fileSize: "640 KB",
          associatedReportName: "Resting_ECG_Jun2026.pdf",
          isLargeArchive: false,
          previewUrl: "",
          isDemo: true
        },
        {
          id: "diag-5",
          modality: "Blood Test Report",
          bodyPart: "Complete Blood Count & Renal Panel",
          scanDate: "2026-10-14",
          reportDate: "2026-10-14",
          hospital: "City Diagnostics Lab (Fictional)",
          referringDoctor: "Dr. Arvind Kulkarni (Fictional)",
          findings: "Hb 12.4 g/dL, Creatinine 0.85 mg/dL, HbA1c 6.9% (fictional demo).",
          fileName: "CBC_Renal_Oct2026.pdf",
          fileSize: "510 KB",
          associatedReportName: "CBC_Renal_Oct2026.pdf",
          isLargeArchive: false,
          previewUrl: "",
          isDemo: true
        }
      ],
      doctorNotes: [],
      doctorVerification: {
        status: "Awaiting Clinician Review",
        clinicianName: "Not yet reviewed by an Aarogya clinician",
        reviewedAt: "Pending",
        note: "No clinician consultation note has been submitted yet."
      },
      summaryVerification: {
        clinicalOverview: { verified: true, customText: "" },
        medicationsAllergies: { verified: true, customText: "" },
        investigations: { verified: false, customText: "" }
      },
      shares: [
        {
          id: "share-1",
          code: "ARG-8K29-DEMO",
          scope: "History, Verified Summary, Labs",
          expiry: "24 Hours",
          permission: "View Only (No PDF Download)",
          status: "Active (Demo)",
          createdAt: "14 Oct 2026"
        }
      ],
      consent: {
        explicitConfirmation: true,
        externalDoctorLinks: true,
        auditLogging: true,
        sharedComputerWarning: true
      },
      auditLog: [
        "14 Oct 2026 — Created demonstration share link ARG-8K29-DEMO (View Only, 24h)",
        "12 Oct 2026 — Updated 7 medical history sections (Browser Demo State)"
      ]
    };
  }

  function loadState() {
    const defaults = getDefaultState();
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      const merged = Object.assign(defaults, parsed);
      // Backfill demo imaging previews if older Phase 2 state exists
      if (Array.isArray(merged.diagnostics)) {
        merged.diagnostics = merged.diagnostics.map(function (d) {
          if (d.id === "diag-1" && !d.previewUrl) d.previewUrl = "assets/demo-xray-knee.svg";
          if (!d.hospital) d.hospital = "Diagnostic Centre (Demo)";
          if (typeof d.findings === "undefined") d.findings = d.notes || "";
          if (typeof d.associatedReportName === "undefined") d.associatedReportName = "";
          return d;
        });
      }
      if (!merged.doctorVerification) merged.doctorVerification = defaults.doctorVerification;
      return merged;
    } catch (_) {
      return defaults;
    }
  }

  const IS_HTTP = window.location.protocol === "http:" || window.location.protocol === "https:";
  let BACKEND_ACTIVE = false;

  async function apiRequest(url, options) {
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

  function saveState(state) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      // Ignore storage quota errors in restricted browser contexts
    }
  }

  function formatDateDisplay(isoDate) {
    if (!isoDate) return "Date not set";
    const parsed = new Date(isoDate + "T00:00:00");
    if (Number.isNaN(parsed.getTime())) return isoDate;
    return parsed.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric"
    });
  }

  function formatBytes(bytes) {
    if (!bytes || bytes < 1024) return (bytes || 0) + " B";
    if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  function getInitials(name) {
    const parts = String(name || "MN").trim().split(/\s+/);
    return parts.slice(0, 2).map(function (p) { return p.charAt(0).toUpperCase(); }).join("") || "MN";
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

  function setFieldError(inputEl, errorEl, msg) {
    if (inputEl) inputEl.classList.toggle("is-invalid", Boolean(msg));
    if (errorEl) errorEl.textContent = msg || "";
  }

  /* ------------------------------------------------------------------------
     Shared Chrome Initialization (Text Size, Mobile Sidebar, Profile Chip)
     ------------------------------------------------------------------------ */
  function initSharedChrome(state, pageName) {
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

    // Populate topbar profile chip & notification indicator
    const nameEl = document.getElementById("topbar-patient-name");
    const idEl = document.getElementById("topbar-patient-id");
    const avatarEl = document.getElementById("topbar-patient-avatar");
    const notifEl = document.getElementById("topbar-notif-text");

    if (nameEl) nameEl.textContent = state.profile.name + (BACKEND_ACTIVE ? "" : " (Demo)");
    if (idEl) idEl.textContent = "ID: " + state.profile.patientId;
    if (avatarEl) avatarEl.textContent = getInitials(state.profile.name);

    const pendingOcr = state.documents.filter(function (d) { return d.ocrStatus !== "Patient Verified"; }).length;
    if (notifEl) {
      notifEl.textContent = pendingOcr > 0
        ? pendingOcr + " OCR review pending"
        : "All uploaded OCR texts reviewed";
    }

    // Highlight active sidebar link matching current page
    document.querySelectorAll(".sidebar-link[data-nav-page]").forEach(function (link) {
      link.classList.toggle("is-active", link.getAttribute("data-nav-page") === pageName);
    });

    // Clear session cookie on Sign Out when connected to FastAPI
    document.querySelectorAll('.sidebar-footer a[href="patient-login.html"]').forEach(function (signOutLink) {
      signOutLink.addEventListener("click", function (e) {
        if (!IS_HTTP) return;
        e.preventDefault();
        apiRequest("/api/auth/logout", { method: "POST" }).catch(function () {}).finally(function () {
          window.location.href = "patient-login.html";
        });
      });
    });
  }

  /* ------------------------------------------------------------------------
     Page 1: Patient Login
     ------------------------------------------------------------------------ */
  function initLoginPage() {
    const form = document.getElementById("patient-login-form");
    if (!form) return;
    const idInput = document.getElementById("login-identifier");
    const passInput = document.getElementById("login-password");
    const idErr = document.getElementById("login-identifier-error");
    const passErr = document.getElementById("login-password-error");
    const banner = document.getElementById("login-feedback");

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      clearBanner(banner);

      let valid = true;
      const identifier = idInput.value.trim();
      const password = passInput.value;

      if (!identifier) {
        setFieldError(idInput, idErr, "Please enter your registered mobile number or email.");
        valid = false;
      } else {
        setFieldError(idInput, idErr, "");
      }

      if (!password || password.length < 4) {
        setFieldError(passInput, passErr, "Please enter your password.");
        valid = false;
      } else {
        setFieldError(passInput, passErr, "");
      }

      if (!valid) {
        showBanner(banner, "error", "Please fix the highlighted fields before continuing.");
        return;
      }

      if (IS_HTTP) {
        try {
          await apiRequest("/api/auth/patient/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ identifier: identifier, password: password })
          });
          showBanner(banner, "success", "Authenticated with Aarogya database. Opening Patient Dashboard...");
          window.setTimeout(function () {
            window.location.href = "patient-dashboard.html";
          }, 450);
          return;
        } catch (err) {
          showBanner(banner, "error", err.message || "Invalid patient credentials.");
          return;
        }
      }

      showBanner(
        banner,
        "success",
        "Validation passed (Offline static preview). Opening Patient Dashboard..."
      );
      window.setTimeout(function () {
        window.location.href = "patient-dashboard.html";
      }, 650);
    });
  }

  /* ------------------------------------------------------------------------
     Page 2: Patient Registration
     ------------------------------------------------------------------------ */
  function initRegisterPage(state) {
    const form = document.getElementById("patient-register-form");
    if (!form) return;

    const nameIn = document.getElementById("reg-name");
    const ageIn = document.getElementById("reg-age");
    const phoneIn = document.getElementById("reg-phone");
    const langIn = document.getElementById("reg-language");
    const modeIn = document.getElementById("reg-mode");
    const passIn = document.getElementById("reg-password");
    const confirmIn = document.getElementById("reg-confirm");
    const consentIn = document.getElementById("reg-consent");
    const banner = document.getElementById("register-feedback");

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      clearBanner(banner);
      let valid = true;

      if (!nameIn.value.trim()) {
        setFieldError(nameIn, document.getElementById("reg-name-error"), "Please enter your full name.");
        valid = false;
      } else {
        setFieldError(nameIn, document.getElementById("reg-name-error"), "");
      }

      if (!ageIn.value.trim()) {
        setFieldError(ageIn, document.getElementById("reg-age-error"), "Please enter your age or year of birth.");
        valid = false;
      } else {
        setFieldError(ageIn, document.getElementById("reg-age-error"), "");
      }

      if (!phoneIn.value.trim() || phoneIn.value.trim().length < 6) {
        setFieldError(phoneIn, document.getElementById("reg-phone-error"), "Please enter a valid mobile number or email.");
        valid = false;
      } else {
        setFieldError(phoneIn, document.getElementById("reg-phone-error"), "");
      }

      if (!passIn.value || passIn.value.length < 6) {
        setFieldError(passIn, document.getElementById("reg-password-error"), "Password must be at least 6 characters.");
        valid = false;
      } else {
        setFieldError(passIn, document.getElementById("reg-password-error"), "");
      }

      if (confirmIn.value !== passIn.value) {
        setFieldError(confirmIn, document.getElementById("reg-confirm-error"), "Passwords do not match.");
        valid = false;
      } else {
        setFieldError(confirmIn, document.getElementById("reg-confirm-error"), "");
      }

      if (!consentIn.checked) {
        document.getElementById("reg-consent-error").textContent = "Please acknowledge the emergency and prototype notice.";
        valid = false;
      } else {
        document.getElementById("reg-consent-error").textContent = "";
      }

      if (!valid) {
        showBanner(banner, "error", "Please correct the highlighted fields to continue.");
        return;
      }

      if (IS_HTTP) {
        try {
          await apiRequest("/api/auth/patient/register", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              full_name: nameIn.value.trim(),
              age_dob: ageIn.value.trim(),
              contact: phoneIn.value.trim(),
              language: langIn.value,
              setup_mode: modeIn.value,
              password: passIn.value
            })
          });
          showBanner(banner, "success", "Patient account created in Aarogya database. Opening Patient Dashboard...");
          window.setTimeout(function () {
            window.location.href = "patient-dashboard.html";
          }, 550);
          return;
        } catch (err) {
          showBanner(banner, "error", err.message || "Could not create patient account.");
          return;
        }
      }

      state.profile.name = nameIn.value.trim();
      state.profile.ageDob = ageIn.value.trim();
      state.profile.phone = phoneIn.value.trim();
      state.profile.language = langIn.value;
      state.profile.setupMode = modeIn.value;
      state.profile.assistedMode = modeIn.value !== "Self-managed by patient";
      saveState(state);

      showBanner(
        banner,
        "success",
        "Demo profile saved locally in your browser. Redirecting to Patient Dashboard..."
      );
      window.setTimeout(function () {
        window.location.href = "patient-dashboard.html";
      }, 750);
    });
  }

  /* ------------------------------------------------------------------------
     Page 3: Forgot Password
     ------------------------------------------------------------------------ */
  function initForgotPage() {
    const form = document.getElementById("forgot-form");
    if (!form) return;

    const contactIn = document.getElementById("fp-contact");
    const otpIn = document.getElementById("fp-otp");
    const newPassIn = document.getElementById("fp-new-pass");
    const confirmIn = document.getElementById("fp-confirm-pass");
    const sendCodeBtn = document.getElementById("fp-send-code-btn");
    const banner = document.getElementById("forgot-feedback");

    if (sendCodeBtn) {
      sendCodeBtn.addEventListener("click", function () {
        if (!contactIn.value.trim()) {
          setFieldError(contactIn, document.getElementById("fp-contact-error"), "Enter your registered mobile number or email first.");
          return;
        }
        setFieldError(contactIn, document.getElementById("fp-contact-error"), "");
        showBanner(
          banner,
          "warning",
          "Frontend Preview Only: No real SMS or email was sent. Use sample code 482910 to test validation."
        );
      });
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      let valid = true;

      if (!contactIn.value.trim()) {
        setFieldError(contactIn, document.getElementById("fp-contact-error"), "Please enter your mobile number or email.");
        valid = false;
      } else {
        setFieldError(contactIn, document.getElementById("fp-contact-error"), "");
      }

      if (!/^\d{6}$/.test(otpIn.value.trim())) {
        setFieldError(otpIn, document.getElementById("fp-otp-error"), "Enter a 6-digit code (e.g. 482910).");
        valid = false;
      } else {
        setFieldError(otpIn, document.getElementById("fp-otp-error"), "");
      }

      if (!newPassIn.value || newPassIn.value.length < 6) {
        setFieldError(newPassIn, document.getElementById("fp-new-error"), "New password must be at least 6 characters.");
        valid = false;
      } else {
        setFieldError(newPassIn, document.getElementById("fp-new-error"), "");
      }

      if (confirmIn.value !== newPassIn.value) {
        setFieldError(confirmIn, document.getElementById("fp-confirm-error"), "Passwords do not match.");
        valid = false;
      } else {
        setFieldError(confirmIn, document.getElementById("fp-confirm-error"), "");
      }

      if (!valid) {
        showBanner(banner, "error", "Please fix the errors above.");
        return;
      }

      showBanner(
        banner,
        "success",
        "Validation succeeded (Demo only — no real password updated). You may return to Patient Login."
      );
    });
  }

  /* ------------------------------------------------------------------------
     Page 4: Patient Dashboard
     ------------------------------------------------------------------------ */
  function initDashboardPage(state) {
    const greetingEl = document.getElementById("dash-greeting");
    const summaryTextEl = document.getElementById("dash-summary-line");
    const historyKpiEl = document.getElementById("kpi-history-progress");
    const historyNoteEl = document.getElementById("kpi-history-note");
    const docsKpiEl = document.getElementById("kpi-docs-count");
    const docsNoteEl = document.getElementById("kpi-docs-note");
    const diagKpiEl = document.getElementById("kpi-diag-count");
    const shareKpiEl = document.getElementById("kpi-share-count");
    const activityBody = document.getElementById("dash-activity-body");

    if (greetingEl) greetingEl.textContent = "Namaste, " + state.profile.name;

    const savedCount = HISTORY_SECTIONS.filter(function (s) {
      return state.history[s.key] && state.history[s.key].saved;
    }).length;
    const remaining = HISTORY_SECTIONS.length - savedCount;

    if (summaryTextEl) {
      summaryTextEl.textContent =
        "Your medical history is " + savedCount + " of 9 sections saved. " +
        (remaining > 0
          ? "Complete the remaining " + remaining + " section(s) at your own pace before your consultation."
          : "All 9 sections are saved and ready for your summary review.");
    }

    if (historyKpiEl) historyKpiEl.textContent = savedCount + " / 9";
    if (historyNoteEl) historyNoteEl.textContent = remaining === 0 ? "All sections saved" : remaining + " section(s) remaining";

    const pendingOcr = state.documents.filter(function (d) { return d.ocrStatus !== "Patient Verified"; }).length;
    if (docsKpiEl) docsKpiEl.textContent = state.documents.length + " Files";
    if (docsNoteEl) docsNoteEl.textContent = pendingOcr > 0 ? pendingOcr + " OCR text needs review" : "All OCR texts verified";

    if (diagKpiEl) diagKpiEl.textContent = state.diagnostics.length + " Records";

    const activeShares = state.shares.filter(function (s) { return s.status.indexOf("Active") !== -1; }).length;
    if (shareKpiEl) shareKpiEl.textContent = activeShares + (activeShares === 1 ? " Link" : " Links");

    if (activityBody) {
      activityBody.textContent = "";
      state.documents.slice(0, 2).forEach(function (doc) {
        const tr = document.createElement("tr");
        tr.innerHTML =
          "<td><strong></strong></td>" +
          "<td><span class=\"badge\"></span></td>" +
          "<td></td>";
        tr.querySelector("strong").textContent = doc.fileName;
        const badge = tr.querySelector(".badge");
        badge.textContent = doc.ocrStatus;
        badge.className = "badge " + (doc.ocrStatus === "Patient Verified" ? "badge-teal" : "badge-gold");
        tr.children[2].textContent = formatDateDisplay(doc.date);
        activityBody.appendChild(tr);
      });

      state.diagnostics.slice(0, 2).forEach(function (diag) {
        const tr = document.createElement("tr");
        tr.innerHTML =
          "<td><strong></strong></td>" +
          "<td><span class=\"badge badge-navy\">Original Listed</span></td>" +
          "<td></td>";
        tr.querySelector("strong").textContent = diag.modality + " — " + diag.bodyPart;
        tr.children[2].textContent = formatDateDisplay(diag.scanDate);
        activityBody.appendChild(tr);
      });
    }

    // Latest X-Ray, CT & MRI investigations panel on Dashboard
    const latestImagingEl = document.getElementById("dash-latest-imaging");
    if (latestImagingEl) {
      latestImagingEl.textContent = "";
      const imagingItems = state.diagnostics
        .filter(function (d) {
          return ["X-Ray", "CT Scan", "MRI", "Ultrasound", "PET Scan", "Mammogram"].indexOf(d.modality) !== -1;
        })
        .sort(function (a, b) {
          return String(b.scanDate).localeCompare(String(a.scanDate));
        })
        .slice(0, 3);

      if (imagingItems.length === 0) {
        latestImagingEl.innerHTML = '<p class="form-hint">No imaging records added yet.</p>';
      } else {
        imagingItems.forEach(function (item) {
          const row = document.createElement("div");
          row.className = "card";
          row.style.backgroundColor = "var(--bg)";
          row.style.boxShadow = "none";
          row.style.padding = "0.85rem 1rem";
          row.innerHTML =
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;">' +
            '  <div><strong class="img-title"></strong><div class="form-hint img-meta"></div></div>' +
            '  <a class="btn btn-sm btn-primary" href="">Open Viewer</a>' +
            "</div>";
          row.querySelector(".img-title").textContent = item.modality + " — " + item.bodyPart;
          row.querySelector(".img-meta").textContent =
            formatDateDisplay(item.scanDate) + " • " + (item.hospital || "Diagnostic Centre");
          row.querySelector("a").href = "patient-imaging-viewer.html?id=" + encodeURIComponent(item.id);
          latestImagingEl.appendChild(row);
        });
      }
    }

    // Latest laboratory & clinical reports panel on Dashboard
    const latestReportsEl = document.getElementById("dash-latest-reports");
    if (latestReportsEl) {
      latestReportsEl.textContent = "";
      const labDiagnostics = state.diagnostics
        .filter(function (d) {
          return ["Blood Test Report", "Pathology Report", "ECG", "Echocardiogram"].indexOf(d.modality) !== -1;
        })
        .map(function (d) {
          return {
            title: d.modality + " — " + d.bodyPart,
            date: d.reportDate || d.scanDate,
            status: d.hospital || "Lab Report",
            link: "patient-diagnostics.html"
          };
        });
      const labDocs = state.documents.map(function (doc) {
        return {
          title: doc.fileName + " (" + doc.category + ")",
          date: doc.date,
          status: doc.ocrStatus,
          link: "patient-documents.html"
        };
      });
      const combined = labDiagnostics.concat(labDocs)
        .sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); })
        .slice(0, 3);

      combined.forEach(function (rep) {
        const row = document.createElement("div");
        row.className = "card";
        row.style.backgroundColor = "var(--bg)";
        row.style.boxShadow = "none";
        row.style.padding = "0.85rem 1rem";
        row.innerHTML =
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;">' +
          '  <div><strong class="rep-title"></strong><div class="form-hint rep-meta"></div></div>' +
          '  <a class="btn btn-sm btn-outline" href="">View</a>' +
          "</div>";
        row.querySelector(".rep-title").textContent = rep.title;
        row.querySelector(".rep-meta").textContent = formatDateDisplay(rep.date) + " • " + rep.status;
        row.querySelector("a").href = rep.link;
        latestReportsEl.appendChild(row);
      });
    }
  }

  /* ------------------------------------------------------------------------
     Page 5: My Profile
     ------------------------------------------------------------------------ */
  function initProfilePage(state) {
    const form = document.getElementById("profile-form");
    if (!form) return;

    const nameIn = document.getElementById("prof-name");
    const ageIn = document.getElementById("prof-age");
    const genderIn = document.getElementById("prof-gender");
    const bloodIn = document.getElementById("prof-blood");
    const emergencyIn = document.getElementById("prof-emergency");
    const langIn = document.getElementById("prof-lang");
    const assistedToggle = document.getElementById("toggle-assisted");
    const draftToggle = document.getElementById("toggle-offline-drafts");
    const banner = document.getElementById("profile-feedback");

    nameIn.value = state.profile.name;
    ageIn.value = state.profile.ageDob;
    genderIn.value = state.profile.gender;
    bloodIn.value = state.profile.bloodGroup;
    emergencyIn.value = state.profile.emergencyContact;
    langIn.value = state.profile.language;
    assistedToggle.setAttribute("aria-checked", String(Boolean(state.profile.assistedMode)));
    draftToggle.setAttribute("aria-checked", String(Boolean(state.profile.offlineDrafts)));

    [assistedToggle, draftToggle].forEach(function (btn) {
      btn.addEventListener("click", function () {
        const next = btn.getAttribute("aria-checked") !== "true";
        btn.setAttribute("aria-checked", String(next));
        state.profile.assistedMode = assistedToggle.getAttribute("aria-checked") === "true";
        state.profile.offlineDrafts = draftToggle.getAttribute("aria-checked") === "true";
        saveState(state);
      });
    });

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (!nameIn.value.trim()) {
        setFieldError(nameIn, document.getElementById("prof-name-error"), "Full name cannot be empty.");
        showBanner(banner, "error", "Please enter your full name.");
        return;
      }
      setFieldError(nameIn, document.getElementById("prof-name-error"), "");

      state.profile.name = nameIn.value.trim();
      state.profile.ageDob = ageIn.value.trim();
      state.profile.gender = genderIn.value;
      state.profile.bloodGroup = bloodIn.value;
      state.profile.emergencyContact = emergencyIn.value.trim();
      state.profile.language = langIn.value;
      saveState(state);

      if (BACKEND_ACTIVE) {
        try {
          await apiRequest("/api/patient/profile", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              full_name: state.profile.name,
              age_dob: state.profile.ageDob,
              gender: state.profile.gender,
              blood_group: state.profile.bloodGroup,
              emergency_contact: state.profile.emergencyContact,
              language: state.profile.language,
              assisted_mode: state.profile.assistedMode,
              offline_drafts: state.profile.offlineDrafts
            })
          });
        } catch (err) {
          showBanner(banner, "error", err.message || "Could not save profile.");
          return;
        }
      }

      initSharedChrome(state, "profile");
      showBanner(banner, "success", BACKEND_ACTIVE ? "Profile saved to Aarogya database." : "Profile saved in browser preview state.");
    });
  }

  /* ------------------------------------------------------------------------
     Page 6: My Medical History (All 9 Clinical Sections + Progress Saving)
     ------------------------------------------------------------------------ */
  function initHistoryPage(state) {
    const stepperTabsEl = document.getElementById("history-stepper-tabs");
    if (!stepperTabsEl) return;

    const progressBadge = document.getElementById("history-progress-badge");
    const progressFill = document.getElementById("history-progress-fill");
    const stepNumEl = document.getElementById("history-step-heading");
    const stepPromptEl = document.getElementById("history-step-prompt");
    const metaBadge = document.getElementById("history-meta-badge");
    const textArea = document.getElementById("history-section-textarea");
    const textError = document.getElementById("history-textarea-error");
    const sourceSelect = document.getElementById("history-source-select");
    const quickButtons = document.querySelectorAll("[data-quick-answer]");
    const prevBtn = document.getElementById("history-prev-btn");
    const saveBtn = document.getElementById("history-save-btn");
    const nextBtn = document.getElementById("history-next-btn");
    const banner = document.getElementById("history-feedback");

    let currentStep = 1;

    function updateProgressUI() {
      const savedCount = HISTORY_SECTIONS.filter(function (s) {
        return state.history[s.key] && state.history[s.key].saved;
      }).length;
      progressBadge.textContent = savedCount + " of 9 Sections Saved • Viewing Section " + currentStep;
      progressFill.style.width = ((savedCount / 9) * 100).toFixed(1) + "%";
    }

    function renderTabs() {
      stepperTabsEl.textContent = "";
      HISTORY_SECTIONS.forEach(function (sec) {
        const entry = state.history[sec.key];
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "step-tab" + (sec.id === currentStep ? " is-active" : "");

        const labelSpan = document.createElement("span");
        labelSpan.textContent = sec.id + ". " + sec.title;

        const badge = document.createElement("span");
        if (entry && entry.specialAnswer) {
          badge.className = "badge badge-gold";
          badge.textContent = entry.specialAnswer;
        } else if (entry && entry.saved) {
          badge.className = "badge badge-teal";
          badge.textContent = "Saved";
        } else {
          badge.className = "badge badge-navy";
          badge.textContent = "Pending";
        }

        btn.appendChild(labelSpan);
        btn.appendChild(badge);
        btn.addEventListener("click", function () {
          loadStep(sec.id);
        });
        stepperTabsEl.appendChild(btn);
      });
    }

    function loadStep(stepId) {
      currentStep = stepId;
      const sec = HISTORY_SECTIONS[stepId - 1];
      const entry = state.history[sec.key] || { text: "", specialAnswer: "", source: "Patient Entry", updatedAt: "Not saved yet", saved: false };

      stepNumEl.textContent = sec.id + ". " + sec.title;
      stepPromptEl.textContent = sec.prompt;
      textArea.placeholder = sec.placeholder;
      textArea.value = entry.text || "";
      sourceSelect.value = entry.source || "Patient Entry";
      metaBadge.textContent = "Source: " + (entry.source || "Patient Entry") + " • " + (entry.updatedAt || "Draft");
      setFieldError(textArea, textError, "");
      clearBanner(banner);

      quickButtons.forEach(function (btn) {
        btn.classList.toggle("is-selected", btn.getAttribute("data-quick-answer") === entry.specialAnswer);
      });

      prevBtn.disabled = currentStep === 1;
      nextBtn.textContent = currentStep === 9 ? "Save & Review Summary →" : "Save & Next Section →";

      renderTabs();
      updateProgressUI();
    }

    async function saveCurrentStep() {
      const sec = HISTORY_SECTIONS[currentStep - 1];
      const enteredText = textArea.value.trim();
      const selectedBtn = document.querySelector("[data-quick-answer].is-selected");
      const specialAnswer = selectedBtn ? selectedBtn.getAttribute("data-quick-answer") : "";

      if (!enteredText && !specialAnswer) {
        setFieldError(
          textArea,
          textError,
          "Please enter your details OR select one of the options below (\"I don't know\", \"Not applicable\", or \"Prefer not to answer\")."
        );
        showBanner(banner, "error", "Section not saved yet — please enter information or choose an option.");
        return false;
      }

      setFieldError(textArea, textError, "");
      const today = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
      state.history[sec.key] = {
        text: enteredText || specialAnswer,
        specialAnswer: specialAnswer,
        source: sourceSelect.value,
        updatedAt: today,
        saved: true
      };
      saveState(state);

      if (BACKEND_ACTIVE) {
        try {
          await apiRequest("/api/patient/history/" + encodeURIComponent(sec.key), {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              content: enteredText || specialAnswer,
              special_answer: specialAnswer,
              source: sourceSelect.value
            })
          });
        } catch (err) {
          showBanner(banner, "error", err.message || "Failed to save section.");
          return false;
        }
      }

      renderTabs();
      updateProgressUI();
      metaBadge.textContent = "Source: " + sourceSelect.value + " • " + today;
      showBanner(banner, "success", "Section " + currentStep + " (" + sec.title + ") saved" + (BACKEND_ACTIVE ? " to Aarogya database." : " locally in browser preview."));
      return true;
    }

    quickButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        const already = btn.classList.contains("is-selected");
        quickButtons.forEach(function (b) { b.classList.remove("is-selected"); });
        if (!already) {
          btn.classList.add("is-selected");
          if (!textArea.value.trim()) {
            textArea.value = btn.getAttribute("data-quick-answer");
          }
          setFieldError(textArea, textError, "");
        }
      });
    });

    prevBtn.addEventListener("click", function () {
      if (currentStep > 1) loadStep(currentStep - 1);
    });

    saveBtn.addEventListener("click", function () {
      saveCurrentStep();
    });

    nextBtn.addEventListener("click", async function () {
      if (!(await saveCurrentStep())) return;
      if (currentStep < 9) {
        loadStep(currentStep + 1);
      } else {
        window.location.href = "patient-ai-summary.html";
      }
    });

    loadStep(1);
  }

  /* ------------------------------------------------------------------------
     Page 7: Voice-Assisted Case Taking
     ------------------------------------------------------------------------ */
  function initVoicePage(state) {
    const promptSelect = document.getElementById("voice-question-select");
    if (!promptSelect) return;

    const promptHeading = document.getElementById("voice-prompt-heading");
    const transcriptIn = document.getElementById("voice-transcript");
    const transcriptErr = document.getElementById("voice-transcript-error");
    const targetSelect = document.getElementById("voice-target-section");
    const simulateBtn = document.getElementById("voice-simulate-btn");
    const unknownBtn = document.getElementById("voice-unknown-btn");
    const saveBtn = document.getElementById("voice-save-btn");
    const banner = document.getElementById("voice-feedback");

    const PROMPTS = {
      hpi: "When did your symptoms start, and what makes them better or worse?",
      meds: "Please read out the names and doses of medicines you take daily.",
      allergies: "Have you ever had a rash, swelling, or reaction to any medicine?",
      family: "Do your parents or siblings have diabetes, heart disease, or blood pressure?"
    };

    promptSelect.addEventListener("change", function () {
      promptHeading.textContent = "\"" + (PROMPTS[promptSelect.value] || PROMPTS.hpi) + "\"";
    });

    if (simulateBtn) {
      simulateBtn.addEventListener("click", function () {
        showBanner(
          banner,
          "warning",
          "UI Preview Only: Live speech-to-text processing is not connected to a backend yet. You can type or edit the transcript box directly on the right."
        );
        transcriptIn.focus();
      });
    }

    if (unknownBtn) {
      unknownBtn.addEventListener("click", function () {
        transcriptIn.value = "I don't know";
        setFieldError(transcriptIn, transcriptErr, "");
      });
    }

    if (saveBtn) {
      saveBtn.addEventListener("click", async function () {
        const text = transcriptIn.value.trim();
        if (!text) {
          setFieldError(transcriptIn, transcriptErr, "Please enter or edit transcript text before saving.");
          showBanner(banner, "error", "Transcript cannot be empty.");
          return;
        }
        setFieldError(transcriptIn, transcriptErr, "");
        const targetKey = targetSelect.value;
        const today = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
        state.history[targetKey] = {
          text: text,
          specialAnswer: text === "I don't know" ? "I don't know" : "",
          source: "Voice Transcript (Patient Edited)",
          updatedAt: today,
          saved: true
        };
        saveState(state);
        if (BACKEND_ACTIVE) {
          try {
            await apiRequest("/api/patient/history/" + encodeURIComponent(targetKey), {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                content: text,
                special_answer: text === "I don't know" ? "I don't know" : "",
                source: "Voice Transcript (Patient Edited)"
              })
            });
          } catch (err) {
            showBanner(banner, "error", err.message || "Could not save transcript.");
            return;
          }
        }
        showBanner(
          banner,
          "success",
          "Edited transcript saved to your medical history (" + targetSelect.options[targetSelect.selectedIndex].text + ")."
        );
      });
    }
  }

  /* ------------------------------------------------------------------------
     Page 8: Medical Documents Upload
     ------------------------------------------------------------------------ */
  function initDocumentsPage(state) {
    const dropzone = document.getElementById("doc-dropzone");
    const fileInput = document.getElementById("doc-file-input");
    if (!fileInput) return;

    const selectedInfo = document.getElementById("doc-selected-files");
    const categoryIn = document.getElementById("doc-category");
    const dateIn = document.getElementById("doc-date");
    const dateErr = document.getElementById("doc-date-error");
    const addBtn = document.getElementById("doc-add-btn");
    const dupBanner = document.getElementById("doc-duplicate-warning");
    const listContainer = document.getElementById("doc-list-container");
    const banner = document.getElementById("doc-feedback");

    let pendingFiles = [];

    function renderSelectedFiles() {
      selectedInfo.textContent = "";
      dupBanner.style.display = "none";

      if (pendingFiles.length === 0) {
        selectedInfo.textContent = "No new file selected yet.";
        return;
      }

      const ul = document.createElement("ul");
      ul.style.margin = "0.4rem 0 0";
      ul.style.paddingLeft = "1.2rem";

      let duplicateDetected = false;
      pendingFiles.forEach(function (file) {
        const li = document.createElement("li");
        li.textContent = file.name + " (" + formatBytes(file.size) + ")";
        ul.appendChild(li);

        if (state.documents.some(function (d) { return d.fileName.toLowerCase() === file.name.toLowerCase(); })) {
          duplicateDetected = true;
        }
      });

      selectedInfo.appendChild(ul);
      if (duplicateDetected) {
        dupBanner.style.display = "block";
      }
    }

    function renderDocumentCards() {
      listContainer.textContent = "";
      state.documents.forEach(function (doc) {
        const card = document.createElement("div");
        card.className = "card";
        card.style.backgroundColor = "var(--bg)";
        card.style.boxShadow = "none";

        const badgeClass = doc.ocrStatus === "Patient Verified" ? "badge-teal" : "badge-gold";
        card.innerHTML =
          '<div class="card-header" style="margin-bottom:0.5rem;">' +
          '  <strong class="doc-name"></strong>' +
          '  <span class="badge ' + badgeClass + '"></span>' +
          "</div>" +
          '<p class="form-hint doc-meta" style="margin:0 0 0.65rem;"></p>' +
          '<label class="form-label" style="font-size:0.84rem;">OCR Text Review (Sample / Manual Edit Only — Backend OCR Not Connected):</label>' +
          '<textarea class="textarea doc-ocr-box" style="min-height:86px;margin-top:0.35rem;"></textarea>' +
          '<div style="margin-top:0.65rem;display:flex;flex-wrap:wrap;gap:0.5rem;justify-content:space-between;">' +
          '  <button type="button" class="btn btn-primary btn-sm doc-verify-btn">Save &amp; Verify Text</button>' +
          '  <button type="button" class="btn btn-danger-outline btn-sm doc-remove-btn">Remove Entry</button>' +
          "</div>";

        card.querySelector(".doc-name").textContent = doc.fileName;
        card.querySelector(".badge").textContent = doc.ocrStatus;
        card.querySelector(".doc-meta").textContent =
          "Category: " + doc.category + " • Size: " + doc.fileSize + " • Date: " + formatDateDisplay(doc.date);
        const box = card.querySelector(".doc-ocr-box");
        box.value = doc.ocrText;

        card.querySelector(".doc-verify-btn").addEventListener("click", async function () {
          doc.ocrText = box.value.trim();
          doc.ocrStatus = "Patient Verified";
          saveState(state);
          if (BACKEND_ACTIVE) {
            try {
              await apiRequest("/api/patient/documents/" + encodeURIComponent(doc.id) + "/ocr", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ocr_text: doc.ocrText, ocr_status: "Patient Verified" })
              });
            } catch (err) {
              showBanner(banner, "error", err.message || "Failed to update OCR text.");
              return;
            }
          }
          renderDocumentCards();
          initSharedChrome(state, "documents");
          showBanner(banner, "success", "OCR review text confirmed for " + doc.fileName + ".");
        });

        card.querySelector(".doc-remove-btn").addEventListener("click", async function () {
          if (BACKEND_ACTIVE) {
            try {
              await apiRequest("/api/patient/documents/" + encodeURIComponent(doc.id), { method: "DELETE" });
            } catch (_) {}
          }
          state.documents = state.documents.filter(function (d) { return d.id !== doc.id; });
          saveState(state);
          renderDocumentCards();
          initSharedChrome(state, "documents");
        });

        listContainer.appendChild(card);
      });
    }

    fileInput.addEventListener("change", function () {
      pendingFiles = Array.prototype.slice.call(fileInput.files || []);
      renderSelectedFiles();
    });

    if (dropzone) {
      dropzone.addEventListener("dragover", function (e) {
        e.preventDefault();
        dropzone.classList.add("is-dragover");
      });
      dropzone.addEventListener("dragleave", function () {
        dropzone.classList.remove("is-dragover");
      });
      dropzone.addEventListener("drop", function (e) {
        e.preventDefault();
        dropzone.classList.remove("is-dragover");
        if (e.dataTransfer && e.dataTransfer.files) {
          pendingFiles = Array.prototype.slice.call(e.dataTransfer.files);
          renderSelectedFiles();
        }
      });
    }

    addBtn.addEventListener("click", async function () {
      clearBanner(banner);
      if (pendingFiles.length === 0) {
        showBanner(banner, "error", "Please select at least one document file first.");
        return;
      }
      if (!dateIn.value) {
        setFieldError(dateIn, dateErr, "Please choose the document date.");
        return;
      }
      setFieldError(dateIn, dateErr, "");

      if (BACKEND_ACTIVE) {
        try {
          for (let i = 0; i < pendingFiles.length; i += 1) {
            const fd = new FormData();
            fd.append("category", categoryIn.value);
            fd.append("doc_date", dateIn.value);
            fd.append("file", pendingFiles[i]);
            await apiRequest("/api/patient/documents", { method: "POST", body: fd });
          }
          const refreshed = await apiRequest("/api/patient/state");
          state.documents = refreshed.documents;
        } catch (err) {
          showBanner(banner, "error", err.message || "Document upload validation failed.");
          return;
        }
      } else {
        pendingFiles.forEach(function (file, i) {
          state.documents.unshift({
            id: "doc-" + Date.now() + "-" + i,
            fileName: file.name,
            fileSize: formatBytes(file.size),
            category: categoryIn.value,
            date: dateIn.value,
            ocrStatus: "Needs Review",
            ocrText: "[Frontend Preview] Automated OCR backend is not connected yet. Type key values from " + file.name + " here for review.",
            source: "Patient Selected (Local Browser)"
          });
        });
      }

      saveState(state);
      pendingFiles = [];
      fileInput.value = "";
      renderSelectedFiles();
      renderDocumentCards();
      initSharedChrome(state, "documents");
      showBanner(banner, "success", BACKEND_ACTIVE ? "Validated document(s) uploaded to protected storage." : "Selected file(s) added to browser preview list.");
    });

    renderSelectedFiles();
    renderDocumentCards();
  }

  /* ------------------------------------------------------------------------
     Page 9: Diagnostic Records Centre
     ------------------------------------------------------------------------ */
  function initDiagnosticsPage(state) {
    const form = document.getElementById("diagnostic-form");
    const fileInput = document.getElementById("diag-file-input");
    if (!form || !fileInput) return;

    const modalityIn = document.getElementById("diag-type");
    const partIn = document.getElementById("diag-part");
    const scanDateIn = document.getElementById("diag-scan-date");
    const repDateIn = document.getElementById("diag-report-date");
    const hospitalIn = document.getElementById("diag-hospital");
    const doctorIn = document.getElementById("diag-referring-doctor");
    const findingsIn = document.getElementById("diag-findings");
    const assocReportInput = document.getElementById("diag-report-file-input");
    const assocSelectedLabel = document.getElementById("diag-report-selected-file");
    const selectedLabel = document.getElementById("diag-selected-file");
    const previewContainer = document.getElementById("diag-preview-visual");
    const previewMeta = document.getElementById("diag-preview-meta");
    const tableBody = document.getElementById("diag-records-body");
    const filterTypeIn = document.getElementById("diag-filter-type");
    const sortOrderIn = document.getElementById("diag-sort-order");
    const searchIn = document.getElementById("diag-search");
    const banner = document.getElementById("diag-feedback");

    // Edit metadata modal elements
    const editModal = document.getElementById("diag-edit-modal");
    const editForm = document.getElementById("diag-edit-form");
    const editCloseBtn = document.getElementById("diag-edit-close");
    const editCancelBtn = document.getElementById("diag-edit-cancel");

    let selectedFile = null;
    let selectedDataUrl = "";
    let selectedObjectUrl = "";
    let selectedAssocReport = null;
    let editingId = null;

    fileInput.addEventListener("change", function () {
      const files = fileInput.files;
      selectedDataUrl = "";
      if (!files || files.length === 0) {
        selectedFile = null;
        selectedLabel.textContent = "No scan or investigation file chosen yet.";
        return;
      }
      selectedFile = files[0];
      const largeNote = selectedFile.size > 5 * 1024 * 1024 ? " — Large imaging file handled separately from PDFs" : "";
      selectedLabel.textContent = "Selected: " + selectedFile.name + " (" + formatBytes(selectedFile.size) + ")" + largeNote;

      if (selectedObjectUrl) {
        URL.revokeObjectURL(selectedObjectUrl);
        selectedObjectUrl = "";
      }

      if (selectedFile.type && selectedFile.type.indexOf("image/") === 0) {
        selectedObjectUrl = URL.createObjectURL(selectedFile);
        previewContainer.innerHTML = "";
        const img = document.createElement("img");
        img.src = selectedObjectUrl;
        img.alt = "Selected diagnostic scan preview";
        previewContainer.appendChild(img);
        previewMeta.textContent = modalityIn.value.toUpperCase() + " — " + (partIn.value || "Selected Image");

        // Persist small images in localStorage so the dedicated Image Viewer can display them too
        if (selectedFile.size <= 700 * 1024) {
          const reader = new FileReader();
          reader.onload = function (ev) {
            selectedDataUrl = typeof ev.target.result === "string" ? ev.target.result : "";
          };
          reader.readAsDataURL(selectedFile);
        }
      } else {
        previewMeta.textContent = "Selected File: " + selectedFile.name + " (" + formatBytes(selectedFile.size) + ")";
      }
    });

    if (assocReportInput && assocSelectedLabel) {
      assocReportInput.addEventListener("change", function () {
        const files = assocReportInput.files;
        selectedAssocReport = files && files.length > 0 ? files[0] : null;
        assocSelectedLabel.textContent = selectedAssocReport
          ? "Associated Report: " + selectedAssocReport.name + " (" + formatBytes(selectedAssocReport.size) + ")"
          : "Optional: attach associated PDF radiologist/lab report.";
      });
    }

    function openEditModal(item) {
      if (!editModal || !editForm) return;
      editingId = item.id;
      document.getElementById("edit-diag-type").value = item.modality;
      document.getElementById("edit-diag-part").value = item.bodyPart;
      document.getElementById("edit-diag-scan-date").value = item.scanDate;
      document.getElementById("edit-diag-report-date").value = item.reportDate || "";
      document.getElementById("edit-diag-hospital").value = item.hospital || "";
      document.getElementById("edit-diag-doctor").value = item.referringDoctor || "";
      document.getElementById("edit-diag-findings").value = item.findings || "";
      document.getElementById("edit-diag-assoc-report").value = item.associatedReportName || "";
      editModal.hidden = false;
    }

    function closeEditModal() {
      if (editModal) editModal.hidden = true;
      editingId = null;
    }

    if (editCloseBtn) editCloseBtn.addEventListener("click", closeEditModal);
    if (editCancelBtn) editCancelBtn.addEventListener("click", closeEditModal);
    if (editModal) {
      editModal.addEventListener("click", function (e) {
        if (e.target === editModal) closeEditModal();
      });
    }

    if (editForm) {
      editForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        const target = state.diagnostics.find(function (d) { return d.id === editingId; });
        if (!target) return;
        target.modality = document.getElementById("edit-diag-type").value;
        target.bodyPart = document.getElementById("edit-diag-part").value.trim() || target.bodyPart;
        target.scanDate = document.getElementById("edit-diag-scan-date").value || target.scanDate;
        target.reportDate = document.getElementById("edit-diag-report-date").value || target.scanDate;
        target.hospital = document.getElementById("edit-diag-hospital").value.trim();
        target.referringDoctor = document.getElementById("edit-diag-doctor").value.trim();
        target.findings = document.getElementById("edit-diag-findings").value.trim();
        target.associatedReportName = document.getElementById("edit-diag-assoc-report").value.trim();
        saveState(state);

        if (BACKEND_ACTIVE) {
          try {
            await apiRequest("/api/patient/diagnostics/" + encodeURIComponent(target.id), {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                modality: target.modality,
                body_part: target.bodyPart,
                scan_date: target.scanDate,
                report_date: target.reportDate,
                hospital: target.hospital,
                referring_doctor: target.referringDoctor,
                findings: target.findings,
                associated_report_name: target.associatedReportName
              })
            });
          } catch (err) {
            showBanner(banner, "error", err.message || "Could not update diagnostic record.");
            return;
          }
        }

        closeEditModal();
        renderTable();
        showBanner(banner, "success", "Updated metadata for " + target.modality + " — " + target.bodyPart + ".");
      });
    }

    function renderTable() {
      tableBody.textContent = "";
      const filterType = filterTypeIn ? filterTypeIn.value : "All";
      const sortOrder = sortOrderIn ? sortOrderIn.value : "newest";
      const query = searchIn ? searchIn.value.trim().toLowerCase() : "";

      const list = state.diagnostics
        .filter(function (item) {
          if (filterType !== "All" && item.modality !== filterType) return false;
          if (!query) return true;
          const haystack = [item.modality, item.bodyPart, item.hospital, item.referringDoctor, item.fileName]
            .join(" ")
            .toLowerCase();
          return haystack.indexOf(query) !== -1;
        })
        .slice()
        .sort(function (a, b) {
          return sortOrder === "oldest"
            ? String(a.scanDate).localeCompare(String(b.scanDate))
            : String(b.scanDate).localeCompare(String(a.scanDate));
        });

      if (list.length === 0) {
        const emptyTr = document.createElement("tr");
        emptyTr.innerHTML = '<td colspan="5" class="form-hint">No diagnostic records match the current filter.</td>';
        tableBody.appendChild(emptyTr);
        return;
      }

      list.forEach(function (item) {
        const tr = document.createElement("tr");
        tr.innerHTML =
          '<td><strong class="d-title"></strong><br /><span class="form-hint d-file"></span><div class="form-hint d-findings" style="margin-top:0.2rem;"></div></td>' +
          '<td class="d-centre"></td>' +
          '<td class="d-dates"></td>' +
          '<td class="d-report"></td>' +
          '<td><div style="display:flex;flex-wrap:wrap;gap:0.4rem;">' +
          '  <a class="btn btn-primary btn-sm d-view-link" href="">Viewer</a>' +
          '  <button type="button" class="btn btn-outline btn-sm d-edit-btn">Edit</button>' +
          '  <button type="button" class="btn btn-danger-outline btn-sm d-del-btn">Remove</button>' +
          "</div></td>";

        tr.querySelector(".d-title").textContent = item.modality + " — " + item.bodyPart + (item.isDemo ? " (Demo)" : "");
        tr.querySelector(".d-file").textContent =
          "Original: " + item.fileName + " (" + item.fileSize + ")" + (item.isLargeArchive ? " • Stored separately" : "");
        tr.querySelector(".d-findings").textContent = item.findings ? "Findings: " + item.findings : "Findings: Not entered yet";

        tr.querySelector(".d-centre").innerHTML =
          '<span class="d-hosp"></span><br /><span class="form-hint d-doc"></span>';
        tr.querySelector(".d-hosp").textContent = item.hospital || "Centre not specified";
        tr.querySelector(".d-doc").textContent = item.referringDoctor ? "Ref: " + item.referringDoctor : "No referring doctor";

        tr.querySelector(".d-dates").innerHTML =
          "Scan: " + formatDateDisplay(item.scanDate) + "<br /><span class=\"form-hint\">Report: " + formatDateDisplay(item.reportDate) + "</span>";
        tr.querySelector(".d-report").textContent = item.associatedReportName || "None attached";

        tr.querySelector(".d-view-link").href = "patient-imaging-viewer.html?id=" + encodeURIComponent(item.id);
        tr.querySelector(".d-edit-btn").addEventListener("click", function () {
          openEditModal(item);
        });
        tr.querySelector(".d-del-btn").addEventListener("click", async function () {
          if (BACKEND_ACTIVE) {
            try {
              await apiRequest("/api/patient/diagnostics/" + encodeURIComponent(item.id), { method: "DELETE" });
            } catch (_) {}
          }
          state.diagnostics = state.diagnostics.filter(function (d) { return d.id !== item.id; });
          saveState(state);
          renderTable();
        });
        tableBody.appendChild(tr);
      });
    }

    [filterTypeIn, sortOrderIn].forEach(function (ctrl) {
      if (ctrl) ctrl.addEventListener("change", renderTable);
    });
    if (searchIn) searchIn.addEventListener("input", renderTable);

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      let valid = true;

      if (!partIn.value.trim()) {
        setFieldError(partIn, document.getElementById("diag-part-error"), "Please enter the body part or area examined.");
        valid = false;
      } else {
        setFieldError(partIn, document.getElementById("diag-part-error"), "");
      }

      if (!scanDateIn.value) {
        setFieldError(scanDateIn, document.getElementById("diag-scan-error"), "Please choose the scan or investigation date.");
        valid = false;
      } else {
        setFieldError(scanDateIn, document.getElementById("diag-scan-error"), "");
      }

      if (!hospitalIn.value.trim()) {
        setFieldError(hospitalIn, document.getElementById("diag-hospital-error"), "Please enter the hospital or diagnostic centre.");
        valid = false;
      } else {
        setFieldError(hospitalIn, document.getElementById("diag-hospital-error"), "");
      }

      if (!valid) {
        showBanner(banner, "error", "Please complete the highlighted diagnostic record fields.");
        return;
      }

      if (BACKEND_ACTIVE) {
        try {
          const fd = new FormData();
          fd.append("modality", modalityIn.value);
          fd.append("body_part", partIn.value.trim());
          fd.append("scan_date", scanDateIn.value);
          fd.append("report_date", repDateIn.value || scanDateIn.value);
          fd.append("hospital", hospitalIn.value.trim());
          fd.append("referring_doctor", doctorIn ? doctorIn.value.trim() : "");
          fd.append("findings", findingsIn ? findingsIn.value.trim() : "");
          if (selectedFile) fd.append("file", selectedFile);
          if (selectedAssocReport) fd.append("assoc_report", selectedAssocReport);
          await apiRequest("/api/patient/diagnostics", { method: "POST", body: fd });
          const refreshed = await apiRequest("/api/patient/state");
          state.diagnostics = refreshed.diagnostics;
        } catch (err) {
          showBanner(banner, "error", err.message || "Diagnostic upload validation failed.");
          return;
        }
      } else {
        const isLarge = Boolean(
          (selectedFile && selectedFile.size > 5 * 1024 * 1024) ||
          ["MRI", "CT Scan", "PET Scan"].indexOf(modalityIn.value) !== -1
        );

        state.diagnostics.unshift({
          id: "diag-" + Date.now(),
          modality: modalityIn.value,
          bodyPart: partIn.value.trim(),
          scanDate: scanDateIn.value,
          reportDate: repDateIn.value || scanDateIn.value,
          hospital: hospitalIn.value.trim(),
          referringDoctor: doctorIn ? doctorIn.value.trim() : "",
          findings: findingsIn ? findingsIn.value.trim() : "",
          fileName: selectedFile ? selectedFile.name : modalityIn.value.replace(/\s+/g, "_") + "_Metadata_Entry.pdf",
          fileSize: selectedFile ? formatBytes(selectedFile.size) : "Metadata only",
          associatedReportName: selectedAssocReport ? selectedAssocReport.name : "",
          isLargeArchive: isLarge,
          previewUrl: selectedDataUrl || "",
          isDemo: false
        });
      }

      saveState(state);
      renderTable();

      selectedFile = null;
      selectedDataUrl = "";
      selectedAssocReport = null;
      fileInput.value = "";
      if (assocReportInput) assocReportInput.value = "";
      selectedLabel.textContent = "No scan or investigation file chosen yet.";
      if (assocSelectedLabel) assocSelectedLabel.textContent = "Optional: attach associated PDF radiologist/lab report.";
      showBanner(
        banner,
        "success",
        BACKEND_ACTIVE
          ? "Validated diagnostic record saved to protected storage and shared with your Investigation Timeline."
          : "Diagnostic record added to browser preview list."
      );
    });

    renderTable();
  }

  /* ------------------------------------------------------------------------
     Page 9B: Dedicated Diagnostic Imaging Viewer
     ------------------------------------------------------------------------ */
  function initImagingViewerPage(state) {
    const canvasEl = document.getElementById("viewer-canvas");
    if (!canvasEl) return;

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
    const reportModal = document.getElementById("viewer-report-modal");
    const reportModalClose = document.getElementById("viewer-report-close");
    const reportModalBody = document.getElementById("viewer-report-body");

    const records = state.diagnostics.slice();
    const params = new URLSearchParams(window.location.search);
    const requestedId = params.get("id");
    let currentIndex = Math.max(0, records.findIndex(function (r) { return r.id === requestedId; }));
    let zoomLevel = 100;

    function applyZoom() {
      const img = canvasEl.querySelector("img");
      if (img) {
        img.style.transform = "scale(" + (zoomLevel / 100).toFixed(2) + ")";
      }
      if (zoomLabel) zoomLabel.textContent = zoomLevel + "%";
      if (zoomInBtn) zoomInBtn.disabled = zoomLevel >= 250;
      if (zoomOutBtn) zoomOutBtn.disabled = zoomLevel <= 50;
    }

    function renderThumbs() {
      thumbsEl.textContent = "";
      records.forEach(function (rec, idx) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "viewer-thumb-btn" + (idx === currentIndex ? " is-active" : "");
        btn.innerHTML = "<strong></strong><br /><span></span>";
        btn.querySelector("strong").textContent = rec.modality;
        btn.querySelector("span").textContent = rec.bodyPart + " • " + formatDateDisplay(rec.scanDate);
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
        canvasEl.innerHTML = "<p>No diagnostic records available. Add a scan in Diagnostic Records first.</p>";
        return;
      }

      const rec = records[currentIndex];
      titleEl.textContent = rec.modality + " — " + rec.bodyPart + (rec.isDemo ? " (Fictional Demo)" : "");

      canvasEl.textContent = "";
      if (rec.previewUrl) {
        const img = document.createElement("img");
        img.src = rec.previewUrl;
        img.alt = rec.modality + " of " + rec.bodyPart;
        canvasEl.appendChild(img);
      } else {
        const placeholder = document.createElement("div");
        placeholder.style.textAlign = "center";
        placeholder.style.maxWidth = "420px";
        placeholder.innerHTML =
          '<p style="font-weight:700;margin:0 0 0.4rem;">Preview Not Embedded in Browser Storage</p>' +
          '<p style="margin:0;font-size:0.9rem;color:#B8CEE0;">' +
          'This record (' + rec.fileName + ', ' + rec.fileSize + ') is preserved as an external/PDF reference. ' +
          'Use "Open Associated Report" to view findings or upload an image file (&le; 700 KB) for interactive browser zoom preview.' +
          "</p>";
        canvasEl.appendChild(placeholder);
      }

      detailsEl.innerHTML =
        "<dt>Investigation Type</dt><dd></dd>" +
        "<dt>Body Part / Area</dt><dd></dd>" +
        "<dt>Scan Date</dt><dd></dd>" +
        "<dt>Report Date</dt><dd></dd>" +
        "<dt>Hospital / Centre</dt><dd></dd>" +
        "<dt>Referring Doctor</dt><dd></dd>" +
        "<dt>Original Uploaded File</dt><dd></dd>" +
        "<dt>Associated Report</dt><dd></dd>" +
        "<dt>Radiologist / Lab Findings</dt><dd></dd>";
      const dds = detailsEl.querySelectorAll("dd");
      dds[0].textContent = rec.modality;
      dds[1].textContent = rec.bodyPart;
      dds[2].textContent = formatDateDisplay(rec.scanDate);
      dds[3].textContent = formatDateDisplay(rec.reportDate);
      dds[4].textContent = rec.hospital || "Not specified";
      dds[5].textContent = rec.referringDoctor || "Not specified";
      dds[6].textContent = rec.fileName + " (" + rec.fileSize + ")" + (rec.isLargeArchive ? " — Stored separately" : "");
      dds[7].textContent = rec.associatedReportName || "No separate report PDF attached";
      dds[8].textContent = rec.findings || "No findings text recorded";

      prevBtn.disabled = currentIndex === 0;
      nextBtn.disabled = currentIndex === records.length - 1;
      applyZoom();
      renderThumbs();
    }

    zoomInBtn.addEventListener("click", function () {
      if (zoomLevel < 250) { zoomLevel += 25; applyZoom(); }
    });
    zoomOutBtn.addEventListener("click", function () {
      if (zoomLevel > 50) { zoomLevel -= 25; applyZoom(); }
    });
    zoomResetBtn.addEventListener("click", function () {
      zoomLevel = 100;
      applyZoom();
    });

    prevBtn.addEventListener("click", function () {
      if (currentIndex > 0) { currentIndex -= 1; zoomLevel = 100; renderCurrent(); }
    });
    nextBtn.addEventListener("click", function () {
      if (currentIndex < records.length - 1) { currentIndex += 1; zoomLevel = 100; renderCurrent(); }
    });

    if (openReportBtn && reportModal && reportModalBody) {
      openReportBtn.addEventListener("click", function () {
        const rec = records[currentIndex];
        if (!rec) return;
        reportModalBody.innerHTML =
          '<p style="margin:0 0 0.5rem;"><strong>Investigation:</strong> <span id="v-rep-inv"></span></p>' +
          '<p style="margin:0 0 0.5rem;"><strong>Associated Report File:</strong> <span id="v-rep-file"></span></p>' +
          '<p style="margin:0 0 0.5rem;"><strong>Hospital / Centre:</strong> <span id="v-rep-hosp"></span></p>' +
          '<p style="margin:0 0 0.75rem;"><strong>Report Date:</strong> <span id="v-rep-date"></span></p>' +
          '<div class="card" style="background:var(--bg);box-shadow:none;"><strong style="display:block;margin-bottom:0.35rem;">Recorded Radiologist / Lab Findings:</strong><p id="v-rep-find" style="margin:0;"></p></div>' +
          '<p class="form-hint" style="margin:0.75rem 0 0;">Frontend Prototype Notice: Server-side PDF rendering for attached files will be connected in the backend phase.</p>';
        document.getElementById("v-rep-inv").textContent = rec.modality + " — " + rec.bodyPart;
        document.getElementById("v-rep-file").textContent = rec.associatedReportName || rec.fileName;
        document.getElementById("v-rep-hosp").textContent = rec.hospital || "Not specified";
        document.getElementById("v-rep-date").textContent = formatDateDisplay(rec.reportDate);
        document.getElementById("v-rep-find").textContent = rec.findings || "No findings text recorded.";
        reportModal.hidden = false;
      });
    }

    if (reportModalClose && reportModal) {
      reportModalClose.addEventListener("click", function () { reportModal.hidden = true; });
      reportModal.addEventListener("click", function (e) { if (e.target === reportModal) reportModal.hidden = true; });
    }

    renderCurrent();
  }

  /* ------------------------------------------------------------------------
     Page 10: Diagnostic Investigation Timeline
     ------------------------------------------------------------------------ */
  function initTimelinePage(state) {
    const timelineEl = document.getElementById("timeline-list");
    if (!timelineEl) return;

    const filterBtns = document.querySelectorAll("[data-timeline-filter]");
    let currentFilter = "All";

    function buildCombinedItems() {
      const items = [];
      state.diagnostics.forEach(function (d) {
        items.push({
          title: d.modality + " — " + d.bodyPart,
          category: d.modality,
          date: d.scanDate,
          meta:
            "Scan: " + formatDateDisplay(d.scanDate) +
            " • Report: " + formatDateDisplay(d.reportDate) +
            " • Centre: " + (d.hospital || "Not specified") +
            " • File: " + d.fileName,
          link: "patient-imaging-viewer.html?id=" + encodeURIComponent(d.id),
          linkLabel: "Open in Imaging Viewer"
        });
      });
      state.documents.forEach(function (doc) {
        items.push({
          title: doc.fileName + " (" + doc.category + ")",
          category: doc.category === "Laboratory Report" ? "Lab" : doc.category,
          date: doc.date,
          meta: "Source: " + doc.source + " • OCR Status: " + doc.ocrStatus,
          link: "patient-documents.html",
          linkLabel: "Inspect Document"
        });
      });
      items.sort(function (a, b) {
        return String(b.date).localeCompare(String(a.date));
      });
      return items;
    }

    function render() {
      const items = buildCombinedItems().filter(function (item) {
        if (currentFilter === "All") return true;
        if (currentFilter === "MRI / CT") return item.category === "MRI" || item.category === "CT Scan";
        if (currentFilter === "Lab") return item.category === "Lab" || item.category === "Blood Test Report" || item.category === "Pathology Report";
        return item.category === currentFilter;
      });

      timelineEl.textContent = "";
      if (items.length === 0) {
        const empty = document.createElement("div");
        empty.className = "card";
        empty.textContent = "No investigations match this filter yet.";
        timelineEl.appendChild(empty);
        return;
      }

      items.forEach(function (item) {
        const article = document.createElement("article");
        article.className = "timeline-item";
        article.innerHTML =
          '<div class="card-header" style="margin-bottom:0.4rem;">' +
          '  <strong></strong>' +
          '  <span class="badge badge-navy"></span>' +
          "</div>" +
          '<p class="card-subtitle" style="margin:0 0 0.65rem;"></p>' +
          '<a class="btn btn-sm btn-outline"></a>';
        article.querySelector("strong").textContent = item.title;
        article.querySelector(".badge").textContent = formatDateDisplay(item.date);
        article.querySelector(".card-subtitle").textContent = item.meta;
        const link = article.querySelector("a");
        link.href = item.link;
        link.textContent = item.linkLabel;
        timelineEl.appendChild(article);
      });
    }

    filterBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        currentFilter = btn.getAttribute("data-timeline-filter");
        filterBtns.forEach(function (b) {
          const active = b === btn;
          b.className = "btn btn-sm " + (active ? "btn-primary" : "btn-outline");
        });
        render();
      });
    });

    render();
  }

  /* ------------------------------------------------------------------------
     Page 11: AI-Assisted Medical Summary Review
     ------------------------------------------------------------------------ */
  function initSummaryPage(state) {
    const overviewBox = document.getElementById("summary-overview-text");
    if (!overviewBox) return;

    const medsBox = document.getElementById("summary-meds-text");
    const invBox = document.getElementById("summary-inv-text");
    const overviewBadge = document.getElementById("summary-overview-badge");
    const medsBadge = document.getElementById("summary-meds-badge");
    const invBadge = document.getElementById("summary-inv-badge");
    const banner = document.getElementById("summary-feedback");

    function defaultOverview() {
      return (
        state.profile.name + " (" + state.profile.ageDob + ", " + state.profile.gender + ").\n" +
        "Presenting Complaints: " + (state.history.presentingComplaints.text || "Not entered") + "\n" +
        "History of Present Illness: " + (state.history.presentIllness.text || "Not entered") + "\n" +
        "Past Medical / Surgical: " + (state.history.pastMedical.text || "Not entered") + " | " + (state.history.pastSurgical.text || "Not entered")
      );
    }

    function defaultMeds() {
      return (
        "Current Medications: " + (state.history.drugHistory.text || "Not entered") + "\n" +
        "Allergies: " + (state.history.allergyHistory.text || "Not entered") + "\n" +
        "Family History: " + (state.history.familyHistory.text || "Not entered")
      );
    }

    function defaultInv() {
      const diagLines = state.diagnostics.map(function (d) {
        return "• " + d.modality + " (" + d.bodyPart + ") — Scan " + formatDateDisplay(d.scanDate) + ", Report " + formatDateDisplay(d.reportDate);
      });
      const docLines = state.documents.map(function (doc) {
        return "• " + doc.category + ": " + doc.fileName + " (" + doc.ocrStatus + ")";
      });
      return diagLines.concat(docLines).join("\n") || "No diagnostic or document records added yet.";
    }

    overviewBox.value = state.summaryVerification.clinicalOverview.customText || defaultOverview();
    medsBox.value = state.summaryVerification.medicationsAllergies.customText || defaultMeds();
    invBox.value = state.summaryVerification.investigations.customText || defaultInv();

    function syncBadges() {
      const map = [
        [state.summaryVerification.clinicalOverview.verified, overviewBadge],
        [state.summaryVerification.medicationsAllergies.verified, medsBadge],
        [state.summaryVerification.investigations.verified, invBadge]
      ];
      map.forEach(function (pair) {
        pair[1].className = "badge " + (pair[0] ? "badge-teal" : "badge-gold");
        pair[1].textContent = pair[0] ? "Patient Verified" : "Pending Patient Review";
      });
    }

    document.getElementById("verify-overview-btn").addEventListener("click", function () {
      state.summaryVerification.clinicalOverview = { verified: true, customText: overviewBox.value.trim() };
      saveState(state);
      syncBadges();
      showBanner(banner, "success", "Clinical Overview verified and saved in browser preview.");
    });

    document.getElementById("verify-meds-btn").addEventListener("click", function () {
      state.summaryVerification.medicationsAllergies = { verified: true, customText: medsBox.value.trim() };
      saveState(state);
      syncBadges();
      showBanner(banner, "success", "Medications & Allergies section verified and saved.");
    });

    document.getElementById("verify-inv-btn").addEventListener("click", function () {
      state.summaryVerification.investigations = { verified: true, customText: invBox.value.trim() };
      saveState(state);
      syncBadges();
      showBanner(banner, "success", "Investigations summary verified and saved.");
    });

    syncBadges();
  }

  /* ------------------------------------------------------------------------
     Page 12: My Medical Reports
     ------------------------------------------------------------------------ */
  function initReportsPage(state) {
    const reportBody = document.getElementById("printable-report-content");
    if (!reportBody) return;

    const printBtn = document.getElementById("print-report-btn");
    if (printBtn) {
      printBtn.addEventListener("click", function () {
        window.print();
      });
    }

    reportBody.innerHTML =
      '<p style="margin:0 0 0.5rem;"><strong>Patient:</strong> <span id="rep-name"></span> &bull; <strong>ID:</strong> <span id="rep-id"></span></p>' +
      '<p style="margin:0 0 0.5rem;"><strong>Chief Complaint:</strong> <span id="rep-cc"></span></p>' +
      '<p style="margin:0 0 0.5rem;"><strong>Medications:</strong> <span id="rep-meds"></span></p>' +
      '<p style="margin:0 0 0.5rem;"><strong>Allergies:</strong> <span id="rep-allergy" style="color:var(--danger-text);font-weight:700;"></span></p>' +
      '<p style="margin:0;"><strong>Records Included:</strong> <span id="rep-counts"></span></p>';

    document.getElementById("rep-name").textContent = state.profile.name + " (" + state.profile.ageDob + ")";
    document.getElementById("rep-id").textContent = state.profile.patientId;
    document.getElementById("rep-cc").textContent = state.history.presentingComplaints.text || "Not entered";
    document.getElementById("rep-meds").textContent = state.history.drugHistory.text || "Not entered";
    document.getElementById("rep-allergy").textContent = state.history.allergyHistory.text || "Not entered";
    document.getElementById("rep-counts").textContent =
      state.documents.length + " document(s), " + state.diagnostics.length + " diagnostic record(s)";
  }

  /* ------------------------------------------------------------------------
     Page 12B: My Complete Medical Report + Printable PDF Export
     ------------------------------------------------------------------------ */
  function initCompleteReportPage(state) {
    const container = document.getElementById("complete-report-sheet");
    if (!container) return;

    const genDateEl = document.getElementById("complete-report-generated");
    const printBtn = document.getElementById("complete-print-btn");
    const previewModal = document.getElementById("report-item-modal");
    const previewTitle = document.getElementById("report-modal-title");
    const previewBody = document.getElementById("report-modal-body");
    const previewClose = document.getElementById("report-modal-close");

    if (genDateEl) {
      genDateEl.textContent =
        "Generated: " +
        new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) +
        " • Fictional Demo Report";
    }

    if (printBtn) {
      printBtn.addEventListener("click", function () {
        window.print();
      });
    }

    if (previewClose && previewModal) {
      previewClose.addEventListener("click", function () { previewModal.hidden = true; });
      previewModal.addEventListener("click", function (e) { if (e.target === previewModal) previewModal.hidden = true; });
    }

    function openItemModal(title, lines) {
      if (!previewModal || !previewTitle || !previewBody) return;
      previewTitle.textContent = title;
      previewBody.textContent = "";
      lines.forEach(function (text) {
        const p = document.createElement("p");
        p.style.margin = "0 0 0.55rem";
        p.textContent = text;
        previewBody.appendChild(p);
      });
      previewModal.hidden = false;
    }

    // 1. Patient Information
    document.getElementById("cr-name").textContent = state.profile.name;
    document.getElementById("cr-id").textContent = state.profile.patientId;
    document.getElementById("cr-age").textContent = state.profile.ageDob;
    document.getElementById("cr-gender").textContent = state.profile.gender;
    document.getElementById("cr-blood").textContent = state.profile.bloodGroup;
    document.getElementById("cr-emergency").textContent = state.profile.emergencyContact;
    document.getElementById("cr-lang").textContent = state.profile.language;
    document.getElementById("cr-mode").textContent = state.profile.setupMode;

    // 2-10. All Nine Clinical Medical History Sections
    const historyContainer = document.getElementById("cr-history-sections");
    historyContainer.textContent = "";
    HISTORY_SECTIONS.forEach(function (sec) {
      const entry = state.history[sec.key] || { text: "Not entered yet", source: "Pending", updatedAt: "—", saved: false };
      const block = document.createElement("div");
      block.className = "report-section";
      block.innerHTML =
        '<h3 class="report-section-title"><span></span><span class="badge"></span></h3>' +
        '<p class="cr-hist-text" style="margin:0 0 0.35rem;"></p>' +
        '<p class="form-hint cr-hist-meta" style="margin:0;"></p>';
      block.querySelector(".report-section-title span").textContent = (sec.id + 1) + ". " + sec.title;
      const badge = block.querySelector(".badge");
      badge.textContent = entry.specialAnswer || (entry.saved ? "Saved" : "Pending");
      badge.className = "badge " + (entry.specialAnswer ? "badge-gold" : entry.saved ? "badge-teal" : "badge-navy");
      block.querySelector(".cr-hist-text").textContent = entry.text || "No details recorded yet.";
      block.querySelector(".cr-hist-meta").textContent = "Source: " + (entry.source || "Patient Entry") + " • Updated: " + (entry.updatedAt || "—");
      historyContainer.appendChild(block);
    });

    // 11. Diagnostic Investigation Timeline
    const timelineBody = document.getElementById("cr-timeline-body");
    timelineBody.textContent = "";
    const timelineEvents = [];
    state.diagnostics.forEach(function (d) {
      timelineEvents.push({
        date: d.scanDate,
        title: d.modality + " — " + d.bodyPart,
        centre: d.hospital || "Not specified",
        ref: d.fileName + " (" + d.fileSize + ")"
      });
    });
    state.documents.forEach(function (doc) {
      timelineEvents.push({
        date: doc.date,
        title: doc.category + ": " + doc.fileName,
        centre: doc.source,
        ref: doc.ocrStatus
      });
    });
    timelineEvents.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });

    timelineEvents.forEach(function (ev) {
      const tr = document.createElement("tr");
      tr.innerHTML = "<td></td><td><strong></strong></td><td></td><td></td>";
      tr.children[0].textContent = formatDateDisplay(ev.date);
      tr.querySelector("strong").textContent = ev.title;
      tr.children[2].textContent = ev.centre;
      tr.children[3].textContent = ev.ref;
      timelineBody.appendChild(tr);
    });

    // 12. X-Ray, CT & MRI Records + Representative Scan Previews (Excluding large original files from PDF)
    const imagingGrid = document.getElementById("cr-imaging-grid");
    imagingGrid.textContent = "";
    const imagingRecords = state.diagnostics.filter(function (d) {
      return ["X-Ray", "CT Scan", "MRI", "Ultrasound", "PET Scan", "Mammogram"].indexOf(d.modality) !== -1;
    });

    if (imagingRecords.length === 0) {
      imagingGrid.innerHTML = '<p class="form-hint">No X-Ray, CT, or MRI records available yet.</p>';
    } else {
      imagingRecords.forEach(function (rec) {
        const card = document.createElement("div");
        card.className = "scan-preview-card";
        card.innerHTML =
          '<div class="scan-thumb-slot"></div>' +
          '<div class="scan-preview-body">' +
          '  <strong class="sc-title"></strong>' +
          '  <span class="form-hint sc-meta"></span>' +
          '  <span class="form-hint sc-ref"></span>' +
          '  <label class="no-print" style="display:flex;align-items:center;gap:0.4rem;font-size:0.8rem;margin-top:0.2rem;">' +
          '    <input type="checkbox" class="sc-pdf-toggle" checked /> Include preview thumbnail in PDF' +
          '  </label>' +
          '  <a class="btn btn-outline btn-sm no-print" href="">Open in Image Viewer</a>' +
          "</div>";

        const slot = card.querySelector(".scan-thumb-slot");
        if (rec.previewUrl) {
          const img = document.createElement("img");
          img.src = rec.previewUrl;
          img.alt = rec.modality + " preview";
          slot.appendChild(img);
        } else {
          const box = document.createElement("div");
          box.style.padding = "1.2rem";
          box.style.background = "#102437";
          box.style.color = "#DCEAF6";
          box.style.textAlign = "center";
          box.style.fontSize = "0.8rem";
          box.textContent = rec.modality + " Reference (" + rec.fileSize + ")";
          slot.appendChild(box);
        }

        card.querySelector(".sc-title").textContent = rec.modality + " — " + rec.bodyPart;
        card.querySelector(".sc-meta").textContent =
          "Scan: " + formatDateDisplay(rec.scanDate) + " • " + (rec.hospital || "Centre");
        card.querySelector(".sc-ref").textContent =
          "Original File Ref: " + rec.fileName + " (" + rec.fileSize + " — excluded from PDF)";
        card.querySelector("a").href = "patient-imaging-viewer.html?id=" + encodeURIComponent(rec.id);

        const toggle = card.querySelector(".sc-pdf-toggle");
        toggle.addEventListener("change", function () {
          slot.classList.toggle("no-print", !toggle.checked);
        });

        imagingGrid.appendChild(card);
      });
    }

    // 13. Other Medical Documents (Prescriptions, Discharge Summaries, etc.)
    const otherDocsBody = document.getElementById("cr-other-docs-body");
    otherDocsBody.textContent = "";
    const otherDocs = state.documents.filter(function (d) { return d.category !== "Laboratory Report"; });
    otherDocs.forEach(function (doc) {
      const tr = document.createElement("tr");
      tr.innerHTML =
        "<td><strong></strong></td><td></td><td></td>" +
        '<td class="no-print"><button type="button" class="btn btn-outline btn-sm">Preview</button></td>';
      tr.querySelector("strong").textContent = doc.fileName;
      tr.children[1].textContent = doc.category + " • " + doc.fileSize;
      tr.children[2].textContent = formatDateDisplay(doc.date) + " (" + doc.ocrStatus + ")";
      tr.querySelector("button").addEventListener("click", function () {
        openItemModal(doc.fileName, [
          "Category: " + doc.category + " | Date: " + formatDateDisplay(doc.date),
          "OCR Review Status: " + doc.ocrStatus,
          "Recorded Text: " + doc.ocrText,
          "Notice: Server-side document preview is planned for the backend phase."
        ]);
      });
      otherDocsBody.appendChild(tr);
    });

    // 14. Laboratory Reports (Blood Tests, Pathology & Lab PDFs)
    const labsBody = document.getElementById("cr-labs-body");
    labsBody.textContent = "";
    const labRows = [];
    state.documents
      .filter(function (d) { return d.category === "Laboratory Report"; })
      .forEach(function (doc) {
        labRows.push({
          title: doc.fileName,
          date: doc.date,
          detail: doc.ocrText,
          status: doc.ocrStatus,
          source: doc.source
        });
      });
    state.diagnostics
      .filter(function (d) { return ["Blood Test Report", "Pathology Report", "ECG", "Echocardiogram"].indexOf(d.modality) !== -1; })
      .forEach(function (d) {
        labRows.push({
          title: d.modality + " — " + d.bodyPart,
          date: d.reportDate || d.scanDate,
          detail: d.findings || d.fileName,
          status: d.hospital || "Diagnostic Record",
          source: d.fileName
        });
      });
    labRows.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });

    labRows.forEach(function (row) {
      const tr = document.createElement("tr");
      tr.innerHTML =
        "<td><strong></strong></td><td></td><td></td>" +
        '<td class="no-print"><button type="button" class="btn btn-outline btn-sm">Preview</button></td>';
      tr.querySelector("strong").textContent = row.title;
      tr.children[1].textContent = formatDateDisplay(row.date);
      tr.children[2].textContent = row.status;
      tr.querySelector("button").addEventListener("click", function () {
        openItemModal(row.title, [
          "Report Date: " + formatDateDisplay(row.date),
          "Source / Status: " + row.source + " (" + row.status + ")",
          "Findings / Values: " + row.detail
        ]);
      });
      labsBody.appendChild(tr);
    });

    // 15. AI-Assisted Clinical History Summary
    const aiTextEl = document.getElementById("cr-ai-summary");
    aiTextEl.textContent =
      (state.summaryVerification.clinicalOverview.customText ||
        (state.profile.name + " (" + state.profile.ageDob + "): " + (state.history.presentingComplaints.text || "Presenting complaint pending."))) +
      "\n\nMedications & Allergies: " +
      (state.summaryVerification.medicationsAllergies.customText ||
        ((state.history.drugHistory.text || "None listed") + " | Allergies: " + (state.history.allergyHistory.text || "Not listed")));

    // 16. Doctor Notes & Verification Status (Fetch live from /api/patient/doctor-notes)
    const statusBadge = document.getElementById("cr-doc-status");
    const notesContainer = document.getElementById("cr-doctor-notes-list");

    function formatDateTimeDisplay(isoStr) {
      if (!isoStr || isoStr === "Pending") return isoStr || "—";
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

    function renderDoctorNotesSection(notesList) {
      notesContainer.textContent = "";
      if (!notesList || notesList.length === 0) {
        statusBadge.textContent = "Awaiting Clinician Review";
        statusBadge.className = "badge badge-gold";
        const empty = document.createElement("p");
        empty.className = "form-hint";
        empty.style.margin = "0";
        empty.textContent = "No clinician consultation notes have been submitted for your account yet.";
        notesContainer.appendChild(empty);
        return;
      }

      const latest = notesList[0];
      statusBadge.textContent = latest.status || "Verified";
      statusBadge.className = "badge " + (latest.status === "Verified" ? "badge-teal" : latest.status === "Needs Patient Clarification" ? "badge-gold" : "badge-navy");

      notesList.forEach(function (n) {
        const card = document.createElement("div");
        card.className = "card";
        card.style.backgroundColor = "var(--bg)";
        card.style.boxShadow = "none";

        const header = document.createElement("div");
        header.style.display = "flex";
        header.style.justifyContent = "space-between";
        header.style.alignItems = "center";
        header.style.flexWrap = "wrap";
        header.style.gap = "0.5rem";
        header.style.marginBottom = "0.45rem";

        const docMeta = document.createElement("div");
        const docStrong = document.createElement("strong");
        docStrong.textContent = n.clinicianName || "Aarogya Clinician";
        docMeta.appendChild(docStrong);
        if (n.specialty || n.registrationNo) {
          const sub = document.createElement("span");
          sub.className = "form-hint";
          sub.textContent = " (" + [n.specialty, n.registrationNo].filter(Boolean).join(" • ") + ")";
          docMeta.appendChild(sub);
        }

        const rightWrap = document.createElement("div");
        rightWrap.style.display = "flex";
        rightWrap.style.alignItems = "center";
        rightWrap.style.gap = "0.45rem";
        const stBadge = document.createElement("span");
        stBadge.className = "badge " + (n.status === "Verified" ? "badge-teal" : n.status === "Needs Patient Clarification" ? "badge-gold" : "badge-navy");
        stBadge.textContent = n.status || "Reviewed";
        const dtSpan = document.createElement("span");
        dtSpan.className = "form-hint";
        dtSpan.textContent = "Reviewed: " + formatDateTimeDisplay(n.reviewedAt);
        rightWrap.appendChild(stBadge);
        rightWrap.appendChild(dtSpan);

        header.appendChild(docMeta);
        header.appendChild(rightWrap);
        card.appendChild(header);

        const notePara = document.createElement("p");
        notePara.style.margin = "0";
        notePara.style.whiteSpace = "pre-line";
        notePara.textContent = n.note || "No consultation text entered.";
        card.appendChild(notePara);

        // Render any flagged or reviewed section tags separately without altering patient history
        const revEntries = Object.entries(n.sectionReviews || {}).filter(function (pair) {
          return pair[1] && pair[1].status && pair[1].status !== "unreviewed";
        });
        if (revEntries.length > 0) {
          const tagRow = document.createElement("div");
          tagRow.style.display = "flex";
          tagRow.style.flexWrap = "wrap";
          tagRow.style.gap = "0.4rem";
          tagRow.style.marginTop = "0.6rem";
          revEntries.forEach(function (pair) {
            const secDef = HISTORY_SECTIONS.find(function (s) { return s.key === pair[0]; });
            const label = secDef ? secDef.title : pair[0];
            const info = pair[1];
            const tag = document.createElement("span");
            tag.className = "badge " + (info.status === "flagged" ? "badge-danger" : "badge-teal");
            tag.textContent = label + ": " + (info.status === "flagged" ? ("Clarification needed" + (info.note ? " — " + info.note : "")) : "Reviewed");
            tagRow.appendChild(tag);
          });
          card.appendChild(tagRow);
        }

        notesContainer.appendChild(card);
      });
    }

    const initialNotes = Array.isArray(state.doctorNotes) && state.doctorNotes.length > 0
      ? state.doctorNotes
      : (state.doctorVerification && state.doctorVerification.reviewedAt && state.doctorVerification.reviewedAt !== "Pending"
          ? [state.doctorVerification]
          : []);
    renderDoctorNotesSection(initialNotes);

    if (BACKEND_ACTIVE) {
      apiRequest("/api/patient/doctor-notes")
        .then(function (liveNotes) {
          renderDoctorNotesSection(liveNotes);
        })
        .catch(function () {});
    }
  }

  /* ------------------------------------------------------------------------
     Page 13: Secure Record Sharing
     ------------------------------------------------------------------------ */
  function initSharingPage(state) {
    const extForm = document.getElementById("ext-share-form");
    const extLabelIn = document.getElementById("ext-share-label");
    const extExpiryIn = document.getElementById("ext-share-expiry");
    const extPermIn = document.getElementById("ext-share-permission");
    const extQrStatusBadge = document.getElementById("ext-qr-status-badge");
    const extQrPreview = document.getElementById("ext-qr-preview");
    const extActiveUrlIn = document.getElementById("ext-active-url");
    const extCopyBtn = document.getElementById("ext-copy-btn");
    const extDownloadPngBtn = document.getElementById("ext-download-png-btn");
    const extDownloadSvgBtn = document.getElementById("ext-download-svg-btn");
    const extOpenLinkBtn = document.getElementById("ext-open-link-btn");
    const extSharesBody = document.getElementById("ext-shares-body");

    const form = document.getElementById("share-form");
    if (!form && !extForm) return;

    const doctorIn = document.getElementById("share-doctor-id");
    const expiryIn = document.getElementById("share-expiry");
    const permIn = document.getElementById("share-permission");
    const activeUrlIn = document.getElementById("share-active-url");
    const copyBtn = document.getElementById("share-copy-btn");
    const tableBody = document.getElementById("share-links-body");
    const banner = document.getElementById("share-feedback");

    let currentQrSvg = "";
    let currentQrEndpointUrl = "";
    let currentShareId = "";
    let currentShareLabel = "aarogya-external-share";

    function setOpenLinkEnabled(relativeUrl) {
      if (!extOpenLinkBtn) return;
      if (relativeUrl) {
        extOpenLinkBtn.href = relativeUrl;
        extOpenLinkBtn.style.pointerEvents = "auto";
        extOpenLinkBtn.style.opacity = "1";
        extOpenLinkBtn.setAttribute("aria-disabled", "false");
        extOpenLinkBtn.classList.remove("disabled");
      } else {
        extOpenLinkBtn.href = "#";
        extOpenLinkBtn.style.pointerEvents = "none";
        extOpenLinkBtn.style.opacity = "0.5";
        extOpenLinkBtn.setAttribute("aria-disabled", "true");
        extOpenLinkBtn.classList.add("disabled");
      }
    }

    function renderQrPreview(svgMarkup, labelText, shareUrl, relativeUrl, shareId, allowPdf) {
      currentQrSvg = svgMarkup || "";
      currentShareId = shareId || "";
      currentQrEndpointUrl = shareUrl
        ? "/api/patient/external-qr.svg?url=" + encodeURIComponent(shareUrl)
        : "";
      currentShareLabel = (labelText || "aarogya-share")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "aarogya-share";

      if (extQrPreview) {
        extQrPreview.textContent = "";
        if (currentQrSvg) {
          const parsed = new DOMParser().parseFromString(currentQrSvg, "image/svg+xml");
          const svgEl = parsed.documentElement;
          if (svgEl && svgEl.tagName && svgEl.tagName.toLowerCase() === "svg") {
            svgEl.setAttribute("width", "184");
            svgEl.setAttribute("height", "184");
            svgEl.style.display = "block";
            extQrPreview.appendChild(document.importNode(svgEl, true));
          }
        }
      }
      if (extActiveUrlIn) {
        extActiveUrlIn.value = shareUrl || "";
      }
      if (extQrStatusBadge) {
        if (shareUrl) {
          extQrStatusBadge.textContent = allowPdf ? "Active • View & PDF" : "Active • View Only";
          extQrStatusBadge.className = "badge badge-teal";
        } else {
          extQrStatusBadge.textContent = "No Active QR Generated";
          extQrStatusBadge.className = "badge badge-gold";
        }
      }
      if (extCopyBtn) extCopyBtn.disabled = !shareUrl;
      if (extDownloadPngBtn) extDownloadPngBtn.disabled = !currentQrSvg;
      if (extDownloadSvgBtn) extDownloadSvgBtn.disabled = !currentQrSvg;
      setOpenLinkEnabled(relativeUrl);
    }

    async function fetchExternalQrSvg(shareUrl, fallbackSvg) {
      if (!BACKEND_ACTIVE || !shareUrl) return fallbackSvg || "";
      try {
        const res = await fetch("/api/patient/external-qr.svg?url=" + encodeURIComponent(shareUrl), {
          credentials: "same-origin"
        });
        if (res.ok) {
          const svgText = await res.text();
          if (svgText && svgText.indexOf("<svg") !== -1) return svgText;
        }
      } catch (_) {}
      return fallbackSvg || "";
    }

    function renderExternalShares() {
      if (!extSharesBody) return;
      extSharesBody.textContent = "";
      const list = Array.isArray(state.externalShares) ? state.externalShares : [];
      if (list.length === 0) {
        const emptyTr = document.createElement("tr");
        const emptyTd = document.createElement("td");
        emptyTd.colSpan = 5;
        emptyTd.className = "form-hint";
        emptyTd.textContent = "No external share links created yet. Generate one using the form on the left.";
        emptyTr.appendChild(emptyTd);
        extSharesBody.appendChild(emptyTr);
        return;
      }

      list.forEach(function (item) {
        const tr = document.createElement("tr");
        const isActive = Boolean(item.active) || item.status === "Active";
        const statusClass = isActive
          ? "badge-teal"
          : (item.status === "Expired" ? "badge-gold" : "badge-danger");

        const tdLabel = document.createElement("td");
        const strong = document.createElement("strong");
        strong.textContent = item.label || "External Consultation Link";
        const br = document.createElement("br");
        const hint = document.createElement("span");
        hint.className = "form-hint";
        hint.textContent = "Token hash prefix: " + (item.tokenHint || "masked");
        tdLabel.appendChild(strong);
        tdLabel.appendChild(br);
        tdLabel.appendChild(hint);

        const tdScope = document.createElement("td");
        tdScope.textContent = item.scope || "—";

        const tdExpiry = document.createElement("td");
        tdExpiry.textContent = formatDateDisplay(String(item.expiresAt || "").slice(0, 10)) +
          " (" + String(item.expiresAt || "").slice(11, 16) + " UTC) • " + (item.permission || "View only");

        const tdStatus = document.createElement("td");
        const badge = document.createElement("span");
        badge.className = "badge " + statusClass;
        badge.textContent = item.status || (isActive ? "Active" : "Inactive");
        tdStatus.appendChild(badge);

        const tdAction = document.createElement("td");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn btn-danger-outline btn-sm";
        btn.textContent = isActive ? "Revoke" : (item.status === "Expired" ? "Expired" : "Revoked");
        btn.disabled = !isActive;
        btn.addEventListener("click", async function () {
          if (!BACKEND_ACTIVE) return;
          try {
            await apiRequest("/api/patient/external-shares/" + encodeURIComponent(item.id) + "/revoke", {
              method: "POST"
            });
            const refreshed = await apiRequest("/api/patient/state");
            state.externalShares = refreshed.externalShares || [];
            state.auditLog = refreshed.auditLog;
            saveState(state);
            renderExternalShares();
            if (currentShareId && currentShareId === item.id) {
              if (extQrStatusBadge) {
                extQrStatusBadge.textContent = "Revoked";
                extQrStatusBadge.className = "badge badge-danger";
              }
              if (extActiveUrlIn) extActiveUrlIn.value = "This link has been revoked and is no longer active.";
              if (extCopyBtn) extCopyBtn.disabled = true;
              if (extDownloadPngBtn) extDownloadPngBtn.disabled = true;
              if (extDownloadSvgBtn) extDownloadSvgBtn.disabled = true;
              setOpenLinkEnabled("");
            }
            showBanner(
              banner,
              "warning",
              "External link \"" + (item.label || item.tokenHint) + "\" has been revoked immediately. Any further access is blocked."
            );
          } catch (err) {
            showBanner(banner, "error", err.message || "Could not revoke external link.");
          }
        });
        tdAction.appendChild(btn);

        tr.appendChild(tdLabel);
        tr.appendChild(tdScope);
        tr.appendChild(tdExpiry);
        tr.appendChild(tdStatus);
        tr.appendChild(tdAction);
        extSharesBody.appendChild(tr);
      });
    }

    if (extForm) {
      extForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        const checked = Array.prototype.slice.call(document.querySelectorAll("input[name='ext-scope']:checked"))
          .map(function (cb) { return cb.value; });
        if (checked.length === 0) {
          showBanner(banner, "error", "Select at least one record category for the external doctor link.");
          return;
        }
        if (!BACKEND_ACTIVE) {
          showBanner(banner, "error", "Backend server required to issue cryptographically secure external share links.");
          return;
        }
        const hours = parseInt(extExpiryIn ? extExpiryIn.value : "24", 10) || 24;
        const allowPdf = extPermIn ? extPermIn.value === "pdf" : false;
        const label = (extLabelIn && extLabelIn.value ? extLabelIn.value.trim() : "") || "External Consultation Link";

        try {
          const created = await apiRequest("/api/patient/external-shares", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              label: label,
              scope_history: checked.indexOf("history") !== -1,
              scope_summary: checked.indexOf("summary") !== -1,
              scope_documents: checked.indexOf("documents") !== -1,
              scope_diagnostics: checked.indexOf("diagnostics") !== -1,
              scope_original_scans: checked.indexOf("original_scans") !== -1,
              allow_pdf_download: allowPdf,
              expiry_hours: hours
            })
          });
          const refreshed = await apiRequest("/api/patient/state");
          state.externalShares = refreshed.externalShares || [];
          state.auditLog = refreshed.auditLog;
          saveState(state);
          const liveSvg = await fetchExternalQrSvg(created.shareUrl, created.qrSvg);
          renderQrPreview(liveSvg, created.label, created.shareUrl, created.relativeUrl, created.id, allowPdf);
          renderExternalShares();
          showBanner(
            banner,
            "success",
            "Secure external link & QR code generated for \"" + created.label + "\". Copy the URL or download the QR code now — only a SHA-256 hash is stored in the database."
          );
        } catch (err) {
          showBanner(banner, "error", err.message || "Could not create external share link.");
        }
      });
    }

    if (extCopyBtn && extActiveUrlIn) {
      extCopyBtn.addEventListener("click", function () {
        if (!extActiveUrlIn.value) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(extActiveUrlIn.value).then(function () {
            showBanner(banner, "success", "External doctor share link copied to clipboard.");
          }).catch(function () {
            showBanner(banner, "warning", "Copy the link manually from the URL box.");
          });
        } else {
          extActiveUrlIn.select();
          showBanner(banner, "warning", "Link selected — press Ctrl+C to copy.");
        }
      });
    }

    if (extDownloadSvgBtn) {
      extDownloadSvgBtn.addEventListener("click", async function () {
        if (!currentQrSvg) return;
        let svgText = currentQrSvg;
        if (currentQrEndpointUrl) {
          svgText = await fetchExternalQrSvg(extActiveUrlIn ? extActiveUrlIn.value : "", currentQrSvg);
        }
        const blob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = currentShareLabel + "-qr.svg";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        showBanner(banner, "success", "QR code SVG downloaded.");
      });
    }

    if (extDownloadPngBtn) {
      extDownloadPngBtn.addEventListener("click", function () {
        if (!currentQrSvg) return;
        const svgBlob = new Blob([currentQrSvg], { type: "image/svg+xml;charset=utf-8" });
        const svgUrl = URL.createObjectURL(svgBlob);
        const img = new Image();
        img.onload = function () {
          const canvas = document.createElement("canvas");
          canvas.width = 512;
          canvas.height = 512;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          URL.revokeObjectURL(svgUrl);
          canvas.toBlob(function (pngBlob) {
            if (!pngBlob) {
              showBanner(banner, "warning", "PNG export unavailable in this browser; please use Download QR (SVG).");
              return;
            }
            const pngUrl = URL.createObjectURL(pngBlob);
            const a = document.createElement("a");
            a.href = pngUrl;
            a.download = currentShareLabel + "-qr.png";
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(function () { URL.revokeObjectURL(pngUrl); }, 1000);
            showBanner(banner, "success", "QR code PNG downloaded.");
          }, "image/png");
        };
        img.onerror = function () {
          URL.revokeObjectURL(svgUrl);
          showBanner(banner, "warning", "Could not rasterize QR PNG; please use Download QR (SVG).");
        };
        img.src = svgUrl;
      });
    }

    if (BACKEND_ACTIVE && extSharesBody) {
      apiRequest("/api/patient/external-shares").then(function (items) {
        state.externalShares = items || [];
        renderExternalShares();
      }).catch(function () {
        renderExternalShares();
      });
    } else {
      renderExternalShares();
    }

    if (!form) return;

    if (BACKEND_ACTIVE && doctorIn) {
      apiRequest("/api/patient/doctors").then(function (doctors) {
        doctorIn.textContent = "";
        doctors.forEach(function (d) {
          const opt = document.createElement("option");
          opt.value = d.id;
          opt.textContent = d.full_name + (d.specialty ? " (" + d.specialty + ")" : "");
          doctorIn.appendChild(opt);
        });
      }).catch(function () {});
    }

    function renderShares() {
      tableBody.textContent = "";
      const active = state.shares.find(function (s) { return s.status.indexOf("Active") !== -1; });
      activeUrlIn.value = active
        ? "Token: " + active.code + (active.doctorName ? " • Shared with " + active.doctorName : "")
        : "No active share grant — create one on the left";

      state.shares.forEach(function (share) {
        const tr = document.createElement("tr");
        const isActive = share.status.indexOf("Active") !== -1;
        tr.innerHTML =
          "<td><strong></strong><br /><span class=\"form-hint\"></span></td>" +
          "<td></td>" +
          "<td><span class=\"badge\"></span></td>" +
          "<td><button type=\"button\" class=\"btn btn-danger-outline btn-sm\"></button></td>";
        tr.querySelector("strong").textContent = share.code + (share.doctorName ? " (" + share.doctorName + ")" : "");
        tr.querySelector(".form-hint").textContent = share.scope;
        tr.children[1].textContent = formatDateDisplay(String(share.expiry).slice(0, 10)) + " • " + share.permission;
        const badge = tr.querySelector(".badge");
        badge.textContent = share.status;
        badge.className = "badge " + (isActive ? "badge-teal" : "badge-danger");
        const btn = tr.querySelector("button");
        btn.textContent = isActive ? "Revoke" : "Revoked";
        btn.disabled = !isActive;
        btn.addEventListener("click", async function () {
          if (BACKEND_ACTIVE) {
            try {
              await apiRequest("/api/patient/shares/" + encodeURIComponent(share.id) + "/revoke", { method: "POST" });
              const refreshed = await apiRequest("/api/patient/state");
              state.shares = refreshed.shares;
              state.auditLog = refreshed.auditLog;
            } catch (err) {
              showBanner(banner, "error", err.message || "Could not revoke share.");
              return;
            }
          } else {
            share.status = "Revoked (Demo)";
            state.auditLog.unshift("Revoked share link " + share.code + " (Browser Demo)");
          }
          saveState(state);
          renderShares();
          showBanner(banner, "warning", "Share link " + share.code + " has been revoked. Doctor access is immediately blocked.");
        });
        tableBody.appendChild(tr);
      });
    }

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      const checked = Array.prototype.slice.call(document.querySelectorAll("input[name='share-scope']:checked"))
        .map(function (cb) { return cb.value; });
      if (checked.length === 0) {
        showBanner(banner, "error", "Select at least one record category before creating a share link.");
        return;
      }

      if (BACKEND_ACTIVE) {
        const hours = expiryIn.value.indexOf("7") !== -1 ? 168 : expiryIn.value.indexOf("1 Hour") !== -1 ? 1 : 24;
        try {
          const created = await apiRequest("/api/patient/shares", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              doctor_id: doctorIn ? doctorIn.value : "DOC-AK-01",
              scope_history: checked.indexOf("9-Section History") !== -1,
              scope_summary: checked.indexOf("Verified Summary") !== -1,
              scope_documents: checked.indexOf("Lab & Rx Docs") !== -1,
              scope_diagnostics: true,
              scope_original_scans: checked.indexOf("Original Scans") !== -1,
              allow_pdf_download: permIn.value.indexOf("Download") !== -1,
              expiry_hours: hours
            })
          });
          const refreshed = await apiRequest("/api/patient/state");
          state.shares = refreshed.shares;
          state.auditLog = refreshed.auditLog;
          saveState(state);
          renderShares();
          showBanner(banner, "success", "Authorised share grant " + created.code + " saved. The selected doctor can now access these records.");
          return;
        } catch (err) {
          showBanner(banner, "error", err.message || "Could not create share grant.");
          return;
        }
      }

      const code = "ARG-" + Math.random().toString(36).substring(2, 6).toUpperCase() + "-DEMO";
      const today = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
      state.shares.unshift({
        id: "share-" + Date.now(),
        code: code,
        scope: checked.join(", "),
        expiry: expiryIn.value,
        permission: permIn.value,
        status: "Active (Demo)",
        createdAt: today
      });
      state.auditLog.unshift(today + " — Created demo share link " + code + " (" + expiryIn.value + ")");
      saveState(state);
      renderShares();
      showBanner(banner, "success", "Demonstration share link " + code + " created.");
    });

    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(activeUrlIn.value).then(function () {
            showBanner(banner, "success", "Demo share text copied to clipboard.");
          }).catch(function () {
            showBanner(banner, "warning", "Copy manually from the box.");
          });
        }
      });
    }

    renderShares();
  }

  /* ------------------------------------------------------------------------
     Page 14: Consent and Privacy Settings
     ------------------------------------------------------------------------ */
  function initConsentPage(state) {
    const toggles = document.querySelectorAll("[data-consent-key]");
    if (toggles.length === 0) return;

    const auditEl = document.getElementById("consent-audit-list");
    const resetBtn = document.getElementById("reset-demo-state-btn");
    const banner = document.getElementById("consent-feedback");

    toggles.forEach(function (btn) {
      const key = btn.getAttribute("data-consent-key");
      btn.setAttribute("aria-checked", String(Boolean(state.consent[key])));
      btn.addEventListener("click", async function () {
        const next = btn.getAttribute("aria-checked") !== "true";
        btn.setAttribute("aria-checked", String(next));
        state.consent[key] = next;
        state.auditLog.unshift("Updated privacy preference (" + key + " → " + (next ? "Enabled" : "Disabled") + ")");
        saveState(state);
        if (BACKEND_ACTIVE) {
          try {
            await apiRequest("/api/patient/consent", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                explicit_confirmation: Boolean(state.consent.explicitConfirmation),
                external_doctor_links: Boolean(state.consent.externalDoctorLinks),
                audit_logging: Boolean(state.consent.auditLogging),
                shared_computer_warning: Boolean(state.consent.sharedComputerWarning)
              })
            });
          } catch (err) {
            showBanner(banner, "error", err.message || "Could not update consent.");
            return;
          }
        }
        renderAudit();
        showBanner(banner, "success", BACKEND_ACTIVE ? "Consent setting saved to Aarogya database." : "Privacy preference updated in browser demo state.");
      });
    });

    function renderAudit() {
      if (!auditEl) return;
      auditEl.textContent = "";
      state.auditLog.slice(0, 6).forEach(function (entry) {
        const li = document.createElement("li");
        li.textContent = entry;
        auditEl.appendChild(li);
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        const fresh = getDefaultState();
        saveState(fresh);
        window.location.reload();
      });
    }

    renderAudit();
  }

  /* ------------------------------------------------------------------------
     Boot Controller
     ------------------------------------------------------------------------ */
  document.addEventListener("DOMContentLoaded", async function () {
    const pageName = document.body.getAttribute("data-page") || "";
    const isAuthPage = pageName === "login" || pageName === "register" || pageName === "forgot";
    let state = loadState();

    if (IS_HTTP && !isAuthPage) {
      try {
        const remote = await apiRequest("/api/patient/state");
        BACKEND_ACTIVE = true;
        state = Object.assign(getDefaultState(), remote);
      } catch (err) {
        if (err && (err.status === 401 || err.status === 403)) {
          window.location.href = "patient-login.html";
          return;
        }
      }
    }

    initSharedChrome(state, pageName);

    switch (pageName) {
      case "login":
        initLoginPage();
        break;
      case "register":
        initRegisterPage(state);
        break;
      case "forgot":
        initForgotPage();
        break;
      case "dashboard":
        initDashboardPage(state);
        break;
      case "profile":
        initProfilePage(state);
        break;
      case "history":
        initHistoryPage(state);
        break;
      case "voice":
        initVoicePage(state);
        break;
      case "documents":
        initDocumentsPage(state);
        break;
      case "diagnostics":
        initDiagnosticsPage(state);
        break;
      case "imaging-viewer":
        initImagingViewerPage(state);
        break;
      case "timeline":
        initTimelinePage(state);
        break;
      case "ai-summary":
        initSummaryPage(state);
        break;
      case "reports":
        initReportsPage(state);
        break;
      case "complete-report":
        initCompleteReportPage(state);
        break;
      case "sharing":
        initSharingPage(state);
        break;
      case "consent":
        initConsentPage(state);
        break;
      default:
        break;
    }
  });
})();
