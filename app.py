import io
import os
import secrets
import shutil
from pathlib import Path
from typing import Optional

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from pydantic import BaseModel
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from ai_engine import (
    CATEGORIES,
    classify_certificate,
    compute_ai_analytics,
    detect_duplicate,
    extract_nlp_info,
    extract_text_from_file,
    get_model_comparison,
)
from db_mongo import (
    BASE_DIR,
    DB_LOCK,
    IS_MOCK_MONGO,
    UPLOAD_DIR,
    certs_col,
    ensure_dirs,
    hash_password,
    init_mongo,
    next_id,
    notif_col,
    now_iso,
    persist_store,
    users_col,
    verify_password,
)

SECRET_KEY = os.environ.get("SECRET_KEY", "campus-achieve-ai-secret-key")
TOKEN_MAX_AGE = 60 * 60 * 24 * 7
serializer = URLSafeTimedSerializer(SECRET_KEY)

FRONTEND_DIST = BASE_DIR / "frontend" / "dist"
ensure_dirs()
init_mongo()

app = FastAPI(
    title="AI-Powered Campus Achievement Management System",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")
if (FRONTEND_DIST / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="assets")


def create_token(user_id: int, role: str) -> str:
    return serializer.dumps({"user_id": user_id, "role": role})


def decode_token(token: str) -> dict:
    try:
        return serializer.loads(token, max_age=TOKEN_MAX_AGE)
    except (BadSignature, SignatureExpired):
        raise HTTPException(status_code=401, detail="Invalid or expired token")


def clean_user(doc: dict) -> dict:
    return {
        "id": doc["id"],
        "username": doc["username"],
        "role": doc["role"],
        "full_name": doc["full_name"],
        "email": doc["email"],
        "prn": doc.get("prn", ""),
        "department": doc.get("department", ""),
        "semester_or_designation": doc.get("semester_or_designation", ""),
        "created_at": doc.get("created_at", ""),
    }


def get_current_user(authorization: Optional[str] = Header(default=None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    payload = decode_token(authorization.split(" ", 1)[1].strip())
    doc = users_col.find_one({"id": payload["user_id"]}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=401, detail="User not found")
    return clean_user(doc)


def require_faculty(user: dict = Depends(get_current_user)) -> dict:
    if user["role"] not in ("faculty", "admin"):
        raise HTTPException(
            status_code=403,
            detail="Access denied: only Faculty/Admin can access campus student records",
        )
    return user


class LoginBody(BaseModel):
    username: str
    password: str


class RegisterBody(BaseModel):
    username: str
    password: str
    role: str
    full_name: str
    email: str
    prn: str = ""
    department: str
    semester_or_designation: str = ""


class VerifyBody(BaseModel):
    status: str  # verified | rejected | pending
    remarks: str = ""


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "database": "MongoDB (mongomock-persisted)" if IS_MOCK_MONGO else "MongoDB",
        "categories": CATEGORIES,
    }


@app.post("/api/auth/login")
def login(body: LoginBody):
    ident = body.username.strip().lower()
    doc = users_col.find_one(
        {"$or": [{"username": ident}, {"email": ident}, {"prn": body.username.strip()}]},
        {"_id": 0},
    )
    if not doc or not verify_password(body.password, doc["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    return {"token": create_token(doc["id"], doc["role"]), "user": clean_user(doc)}


@app.post("/api/auth/register")
def register(body: RegisterBody):
    role = body.role.strip().lower()
    if role not in ("student", "faculty"):
        raise HTTPException(status_code=400, detail="Role must be student or faculty")
    uname = body.username.strip().lower().replace(" ", "_")
    email = body.email.strip().lower()
    if len(uname) < 3 or len(body.password) < 6:
        raise HTTPException(status_code=400, detail="Username >= 3 chars and password >= 6 chars required")

    with DB_LOCK:
        if users_col.find_one({"$or": [{"username": uname}, {"email": email}]}):
            raise HTTPException(status_code=409, detail="Username or email already registered")

        doc = {
            "id": next_id(users_col),
            "username": uname,
            "password_hash": hash_password(body.password),
            "role": role,
            "full_name": body.full_name.strip(),
            "email": email,
            "prn": body.prn.strip(),
            "department": body.department.strip(),
            "semester_or_designation": body.semester_or_designation.strip(),
            "created_at": now_iso(),
        }
        users_col.insert_one(doc)
    persist_store()
    return {"token": create_token(doc["id"], doc["role"]), "user": clean_user(doc)}


@app.get("/api/auth/me")
def me(user: dict = Depends(get_current_user)):
    return {"user": user}


def _save_upload(file: UploadFile) -> Path:
    ext = Path(file.filename or "").suffix.lower()
    if ext not in {".pdf", ".png", ".jpg", ".jpeg", ".webp"}:
        raise HTTPException(status_code=400, detail="Allowed formats: PDF, PNG, JPG, WEBP")
    dest = UPLOAD_DIR / f"cert_{secrets.token_hex(8)}{ext}"
    with dest.open("wb") as buf:
        shutil.copyfileobj(file.file, buf)
    return dest


@app.post("/api/ai/analyze")
def analyze_certificate_preview(
    title: str = Form(""),
    organization: str = Form(""),
    description: str = Form(""),
    certificate: Optional[UploadFile] = File(default=None),
    user: dict = Depends(get_current_user),
):
    ocr_text = ""
    if certificate and certificate.filename:
        ext = Path(certificate.filename).suffix.lower()
        if ext in {".pdf", ".png", ".jpg", ".jpeg", ".webp"}:
            tmp_path = UPLOAD_DIR / f"tmp_{secrets.token_hex(6)}{ext}"
            try:
                with tmp_path.open("wb") as buf:
                    shutil.copyfileobj(certificate.file, buf)
                ocr_text = extract_text_from_file(tmp_path)
            finally:
                if tmp_path.exists():
                    tmp_path.unlink()

    combined = " ".join([title, organization, description, ocr_text]).strip()
    nlp = extract_nlp_info(combined)
    ml = classify_certificate(combined)
    existing = list(certs_col.find({}, {"_id": 0}))
    dup = detect_duplicate(combined, existing)

    return {
        "ocr_text": ocr_text,
        "nlp": nlp,
        "classification": ml,
        "duplicate": dup,
    }


@app.post("/api/certificates")
def submit_certificate(
    title: str = Form(...),
    category: str = Form(""),
    organization: str = Form(...),
    event_date: str = Form(...),
    level: str = Form("University"),
    points: int = Form(25),
    description: str = Form(""),
    ocr_text: str = Form(""),
    certificate: Optional[UploadFile] = File(default=None),
    user: dict = Depends(get_current_user),
):
    saved_filename = ""
    extracted_ocr = ocr_text.strip()
    if certificate and certificate.filename:
        dest = _save_upload(certificate)
        saved_filename = dest.name
        if not extracted_ocr:
            extracted_ocr = extract_text_from_file(dest)

    combined_text = " ".join([title, organization, description, extracted_ocr]).strip()
    nlp = extract_nlp_info(combined_text)
    ml = classify_certificate(combined_text)
    existing = list(
        certs_col.find(
            {}, {"_id": 0, "id": 1, "title": 1, "organization": 1, "ocr_text": 1}
        )
        .sort("id", -1)
        .limit(300)
    )
    dup = detect_duplicate(combined_text, existing)

    chosen_cat = category.strip() if category.strip() in CATEGORIES else ml["predicted_category"]
    ts = now_iso()

    with DB_LOCK:
        doc = {
            "id": next_id(certs_col),
            "user_id": user["id"],
            "student_name": user["full_name"],
            "prn": user.get("prn", ""),
            "department": user.get("department", ""),
            "owner_role": user["role"],
            "title": title.strip(),
            "category": chosen_cat,
            "predicted_category": ml["predicted_category"],
            "ml_confidence": ml["confidence"],
            "organization": organization.strip(),
            "event_date": event_date.strip(),
            "level": level.strip(),
            "points": max(5, min(100, int(points))),
            "description": description.strip(),
            "ocr_text": extracted_ocr,
            "nlp_keywords": nlp["keywords"],
            "certificate_file": saved_filename,
            "duplicate_warning": dup["is_duplicate"],
            "similarity_score": dup["similarity_score"],
            "matched_title": dup.get("matched_title") or "",
            "status": "pending",
            "remarks": "",
            "verified_by": "",
            "created_at": ts,
        }
        certs_col.insert_one(doc)

        # Notify faculty/admin
        for fac in users_col.find({"role": {"$in": ["faculty", "admin"]}, "id": {"$ne": user["id"]}}, {"_id": 0}):
            notif_col.insert_one(
                {
                    "id": next_id(notif_col),
                    "user_id": fac["id"],
                    "title": "New Certificate Submitted",
                    "message": f"{user['full_name']} ({user.get('prn', '')}) uploaded '{title.strip()}' [{chosen_cat}].",
                    "is_read": False,
                    "created_at": ts,
                }
            )

    persist_store()
    doc.pop("_id", None)
    return {"certificate": doc}


@app.get("/api/certificates")
def list_certificates(
    search: str = "",
    category: str = "",
    department: str = "",
    status: str = "",
    user_id: Optional[int] = None,
    user: dict = Depends(get_current_user),
):
    query: dict = {}
    # Strict RBAC: students see ONLY their own certificates
    if user["role"] == "student":
        query["user_id"] = user["id"]
    elif user_id is not None:
        query["user_id"] = user_id

    if category in CATEGORIES:
        query["category"] = category
    if department:
        query["department"] = department
    if status in ("pending", "verified", "rejected"):
        query["status"] = status

    docs = list(certs_col.find(query, {"_id": 0}).sort("id", -1))

    if search.strip():
        q = search.strip().lower()
        docs = [
            d
            for d in docs
            if q in str(d.get("student_name", "")).lower()
            or q in str(d.get("prn", "")).lower()
            or q in str(d.get("title", "")).lower()
            or q in str(d.get("organization", "")).lower()
        ]

    return {"certificates": docs}


@app.post("/api/certificates/{cert_id}/verify")
def verify_certificate(
    cert_id: int, body: VerifyBody, faculty: dict = Depends(require_faculty)
):
    if body.status not in ("verified", "rejected", "pending"):
        raise HTTPException(status_code=400, detail="Invalid status")
    doc = certs_col.find_one({"id": cert_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Certificate not found")

    certs_col.update_one(
        {"id": cert_id},
        {
            "$set": {
                "status": body.status,
                "remarks": body.remarks.strip(),
                "verified_by": faculty["full_name"],
            }
        },
    )
    notif_col.insert_one(
        {
            "id": next_id(notif_col),
            "user_id": doc["user_id"],
            "title": f"Certificate {body.status.capitalize()}",
            "message": f"'{doc['title']}' was marked {body.status} by {faculty['full_name']}.",
            "is_read": False,
            "created_at": now_iso(),
        }
    )
    persist_store()
    updated = certs_col.find_one({"id": cert_id}, {"_id": 0})
    return {"certificate": updated}


@app.delete("/api/certificates/{cert_id}")
def delete_certificate(cert_id: int, user: dict = Depends(get_current_user)):
    doc = certs_col.find_one({"id": cert_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Certificate not found")
    if doc["user_id"] != user["id"] and user["role"] not in ("faculty", "admin"):
        raise HTTPException(status_code=403, detail="Not authorized")
    if doc.get("certificate_file"):
        f = UPLOAD_DIR / doc["certificate_file"]
        if f.exists():
            f.unlink()
    certs_col.delete_one({"id": cert_id})
    persist_store()
    return {"deleted": True}


@app.get("/api/student/dashboard")
def student_dashboard(user: dict = Depends(get_current_user)):
    my_certs = list(certs_col.find({"user_id": user["id"]}, {"_id": 0}).sort("id", -1))
    total = len(my_certs)
    verified = sum(1 for c in my_certs if c["status"] == "verified")
    pending = sum(1 for c in my_certs if c["status"] == "pending")
    rejected = sum(1 for c in my_certs if c["status"] == "rejected")
    points = sum(int(c.get("points") or 0) for c in my_certs if c["status"] != "rejected")
    cat_counts = {cat: sum(1 for c in my_certs if c["category"] == cat) for cat in CATEGORIES}
    return {
        "kpis": {
            "total": total,
            "verified": verified,
            "pending": pending,
            "rejected": rejected,
            "points": points,
        },
        "category_stats": [{"category": k, "count": v} for k, v in cat_counts.items()],
        "certificates": my_certs,
    }


@app.get("/api/faculty/dashboard")
def faculty_dashboard(k: int = 3, faculty: dict = Depends(require_faculty)):
    students = list(users_col.find({"role": "student"}, {"_id": 0, "password_hash": 0}))
    certs = list(certs_col.find({}, {"_id": 0}).sort("id", -1))

    total_certs = len(certs)
    verified = sum(1 for c in certs if c["status"] == "verified")
    pending = sum(1 for c in certs if c["status"] == "pending")
    rejected = sum(1 for c in certs if c["status"] == "rejected")
    duplicates = sum(1 for c in certs if c.get("duplicate_warning"))

    cat_stats = [
        {"category": cat, "count": sum(1 for c in certs if c["category"] == cat)}
        for cat in CATEGORIES
    ]

    depts = sorted({s.get("department", "Other") for s in students if s.get("department")})
    dept_stats = [
        {
            "department": d,
            "certificates": sum(1 for c in certs if c.get("department") == d),
            "verified": sum(1 for c in certs if c.get("department") == d and c["status"] == "verified"),
        }
        for d in depts
    ]

    ai_analytics = compute_ai_analytics(students, certs, k=max(2, min(5, k)))

    # Enrich student directory with counts
    student_profiles = []
    submitted_student_details = []
    for s in students:
        sc = [c for c in certs if c["user_id"] == s["id"]]
        profile = {
            **s,
            "total_certificates": len(sc),
            "verified_certificates": sum(1 for c in sc if c["status"] == "verified"),
            "pending_certificates": sum(1 for c in sc if c["status"] == "pending"),
            "rejected_certificates": sum(1 for c in sc if c["status"] == "rejected"),
            "total_points": sum(int(c.get("points") or 0) for c in sc if c["status"] != "rejected"),
            "categories": sorted({c["category"] for c in sc}),
            "latest_submission": sc[0]["created_at"][:10] if sc else "",
        }
        student_profiles.append(profile)
        if len(sc) > 0:
            submitted_student_details.append(profile)

    return {
        "kpis": {
            "total_students": len(students),
            "submitted_students": len(submitted_student_details),
            "total_certificates": total_certs,
            "verified_certificates": verified,
            "pending_certificates": pending,
            "rejected_certificates": rejected,
            "duplicate_alerts": duplicates,
        },
        "category_stats": cat_stats,
        "department_stats": dept_stats,
        "ai_analytics": ai_analytics,
        "model_comparison": get_model_comparison(),
        "students": student_profiles,
        "submitted_student_details": submitted_student_details,
    }


@app.get("/api/faculty/students/{student_id}")
def student_detail(student_id: int, faculty: dict = Depends(require_faculty)):
    student = users_col.find_one({"id": student_id}, {"_id": 0, "password_hash": 0})
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    certs = list(certs_col.find({"user_id": student_id}, {"_id": 0}).sort("id", -1))
    return {"student": student, "certificates": certs}


@app.delete("/api/faculty/students/{student_id}")
def delete_student(student_id: int, faculty: dict = Depends(require_faculty)):
    student = users_col.find_one({"id": student_id, "role": "student"}, {"_id": 0})
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    certs_col.delete_many({"user_id": student_id})
    notif_col.delete_many({"user_id": student_id})
    users_col.delete_one({"id": student_id})
    persist_store()
    return {"deleted": True}


@app.get("/api/faculty/export/excel")
def export_excel(faculty: dict = Depends(require_faculty)):
    certs = list(certs_col.find({}, {"_id": 0}).sort("id", 1))
    wb = Workbook()
    ws = wb.active
    ws.title = "Campus Achievements"

    headers = [
        "ID", "Student Name", "PRN", "Department", "Title",
        "Category", "AI Predicted", "Confidence", "Organization",
        "Event Date", "Level", "Points", "Status", "Remarks", "Verified By"
    ]
    ws.append(headers)
    fill = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")
    font = Font(color="FFFFFF", bold=True)
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = fill
        cell.font = font

    for c in certs:
        ws.append([
            c["id"], c.get("student_name", ""), c.get("prn", ""), c.get("department", ""),
            c.get("title", ""), c.get("category", ""), c.get("predicted_category", ""),
            c.get("ml_confidence", 0), c.get("organization", ""), c.get("event_date", ""),
            c.get("level", ""), c.get("points", 0), c.get("status", ""),
            c.get("remarks", ""), c.get("verified_by", "")
        ])

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=campus_achievements_report.xlsx"},
    )


@app.get("/api/faculty/export/pdf")
def export_pdf(faculty: dict = Depends(require_faculty)):
    certs = list(certs_col.find({}, {"_id": 0}).sort("id", 1))
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=landscape(A4), topMargin=24, bottomMargin=24)
    styles = getSampleStyleSheet()
    elements = [
        Paragraph("CampusAchieve AI — Institutional Achievement Report", styles["Title"]),
        Spacer(1, 8),
        Paragraph(
            f"Total Records: {len(certs)} | Verified: {sum(1 for c in certs if c['status']=='verified')} | "
            f"Pending: {sum(1 for c in certs if c['status']=='pending')} | Rejected: {sum(1 for c in certs if c['status']=='rejected')}",
            styles["Normal"],
        ),
        Spacer(1, 14),
    ]

    data = [["ID", "Student", "PRN", "Dept", "Title", "Category", "Organizer", "Date", "Status"]]
    for c in certs:
        data.append([
            str(c["id"]),
            c.get("student_name", "")[:20],
            c.get("prn", ""),
            c.get("department", ""),
            c.get("title", "")[:28],
            c.get("category", ""),
            c.get("organization", "")[:20],
            c.get("event_date", ""),
            c.get("status", "").upper(),
        ])

    table = Table(data, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e3a8a")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
            ]
        )
    )
    elements.append(table)
    doc.build(elements)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": "attachment; filename=campus_achievements_report.pdf"},
    )


@app.get("/api/notifications")
def list_notifications(user: dict = Depends(get_current_user)):
    docs = list(notif_col.find({"user_id": user["id"]}, {"_id": 0}).sort("id", -1).limit(20))
    unread = sum(1 for d in docs if not d.get("is_read"))
    return {"notifications": docs, "unread_count": unread}


@app.post("/api/notifications/read")
def mark_notifications_read(user: dict = Depends(get_current_user)):
    notif_col.update_many({"user_id": user["id"]}, {"$set": {"is_read": True}})
    persist_store()
    return {"ok": True}


@app.get("/")
@app.get("/{full_path:path}")
def serve_frontend(full_path: str = ""):
    if full_path.startswith("api/") or full_path.startswith("uploads/"):
        raise HTTPException(status_code=404, detail="Not Found")
    index_file = FRONTEND_DIST / "index.html"
    if index_file.exists():
        return FileResponse(str(index_file))
    return HTMLResponse("<h2>Frontend build not found. Run npm run build in frontend/</h2>", status_code=404)


if __name__ == "__main__":
    import uvicorn

    port = int(os.environ.get("PORT", 8000))
    print(f"Open in browser: http://localhost:{port}")
    uvicorn.run("app:app", host="0.0.0.0", port=port, reload=False)
