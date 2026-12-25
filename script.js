/**
 * Aarogya — Landing Page Interactive Controls (Phase 1)
 * Keeps navigation, accessibility preferences, and honest upcoming-portal
 * previews working cleanly without fake login, AI, or backend behaviour.
 */

(function () {
  "use strict";

  const navToggle = document.getElementById("nav-toggle");
  const primaryNav = document.getElementById("primary-nav");
  const navLinks = document.querySelectorAll(".nav-link");
  const textSizeToggle = document.getElementById("text-size-toggle");
  const copyEmailBtn = document.getElementById("copy-email-btn");
  const copyFeedback = document.getElementById("copy-feedback");
  const contactEmailEl = document.getElementById("contact-email");
  const currentYearEl = document.getElementById("current-year");

  // Modal elements
  const portalModal = document.getElementById("portal-modal");
  const modalTitle = document.getElementById("modal-title");
  const modalDesc = document.getElementById("modal-desc");
  const modalBadge = document.getElementById("modal-badge");
  const modalDetails = document.getElementById("modal-details");
  const modalCloseBtn = document.getElementById("modal-close-btn");
  const modalConfirmBtn = document.getElementById("modal-confirm-btn");
  const modalFeaturesLink = document.getElementById("modal-features-link");
  const portalTriggers = document.querySelectorAll("[data-portal-trigger]");

  let lastFocusedTrigger = null;

  // Content describing upcoming portal phases (no fake login or clinical actions)
  const PORTAL_INFO = {
    patient: {
      badge: "Phase 2 • Planned Module",
      title: "Patient Registration & Login (Upcoming)",
      description:
        "In the next development phase, the Get Started button will open the Patient Registration and Login flow.",
      items: [
        "Create or sign in to a patient account (including assisted entry support)",
        "Access your Patient Dashboard and nine-section digital medical history",
        "Use voice-assisted or manual entry, upload reports, and review AI summaries",
        "Manage consent, expiring share links, QR codes, and language preferences"
      ]
    },
    doctor: {
      badge: "Phase 4 • Planned Module",
      title: "Doctor Portal & Authorised Review (Upcoming)",
      description:
        "The Doctor Portal will provide authenticated clinicians with a calm, structured view of patient-authorised records.",
      items: [
        "Secure doctor login and clinician dashboard",
        "View patient-authorised medical history, documents, and diagnostic timelines",
        "Review structured summaries alongside doctor verification notes",
        "External doctors without an account will use a patient's secure shared report link"
      ]
    }
  };

  /* ------------------------------------------------------------------------
     1. Footer Year
     ------------------------------------------------------------------------ */
  if (currentYearEl) {
    currentYearEl.textContent = String(new Date().getFullYear());
  }

  /* ------------------------------------------------------------------------
     2. Mobile Navigation Toggle
     ------------------------------------------------------------------------ */
  function setMobileMenuOpen(isOpen) {
    if (!navToggle || !primaryNav) return;
    primaryNav.classList.toggle("is-open", isOpen);
    navToggle.setAttribute("aria-expanded", String(isOpen));
    navToggle.setAttribute(
      "aria-label",
      isOpen ? "Close navigation menu" : "Open navigation menu"
    );
  }

  if (navToggle && primaryNav) {
    navToggle.addEventListener("click", function () {
      const currentlyOpen = primaryNav.classList.contains("is-open");
      setMobileMenuOpen(!currentlyOpen);
    });

    navLinks.forEach(function (link) {
      link.addEventListener("click", function () {
        setMobileMenuOpen(false);
      });
    });
  }

  /* ------------------------------------------------------------------------
     3. Active Section Highlighting for Navbar Links
     ------------------------------------------------------------------------ */
  const trackedSectionIds = ["home", "about", "features", "contact"];
  const trackedSections = trackedSectionIds
    .map(function (id) {
      return document.getElementById(id);
    })
    .filter(Boolean);

  function setActiveNavLink(sectionId) {
    navLinks.forEach(function (link) {
      const target = link.getAttribute("href");
      link.classList.toggle("active", target === "#" + sectionId);
    });
  }

  if ("IntersectionObserver" in window && trackedSections.length > 0) {
    const observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            setActiveNavLink(entry.target.id);
          }
        });
      },
      {
        rootMargin: "-35% 0px -50% 0px",
        threshold: 0
      }
    );

    trackedSections.forEach(function (section) {
      observer.observe(section);
    });
  }

  /* ------------------------------------------------------------------------
     4. Larger Readable Text Toggle (Elderly & Accessibility Support)
     ------------------------------------------------------------------------ */
  function applyLargeText(enabled) {
    document.documentElement.classList.toggle("large-text", enabled);
    if (textSizeToggle) {
      textSizeToggle.setAttribute("aria-pressed", String(enabled));
      textSizeToggle.textContent = enabled ? "A Standard Text" : "A+ Larger Text";
    }
    try {
      window.localStorage.setItem("aarogya_large_text", enabled ? "1" : "0");
    } catch (_) {
      // Ignore storage restrictions if localStorage is unavailable
    }
  }

  if (textSizeToggle) {
    try {
      if (window.localStorage.getItem("aarogya_large_text") === "1") {
        applyLargeText(true);
      }
    } catch (_) {
      // Ignore storage errors
    }

    textSizeToggle.addEventListener("click", function () {
      const isEnabled = document.documentElement.classList.contains("large-text");
      applyLargeText(!isEnabled);
    });
  }

  /* ------------------------------------------------------------------------
     5. Upcoming Portal Preview Modal (Get Started & Doctor Portal)
     ------------------------------------------------------------------------ */
  function buildDetailsList(items) {
    modalDetails.textContent = "";

    const heading = document.createElement("strong");
    heading.textContent = "Planned capabilities for this flow:";
    modalDetails.appendChild(heading);

    const list = document.createElement("ul");
    items.forEach(function (itemText) {
      const li = document.createElement("li");
      li.textContent = itemText;
      list.appendChild(li);
    });
    modalDetails.appendChild(list);
  }

  function openPortalModal(portalKey, triggerEl) {
    const info = PORTAL_INFO[portalKey];
    if (!info || !portalModal) return;

    lastFocusedTrigger = triggerEl || document.activeElement;
    setMobileMenuOpen(false);

    modalBadge.textContent = info.badge;
    modalTitle.textContent = info.title;
    modalDesc.textContent = info.description;
    buildDetailsList(info.items);

    portalModal.hidden = false;
    document.body.style.overflow = "hidden";
    modalCloseBtn.focus();
  }

  function closePortalModal() {
    if (!portalModal || portalModal.hidden) return;
    portalModal.hidden = true;
    document.body.style.overflow = "";
    if (lastFocusedTrigger && typeof lastFocusedTrigger.focus === "function") {
      lastFocusedTrigger.focus();
    }
  }

  portalTriggers.forEach(function (button) {
    button.addEventListener("click", function () {
      const key = button.getAttribute("data-portal-trigger");
      openPortalModal(key, button);
    });
  });

  if (modalCloseBtn) {
    modalCloseBtn.addEventListener("click", closePortalModal);
  }
  if (modalConfirmBtn) {
    modalConfirmBtn.addEventListener("click", closePortalModal);
  }
  if (modalFeaturesLink) {
    modalFeaturesLink.addEventListener("click", closePortalModal);
  }

  if (portalModal) {
    portalModal.addEventListener("click", function (event) {
      if (event.target === portalModal) {
        closePortalModal();
      }
    });
  }

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      closePortalModal();
      setMobileMenuOpen(false);
    }
  });

  /* ------------------------------------------------------------------------
     6. Copy Demonstration Contact Email
     ------------------------------------------------------------------------ */
  if (copyEmailBtn && contactEmailEl && copyFeedback) {
    copyEmailBtn.addEventListener("click", function () {
      const emailText = contactEmailEl.textContent.trim();

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard
          .writeText(emailText)
          .then(function () {
            copyFeedback.textContent = "Email address copied: " + emailText;
          })
          .catch(function () {
            copyFeedback.textContent = "Please copy manually: " + emailText;
          });
      } else {
        copyFeedback.textContent = "Please copy manually: " + emailText;
      }
    });
  }
})();
