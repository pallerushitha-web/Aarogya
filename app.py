"""
Aarogya — FastAPI Application Server (Patient + Doctor Portal Integration)
Serves the frontend pages and provides role-based authenticated APIs backed by
SQLite (`aarogya.db`) with consent, expiry, revocation, file validation, and
protected medical file delivery.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import mimetypes
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from email.parser import BytesParser
from email.policy import default as email_default_policy
from pathlib import Path
from typing import Any
from urllib.parse import quote

from fastapi import Depends, FastAPI, HTTPException, Request, Response, status
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from pydantic import BaseModel, Field

from database import (
    BASE_DIR,
    HISTORY_SECTION_KEYS,
    PROTECTED_UPLOAD_DIR,
    get_connection,
    hash_password,
    hash_share_token,
    init_db,
    utc_now_iso,
    verify_password,
)
from qr_gen import generate_qr_svg

SESSION_COOKIE_NAME = "aarogya_session"
SESSION_TTL_HOURS = 12

ALLOWED_DOC_EXTS = {".pdf", ".jpg", ".jpeg", ".png"}
ALLOWED_DIAG_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".pdf", ".dcm", ".zip"}
MAX_DOC_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_DIAG_BYTES = 50 * 1024 * 1024  # 50 MB

PUBLIC_ROOT_FILES = {
    "index.html",
    "style.css",
    "script.js",
    "design-preview.html",
    "design-preview.css",
    "design-preview.js",
    "patient-portal.css",
    "patient-portal.js",
    "doctor-portal.css",
    "doctor-portal.js",
    "external-report.html",
    "external-report.js",
}

NO_CACHE_HEADERS = {
    "Cache-Control": "no-store, no-cache, must-revalidate",
    "Pragma": "no-cache",
}


def _get_or_create_secret() -> bytes:
    env_secret = os.environ.get("AAROGYA_SESSION_SECRET", "").strip()
    if env_secret:
        return env_secret.encode("utf-8")
    secret_file = BASE_DIR / "storage" / ".session_secret"
    secret_file.parent.mkdir(parents=True, exist_ok=True)
    if secret_file.exists():
        return secret_file.read_bytes().strip()
    raw = secrets.token_hex(32).encode("utf-8")
    secret_file.write_bytes(raw)
    return raw


APP_SECRET = _get_or_create_secret()


def _is_https_request(request: Request | None = None) -> bool:
    if os.environ.get("AAROGYA_FORCE_HTTPS", "").strip().lower() in {"1", "true", "yes"}:
        return True
    if request is None:
        return False
    xf_proto = request.headers.get("x-forwarded-proto", "").split(",")[0].strip().lower()
    if xf_proto == "https":
        return True
    if xf_proto == "http":
        return False
    return request.url.scheme.lower() == "https"


def _get_public_origin(request: Request) -> str:
    explicit = os.environ.get("AAROGYA_PUBLIC_BASE_URL", "").strip().rstrip("/")
    if explicit:
        return explicit
    scheme = "https" if _is_https_request(request) else request.url.scheme
    xf_host = request.headers.get("x-forwarded-host", "").split(",")[0].strip()
    host = xf_host or request.headers.get("host", "").strip()
    if host:
        return f"{scheme}://{host}"
    return str(request.base_url).rstrip("/")


def _sign_session(payload: dict[str, Any]) -> str:
    data = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    b64 = base64.urlsafe_b64encode(data).decode("ascii")
    sig = hmac.new(APP_SECRET, b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def _verify_session(token: str | None) -> dict[str, Any] | None:
    if not token or "." not in token:
        return None
    b64, sig = token.rsplit(".", 1)
    expected = hmac.new(APP_SECRET, b64.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        payload = json.loads(base64.urlsafe_b64decode(b64.encode("ascii")).decode("utf-8"))
        exp = datetime.fromisoformat(payload["exp"])
        if exp <= datetime.now(timezone.utc):
            return None
        return payload
    except Exception:
        return None


def _set_session_cookie(response: Response, user_row: Any, request: Request | None = None) -> None:
    exp = (datetime.now(timezone.utc) + timedelta(hours=SESSION_TTL_HOURS)).isoformat()
    token = _sign_session(
        {
            "uid": user_row["id"],
            "role": user_row["role"],
            "name": user_row["full_name"],
            "exp": exp,
        }
    )
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        secure=_is_https_request(request),
        max_age=SESSION_TTL_HOURS * 3600,
        path="/",
    )


def get_current_user(request: Request) -> dict[str, Any]:
    token = request.cookies.get(SESSION_COOKIE_NAME)
    payload = _verify_session(token)
    if not payload:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")
    with get_connection() as conn:
        user = conn.execute("SELECT * FROM users WHERE id = ?", (payload["uid"],)).fetchone()
    if not user or user["role"] != payload["role"]:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid session.")
    return dict(user)


def require_doctor(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    if user["role"] != "doctor":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Doctor account required.")
    return user


def require_patient(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    if user["role"] != "patient":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Patient account required.")
    return user


def _is_share_active(share_row: Any) -> tuple[bool, str]:
    if not share_row:
        return False, "No share record found"
    if int(share_row["revoked"]) == 1:
        return False, "Revoked by patient"
    try:
        exp = datetime.fromisoformat(share_row["expires_at"])
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp <= datetime.now(timezone.utc):
            return False, "Expired"
    except Exception:
        return False, "Invalid expiry"
    return True, "Active"


def log_denied_access(doctor_id: str, patient_id: str, action: str, reason: str) -> None:
    try:
        with get_connection() as log_conn:
            doc = log_conn.execute("SELECT full_name FROM users WHERE id = ?", (doctor_id,)).fetchone()
            pat = log_conn.execute("SELECT full_name FROM users WHERE id = ?", (patient_id,)).fetchone()
            log_conn.execute(
                """
                INSERT INTO access_logs (doctor_id, doctor_name, patient_id, patient_name, action, access_channel, share_id, permission_status, accessed_at)
                VALUES (?, ?, ?, ?, ?, 'Doctor Portal', '', ?, ?)
                """,
                (
                    doctor_id,
                    doc["full_name"] if doc else doctor_id,
                    patient_id,
                    pat["full_name"] if pat else patient_id,
                    action,
                    f"Denied ({reason})",
                    utc_now_iso(),
                ),
            )
    except Exception:
        pass


def verify_doctor_patient_access(conn: Any, doctor_id: str, patient_id: str) -> dict[str, Any]:
    consent = conn.execute(
        "SELECT * FROM patient_consent_settings WHERE patient_id = ?",
        (patient_id,),
    ).fetchone()
    if not consent or int(consent["explicit_confirmation"]) != 1:
        log_denied_access(doctor_id, patient_id, "Blocked patient record access", "Consent Disabled")
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Patient consent settings do not permit external sharing.",
        )

    shares = conn.execute(
        "SELECT * FROM record_shares WHERE patient_id = ? AND doctor_id = ? ORDER BY created_at DESC",
        (patient_id, doctor_id),
    ).fetchall()

    for sh in shares:
        ok, _ = _is_share_active(sh)
        if ok:
            return dict(sh)

    reason = "Revoked" if any(int(s["revoked"]) == 1 for s in shares) else ("Expired" if shares else "No Share")
    log_denied_access(doctor_id, patient_id, "Blocked patient record access", reason)
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Access denied: Patient sharing permission is missing, revoked, or expired.",
    )


def log_doctor_access(
    conn: Any,
    doctor: dict[str, Any],
    patient_id: str,
    patient_name: str,
    action: str,
    share_id: str = "",
    permission_status: str = "Active",
    channel: str = "Doctor Portal",
) -> None:
    conn.execute(
        """
        INSERT INTO access_logs (doctor_id, doctor_name, patient_id, patient_name, action, access_channel, share_id, permission_status, accessed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            doctor["id"],
            doctor["full_name"],
            patient_id,
            patient_name,
            action,
            channel,
            share_id,
            permission_status,
            utc_now_iso(),
        ),
    )


def _format_bytes(num_bytes: int) -> str:
    if num_bytes < 1024:
        return f"{num_bytes} B"
    if num_bytes < 1024 * 1024:
        return f"{round(num_bytes / 1024)} KB"
    return f"{num_bytes / (1024 * 1024):.1f} MB"


async def _parse_multipart_form(request: Request) -> tuple[dict[str, str], dict[str, tuple[str, str, bytes]]]:
    content_type = request.headers.get("content-type", "")
    if "multipart/form-data" not in content_type.lower():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Expected multipart/form-data upload.")
    body = await request.body()
    if len(body) > MAX_DIAG_BYTES + 2 * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Request payload too large.")
    header_bytes = f"Content-Type: {content_type}\r\nMIME-Version: 1.0\r\n\r\n".encode("latin-1")
    msg = BytesParser(policy=email_default_policy).parsebytes(header_bytes + body)
    fields: dict[str, str] = {}
    files: dict[str, tuple[str, str, bytes]] = {}
    for part in msg.iter_parts():
        name = part.get_param("name", header="content-disposition")
        if not name:
            continue
        filename = part.get_filename()
        raw_bytes = part.get_payload(decode=True) or b""
        if filename is not None:
            if filename:
                files[name] = (filename, part.get_content_type() or "application/octet-stream", raw_bytes)
        else:
            fields[name] = raw_bytes.decode("utf-8", errors="replace")
    return fields, files


