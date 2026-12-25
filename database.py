"""
Aarogya — SQLite Database Schema, Password Security, and Synthetic Seed Data
Provides shared persistence for both the Patient Portal and Doctor Portal.
"""

from __future__ import annotations

import hashlib
import json
import os
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
_env_db_path = os.environ.get("AAROGYA_DB_PATH", "").strip()
_env_upload_dir = os.environ.get("AAROGYA_UPLOAD_DIR", "").strip()
DB_PATH = Path(_env_db_path).expanduser().resolve() if _env_db_path else (BASE_DIR / "aarogya.db")
PROTECTED_UPLOAD_DIR = (
    Path(_env_upload_dir).expanduser().resolve()
    if _env_upload_dir
    else (BASE_DIR / "storage" / "protected_uploads")
)

HISTORY_SECTION_KEYS = [
    ("presentingComplaints", 1, "Presenting Complaints"),
    ("presentIllness", 2, "History of Present Illness"),
    ("pastMedical", 3, "Past Medical History"),
    ("pastSurgical", 4, "Past Surgical History"),
    ("drugHistory", 5, "Drug History"),
    ("allergyHistory", 6, "Allergy History"),
    ("familyHistory", 7, "Family History"),
    ("personalHistory", 8, "Personal History"),
    ("reviewOfSystems", 9, "Review of Systems"),
]


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def hash_password(password: str, salt_hex: str | None = None) -> str:
    salt = bytes.fromhex(salt_hex) if salt_hex else secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 120_000)
    return f"{salt.hex()}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt_hex, expected_hex = stored_hash.split("$", 1)
    except ValueError:
        return False
    candidate = hash_password(password, salt_hex).split("$", 1)[1]
    return secrets.compare_digest(candidate, expected_hex)


