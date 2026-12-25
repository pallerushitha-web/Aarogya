/**
 * Aarogya — Phase 4: External Doctor Report Viewer (No Account Required)
 * Validates the token via /api/external/report and renders only the patient's
 * explicitly permitted read-only records.
 */

(function () {
  "use strict";

  function formatDateDisplay(isoStr) {
    if (!isoStr) return "—";
    const parsed = new Date(String(isoStr).slice(0, 10) + "T00:00:00");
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
    if (hrs < 48) return "Expires in " + hrs + "h";
    return "Expires in " + Math.round(hrs / 24) + "d";
  }

  document.addEventListener("DOMContentLoaded", async function () {
    const textToggle = document.getElementById("ext-text-toggle");
    if (textToggle) {
      textToggle.addEventListener("click", function () {
        const enabled = document.documentElement.classList.toggle("large-text");
        textToggle.setAttribute("aria-pressed", String(enabled));
        textToggle.textContent = enabled ? "A Standard Text" : "A+ Larger Text";
      });
    }

    const errorCard = document.getElementById("ext-error-card");
    const errorBadge = document.getElementById("ext-error-badge");
    const errorTitleEl = document.getElementById("ext-error-title");
    const errorMsgEl = document.getElementById("ext-error-message");
    const headerSubtitle = document.getElementById("ext-header-subtitle");
    const contentWrap = document.getElementById("ext-report-content");
    const scanModalEl = document.getElementById("ext-scan-modal");
    const repModalEl = document.getElementById("ext-report-modal");
    const expiryBadge = document.getElementById("ext-expiry-badge");
    const permBadge = document.getElementById("ext-permission-badge");
    const pdfBtn = document.getElementById("ext-pdf-btn");

    const params = new URLSearchParams(window.location.search);
    const token = (params.get("token") || "").trim();

    function classifyDenial(msg) {
      const lower = String(msg || "").toLowerCase();
      if (lower.indexOf("revoked") !== -1) {
        return {
          statusBadge: "Link Revoked",
          title: "Share Link Revoked by Patient"
        };
      }
      if (lower.indexOf("expired") !== -1) {
        return {
          statusBadge: "Link Expired",
          title: "Share Link Has Expired"
        };
      }
      if (lower.indexOf("disabled") !== -1) {
        return {
          statusBadge: "Sharing Disabled",
          title: "External Sharing Disabled by Patient"
        };
      }
      return {
        statusBadge: "Invalid Link",
        title: "Invalid or Unrecognized Share Link"
      };
    }

    function showError(msg) {
      const info = classifyDenial(msg);
      if (expiryBadge) {
        expiryBadge.textContent = info.statusBadge;
        expiryBadge.className = "badge badge-danger";
      }
      if (permBadge) permBadge.hidden = true;
      if (pdfBtn) pdfBtn.hidden = true;
      if (headerSubtitle) {
        headerSubtitle.textContent = "External medical record access blocked • No patient data disclosed";
      }
      if (errorBadge) errorBadge.textContent = info.statusBadge;
      if (errorTitleEl) errorTitleEl.textContent = info.title;
      if (errorMsgEl) errorMsgEl.textContent = msg;
      if (errorCard) errorCard.hidden = false;

      // Remove empty report shell and modals completely so zero report structure or blank fields remain
      if (contentWrap) contentWrap.remove();
      if (scanModalEl) scanModalEl.remove();
      if (repModalEl) repModalEl.remove();
    }

    if (!token) {
      showError("No external sharing token was provided in this link.");
      return;
    }

    let data = null;
    try {
      const res = await fetch("/api/external/report?token=" + encodeURIComponent(token), {
        cache: "no-store"
      });
      let payload = null;
      try {
        payload = await res.json();
      } catch (_) {
        payload = null;
      }
      if (!res.ok || !payload || !payload.patient) {
        showError((payload && payload.detail) || "This external share link is invalid, expired, or revoked.");
        return;
      }
      data = payload;
    } catch (_) {
      showError("Could not verify this share link with the Aarogya server.");
      return;
    }

    // Valid authorised share loaded
    contentWrap.hidden = false;
    expiryBadge.textContent = formatExpiryRemaining(data.share.expires_at);
    permBadge.textContent = data.share.allow_pdf_download
      ? "View & Print PDF Permitted"
      : "View Only (PDF Download Disabled)";

    if (pdfBtn) {
      pdfBtn.hidden = false;
      if (!data.share.allow_pdf_download) {
        pdfBtn.disabled = true;
        pdfBtn.textContent = "PDF Disabled by Patient";
      } else {
        pdfBtn.addEventListener("click", async function () {
          try {
            const logRes = await fetch("/api/external/log-pdf?token=" + encodeURIComponent(token), { method: "POST" });
            if (logRes.ok) window.print();
          } catch (_) {}
        });
      }
    }

    document.getElementById("ext-header-subtitle").textContent =
      "Shared with: " + data.share.label + " • Valid until " + formatDateTimeDisplay(data.share.expires_at);
    document.getElementById("ext-share-label").textContent =
      "Read-only consultation packet (" + data.share.label + ")";

    document.getElementById("ext-p-name").textContent = data.patient.full_name;
    document.getElementById("ext-p-age").textContent = data.patient.age_dob || "—";
    document.getElementById("ext-p-gender").textContent = data.patient.gender || "—";
    document.getElementById("ext-p-blood").textContent = data.patient.blood_group || "—";

    // AI Summary
    const sumCard = document.getElementById("ext-summary-card");
    if (!data.share.permissions.summary) {
      sumCard.hidden = true;
    } else {
      document.getElementById("ext-ai-summary").textContent = data.ai_summary;
    }

    // 9-Section Medical History
    const histCard = document.getElementById("ext-history-card");
    const histList = document.getElementById("ext-history-list");
    if (!data.share.permissions.history) {
      histCard.hidden = true;
    } else {
      histList.textContent = "";
      data.history_sections.forEach(function (sec) {
        const div = document.createElement("div");
        div.className = "card";
        div.style.backgroundColor = sec.saved && !sec.special_answer ? "var(--bg)" : "var(--gold-soft)";
        div.style.boxShadow = "none";
        div.innerHTML =
          '<div style="display:flex;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.35rem;">' +
          '  <strong class="eh-title"></strong><span class="badge"></span>' +
          '</div>' +
          '<p class="eh-content" style="margin:0 0 0.25rem;"></p>' +
          '<span class="form-hint eh-meta"></span>';
        div.querySelector(".eh-title").textContent = sec.section_order + ". " + sec.section_title;
        const badge = div.querySelector(".badge");
        badge.textContent = sec.special_answer || (sec.saved ? "Patient Provided" : "Not Recorded");
        badge.className = "badge " + (sec.saved && !sec.special_answer ? "badge-teal" : "badge-gold");
        div.querySelector(".eh-content").textContent = sec.content || "No information entered by patient.";
        div.querySelector(".eh-meta").textContent = "Source: " + sec.source + " • Updated: " + sec.updated_at;
        histList.appendChild(div);
      });
    }

    // Scan Zoom Modal & Report Modal
    const scanModal = document.getElementById("ext-scan-modal");
    const scanTitle = document.getElementById("ext-scan-modal-title");
    const scanCanvas = document.getElementById("ext-scan-canvas");
    const scanMeta = document.getElementById("ext-scan-modal-meta");
    const zoomLabel = document.getElementById("ext-zoom-label");
    let zoom = 100;

    function updateZoom() {
      const img = scanCanvas.querySelector("img");
      if (img) img.style.transform = "scale(" + (zoom / 100).toFixed(2) + ")";
      zoomLabel.textContent = zoom + "%";
    }

    document.getElementById("ext-zoom-in").addEventListener("click", function () { if (zoom < 250) { zoom += 25; updateZoom(); } });
    document.getElementById("ext-zoom-out").addEventListener("click", function () { if (zoom > 50) { zoom -= 25; updateZoom(); } });
    document.getElementById("ext-scan-close").addEventListener("click", function () { scanModal.hidden = true; });
    scanModal.addEventListener("click", function (e) { if (e.target === scanModal) scanModal.hidden = true; });

    const repModal = document.getElementById("ext-report-modal");
    const repBody = document.getElementById("ext-rep-body");
    document.getElementById("ext-rep-close").addEventListener("click", function () { repModal.hidden = true; });
    repModal.addEventListener("click", function (e) { if (e.target === repModal) repModal.hidden = true; });

    // Diagnostic Investigations
    const diagCard = document.getElementById("ext-diagnostics-card");
    const diagList = document.getElementById("ext-diagnostics-list");
    if (!data.share.permissions.diagnostics) {
      diagCard.hidden = true;
    } else {
      diagList.textContent = "";
      if (data.diagnostics.length === 0) {
        diagList.innerHTML = '<p class="form-hint">No diagnostic investigations recorded.</p>';
      } else {
        data.diagnostics.forEach(function (rec) {
          const card = document.createElement("div");
          card.className = "scan-preview-card";
          card.innerHTML =
            '<div class="scan-thumb-area"></div>' +
            '<div class="scan-preview-body">' +
            '  <strong class="ed-title"></strong>' +
            '  <span class="form-hint ed-dates"></span>' +
            '  <span class="form-hint ed-uploaded"></span>' +
            '  <span class="form-hint ed-hosp"></span>' +
            '  <div class="no-print" style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-top:0.35rem;">' +
            '    <button type="button" class="btn btn-primary btn-sm ed-zoom-btn" hidden>Zoom Scan</button>' +
            '    <button type="button" class="btn btn-outline btn-sm ed-rep-btn">Report &amp; Findings</button>' +
            '    <a class="btn btn-navy btn-sm ed-orig-link" href="" target="_blank" rel="noopener" hidden>Original File</a>' +
            "  </div>" +
            "</div>";

          const thumb = card.querySelector(".scan-thumb-area");
          const zoomBtn = card.querySelector(".ed-zoom-btn");
          if (rec.preview_url) {
            const img = document.createElement("img");
            img.src = rec.preview_url;
            img.alt = rec.modality + " preview";
            thumb.appendChild(img);
            zoomBtn.hidden = false;
            zoomBtn.addEventListener("click", function () {
              zoom = 100;
              scanTitle.textContent = rec.modality + " — " + rec.body_part;
              scanCanvas.innerHTML = "";
              const bigImg = document.createElement("img");
              bigImg.src = rec.preview_url;
              bigImg.alt = rec.modality;
              scanCanvas.appendChild(bigImg);
              updateZoom();
              scanMeta.textContent =
                "Scan Date: " + formatDateDisplay(rec.scan_date) +
                " • Uploaded: " + formatDateTimeDisplay(rec.uploaded_at) +
                " • Centre: " + (rec.hospital || "Not specified") +
                " (Non-diagnostic preview only)";
              scanModal.hidden = false;
            });
          } else {
            thumb.innerHTML = '<div style="padding:1.25rem;background:#102437;color:#DCEAF6;text-align:center;font-size:0.84rem;">' + rec.modality + "</div>";
          }

          card.querySelector(".ed-title").textContent = rec.modality + " — " + rec.body_part;
          card.querySelector(".ed-dates").textContent = "Scan: " + formatDateDisplay(rec.scan_date) + " • Report: " + formatDateDisplay(rec.report_date);
          card.querySelector(".ed-uploaded").textContent = "Uploaded: " + formatDateTimeDisplay(rec.uploaded_at);
          card.querySelector(".ed-hosp").textContent = (rec.hospital || "Centre not specified") + " • " + rec.file_name + " (" + rec.file_size + ")";

          card.querySelector(".ed-rep-btn").addEventListener("click", async function () {
            try {
              const r = await fetch(rec.report_file_url);
              const rep = await r.json();
              repBody.innerHTML =
                '<p style="margin:0 0 0.45rem;"><strong>Investigation:</strong> <span id="er-inv"></span></p>' +
                '<p style="margin:0 0 0.45rem;"><strong>Centre:</strong> <span id="er-hosp"></span></p>' +
                '<p style="margin:0 0 0.45rem;"><strong>Scan / Report Date:</strong> <span id="er-dates"></span></p>' +
                '<p style="margin:0 0 0.65rem;"><strong>Uploaded:</strong> <span id="er-up"></span></p>' +
                '<div class="card" style="background:var(--bg);box-shadow:none;"><strong>Findings:</strong><p id="er-find" style="margin:0.35rem 0 0;"></p></div>' +
                '<div id="er-pdf-slot" style="margin-top:0.85rem;"></div>';
              document.getElementById("er-inv").textContent = rep.investigation;
              document.getElementById("er-hosp").textContent = rep.hospital || "Not specified";
              document.getElementById("er-dates").textContent = formatDateDisplay(rep.scanDate) + " / " + formatDateDisplay(rep.reportDate);
              document.getElementById("er-up").textContent = formatDateTimeDisplay(rep.uploadedAt);
              document.getElementById("er-find").textContent = rep.findings || "No findings recorded.";
              if (rep.hasStoredPdf && rep.rawPdfUrl) {
                const a = document.createElement("a");
                a.href = rep.rawPdfUrl;
                a.target = "_blank";
                a.rel = "noopener";
                a.className = "btn btn-primary btn-sm";
                a.textContent = "Open Attached PDF Report";
                document.getElementById("er-pdf-slot").appendChild(a);
              }
              repModal.hidden = false;
            } catch (_) {}
          });

          const origLink = card.querySelector(".ed-orig-link");
          if (rec.original_file_url) {
            origLink.hidden = false;
            origLink.href = rec.original_file_url;
          }

          diagList.appendChild(card);
        });
      }
    }

    // Uploaded Documents
    const docsCard = document.getElementById("ext-documents-card");
    const docsBody = document.getElementById("ext-documents-body");
    if (!data.share.permissions.documents) {
      docsCard.hidden = true;
    } else {
      docsBody.textContent = "";
      if (data.documents.length === 0) {
        docsBody.innerHTML = '<tr><td colspan="5" class="form-hint">No medical documents recorded.</td></tr>';
      } else {
        data.documents.forEach(function (doc) {
          const tr = document.createElement("tr");
          tr.innerHTML =
            '<td><strong class="ed-fn"></strong><br /><span class="form-hint ed-sz"></span></td>' +
            '<td class="ed-cat"></td>' +
            '<td class="ed-dt"></td>' +
            '<td class="ed-txt"></td>' +
            '<td class="no-print"><a class="btn btn-outline btn-sm" href="" target="_blank" rel="noopener">Open</a></td>';
          tr.querySelector(".ed-fn").textContent = doc.file_name;
          tr.querySelector(".ed-sz").textContent = doc.file_size + " • " + doc.ocr_status;
          tr.querySelector(".ed-cat").textContent = doc.category;
          tr.querySelector(".ed-dt").innerHTML = formatDateDisplay(doc.doc_date) + '<br /><span class="form-hint">Uploaded: ' + formatDateTimeDisplay(doc.uploaded_at) + "</span>";
          tr.querySelector(".ed-txt").textContent = doc.ocr_text;
          tr.querySelector("a").href = doc.file_url;
          docsBody.appendChild(tr);
        });
      }
    }

    // Doctor Verification Notes
    const notesWrap = document.getElementById("ext-doctor-notes");
    notesWrap.textContent = "";
    if (!data.doctor_notes || data.doctor_notes.length === 0) {
      notesWrap.innerHTML = '<p class="form-hint" style="margin:0;">No clinician verification notes recorded yet.</p>';
    } else {
      data.doctor_notes.forEach(function (n) {
        const div = document.createElement("div");
        div.className = "card";
        div.style.backgroundColor = "var(--bg)";
        div.style.boxShadow = "none";
        div.innerHTML =
          '<div style="display:flex;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.35rem;">' +
          '  <strong class="en-doc"></strong><span class="badge badge-teal en-st"></span>' +
          '</div>' +
          '<p class="en-txt" style="margin:0 0 0.25rem;white-space:pre-line;"></p>' +
          '<span class="form-hint en-dt"></span>';
        div.querySelector(".en-doc").textContent = n.doctor_name;
        div.querySelector(".en-st").textContent = n.verification_status;
        div.querySelector(".en-txt").textContent = n.consultation_notes;
        div.querySelector(".en-dt").textContent = "Reviewed: " + formatDateTimeDisplay(n.reviewed_at);
        notesWrap.appendChild(div);
      });
    }
  });
})();