def _save_validated_bytes(
    filename: str,
    content_type: str,
    content: bytes,
    allowed_exts: set[str],
    max_bytes: int,
) -> tuple[str, str, str, str]:
    orig_name = Path(filename or "upload.bin").name
    ext = Path(orig_name).suffix.lower()
    if ext not in allowed_exts:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(allowed_exts))}",
        )
    if len(content) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File exceeds maximum allowed size ({_format_bytes(max_bytes)}).",
        )
    safe_name = f"{uuid.uuid4().hex}{ext}"
    dest = (PROTECTED_UPLOAD_DIR / safe_name).resolve()
    if not str(dest).startswith(str(PROTECTED_UPLOAD_DIR.resolve())):
        raise HTTPException(status_code=400, detail="Invalid file path.")
    dest.write_bytes(content)
    mime = content_type or mimetypes.guess_type(orig_name)[0] or "application/octet-stream"
    return orig_name, _format_bytes(len(content)), mime, safe_name


def _build_patient_ai_summary(profile_row: Any, history_rows: list[Any], docs: list[Any], diags: list[Any]) -> str:
    by_key = {r["section_key"]: dict(r) for r in history_rows}
    cc = by_key.get("presentingComplaints", {}).get("content") or "Not entered"
    hpi = by_key.get("presentIllness", {}).get("content") or "Not entered"
    pmh = by_key.get("pastMedical", {}).get("content") or "Not entered"
    psh = by_key.get("pastSurgical", {}).get("content") or "Not entered"
    meds = by_key.get("drugHistory", {}).get("content") or "Not entered"
    allergy = by_key.get("allergyHistory", {}).get("content") or "Not entered"
    missing = [r["section_title"] for r in history_rows if not r["saved"] or r["special_answer"]]

    lines = [
        f"Patient: {profile_row['full_name']} ({profile_row['age_dob']}, {profile_row['gender']}).",
        f"Presenting Complaints: {cc}",
        f"History of Present Illness: {hpi}",
        f"Past Medical / Surgical: {pmh} | {psh}",
        f"Medications: {meds}",
        f"Allergies: {allergy}",
        f"Records Linked: {len(docs)} uploaded document(s), {len(diags)} diagnostic investigation(s).",
    ]
    if missing:
        lines.append(f"Gaps / Marked Unknown: {', '.join(missing)}.")
    return "\n".join(lines)


# ============================================================================
# Pydantic Schemas
# ============================================================================
class LoginPayload(BaseModel):
    identifier: str = Field(..., min_length=1)
    password: str = Field(..., min_length=1)


class RegisterPayload(BaseModel):
    full_name: str = Field(..., min_length=2)
    age_dob: str = Field(..., min_length=1)
    contact: str = Field(..., min_length=4)
    language: str = "English"
    setup_mode: str = "Self-managed by patient"
    password: str = Field(..., min_length=6)


class ProfileUpdatePayload(BaseModel):
    full_name: str = Field(..., min_length=1)
    age_dob: str = ""
    gender: str = ""
    blood_group: str = ""
    emergency_contact: str = ""
    language: str = "English"
    assisted_mode: bool = False
    offline_drafts: bool = True


class HistorySectionPayload(BaseModel):
    content: str = ""
    special_answer: str = ""
    source: str = "Patient Entry"


class OcrUpdatePayload(BaseModel):
    ocr_text: str
    ocr_status: str = "Patient Verified"


class DiagnosticEditPayload(BaseModel):
    modality: str
    body_part: str
    scan_date: str
    report_date: str = ""
    hospital: str = ""
    referring_doctor: str = ""
    findings: str = ""
    associated_report_name: str = ""


class ShareCreatePayload(BaseModel):
    doctor_id: str = "DOC-AK-01"
    scope_history: bool = True
    scope_summary: bool = True
    scope_documents: bool = True
    scope_diagnostics: bool = True
    scope_original_scans: bool = False
    allow_pdf_download: bool = False
    expiry_hours: int = 24


class ExternalShareCreatePayload(BaseModel):
    label: str = "Consulting Doctor (External)"
    scope_history: bool = True
    scope_summary: bool = True
    scope_documents: bool = True
    scope_diagnostics: bool = True
    scope_original_scans: bool = False
    allow_pdf_download: bool = False
    expiry_hours: int = 24


class ConsentUpdatePayload(BaseModel):
    explicit_confirmation: bool
    external_doctor_links: bool
    audit_logging: bool
    shared_computer_warning: bool


class DoctorNotePayload(BaseModel):
    consultation_notes: str = ""
    section_reviews: dict[str, Any] = {}
    verification_status: str = "Verified"


class ActionLogPayload(BaseModel):
    action: str


# ============================================================================
# FastAPI App & Startup
# ============================================================================
app = FastAPI(title="Aarogya Healthcare Platform API", version="0.3.0")


@app.on_event("startup")
def on_startup() -> None:
    init_db()


# ============================================================================
# Authentication Endpoints
# ============================================================================
@app.post("/api/auth/doctor/login")
def doctor_login(payload: LoginPayload, response: Response, request: Request) -> dict[str, Any]:
    ident = payload.identifier.strip().lower()
    with get_connection() as conn:
        user = conn.execute(
            "SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(registration_no) = ? OR LOWER(id) = ?",
            (ident, ident, ident),
        ).fetchone()
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid clinician credentials.")
    if user["role"] != "doctor":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Only authorised doctor accounts can access the Doctor Portal.",
        )
    _set_session_cookie(response, user, request)
    return {
        "id": user["id"],
        "full_name": user["full_name"],
        "email": user["email"],
        "specialty": user["specialty"],
        "registration_no": user["registration_no"],
        "role": user["role"],
    }


@app.post("/api/auth/patient/login")
def patient_login(payload: LoginPayload, response: Response, request: Request) -> dict[str, Any]:
    ident = payload.identifier.strip().lower()
    with get_connection() as conn:
        user = conn.execute(
            """
            SELECT u.* FROM users u
            LEFT JOIN patient_profiles p ON p.patient_id = u.id
            WHERE LOWER(u.email) = ? OR LOWER(u.id) = ? OR LOWER(p.phone) = ?
            """,
            (ident, ident, ident),
        ).fetchone()
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid patient credentials.")
    if user["role"] != "patient":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Please use a patient account here.")
    _set_session_cookie(response, user, request)
    return {"id": user["id"], "full_name": user["full_name"], "role": user["role"]}


@app.post("/api/auth/patient/register")
def patient_register(payload: RegisterPayload, response: Response, request: Request) -> dict[str, Any]:
    contact = payload.contact.strip().lower()
    new_id = f"ARG-P-{secrets.randbelow(9000) + 1000}"
    now_iso = utc_now_iso()
    email_val = contact if "@" in contact else f"{new_id.lower()}@patient.aarogya.local"
    with get_connection() as conn:
        existing = conn.execute("SELECT id FROM users WHERE LOWER(email) = ?", (email_val,)).fetchone()
        if existing:
            raise HTTPException(status_code=400, detail="An account with this email already exists.")
        conn.execute(
            "INSERT INTO users (id, email, password_hash, role, full_name, created_at) VALUES (?, ?, ?, 'patient', ?, ?)",
            (new_id, email_val, hash_password(payload.password), payload.full_name.strip(), now_iso),
        )
        conn.execute(
            "INSERT INTO patient_profiles VALUES (?, ?, '', '', ?, '', ?, ?, ?, 1)",
            (
                new_id,
                payload.age_dob.strip(),
                payload.contact.strip(),
                payload.language,
                payload.setup_mode,
                1 if payload.setup_mode != "Self-managed by patient" else 0,
            ),
        )
        conn.execute("INSERT INTO patient_consent_settings VALUES (?, 1, 1, 1, 1)", (new_id,))
        for key, order, title in HISTORY_SECTION_KEYS:
            conn.execute(
                "INSERT INTO medical_history_sections VALUES (?, ?, ?, ?, '', '', 'Patient Entry', 'Not saved yet', 0)",
                (new_id, key, order, title),
            )
        user = conn.execute("SELECT * FROM users WHERE id = ?", (new_id,)).fetchone()
    _set_session_cookie(response, user, request)
    return {"id": user["id"], "full_name": user["full_name"], "role": "patient"}


@app.post("/api/auth/logout")
def logout(response: Response, request: Request) -> dict[str, str]:
    response.delete_cookie(
        SESSION_COOKIE_NAME,
        path="/",
        httponly=True,
        samesite="lax",
        secure=_is_https_request(request),
    )
    return {"status": "signed_out"}


@app.get("/api/auth/me")
def auth_me(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return {
        "id": user["id"],
        "full_name": user["full_name"],
        "email": user["email"],
        "role": user["role"],
        "specialty": user.get("specialty", ""),
        "registration_no": user.get("registration_no", ""),
    }


# ============================================================================
# Patient Portal Connected Endpoints
# ============================================================================
@app.get("/api/patient/doctors")
def list_registered_doctors(user: dict[str, Any] = Depends(require_patient)) -> list[dict[str, str]]:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT id, full_name, specialty, registration_no FROM users WHERE role = 'doctor' ORDER BY full_name"
        ).fetchall()
    return [dict(r) for r in rows]