def hash_share_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def get_connection() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db() -> None:
    PROTECTED_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    with get_connection() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL CHECK (role IN ('patient', 'doctor')),
                full_name TEXT NOT NULL,
                specialty TEXT DEFAULT '',
                registration_no TEXT DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS patient_profiles (
                patient_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                age_dob TEXT NOT NULL DEFAULT '',
                gender TEXT NOT NULL DEFAULT '',
                blood_group TEXT NOT NULL DEFAULT '',
                phone TEXT NOT NULL DEFAULT '',
                emergency_contact TEXT NOT NULL DEFAULT '',
                language TEXT NOT NULL DEFAULT 'English',
                setup_mode TEXT NOT NULL DEFAULT 'Self-managed by patient',
                assisted_mode INTEGER NOT NULL DEFAULT 0,
                offline_drafts INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS medical_history_sections (
                patient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                section_key TEXT NOT NULL,
                section_order INTEGER NOT NULL,
                section_title TEXT NOT NULL,
                content TEXT NOT NULL DEFAULT '',
                special_answer TEXT NOT NULL DEFAULT '',
                source TEXT NOT NULL DEFAULT 'Patient Entry',
                updated_at TEXT NOT NULL DEFAULT '',
                saved INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (patient_id, section_key)
            );

            CREATE TABLE IF NOT EXISTS documents (
                id TEXT PRIMARY KEY,
                patient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                file_name TEXT NOT NULL,
                file_size TEXT NOT NULL,
                mime_type TEXT NOT NULL DEFAULT 'application/pdf',
                category TEXT NOT NULL,
                doc_date TEXT NOT NULL,
                ocr_status TEXT NOT NULL DEFAULT 'Needs Review',
                ocr_text TEXT NOT NULL DEFAULT '',
                source TEXT NOT NULL DEFAULT 'Patient Upload',
                stored_filename TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS diagnostic_records (
                id TEXT PRIMARY KEY,
                patient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                modality TEXT NOT NULL,
                body_part TEXT NOT NULL,
                scan_date TEXT NOT NULL,
                report_date TEXT NOT NULL,
                hospital TEXT NOT NULL DEFAULT '',
                referring_doctor TEXT NOT NULL DEFAULT '',
                findings TEXT NOT NULL DEFAULT '',
                file_name TEXT NOT NULL,
                file_size TEXT NOT NULL,
                mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
                stored_filename TEXT NOT NULL DEFAULT '',
                associated_report_name TEXT NOT NULL DEFAULT '',
                associated_report_stored TEXT NOT NULL DEFAULT '',
                is_large_archive INTEGER NOT NULL DEFAULT 0,
                preview_url TEXT NOT NULL DEFAULT '',
                is_demo INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS patient_consent_settings (
                patient_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                explicit_confirmation INTEGER NOT NULL DEFAULT 1,
                external_doctor_links INTEGER NOT NULL DEFAULT 1,
                audit_logging INTEGER NOT NULL DEFAULT 1,
                shared_computer_warning INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS record_shares (
                id TEXT PRIMARY KEY,
                patient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                doctor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                share_code TEXT UNIQUE NOT NULL,
                scope_history INTEGER NOT NULL DEFAULT 1,
                scope_summary INTEGER NOT NULL DEFAULT 1,
                scope_documents INTEGER NOT NULL DEFAULT 1,
                scope_diagnostics INTEGER NOT NULL DEFAULT 1,
                scope_original_scans INTEGER NOT NULL DEFAULT 0,
                allow_pdf_download INTEGER NOT NULL DEFAULT 0,
                expires_at TEXT NOT NULL,
                revoked INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS doctor_notes (
                id TEXT PRIMARY KEY,
                patient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                doctor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                doctor_name TEXT NOT NULL,
                consultation_notes TEXT NOT NULL DEFAULT '',
                section_reviews_json TEXT NOT NULL DEFAULT '{}',
                verification_status TEXT NOT NULL DEFAULT 'Pending Review',
                reviewed_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS access_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                doctor_id TEXT NOT NULL,
                doctor_name TEXT NOT NULL,
                patient_id TEXT NOT NULL,
                patient_name TEXT NOT NULL,
                action TEXT NOT NULL,
                access_channel TEXT NOT NULL,
                share_id TEXT NOT NULL DEFAULT '',
                permission_status TEXT NOT NULL,
                accessed_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS external_shares (
                id TEXT PRIMARY KEY,
                patient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                label TEXT NOT NULL DEFAULT '',
                token_hash TEXT UNIQUE NOT NULL,
                token_hint TEXT NOT NULL,
                scope_history INTEGER NOT NULL DEFAULT 1,
                scope_summary INTEGER NOT NULL DEFAULT 1,
                scope_documents INTEGER NOT NULL DEFAULT 1,
                scope_diagnostics INTEGER NOT NULL DEFAULT 1,
                scope_original_scans INTEGER NOT NULL DEFAULT 0,
                allow_pdf_download INTEGER NOT NULL DEFAULT 0,
                expires_at TEXT NOT NULL,
                revoked INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );
            """
        )

        # Seed synthetic records only when users table is empty
        count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        if count == 0:
            _seed_synthetic_data(conn)


def _seed_synthetic_data(conn: sqlite3.Connection) -> None:
    now = datetime.now(timezone.utc).replace(microsecond=0)
    now_iso = now.isoformat()
    doc_pass = hash_password("Doctor@2026")
    pat_pass = hash_password("Patient@2026")

    # 1. Synthetic Doctor & Patient Accounts
    users = [
        ("DOC-AK-01", "dr.arvind.kulkarni@example.org", doc_pass, "doctor", "Dr. Arvind Kulkarni", "MD, General Medicine", "MMC-2014-8421", now_iso),
        ("DOC-PM-02", "dr.priya.menon@example.org", doc_pass, "doctor", "Dr. Priya Menon", "MS, Orthopaedics", "KMC-2017-3190", now_iso),
        ("ARG-P-1042", "meera.nair@example.com", pat_pass, "patient", "Meera Nair", "", "", now_iso),
        ("ARG-P-1088", "suresh.verma@example.com", pat_pass, "patient", "Suresh Verma", "", "", now_iso),
        ("ARG-P-1105", "ananya.deshmukh@example.com", pat_pass, "patient", "Ananya Deshmukh", "", "", now_iso),
    ]
    conn.executemany(
        "INSERT INTO users (id, email, password_hash, role, full_name, specialty, registration_no, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        users,
    )

    # 2. Patient Profiles
    profiles = [
        ("ARG-P-1042", "62 yrs (18 May 1964)", "Female", "O Positive (O+)", "+91 98XXX XXX42", "Rohan Nair (Son) • +91 98XXX XXX19", "English", "Self-managed by patient", 1, 1),
        ("ARG-P-1088", "54 yrs (04 Nov 1972)", "Male", "B Positive (B+)", "+91 97XXX XXX18", "Kavita Verma (Spouse) • +91 97XXX XXX20", "English", "Self-managed by patient", 0, 1),
        ("ARG-P-1105", "38 yrs (22 Feb 1988)", "Female", "A Positive (A+)", "+91 99XXX XXX77", "Vikram Deshmukh • +91 99XXX XXX78", "English", "Assisted by family caregiver", 1, 1),
    ]
    conn.executemany(
        "INSERT INTO patient_profiles VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        profiles,
    )

    # 3. Consent Settings
    for pid in ("ARG-P-1042", "ARG-P-1088", "ARG-P-1105"):
        conn.execute("INSERT INTO patient_consent_settings VALUES (?, 1, 1, 1, 1)", (pid,))

    # 4. Medical History Sections
    meera_sections = {
        "presentingComplaints": ("Pain and stiffness in left knee for the past 3 weeks, especially while climbing stairs. Mild morning fatigue.", "", "Patient Entry", "12 Oct 2026", 1),
        "presentIllness": ("Started gradually after a long walk last month. Pain increases in the evening and eases slightly with rest and warm compress.", "", "Voice Transcript (Edited)", "12 Oct 2026", 1),
        "pastMedical": ("Type 2 Diabetes Mellitus (diagnosed 2018), mild hypertension (controlled on medication).", "", "Patient + Lab Report", "14 Oct 2026", 1),
        "pastSurgical": ("Right eye cataract surgery (2022, uneventful recovery).", "", "Discharge Summary", "10 Oct 2026", 1),
        "drugHistory": ("Metformin 500 mg once daily after breakfast; Amlodipine 5 mg once daily in the morning; Vitamin D3 weekly.", "", "Prescription (Reviewed)", "11 Oct 2026", 1),
        "allergyHistory": ("Sulfa antibiotics (developed skin rash in 2015). No known food allergies.", "", "Patient Entry", "12 Oct 2026", 1),
        "familyHistory": ("Mother had arthritis. Father's cardiac history: I don't know.", "I don't know", "Patient Entry", "12 Oct 2026", 1),
        "personalHistory": ("", "", "Draft", "Not saved yet", 0),
        "reviewOfSystems": ("", "", "Pending", "Not saved yet", 0),
    }
    for key, order, title in HISTORY_SECTION_KEYS:
        content, spec, src, upd, saved = meera_sections[key]
        conn.execute(
            "INSERT INTO medical_history_sections VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            ("ARG-P-1042", key, order, title, content, spec, src, upd, saved),
        )

    suresh_sections = {
        "presentingComplaints": ("Routine follow-up for blood pressure check and mild evening ankle swelling.", "", "Patient Entry", "11 Oct 2026", 1),
        "presentIllness": ("Noticed mild bilateral ankle puffiness over 2 weeks after long standing hours at work.", "", "Patient Entry", "11 Oct 2026", 1),
        "pastMedical": ("Essential Hypertension (diagnosed 2019), Borderline Dyslipidaemia.", "", "Patient Entry", "11 Oct 2026", 1),
        "pastSurgical": ("Appendicectomy (2004).", "", "Patient Entry", "11 Oct 2026", 1),
        "drugHistory": ("Telmisartan 40 mg once daily morning; Atorvastatin 10 mg at bedtime.", "", "Prescription (Reviewed)", "11 Oct 2026", 1),
        "allergyHistory": ("No known drug or food allergies.", "Not applicable", "Patient Entry", "11 Oct 2026", 1),
        "familyHistory": ("Father had hypertension; mother had Type 2 Diabetes.", "", "Patient Entry", "11 Oct 2026", 1),
        "personalHistory": ("Mixed diet, non-smoker, walks 30 minutes daily.", "", "Patient Entry", "11 Oct 2026", 1),
        "reviewOfSystems": ("No chest pain, no breathlessness on exertion.", "", "Patient Entry", "11 Oct 2026", 1),
    }
    for key, order, title in HISTORY_SECTION_KEYS:
        content, spec, src, upd, saved = suresh_sections[key]
        conn.execute(
            "INSERT INTO medical_history_sections VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            ("ARG-P-1088", key, order, title, content, spec, src, upd, saved),
        )

    for key, order, title in HISTORY_SECTION_KEYS:
        conn.execute(
            "INSERT INTO medical_history_sections VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            ("ARG-P-1105", key, order, title, "Synthetic inactive record (share revoked).", "", "Patient Entry", "01 Oct 2026", 1),
        )

    # 5. Documents
    docs = [
        ("doc-1", "ARG-P-1042", "HbA1c_Blood_Report_Oct2026.pdf", "420 KB", "application/pdf", "Laboratory Report", "2026-10-14", "Needs Review", "HbA1c: 6.9% | Fasting Glucose: 118 mg/dL | Lab: City Diagnostics (Fictional)", "Patient Upload", "", now_iso),
        ("doc-2", "ARG-P-1042", "Cardiology_Rx_Sep2026.jpg", "1.2 MB", "image/jpeg", "Prescription", "2026-09-18", "Patient Verified", "Tab. Metformin 500mg OD after breakfast; Tab. Amlodipine 5mg OD morning.", "Patient Upload", "", now_iso),
        ("doc-3", "ARG-P-1042", "Eye_Cataract_Discharge_2022.pdf", "880 KB", "application/pdf", "Discharge Summary", "2022-04-08", "Patient Verified", "Right eye phacoemulsification with IOL implantation (2022). Uneventful postoperative recovery. (Fictional)", "Patient Upload", "", now_iso),
        ("doc-4", "ARG-P-1088", "Lipid_Renal_Panel_Oct2026.pdf", "390 KB", "application/pdf", "Laboratory Report", "2026-10-10", "Patient Verified", "LDL: 112 mg/dL | Serum Creatinine: 0.92 mg/dL | Electrolytes within reference range (Fictional).", "Patient Upload", "", now_iso),
    ]
    conn.executemany("INSERT INTO documents VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", docs)

    # 6. Diagnostic Records (Shared across Patient & Doctor Portals)
    diags = [
        ("diag-1", "ARG-P-1042", "X-Ray", "Left Knee (AP & Lateral)", "2026-09-02", "2026-09-03", "City Imaging & Diagnostics Centre (Fictional)", "Dr. Arvind Kulkarni (Fictional)", "Radiologist report (fictional demo): Mild medial joint-space narrowing noted; no acute fracture seen.", "Left_Knee_XRay_Sep2026.dcm", "18.4 MB", "image/svg+xml", "", "Left_Knee_XRay_Radiology_Report.pdf", "", 1, "assets/demo-xray-knee.svg", 1, now_iso),
        ("diag-2", "ARG-P-1042", "MRI", "Brain (T2 Axial Screening)", "2026-08-14", "2026-08-15", "Metro Neuro Scan Centre (Fictional)", "Dr. S. Rao (Fictional)", "Radiologist report (fictional demo): Age-appropriate brain parenchyma; no acute intracranial lesion.", "Brain_MRI_Axial_Aug2026_Archive.zip", "245.0 MB", "image/svg+xml", "", "Brain_MRI_Summary_Report.pdf", "", 1, "assets/demo-mri-brain.svg", 1, now_iso),
        ("diag-3", "ARG-P-1042", "CT Scan", "Chest / Thorax (Low-Dose)", "2026-05-10", "2026-05-11", "Sunrise Medical Diagnostics (Fictional)", "", "Radiologist report (fictional demo): Clear lung fields bilaterally; normal mediastinal contour.", "Chest_CT_Thorax_May2026.dcm", "162.5 MB", "image/svg+xml", "", "Chest_CT_Radiology_Report.pdf", "", 1, "assets/demo-ct-chest.svg", 1, now_iso),
        ("diag-4", "ARG-P-1042", "ECG", "12-Lead Resting ECG", "2026-06-19", "2026-06-19", "Greenfield Clinic (Fictional)", "Dr. Arvind Kulkarni (Fictional)", "Normal sinus rhythm, rate 74 bpm (fictional demo).", "Resting_ECG_Jun2026.pdf", "640 KB", "application/pdf", "", "Resting_ECG_Jun2026.pdf", "", 0, "", 1, now_iso),
        ("diag-5", "ARG-P-1042", "Blood Test Report", "Complete Blood Count & Renal Panel", "2026-10-14", "2026-10-14", "City Diagnostics Lab (Fictional)", "Dr. Arvind Kulkarni (Fictional)", "Hb 12.4 g/dL, Creatinine 0.85 mg/dL, HbA1c 6.9% (fictional demo).", "CBC_Renal_Oct2026.pdf", "510 KB", "application/pdf", "", "CBC_Renal_Oct2026.pdf", "", 0, "", 1, now_iso),
        ("diag-6", "ARG-P-1088", "Echocardiogram", "Transthoracic Echocardiogram", "2026-10-08", "2026-10-09", "HeartCare Diagnostics (Fictional)", "Dr. Arvind Kulkarni (Fictional)", "LVEF 60%, mild concentric LVH, no regional wall motion abnormality (fictional demo).", "Echo_Oct2026.pdf", "1.1 MB", "application/pdf", "", "Echo_Report_Oct2026.pdf", "", 0, "", 1, now_iso),
    ]
    conn.executemany("INSERT INTO diagnostic_records VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", diags)

    # 7. Record Shares (Patient -> Doctor consent grants)
    shares = [
        # Meera Nair -> Dr. Arvind Kulkarni (Active, allows PDF & original scan access)
        ("share-1", "ARG-P-1042", "DOC-AK-01", "ARG-8K29-DEMO", 1, 1, 1, 1, 1, 1, (now + timedelta(hours=24)).isoformat(), 0, now_iso),
        # Suresh Verma -> Dr. Arvind Kulkarni (Active, View Only, NO PDF download & NO original scan file access)
        ("share-2", "ARG-P-1088", "DOC-AK-01", "ARG-5V12-DEMO", 1, 1, 1, 1, 0, 0, (now + timedelta(days=5)).isoformat(), 0, now_iso),
        # Ananya Deshmukh -> Dr. Arvind Kulkarni (REVOKED — verifies enforcement)
        ("share-3", "ARG-P-1105", "DOC-AK-01", "ARG-9R00-DEMO", 1, 1, 1, 1, 0, 0, (now + timedelta(days=2)).isoformat(), 1, now_iso),
    ]
    conn.executemany("INSERT INTO record_shares VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", shares)

    # 8. Initial Doctor Note for Suresh Verma (so Dashboard shows 1 awaiting review & 1 recently reviewed from real DB!)
    suresh_reviews = json.dumps({
        "presentingComplaints": {"status": "reviewed", "note": ""},
        "drugHistory": {"status": "reviewed", "note": ""},
        "allergyHistory": {"status": "reviewed", "note": ""},
    })
    conn.execute(
        "INSERT INTO doctor_notes VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (
            "note-1",
            "ARG-P-1088",
            "DOC-AK-01",
            "Dr. Arvind Kulkarni",
            "Reviewed BP follow-up history, Telmisartan 40 mg adherence, and 08 Oct Echocardiogram (LVEF 60%).",
            suresh_reviews,
            "Verified",
            (now - timedelta(days=1)).isoformat(),
        ),
    )

    # 9. Initial Access Logs
    logs = [
        ("DOC-AK-01", "Dr. Arvind Kulkarni", "ARG-P-1088", "Suresh Verma", "Verified medical history and consultation note", "Doctor Portal", "share-2", "Active (View Only)", (now - timedelta(days=1)).isoformat()),
        ("DOC-AK-01", "Dr. Arvind Kulkarni", "ARG-P-1042", "Meera Nair", "Patient granted 24-hour record share", "Patient Consent", "share-1", "Active (24h • Full Authorised)", now_iso),
    ]
    conn.executemany(
        "INSERT INTO access_logs (doctor_id, doctor_name, patient_id, patient_name, action, access_channel, share_id, permission_status, accessed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        logs,
    )