@app.get("/api/patient/state")
def get_patient_state(response: Response, user: dict[str, Any] = Depends(require_patient)) -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    pid = user["id"]
    with get_connection() as conn:
        prof = conn.execute(
            """
            SELECT u.id, u.email, u.full_name, p.*
            FROM users u JOIN patient_profiles p ON p.patient_id = u.id
            WHERE u.id = ?
            """,
            (pid,),
        ).fetchone()
        hist_rows = conn.execute(
            "SELECT * FROM medical_history_sections WHERE patient_id = ? ORDER BY section_order",
            (pid,),
        ).fetchall()
        docs = conn.execute(
            "SELECT * FROM documents WHERE patient_id = ? ORDER BY doc_date DESC, created_at DESC",
            (pid,),
        ).fetchall()
        diags = conn.execute(
            "SELECT * FROM diagnostic_records WHERE patient_id = ? ORDER BY scan_date DESC, created_at DESC",
            (pid,),
        ).fetchall()
        shares = conn.execute(
            """
            SELECT s.*, u.full_name AS doctor_name, u.specialty AS doctor_specialty
            FROM record_shares s JOIN users u ON u.id = s.doctor_id
            WHERE s.patient_id = ? ORDER BY s.created_at DESC
            """,
            (pid,),
        ).fetchall()
        consent = conn.execute(
            "SELECT * FROM patient_consent_settings WHERE patient_id = ?",
            (pid,),
        ).fetchone()
        doc_notes = conn.execute(
            """
            SELECT n.*, COALESCE(u.specialty, '') AS doctor_specialty, COALESCE(u.registration_no, '') AS doctor_reg
            FROM doctor_notes n
            LEFT JOIN users u ON u.id = n.doctor_id
            WHERE n.patient_id = ?
            ORDER BY n.reviewed_at DESC
            """,
            (pid,),
        ).fetchall()
        doc_note = doc_notes[0] if doc_notes else None
        ext_shares = conn.execute(
            "SELECT * FROM external_shares WHERE patient_id = ? ORDER BY created_at DESC",
            (pid,),
        ).fetchall()
        logs = conn.execute(
            "SELECT * FROM access_logs WHERE patient_id = ? ORDER BY accessed_at DESC LIMIT 12",
            (pid,),
        ).fetchall()

    history_dict = {}
    for r in hist_rows:
        history_dict[r["section_key"]] = {
            "text": r["content"],
            "specialAnswer": r["special_answer"],
            "source": r["source"],
            "updatedAt": r["updated_at"],
            "saved": bool(r["saved"]),
        }

    formatted_shares = []
    for s in shares:
        active, status_text = _is_share_active(s)
        scopes = []
        if s["scope_history"]:
            scopes.append("9-Section History")
        if s["scope_summary"]:
            scopes.append("Verified Summary")
        if s["scope_documents"]:
            scopes.append("Documents")
        if s["scope_diagnostics"]:
            scopes.append("Diagnostics")
        if s["scope_original_scans"]:
            scopes.append("Original Scans")
        formatted_shares.append(
            {
                "id": s["id"],
                "code": s["share_code"],
                "doctorId": s["doctor_id"],
                "doctorName": s["doctor_name"],
                "scope": ", ".join(scopes),
                "expiry": s["expires_at"],
                "permission": "View & Download PDF" if s["allow_pdf_download"] else "View Only (No PDF Download)",
                "status": "Active" if active else status_text,
                "active": active,
                "createdAt": s["created_at"],
            }
        )

    return {
        "profile": {
            "name": prof["full_name"],
            "patientId": prof["id"],
            "ageDob": prof["age_dob"],
            "gender": prof["gender"],
            "bloodGroup": prof["blood_group"],
            "phone": prof["phone"],
            "email": prof["email"],
            "emergencyContact": prof["emergency_contact"],
            "language": prof["language"],
            "setupMode": prof["setup_mode"],
            "assistedMode": bool(prof["assisted_mode"]),
            "offlineDrafts": bool(prof["offline_drafts"]),
        },
        "history": history_dict,
        "documents": [
            {
                "id": d["id"],
                "fileName": d["file_name"],
                "fileSize": d["file_size"],
                "category": d["category"],
                "date": d["doc_date"],
                "ocrStatus": d["ocr_status"],
                "ocrText": d["ocr_text"],
                "source": d["source"],
            }
            for d in docs
        ],
        "diagnostics": [
            {
                "id": d["id"],
                "modality": d["modality"],
                "bodyPart": d["body_part"],
                "scanDate": d["scan_date"],
                "reportDate": d["report_date"],
                "hospital": d["hospital"],
                "referringDoctor": d["referring_doctor"],
                "findings": d["findings"],
                "fileName": d["file_name"],
                "fileSize": d["file_size"],
                "associatedReportName": d["associated_report_name"],
                "isLargeArchive": bool(d["is_large_archive"]),
                "previewUrl": (
                    f"/api/patient/diagnostics/{d['id']}/preview"
                    if d["stored_filename"] and d["mime_type"].startswith("image/")
                    else d["preview_url"]
                ),
                "isDemo": bool(d["is_demo"]),
            }
            for d in diags
        ],
        "shares": formatted_shares,
        "externalShares": [_format_external_share_row(s) for s in ext_shares],
        "consent": {
            "explicitConfirmation": bool(consent["explicit_confirmation"]),
            "externalDoctorLinks": bool(consent["external_doctor_links"]),
            "auditLogging": bool(consent["audit_logging"]),
            "sharedComputerWarning": bool(consent["shared_computer_warning"]),
        },
        "doctorNotes": [
            {
                "id": n["id"],
                "doctorId": n["doctor_id"],
                "clinicianName": n["doctor_name"],
                "specialty": n["doctor_specialty"],
                "registrationNo": n["doctor_reg"],
                "note": n["consultation_notes"],
                "sectionReviews": json.loads(n["section_reviews_json"] or "{}"),
                "status": n["verification_status"],
                "reviewedAt": n["reviewed_at"],
            }
            for n in doc_notes
        ],
        "doctorVerification": (
            {
                "status": doc_note["verification_status"],
                "clinicianName": doc_note["doctor_name"],
                "reviewedAt": doc_note["reviewed_at"],
                "note": doc_note["consultation_notes"],
            }
            if doc_note
            else {
                "status": "Awaiting Clinician Review",
                "clinicianName": "Not yet reviewed by an Aarogya clinician",
                "reviewedAt": "Pending",
                "note": "No clinician verification note recorded yet.",
            }
        ),
        "auditLog": [
            f"{l['accessed_at'][:16].replace('T', ' ')} — {l['doctor_name']}: {l['action']} ({l['permission_status']})"
            for l in logs
        ],
    }


@app.get("/api/patient/doctor-notes")
def get_patient_doctor_notes(response: Response, user: dict[str, Any] = Depends(require_patient)) -> list[dict[str, Any]]:
    response.headers["Cache-Control"] = "no-store"
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT n.*, COALESCE(u.specialty, '') AS doctor_specialty, COALESCE(u.registration_no, '') AS doctor_reg
            FROM doctor_notes n
            LEFT JOIN users u ON u.id = n.doctor_id
            WHERE n.patient_id = ?
            ORDER BY n.reviewed_at DESC
            """,
            (user["id"],),
        ).fetchall()
    return [
        {
            "id": n["id"],
            "doctorId": n["doctor_id"],
            "clinicianName": n["doctor_name"],
            "specialty": n["doctor_specialty"],
            "registrationNo": n["doctor_reg"],
            "note": n["consultation_notes"],
            "sectionReviews": json.loads(n["section_reviews_json"] or "{}"),
            "status": n["verification_status"],
            "reviewedAt": n["reviewed_at"],
        }
        for n in rows
    ]


@app.put("/api/patient/profile")
def update_patient_profile(payload: ProfileUpdatePayload, user: dict[str, Any] = Depends(require_patient)) -> dict[str, str]:
    with get_connection() as conn:
        conn.execute("UPDATE users SET full_name = ? WHERE id = ?", (payload.full_name.strip(), user["id"]))
        conn.execute(
            """
            UPDATE patient_profiles
            SET age_dob = ?, gender = ?, blood_group = ?, emergency_contact = ?, language = ?, assisted_mode = ?, offline_drafts = ?
            WHERE patient_id = ?
            """,
            (
                payload.age_dob,
                payload.gender,
                payload.blood_group,
                payload.emergency_contact,
                payload.language,
                1 if payload.assisted_mode else 0,
                1 if payload.offline_drafts else 0,
                user["id"],
            ),
        )
    return {"status": "saved"}


@app.put("/api/patient/history/{section_key}")
def update_history_section(
    section_key: str,
    payload: HistorySectionPayload,
    user: dict[str, Any] = Depends(require_patient),
) -> dict[str, str]:
    valid_keys = {k for k, _, _ in HISTORY_SECTION_KEYS}
    if section_key not in valid_keys:
        raise HTTPException(status_code=400, detail="Unknown medical history section.")
    today = datetime.now(timezone.utc).strftime("%d %b %Y")
    with get_connection() as conn:
        conn.execute(
            """
            UPDATE medical_history_sections
            SET content = ?, special_answer = ?, source = ?, updated_at = ?, saved = 1
            WHERE patient_id = ? AND section_key = ?
            """,
            (
                payload.content.strip() or payload.special_answer,
                payload.special_answer,
                payload.source,
                today,
                user["id"],
                section_key,
            ),
        )
    return {"status": "saved", "updatedAt": today}


@app.post("/api/patient/documents")
async def upload_patient_document(
    request: Request,
    user: dict[str, Any] = Depends(require_patient),
) -> dict[str, Any]:
    fields, files = await _parse_multipart_form(request)
    category = (fields.get("category") or "Other Clinical Document").strip()
    doc_date = (fields.get("doc_date") or "").strip()
    if not doc_date or "file" not in files:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Document date and file are required.")
    fname, ctype, raw_bytes = files["file"]
    orig_name, size_str, mime, safe_name = _save_validated_bytes(fname, ctype, raw_bytes, ALLOWED_DOC_EXTS, MAX_DOC_BYTES)
    doc_id = f"doc-{uuid.uuid4().hex[:8]}"
    ocr_placeholder = f"[Stored Safely] Automated OCR backend is not connected yet. Review and type values from {orig_name}."
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO documents (id, patient_id, file_name, file_size, mime_type, category, doc_date, ocr_status, ocr_text, source, stored_filename, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'Needs Review', ?, 'Patient Upload', ?, ?)
            """,
            (doc_id, user["id"], orig_name, size_str, mime, category, doc_date, ocr_placeholder, safe_name, utc_now_iso()),
        )
    return {"id": doc_id, "fileName": orig_name, "fileSize": size_str}


@app.put("/api/patient/documents/{doc_id}/ocr")
def update_document_ocr(
    doc_id: str,
    payload: OcrUpdatePayload,
    user: dict[str, Any] = Depends(require_patient),
) -> dict[str, str]:
    with get_connection() as conn:
        res = conn.execute(
            "UPDATE documents SET ocr_text = ?, ocr_status = ? WHERE id = ? AND patient_id = ?",
            (payload.ocr_text, payload.ocr_status, doc_id, user["id"]),
        )
        if res.rowcount == 0:
            raise HTTPException(status_code=404, detail="Document not found.")
    return {"status": "updated"}


@app.delete("/api/patient/documents/{doc_id}")
def delete_patient_document(doc_id: str, user: dict[str, Any] = Depends(require_patient)) -> dict[str, str]:
    with get_connection() as conn:
        conn.execute("DELETE FROM documents WHERE id = ? AND patient_id = ?", (doc_id, user["id"]))
    return {"status": "deleted"}


@app.post("/api/patient/diagnostics")
async def upload_patient_diagnostic(
    request: Request,
    user: dict[str, Any] = Depends(require_patient),
) -> dict[str, Any]:
    fields, files = await _parse_multipart_form(request)
    modality = (fields.get("modality") or "").strip()
    body_part = (fields.get("body_part") or "").strip()
    scan_date = (fields.get("scan_date") or "").strip()
    report_date = (fields.get("report_date") or "").strip()
    hospital = (fields.get("hospital") or "").strip()
    referring_doctor = (fields.get("referring_doctor") or "").strip()
    findings = (fields.get("findings") or "").strip()
    if not modality or not body_part or not scan_date:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Modality, body part, and scan date are required.")

    file_name = f"{modality.replace(' ', '_')}_Metadata_Entry.pdf"
    file_size = "Metadata only"
    mime = "application/pdf"
    safe_name = ""
    if "file" in files:
        fname, ctype, raw_bytes = files["file"]
        file_name, file_size, mime, safe_name = _save_validated_bytes(fname, ctype, raw_bytes, ALLOWED_DIAG_EXTS, MAX_DIAG_BYTES)

    assoc_name = ""
    assoc_stored = ""
    if "assoc_report" in files:
        afname, actype, araw = files["assoc_report"]
        assoc_name, _, _, assoc_stored = _save_validated_bytes(afname, actype, araw, ALLOWED_DOC_EXTS, MAX_DOC_BYTES)

    diag_id = f"diag-{uuid.uuid4().hex[:8]}"
    is_large = 1 if (modality in {"MRI", "CT Scan", "PET Scan"} or "MB" in file_size) else 0
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO diagnostic_records
            (id, patient_id, modality, body_part, scan_date, report_date, hospital, referring_doctor, findings, file_name, file_size, mime_type, stored_filename, associated_report_name, associated_report_stored, is_large_archive, preview_url, is_demo, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 0, ?)
            """,
            (
                diag_id,
                user["id"],
                modality,
                body_part.strip(),
                scan_date,
                report_date or scan_date,
                hospital.strip(),
                referring_doctor.strip(),
                findings.strip(),
                file_name,
                file_size,
                mime,
                safe_name,
                assoc_name,
                assoc_stored,
                is_large,
                utc_now_iso(),
            ),
        )
    return {"id": diag_id, "fileName": file_name}


@app.get("/api/patient/diagnostics/{diag_id}/preview")
def get_patient_diagnostic_preview(diag_id: str, user: dict[str, Any] = Depends(require_patient)) -> FileResponse:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM diagnostic_records WHERE id = ? AND patient_id = ?",
            (diag_id, user["id"]),
        ).fetchone()
    if not row or not row["stored_filename"]:
        raise HTTPException(status_code=404, detail="Stored image not found.")
    path = (PROTECTED_UPLOAD_DIR / row["stored_filename"]).resolve()
    if not path.exists() or not str(path).startswith(str(PROTECTED_UPLOAD_DIR.resolve())):
        raise HTTPException(status_code=404, detail="File missing.")
    return FileResponse(path, media_type=row["mime_type"], filename=row["file_name"])


@app.put("/api/patient/diagnostics/{diag_id}")
def edit_patient_diagnostic(
    diag_id: str,
    payload: DiagnosticEditPayload,
    user: dict[str, Any] = Depends(require_patient),
) -> dict[str, str]:
    with get_connection() as conn:
        res = conn.execute(
            """
            UPDATE diagnostic_records
            SET modality = ?, body_part = ?, scan_date = ?, report_date = ?, hospital = ?, referring_doctor = ?, findings = ?, associated_report_name = ?
            WHERE id = ? AND patient_id = ?
            """,
            (
                payload.modality,
                payload.body_part,
                payload.scan_date,
                payload.report_date or payload.scan_date,
                payload.hospital,
                payload.referring_doctor,
                payload.findings,
                payload.associated_report_name,
                diag_id,
                user["id"],
            ),
        )
        if res.rowcount == 0:
            raise HTTPException(status_code=404, detail="Diagnostic record not found.")
    return {"status": "updated"}


@app.delete("/api/patient/diagnostics/{diag_id}")
def delete_patient_diagnostic(diag_id: str, user: dict[str, Any] = Depends(require_patient)) -> dict[str, str]:
    with get_connection() as conn:
        conn.execute("DELETE FROM diagnostic_records WHERE id = ? AND patient_id = ?", (diag_id, user["id"]))
    return {"status": "deleted"}


@app.post("/api/patient/shares")
def create_patient_share(payload: ShareCreatePayload, user: dict[str, Any] = Depends(require_patient)) -> dict[str, Any]:
    with get_connection() as conn:
        doc = conn.execute("SELECT id, full_name FROM users WHERE id = ? AND role = 'doctor'", (payload.doctor_id,)).fetchone()
        if not doc:
            raise HTTPException(status_code=404, detail="Selected doctor account not found.")
        share_id = f"share-{uuid.uuid4().hex[:8]}"
        code = f"ARG-{secrets.token_hex(2).upper()}-LIVE"
        exp = (datetime.now(timezone.utc) + timedelta(hours=max(1, payload.expiry_hours))).replace(microsecond=0).isoformat()
        conn.execute(
            """
            INSERT INTO record_shares (id, patient_id, doctor_id, share_code, scope_history, scope_summary, scope_documents, scope_diagnostics, scope_original_scans, allow_pdf_download, expires_at, revoked, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (
                share_id,
                user["id"],
                payload.doctor_id,
                code,
                int(payload.scope_history),
                int(payload.scope_summary),
                int(payload.scope_documents),
                int(payload.scope_diagnostics),
                int(payload.scope_original_scans),
                int(payload.allow_pdf_download),
                exp,
                utc_now_iso(),
            ),
        )
        log_doctor_access(
            conn,
            {"id": doc["id"], "full_name": doc["full_name"]},
            user["id"],
            user["full_name"],
            f"Patient granted {payload.expiry_hours}h record share ({code})",
            share_id=share_id,
            permission_status="Active",
            channel="Patient Consent",
        )
    return {"id": share_id, "code": code, "expiresAt": exp}


@app.post("/api/patient/shares/{share_id}/revoke")
def revoke_patient_share(share_id: str, user: dict[str, Any] = Depends(require_patient)) -> dict[str, str]:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT s.*, u.full_name AS doctor_name FROM record_shares s JOIN users u ON u.id = s.doctor_id WHERE s.id = ? AND s.patient_id = ?",
            (share_id, user["id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Share grant not found.")
        conn.execute("UPDATE record_shares SET revoked = 1 WHERE id = ?", (share_id,))
        log_doctor_access(
            conn,
            {"id": row["doctor_id"], "full_name": row["doctor_name"]},
            user["id"],
            user["full_name"],
            f"Patient revoked share link ({row['share_code']})",
            share_id=share_id,
            permission_status="Revoked",
            channel="Patient Consent",
        )
    return {"status": "revoked"}


@app.put("/api/patient/consent")
def update_patient_consent(payload: ConsentUpdatePayload, user: dict[str, Any] = Depends(require_patient)) -> dict[str, str]:
    with get_connection() as conn:
        conn.execute(
            """
            UPDATE patient_consent_settings
            SET explicit_confirmation = ?, external_doctor_links = ?, audit_logging = ?, shared_computer_warning = ?
            WHERE patient_id = ?
            """,
            (
                int(payload.explicit_confirmation),
                int(payload.external_doctor_links),
                int(payload.audit_logging),
                int(payload.shared_computer_warning),
                user["id"],
            ),
        )
    return {"status": "updated"}


# ============================================================================
# Doctor Portal Endpoints (Authorised Role-Based + Consent-Enforced)
# ============================================================================
def _get_authorised_patient_rows(conn: Any, doctor_id: str) -> list[dict[str, Any]]:
    shares = conn.execute(
        """
        SELECT s.*, u.full_name, u.email, p.age_dob, p.gender, p.blood_group, c.explicit_confirmation
        FROM record_shares s
        JOIN users u ON u.id = s.patient_id
        JOIN patient_profiles p ON p.patient_id = u.id
        JOIN patient_consent_settings c ON c.patient_id = u.id
        WHERE s.doctor_id = ?
        ORDER BY s.created_at DESC
        """,
        (doctor_id,),
    ).fetchall()

    # Keep newest active share per patient (never show revoked/expired as accessible)
    by_patient: dict[str, dict[str, Any]] = {}
    for s in shares:
        if s["patient_id"] in by_patient:
            continue
        ok, status_text = _is_share_active(s)
        if not ok or int(s["explicit_confirmation"]) != 1:
            continue

        pid = s["patient_id"]
        note = conn.execute(
            "SELECT * FROM doctor_notes WHERE patient_id = ? AND doctor_id = ? ORDER BY reviewed_at DESC LIMIT 1",
            (pid, doctor_id),
        ).fetchone()
        cc_row = conn.execute(
            "SELECT content FROM medical_history_sections WHERE patient_id = ? AND section_key = 'presentingComplaints'",
            (pid,),
        ).fetchone()
        hist_saved = conn.execute(
            "SELECT COUNT(*) FROM medical_history_sections WHERE patient_id = ? AND saved = 1",
            (pid,),
        ).fetchone()[0]
        doc_count = conn.execute("SELECT COUNT(*) FROM documents WHERE patient_id = ?", (pid,)).fetchone()[0]
        diag_count = conn.execute("SELECT COUNT(*) FROM diagnostic_records WHERE patient_id = ?", (pid,)).fetchone()[0]

        by_patient[pid] = {
            "patient_id": pid,
            "full_name": s["full_name"],
            "age_dob": s["age_dob"],
            "gender": s["gender"],
            "blood_group": s["blood_group"],
            "primary_complaint": (cc_row["content"] if cc_row and cc_row["content"] else "Not recorded yet"),
            "share_id": s["id"],
            "share_code": s["share_code"],
            "share_status": status_text,
            "expires_at": s["expires_at"],
            "created_at": s["created_at"],
            "permissions": {
                "history": bool(s["scope_history"]),
                "summary": bool(s["scope_summary"]),
                "documents": bool(s["scope_documents"]),
                "diagnostics": bool(s["scope_diagnostics"]),
                "original_scans": bool(s["scope_original_scans"]),
                "allow_pdf_download": bool(s["allow_pdf_download"]),
            },
            "counts": {
                "history_saved": hist_saved,
                "documents": doc_count,
                "diagnostics": diag_count,
            },
            "verification_status": note["verification_status"] if note else "Awaiting Review",
            "reviewed_at": note["reviewed_at"] if note else None,
        }
    return list(by_patient.values())


@app.get("/api/doctor/dashboard")
def doctor_dashboard(doctor: dict[str, Any] = Depends(require_doctor)) -> dict[str, Any]:
    with get_connection() as conn:
        patients = _get_authorised_patient_rows(conn, doctor["id"])
        cutoff = datetime.now(timezone.utc) - timedelta(hours=48)
        new_shares = 0
        awaiting = 0
        reviewed = 0
        for p in patients:
            try:
                if datetime.fromisoformat(p["created_at"]) >= cutoff:
                    new_shares += 1
            except Exception:
                pass
            if p["verification_status"] == "Verified":
                reviewed += 1
            else:
                awaiting += 1

        logs = conn.execute(
            "SELECT * FROM access_logs WHERE doctor_id = ? ORDER BY accessed_at DESC LIMIT 8",
            (doctor["id"],),
        ).fetchall()

    return {
        "doctor": {
            "id": doctor["id"],
            "full_name": doctor["full_name"],
            "email": doctor["email"],
            "specialty": doctor["specialty"],
            "registration_no": doctor["registration_no"],
        },
        "stats": {
            "accessible_patients": len(patients),
            "new_shares": new_shares,
            "awaiting_review": awaiting,
            "recently_reviewed": reviewed,
        },
        "patients": patients,
        "recent_activity": [dict(l) for l in logs],
    }


@app.get("/api/doctor/patients")
def doctor_list_patients(q: str = "", doctor: dict[str, Any] = Depends(require_doctor)) -> list[dict[str, Any]]:
    with get_connection() as conn:
        patients = _get_authorised_patient_rows(conn, doctor["id"])
    query = q.strip().lower()
    if not query:
        return patients
    return [
        p
        for p in patients
        if query in p["patient_id"].lower() or query in p["full_name"].lower() or query in p["primary_complaint"].lower()
    ]


@app.get("/api/doctor/patients/{patient_id}")
def doctor_get_patient_record(
    patient_id: str,
    response: Response,
    context: str = "History Review",
    skip_log: int = 0,
    doctor: dict[str, Any] = Depends(require_doctor),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    with get_connection() as conn:
        share = verify_doctor_patient_access(conn, doctor["id"], patient_id)
        prof = conn.execute(
            """
            SELECT u.id, u.email, u.full_name, p.*
            FROM users u JOIN patient_profiles p ON p.patient_id = u.id
            WHERE u.id = ?
            """,
            (patient_id,),
        ).fetchone()
        if not prof:
            raise HTTPException(status_code=404, detail="Patient not found.")

        hist_rows = (
            conn.execute(
                "SELECT * FROM medical_history_sections WHERE patient_id = ? ORDER BY section_order",
                (patient_id,),
            ).fetchall()
            if share["scope_history"]
            else []
        )
        docs = (
            conn.execute(
                "SELECT * FROM documents WHERE patient_id = ? ORDER BY doc_date DESC, created_at DESC",
                (patient_id,),
            ).fetchall()
            if share["scope_documents"]
            else []
        )
        diags = (
            conn.execute(
                "SELECT * FROM diagnostic_records WHERE patient_id = ? ORDER BY scan_date DESC, created_at DESC",
                (patient_id,),
            ).fetchall()
            if share["scope_diagnostics"]
            else []
        )
        notes = conn.execute(
            "SELECT * FROM doctor_notes WHERE patient_id = ? ORDER BY reviewed_at DESC",
            (patient_id,),
        ).fetchall()

        perm_text = "View & PDF" if share["allow_pdf_download"] else "View Only"
        if skip_log != 1:
            log_doctor_access(
                conn,
                doctor,
                patient_id,
                prof["full_name"],
                f"Opened {context}",
                share_id=share["id"],
                permission_status=f"Active ({perm_text})",
            )

    ai_summary = (
        _build_patient_ai_summary(prof, hist_rows, docs, diags)
        if share["scope_summary"]
        else "AI-assisted summary was not included in this patient's sharing permissions."
    )

    return {
        "patient": {
            "id": prof["id"],
            "full_name": prof["full_name"],
            "age_dob": prof["age_dob"],
            "gender": prof["gender"],
            "blood_group": prof["blood_group"],
            "emergency_contact": prof["emergency_contact"],
            "language": prof["language"],
            "setup_mode": prof["setup_mode"],
        },
        "share": {
            "id": share["id"],
            "share_code": share["share_code"],
            "expires_at": share["expires_at"],
            "permissions": {
                "history": bool(share["scope_history"]),
                "summary": bool(share["scope_summary"]),
                "documents": bool(share["scope_documents"]),
                "diagnostics": bool(share["scope_diagnostics"]),
                "original_scans": bool(share["scope_original_scans"]),
                "allow_pdf_download": bool(share["allow_pdf_download"]),
            },
        },
        "history_sections": [dict(r) for r in hist_rows],
        "documents": [
            {
                "id": d["id"],
                "file_name": d["file_name"],
                "file_size": d["file_size"],
                "category": d["category"],
                "doc_date": d["doc_date"],
                "ocr_status": d["ocr_status"],
                "ocr_text": d["ocr_text"],
                "source": d["source"],
                "protected_file_url": f"/api/doctor/patients/{patient_id}/files/document/{d['id']}",
            }
            for d in docs
        ],
        "diagnostics": [
            {
                "id": d["id"],
                "modality": d["modality"],
                "body_part": d["body_part"],
                "scan_date": d["scan_date"],
                "report_date": d["report_date"],
                "hospital": d["hospital"],
                "referring_doctor": d["referring_doctor"],
                "findings": d["findings"],
                "file_name": d["file_name"],
                "file_size": d["file_size"],
                "associated_report_name": d["associated_report_name"],
                "is_large_archive": bool(d["is_large_archive"]),
                "is_demo": bool(d["is_demo"]),
                "preview_url": (
                    f"/api/doctor/patients/{patient_id}/files/diagnostic_preview/{d['id']}"
                    if (d["preview_url"] or (d["stored_filename"] and d["mime_type"].startswith("image/")))
                    else ""
                ),
                "original_file_url": (
                    f"/api/doctor/patients/{patient_id}/files/diagnostic_original/{d['id']}"
                    if share["scope_original_scans"]
                    else ""
                ),
                "report_file_url": f"/api/doctor/patients/{patient_id}/files/diagnostic_report/{d['id']}",
            }
            for d in diags
        ],
        "ai_summary": ai_summary,
        "doctor_notes": [
            {
                "id": n["id"],
                "doctor_id": n["doctor_id"],
                "doctor_name": n["doctor_name"],
                "consultation_notes": n["consultation_notes"],
                "section_reviews": json.loads(n["section_reviews_json"] or "{}"),
                "verification_status": n["verification_status"],
                "reviewed_at": n["reviewed_at"],
            }
            for n in notes
        ],
    }


@app.post("/api/doctor/patients/{patient_id}/notes")
def doctor_save_notes(
    patient_id: str,
    payload: DoctorNotePayload,
    doctor: dict[str, Any] = Depends(require_doctor),
) -> dict[str, Any]:
    allowed_statuses = {"Verified", "Needs Patient Clarification", "Pending Review"}
    if payload.verification_status not in allowed_statuses:
        raise HTTPException(status_code=400, detail="Invalid verification status.")

    with get_connection() as conn:
        share = verify_doctor_patient_access(conn, doctor["id"], patient_id)
        patient = conn.execute("SELECT full_name FROM users WHERE id = ?", (patient_id,)).fetchone()
        if not patient:
            raise HTTPException(status_code=404, detail="Patient not found.")

        note_id = f"note-{uuid.uuid4().hex[:8]}"
        now_iso = utc_now_iso()
        # Insert a new doctor note record without altering original patient history
        conn.execute(
            """
            INSERT INTO doctor_notes (id, patient_id, doctor_id, doctor_name, consultation_notes, section_reviews_json, verification_status, reviewed_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                note_id,
                patient_id,
                doctor["id"],
                doctor["full_name"],
                payload.consultation_notes.strip(),
                json.dumps(payload.section_reviews),
                payload.verification_status,
                now_iso,
            ),
        )
        log_doctor_access(
            conn,
            doctor,
            patient_id,
            patient["full_name"],
            f"Saved clinician verification ({payload.verification_status})",
            share_id=share["id"],
            permission_status="Active",
        )
    return {"id": note_id, "reviewed_at": now_iso, "verification_status": payload.verification_status}


@app.post("/api/doctor/patients/{patient_id}/log-action")
def doctor_log_action(
    patient_id: str,
    payload: ActionLogPayload,
    doctor: dict[str, Any] = Depends(require_doctor),
) -> dict[str, str]:
    with get_connection() as conn:
        share = verify_doctor_patient_access(conn, doctor["id"], patient_id)
        if "pdf" in payload.action.lower() and not share["allow_pdf_download"]:
            log_denied_access(doctor["id"], patient_id, "Blocked PDF download attempt", "View Only")
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="PDF download is disabled by the patient's sharing permissions.",
            )
        patient = conn.execute("SELECT full_name FROM users WHERE id = ?", (patient_id,)).fetchone()
        log_doctor_access(
            conn,
            doctor,
            patient_id,
            patient["full_name"] if patient else patient_id,
            payload.action,
            share_id=share["id"],
            permission_status="Active",
        )
    return {"status": "logged"}


@app.get("/api/doctor/patients/{patient_id}/files/{kind}/{item_id}")
def doctor_get_protected_file(
    patient_id: str,
    kind: str,
    item_id: str,
    raw: int = 0,
    doctor: dict[str, Any] = Depends(require_doctor),
) -> Response:
    with get_connection() as conn:
        share = verify_doctor_patient_access(conn, doctor["id"], patient_id)
        patient = conn.execute("SELECT full_name FROM users WHERE id = ?", (patient_id,)).fetchone()
        pname = patient["full_name"] if patient else patient_id

        if kind == "document":
            if not share["scope_documents"]:
                raise HTTPException(status_code=403, detail="Documents are not shared by the patient.")
            row = conn.execute("SELECT * FROM documents WHERE id = ? AND patient_id = ?", (item_id, patient_id)).fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Document not found.")
            log_doctor_access(conn, doctor, patient_id, pname, f"Accessed document {row['file_name']}", share["id"])
            if row["stored_filename"]:
                path = (PROTECTED_UPLOAD_DIR / row["stored_filename"]).resolve()
                if path.exists() and str(path).startswith(str(PROTECTED_UPLOAD_DIR.resolve())):
                    return FileResponse(path, media_type=row["mime_type"], filename=row["file_name"])
            return JSONResponse({"fileName": row["file_name"], "category": row["category"], "ocrText": row["ocr_text"], "syntheticDemo": True})

        if not share["scope_diagnostics"]:
            raise HTTPException(status_code=403, detail="Diagnostic records are not shared by the patient.")
        diag = conn.execute("SELECT * FROM diagnostic_records WHERE id = ? AND patient_id = ?", (item_id, patient_id)).fetchone()
        if not diag:
            raise HTTPException(status_code=404, detail="Diagnostic record not found.")

        if kind == "diagnostic_original":
            if not share["scope_original_scans"]:
                log_denied_access(doctor["id"], patient_id, f"Blocked original scan access ({diag['file_name']})", "Not Permitted")
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Access denied: Patient has not permitted original diagnostic file downloads.",
                )
            log_doctor_access(conn, doctor, patient_id, pname, f"Accessed original scan {diag['file_name']}", share["id"])
            if diag["stored_filename"]:
                path = (PROTECTED_UPLOAD_DIR / diag["stored_filename"]).resolve()
                if path.exists() and str(path).startswith(str(PROTECTED_UPLOAD_DIR.resolve())):
                    return FileResponse(path, media_type=diag["mime_type"], filename=diag["file_name"])
            if diag["preview_url"]:
                demo_path = (BASE_DIR / diag["preview_url"]).resolve()
                if demo_path.exists() and str(demo_path).startswith(str((BASE_DIR / "assets").resolve())):
                    return FileResponse(demo_path, media_type="image/svg+xml", filename=diag["file_name"])
            return JSONResponse({"fileName": diag["file_name"], "fileSize": diag["file_size"], "syntheticDemo": True})

        if kind == "diagnostic_preview":
            log_doctor_access(conn, doctor, patient_id, pname, f"Viewed scan preview {diag['modality']} ({diag['body_part']})", share["id"])
            if diag["stored_filename"] and diag["mime_type"].startswith("image/"):
                path = (PROTECTED_UPLOAD_DIR / diag["stored_filename"]).resolve()
                if path.exists() and str(path).startswith(str(PROTECTED_UPLOAD_DIR.resolve())):
                    return FileResponse(path, media_type=diag["mime_type"])
            if diag["preview_url"]:
                demo_path = (BASE_DIR / diag["preview_url"]).resolve()
                if demo_path.exists() and str(demo_path).startswith(str((BASE_DIR / "assets").resolve())):
                    return FileResponse(demo_path, media_type="image/svg+xml")
            raise HTTPException(status_code=404, detail="No preview image available.")

        if kind == "diagnostic_report":
            log_doctor_access(conn, doctor, patient_id, pname, f"Opened associated report for {diag['modality']}", share["id"])
            if raw == 1 and diag["associated_report_stored"]:
                path = (PROTECTED_UPLOAD_DIR / diag["associated_report_stored"]).resolve()
                if path.exists() and str(path).startswith(str(PROTECTED_UPLOAD_DIR.resolve())):
                    return FileResponse(path, media_type="application/pdf", filename=diag["associated_report_name"])
            return JSONResponse(
                {
                    "investigation": f"{diag['modality']} — {diag['body_part']}",
                    "reportName": diag["associated_report_name"] or diag["file_name"],
                    "hospital": diag["hospital"],
                    "scanDate": diag["scan_date"],
                    "reportDate": diag["report_date"],
                    "findings": diag["findings"],
                    "hasStoredPdf": bool(diag["associated_report_stored"]),
                    "rawPdfUrl": (
                        f"/api/doctor/patients/{patient_id}/files/diagnostic_report/{diag['id']}?raw=1"
                        if diag["associated_report_stored"]
                        else ""
                    ),
                    "syntheticDemo": bool(diag["is_demo"]),
                }
            )

    raise HTTPException(status_code=400, detail="Unsupported file kind.")


@app.get("/api/doctor/access-history")
def doctor_access_history(doctor: dict[str, Any] = Depends(require_doctor)) -> list[dict[str, Any]]:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM access_logs WHERE doctor_id = ? ORDER BY accessed_at DESC LIMIT 100",
            (doctor["id"],),
        ).fetchall()
    return [dict(r) for r in rows]


# ============================================================================
# Phase 4: Patient External Share Management & Account-Free External Doctor APIs
# ============================================================================
def _format_external_share_row(s: Any) -> dict[str, Any]:
    active, status_text = _is_share_active(s)
    scopes = []
    if s["scope_history"]:
        scopes.append("9-Section History")
    if s["scope_summary"]:
        scopes.append("AI Summary")
    if s["scope_documents"]:
        scopes.append("Documents")
    if s["scope_diagnostics"]:
        scopes.append("Diagnostics")
    if s["scope_original_scans"]:
        scopes.append("Original Scans")
    return {
        "id": s["id"],
        "label": s["label"] or "External Consulting Doctor",
        "tokenHint": s["token_hint"],
        "scope": ", ".join(scopes) if scopes else "Minimal Summary",
        "permission": "View & PDF Download" if s["allow_pdf_download"] else "View Only (Read-Only)",
        "allowPdfDownload": bool(s["allow_pdf_download"]),
        "expiresAt": s["expires_at"],
        "createdAt": s["created_at"],
        "status": status_text,
        "active": active,
    }


def _log_external_access(
    patient_id: str,
    patient_name: str,
    label: str,
    action: str,
    share_id: str,
    permission_status: str,
) -> None:
    try:
        with get_connection() as log_conn:
            log_conn.execute(
                """
                INSERT INTO access_logs (doctor_id, doctor_name, patient_id, patient_name, action, access_channel, share_id, permission_status, accessed_at)
                VALUES ('EXTERNAL', ?, ?, ?, ?, 'External Share Link', ?, ?, ?)
                """,
                (
                    label or "External Consulting Doctor",
                    patient_id,
                    patient_name,
                    action,
                    share_id,
                    permission_status,
                    utc_now_iso(),
                ),
            )
    except Exception:
        pass


def _verify_external_token(conn: Any, raw_token: str) -> tuple[dict[str, Any], dict[str, Any]]:
    token = (raw_token or "").strip()
    if len(token) < 16:
        _log_external_access("UNKNOWN", "Unknown", "External Visitor", "Blocked external report access", "", "Denied (Invalid Token)")
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid or missing external share token.",
            headers=NO_CACHE_HEADERS,
        )

    t_hash = hash_share_token(token)
    row = conn.execute(
        """
        SELECT es.*, u.full_name AS patient_name, p.age_dob, p.gender, p.blood_group,
               c.external_doctor_links, c.explicit_confirmation
        FROM external_shares es
        JOIN users u ON u.id = es.patient_id
        JOIN patient_profiles p ON p.patient_id = es.patient_id
        JOIN patient_consent_settings c ON c.patient_id = es.patient_id
        WHERE es.token_hash = ?
        """,
        (t_hash,),
    ).fetchone()

    if not row:
        _log_external_access("UNKNOWN", "Unknown", "External Visitor", "Blocked external report access", "", "Denied (Invalid Token)")
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid or unrecognized external share link.",
            headers=NO_CACHE_HEADERS,
        )

    label = row["label"] or "External Consulting Doctor"
    if int(row["external_doctor_links"]) != 1:
        _log_external_access(row["patient_id"], row["patient_name"], label, "Blocked external report access", row["id"], "Denied (External Links Disabled)")
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: External doctor sharing links are disabled in the patient's privacy settings.",
            headers=NO_CACHE_HEADERS,
        )

    active, reason = _is_share_active(row)
    if not active:
        _log_external_access(row["patient_id"], row["patient_name"], label, "Blocked external report access", row["id"], f"Denied ({reason})")
        detail = (
            "Access denied: This share link was revoked by the patient."
            if reason == "Revoked by patient"
            else "Access denied: This share link has expired."
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=detail,
            headers=NO_CACHE_HEADERS,
        )

    share_dict = dict(row)
    patient_dict = {
        "id": row["patient_id"],
        "full_name": row["patient_name"],
        "age_dob": row["age_dob"],
        "gender": row["gender"],
        "blood_group": row["blood_group"],
    }
    return share_dict, patient_dict


@app.get("/api/patient/external-shares")
def list_external_shares(response: Response, user: dict[str, Any] = Depends(require_patient)) -> list[dict[str, Any]]:
    response.headers["Cache-Control"] = "no-store"
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM external_shares WHERE patient_id = ? ORDER BY created_at DESC",
            (user["id"],),
        ).fetchall()
    return [_format_external_share_row(r) for r in rows]


@app.post("/api/patient/external-shares")
def create_external_share(
    payload: ExternalShareCreatePayload,
    request: Request,
    user: dict[str, Any] = Depends(require_patient),
) -> dict[str, Any]:
    with get_connection() as conn:
        consent = conn.execute(
            "SELECT external_doctor_links FROM patient_consent_settings WHERE patient_id = ?",
            (user["id"],),
        ).fetchone()
        if not consent or int(consent["external_doctor_links"]) != 1:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="External doctor sharing is currently disabled in your Consent & Privacy Settings.",
            )

        raw_token = secrets.token_urlsafe(32)
        t_hash = hash_share_token(raw_token)
        t_hint = f"ext_{raw_token[:4]}••••{raw_token[-4:]}"
        share_id = f"ext-{uuid.uuid4().hex[:8]}"
        exp = (datetime.now(timezone.utc) + timedelta(hours=max(1, payload.expiry_hours))).replace(microsecond=0).isoformat()
        clean_label = (payload.label or "External Consulting Doctor").strip()[:80]

        conn.execute(
            """
            INSERT INTO external_shares
            (id, patient_id, label, token_hash, token_hint, scope_history, scope_summary, scope_documents, scope_diagnostics, scope_original_scans, allow_pdf_download, expires_at, revoked, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (
                share_id,
                user["id"],
                clean_label,
                t_hash,
                t_hint,
                int(payload.scope_history),
                int(payload.scope_summary),
                int(payload.scope_documents),
                int(payload.scope_diagnostics),
                int(payload.scope_original_scans),
                int(payload.allow_pdf_download),
                exp,
                utc_now_iso(),
            ),
        )

    _log_external_access(
        user["id"],
        user["full_name"],
        clean_label,
        f"Patient created {payload.expiry_hours}h external share link ({t_hint})",
        share_id,
        "Active",
    )

    origin = _get_public_origin(request)
    rel_url = f"/external-report.html?token={quote(raw_token, safe='')}"
    full_url = f"{origin}{rel_url}"
    qr_svg = generate_qr_svg(full_url)
    return {
        "id": share_id,
        "label": clean_label,
        "tokenHint": t_hint,
        "shareUrl": full_url,
        "relativeUrl": rel_url,
        "expiresAt": exp,
        "qrSvg": qr_svg,
    }


@app.post("/api/patient/external-shares/{share_id}/revoke")
def revoke_external_share(share_id: str, user: dict[str, Any] = Depends(require_patient)) -> dict[str, str]:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM external_shares WHERE id = ? AND patient_id = ?",
            (share_id, user["id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="External share link not found.")
        conn.execute("UPDATE external_shares SET revoked = 1 WHERE id = ?", (share_id,))
    _log_external_access(
        user["id"],
        user["full_name"],
        row["label"] or "External Consulting Doctor",
        f"Patient revoked external share link ({row['token_hint']})",
        share_id,
        "Revoked",
    )
    return {"status": "revoked"}


@app.get("/api/patient/external-qr.svg")
def get_external_qr_svg(url: str, user: dict[str, Any] = Depends(require_patient)) -> Response:
    if "/external-report.html?token=" not in url or len(url) > 220:
        raise HTTPException(status_code=400, detail="Invalid external share URL for QR generation.")
    svg = generate_qr_svg(url)
    return Response(content=svg, media_type="image/svg+xml")


@app.get("/api/external/report")
def external_get_shared_report(response: Response, token: str = "") -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    response.headers["Pragma"] = "no-cache"
    with get_connection() as conn:
        share, patient = _verify_external_token(conn, token)
        pid = patient["id"]

        hist_rows = (
            conn.execute(
                "SELECT * FROM medical_history_sections WHERE patient_id = ? ORDER BY section_order",
                (pid,),
            ).fetchall()
            if share["scope_history"]
            else []
        )
        docs = (
            conn.execute(
                "SELECT * FROM documents WHERE patient_id = ? ORDER BY doc_date DESC, created_at DESC",
                (pid,),
            ).fetchall()
            if share["scope_documents"]
            else []
        )
        diags = (
            conn.execute(
                "SELECT * FROM diagnostic_records WHERE patient_id = ? ORDER BY scan_date DESC, created_at DESC",
                (pid,),
            ).fetchall()
            if share["scope_diagnostics"]
            else []
        )
        notes = conn.execute(
            "SELECT doctor_name, consultation_notes, verification_status, reviewed_at FROM doctor_notes WHERE patient_id = ? ORDER BY reviewed_at DESC",
            (pid,),
        ).fetchall()

    perm_text = "View & PDF" if share["allow_pdf_download"] else "View Only"
    _log_external_access(
        pid,
        patient["full_name"],
        share["label"] or "External Consulting Doctor",
        "Viewed external shared medical report",
        share["id"],
        f"Active ({perm_text})",
    )

    encoded_tok = quote(token, safe="")
    ai_summary = (
        _build_patient_ai_summary(patient, hist_rows, docs, diags)
        if share["scope_summary"]
        else ""
    )

    return {
        "patient": {
            "full_name": patient["full_name"],
            "age_dob": patient["age_dob"],
            "gender": patient["gender"],
            "blood_group": patient["blood_group"],
        },
        "share": {
            "label": share["label"] or "External Consulting Doctor",
            "expires_at": share["expires_at"],
            "allow_pdf_download": bool(share["allow_pdf_download"]),
            "permissions": {
                "history": bool(share["scope_history"]),
                "summary": bool(share["scope_summary"]),
                "documents": bool(share["scope_documents"]),
                "diagnostics": bool(share["scope_diagnostics"]),
                "original_scans": bool(share["scope_original_scans"]),
            },
        },
        "history_sections": [
            {
                "section_order": r["section_order"],
                "section_title": r["section_title"],
                "content": r["content"],
                "special_answer": r["special_answer"],
                "source": r["source"],
                "updated_at": r["updated_at"],
                "saved": bool(r["saved"]),
            }
            for r in hist_rows
        ],
        "ai_summary": ai_summary,
        "documents": [
            {
                "id": d["id"],
                "file_name": d["file_name"],
                "file_size": d["file_size"],
                "category": d["category"],
                "doc_date": d["doc_date"],
                "uploaded_at": d["created_at"],
                "ocr_status": d["ocr_status"],
                "ocr_text": d["ocr_text"],
                "file_url": f"/api/external/files/document/{d['id']}?token={encoded_tok}",
            }
            for d in docs
        ],
        "diagnostics": [
            {
                "id": d["id"],
                "modality": d["modality"],
                "body_part": d["body_part"],
                "scan_date": d["scan_date"],
                "report_date": d["report_date"],
                "uploaded_at": d["created_at"],
                "hospital": d["hospital"],
                "referring_doctor": d["referring_doctor"],
                "findings": d["findings"],
                "file_name": d["file_name"],
                "file_size": d["file_size"],
                "associated_report_name": d["associated_report_name"],
                "is_large_archive": bool(d["is_large_archive"]),
                "preview_url": (
                    f"/api/external/files/diagnostic_preview/{d['id']}?token={encoded_tok}"
                    if (d["preview_url"] or (d["stored_filename"] and d["mime_type"].startswith("image/")))
                    else ""
                ),
                "original_file_url": (
                    f"/api/external/files/diagnostic_original/{d['id']}?token={encoded_tok}"
                    if share["scope_original_scans"]
                    else ""
                ),
                "report_file_url": f"/api/external/files/diagnostic_report/{d['id']}?token={encoded_tok}",
            }
            for d in diags
        ],
        "doctor_notes": [dict(n) for n in notes],
    }


@app.get("/api/external/files/{kind}/{item_id}")
def external_get_protected_file(kind: str, item_id: str, token: str = "", raw: int = 0) -> Response:
    with get_connection() as conn:
        share, patient = _verify_external_token(conn, token)
        pid = patient["id"]
        pname = patient["full_name"]
        label = share["label"] or "External Consulting Doctor"

        if kind == "document":
            if not share["scope_documents"]:
                _log_external_access(pid, pname, label, "Blocked unpermitted document access", share["id"], "Denied (Not Permitted)")
                raise HTTPException(status_code=403, detail="Documents are not included in this shared link.")
            row = conn.execute("SELECT * FROM documents WHERE id = ? AND patient_id = ?", (item_id, pid)).fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Document not found.")
            _log_external_access(pid, pname, label, f"Accessed external document {row['file_name']}", share["id"], "Active")
            if row["stored_filename"]:
                path = (PROTECTED_UPLOAD_DIR / row["stored_filename"]).resolve()
                if path.exists() and str(path).startswith(str(PROTECTED_UPLOAD_DIR.resolve())):
                    return FileResponse(path, media_type=row["mime_type"], filename=row["file_name"])
            return JSONResponse({"fileName": row["file_name"], "category": row["category"], "ocrText": row["ocr_text"], "syntheticDemo": True})

        if not share["scope_diagnostics"]:
            _log_external_access(pid, pname, label, "Blocked unpermitted diagnostic access", share["id"], "Denied (Not Permitted)")
            raise HTTPException(status_code=403, detail="Diagnostic records are not included in this shared link.")
        diag = conn.execute("SELECT * FROM diagnostic_records WHERE id = ? AND patient_id = ?", (item_id, pid)).fetchone()
        if not diag:
            raise HTTPException(status_code=404, detail="Diagnostic record not found.")

        if kind == "diagnostic_original":
            if not share["scope_original_scans"]:
                _log_external_access(pid, pname, label, f"Blocked external original scan ({diag['file_name']})", share["id"], "Denied (Not Permitted)")
                raise HTTPException(status_code=403, detail="Original scan downloads are not permitted on this link.")
            _log_external_access(pid, pname, label, f"Downloaded external original scan {diag['file_name']}", share["id"], "Active")
            if diag["stored_filename"]:
                path = (PROTECTED_UPLOAD_DIR / diag["stored_filename"]).resolve()
                if path.exists() and str(path).startswith(str(PROTECTED_UPLOAD_DIR.resolve())):
                    return FileResponse(path, media_type=diag["mime_type"], filename=diag["file_name"])
            if diag["preview_url"]:
                demo_path = (BASE_DIR / diag["preview_url"]).resolve()
                if demo_path.exists() and str(demo_path).startswith(str((BASE_DIR / "assets").resolve())):
                    return FileResponse(demo_path, media_type="image/svg+xml", filename=diag["file_name"])
            return JSONResponse({"fileName": diag["file_name"], "fileSize": diag["file_size"], "syntheticDemo": True})

        if kind == "diagnostic_preview":
            _log_external_access(pid, pname, label, f"Viewed external scan preview {diag['modality']} ({diag['body_part']})", share["id"], "Active")
            if diag["stored_filename"] and diag["mime_type"].startswith("image/"):
                path = (PROTECTED_UPLOAD_DIR / diag["stored_filename"]).resolve()
                if path.exists() and str(path).startswith(str(PROTECTED_UPLOAD_DIR.resolve())):
                    return FileResponse(path, media_type=diag["mime_type"])
            if diag["preview_url"]:
                demo_path = (BASE_DIR / diag["preview_url"]).resolve()
                if demo_path.exists() and str(demo_path).startswith(str((BASE_DIR / "assets").resolve())):
                    return FileResponse(demo_path, media_type="image/svg+xml")
            raise HTTPException(status_code=404, detail="No preview image available.")

        if kind == "diagnostic_report":
            _log_external_access(pid, pname, label, f"Opened external report for {diag['modality']}", share["id"], "Active")
            if raw == 1 and diag["associated_report_stored"]:
                path = (PROTECTED_UPLOAD_DIR / diag["associated_report_stored"]).resolve()
                if path.exists() and str(path).startswith(str(PROTECTED_UPLOAD_DIR.resolve())):
                    return FileResponse(path, media_type="application/pdf", filename=diag["associated_report_name"])
            return JSONResponse(
                {
                    "investigation": f"{diag['modality']} — {diag['body_part']}",
                    "reportName": diag["associated_report_name"] or diag["file_name"],
                    "hospital": diag["hospital"],
                    "scanDate": diag["scan_date"],
                    "reportDate": diag["report_date"],
                    "uploadedAt": diag["created_at"],
                    "findings": diag["findings"],
                    "hasStoredPdf": bool(diag["associated_report_stored"]),
                    "rawPdfUrl": (
                        f"/api/external/files/diagnostic_report/{diag['id']}?token={quote(token, safe='')}&raw=1"
                        if diag["associated_report_stored"]
                        else ""
                    ),
                    "syntheticDemo": bool(diag["is_demo"]),
                }
            )

    raise HTTPException(status_code=400, detail="Unsupported file kind.")


@app.post("/api/external/log-pdf")
def external_log_pdf(token: str = "") -> dict[str, str]:
    with get_connection() as conn:
        share, patient = _verify_external_token(conn, token)
        if not share["allow_pdf_download"]:
            _log_external_access(patient["id"], patient["full_name"], share["label"], "Blocked external PDF download (View Only)", share["id"], "Denied (View Only)")
            raise HTTPException(status_code=403, detail="PDF download is disabled by the patient.")
        _log_external_access(patient["id"], patient["full_name"], share["label"], "Printed / downloaded external PDF report", share["id"], "Active (PDF)")
    return {"status": "logged"}


@app.get("/healthz")
def healthz(response: Response) -> dict[str, str]:
    response.headers["Cache-Control"] = "no-store"
    with get_connection() as conn:
        conn.execute("SELECT 1").fetchone()
    return {"status": "ok"}


# ============================================================================
# Safe Frontend Page & Brand Asset Routes (Never expose DB or private uploads)
# ============================================================================
@app.get("/", response_class=HTMLResponse)
def serve_index() -> FileResponse:
    return FileResponse(BASE_DIR / "index.html", headers=NO_CACHE_HEADERS)


@app.get("/assets/{asset_name}")
def serve_brand_asset(asset_name: str) -> FileResponse:
    safe = Path(asset_name).name
    target = (BASE_DIR / "assets" / safe).resolve()
    if not target.exists() or not str(target).startswith(str((BASE_DIR / "assets").resolve())):
        raise HTTPException(status_code=404, detail="Asset not found.")
    return FileResponse(target, headers=NO_CACHE_HEADERS)


@app.get("/{filename}")
def serve_public_page(filename: str) -> FileResponse:
    safe = Path(filename).name
    is_patient_or_doctor_html = (safe.startswith("patient-") or safe.startswith("doctor-")) and safe.endswith(".html")
    if safe not in PUBLIC_ROOT_FILES and not is_patient_or_doctor_html:
        raise HTTPException(status_code=404, detail="Not found.")
    target = (BASE_DIR / safe).resolve()
    if not target.exists() or not str(target).startswith(str(BASE_DIR.resolve())):
        raise HTTPException(status_code=404, detail="File not found.")
    return FileResponse(target, headers=NO_CACHE_HEADERS)


if __name__ == "__main__":
    import uvicorn

    port = int(os.environ.get("PORT", "8000"))
    uvicorn.run("app:app", host="0.0.0.0", port=port, proxy_headers=True, forwarded_allow_ips="*")
