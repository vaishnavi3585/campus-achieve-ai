import hashlib
import os
import secrets
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = Path(os.environ.get("DATA_DIR", str(BASE_DIR)))
DB_PATH = Path(os.environ.get("DB_PATH", str(DATA_DIR / "campus_achieve.db")))
UPLOAD_DIR = Path(os.environ.get("UPLOAD_DIR", str(DATA_DIR / "uploads")))


def ensure_dirs() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def get_conn() -> sqlite3.Connection:
    ensure_dirs()
    conn = sqlite3.connect(str(DB_PATH), timeout=30.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("PRAGMA synchronous = NORMAL")
    conn.execute("PRAGMA busy_timeout = 10000")
    return conn


def hash_password(password: str, salt: Optional[str] = None) -> str:
    if salt is None:
        salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000
    ).hex()
    return f"{salt}${digest}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt, digest = stored_hash.split("$", 1)
    except ValueError:
        return False
    expected = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000
    ).hex()
    return secrets.compare_digest(expected, digest)


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def init_db() -> None:
    ensure_dirs()
    conn = get_conn()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL CHECK(role IN ('student', 'faculty', 'admin')),
                full_name TEXT NOT NULL,
                email TEXT UNIQUE NOT NULL,
                department TEXT NOT NULL,
                roll_or_emp_id TEXT DEFAULT '',
                semester_or_designation TEXT DEFAULT '',
                bio TEXT DEFAULT '',
                qualifications TEXT DEFAULT '',
                skills_or_research TEXT DEFAULT '',
                avatar_color TEXT DEFAULT '#4f46e5',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS records (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                category TEXT NOT NULL,
                organization TEXT NOT NULL,
                event_date TEXT NOT NULL,
                level TEXT NOT NULL,
                outcome TEXT NOT NULL,
                points INTEGER NOT NULL DEFAULT 10,
                description TEXT DEFAULT '',
                certificate_file TEXT DEFAULT '',
                credential_url TEXT DEFAULT '',
                status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'verified', 'rejected')),
                verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
                verifier_note TEXT DEFAULT '',
                verified_at TEXT DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS notifications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                message TEXT NOT NULL,
                type TEXT NOT NULL DEFAULT 'info',
                is_read INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_records_user ON records(user_id);
            CREATE INDEX IF NOT EXISTS idx_records_status ON records(status);
            CREATE INDEX IF NOT EXISTS idx_records_category ON records(category);
            CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id);
            """
        )
        conn.commit()

        user_count = conn.execute("SELECT COUNT(*) AS c FROM users").fetchone()["c"]
        if user_count == 0:
            _seed_data(conn)
    finally:
        conn.close()


def _seed_data(conn: sqlite3.Connection) -> None:
    ts = now_iso()
    demo_pw = hash_password("Campus@123")

    users = [
        # Students
        (
            "triveni",
            demo_pw,
            "student",
            "Triveni Biradar",
            "triveni.biradar@campus.edu",
            "TY B.Tech (AIML)",
            "202401070172",
            "Semester 6 · Division A",
            "AI/ML enthusiast building smart campus analytics, full-stack web apps, and participating in national hackathons.",
            "B.Tech AIML (Pursuing)",
            "Python, Machine Learning, K-Means, FastAPI, React, Data Analytics",
            "#4f46e5",
            ts,
        ),
        (
            "vaishnavi",
            demo_pw,
            "student",
            "Vaishnavi Shete",
            "vaishnavi.shete@campus.edu",
            "TY B.Tech (AIML)",
            "202401070047",
            "Semester 6 · Division A",
            "Full-stack developer passionate about clean UI/UX, cloud deployment, and competitive programming.",
            "B.Tech AIML (Pursuing)",
            "HTML, CSS, JavaScript, SQL, Cloud Deployment, UI/UX",
            "#0ea5e9",
            ts,
        ),
        (
            "aarav",
            demo_pw,
            "student",
            "Aarav Kulkarni",
            "aarav.kulkarni@campus.edu",
            "TY B.Tech (AIML)",
            "202401070108",
            "Semester 6 · Division A",
            "Robotics & embedded AI builder, national hackathon finalist and college badminton captain.",
            "B.Tech AIML (Pursuing)",
            "PyTorch, Computer Vision, Edge AI, C++",
            "#10b981",
            ts,
        ),
        (
            "sneha",
            demo_pw,
            "student",
            "Sneha Patil",
            "sneha.patil@campus.edu",
            "TY B.Tech (CSE)",
            "202401070089",
            "Semester 6 · Division B",
            "Cybersecurity & backend systems learner exploring CTF competitions and open-source.",
            "B.Tech CSE (Pursuing)",
            "Linux, Network Security, Docker, Python",
            "#8b5cf6",
            ts,
        ),
        (
            "rohan",
            demo_pw,
            "student",
            "Rohan Deshmukh",
            "rohan.deshmukh@campus.edu",
            "SY B.Tech (AIML)",
            "202501070034",
            "Semester 4 · Division A",
            "Second-year student active in coding workshops, athletics, and campus tech clubs.",
            "B.Tech AIML (Pursuing)",
            "Python, Pandas, Git, Problem Solving",
            "#f59e0b",
            ts,
        ),
        (
            "ananya",
            demo_pw,
            "student",
            "Ananya Joshi",
            "ananya.joshi@campus.edu",
            "SY B.Tech (CSE)",
            "202501070061",
            "Semester 4 · Division B",
            "Exploring data science and technical writing through campus workshops.",
            "B.Tech CSE (Pursuing)",
            "SQL, Python, Technical Writing",
            "#ec4899",
            ts,
        ),
        (
            "kabir",
            demo_pw,
            "student",
            "Kabir Verma",
            "kabir.verma@campus.edu",
            "TY B.Tech (IT)",
            "202401070155",
            "Semester 6 · Division A",
            "Cloud-native developer and IEEE student branch volunteer.",
            "B.Tech IT (Pursuing)",
            "AWS, Kubernetes, Go, FastAPI",
            "#14b8a6",
            ts,
        ),
        (
            "priya",
            demo_pw,
            "student",
            "Priya Nair",
            "priya.nair@campus.edu",
            "FY B.Tech (AIML)",
            "202601070019",
            "Semester 2 · Division A",
            "First-year student excited about hackathons and AI fundamentals.",
            "B.Tech AIML (Pursuing)",
            "C, Python, HTML/CSS",
            "#6366f1",
            ts,
        ),
        # Faculty
        (
            "dr.sharma",
            demo_pw,
            "faculty",
            "Dr. Rajesh Sharma",
            "rajesh.sharma@campus.edu",
            "Dept. of AI & Machine Learning",
            "FAC-AIML-104",
            "Associate Professor & Project Guide",
            "Researcher in Applied Machine Learning, Educational Data Mining, and Smart Campus Systems with 12+ years of teaching experience.",
            "Ph.D. (Computer Science), M.Tech (AI), B.E. (CSE)",
            "Educational Data Mining, K-Means Clustering, Deep Learning, NLP",
            "#0f766e",
            ts,
        ),
        (
            "prof.meera",
            demo_pw,
            "faculty",
            "Prof. Meera Nair",
            "meera.nair@campus.edu",
            "Dept. of Computer Science",
            "FAC-CSE-209",
            "Assistant Professor",
            "Specializes in Distributed Systems, Cloud Computing, and Industry-Academia Innovation Grants.",
            "M.Tech (CSE), Ph.D. Pursuing",
            "Cloud Computing, Distributed Systems, IoT Security",
            "#7c3aed",
            ts,
        ),
        # Admin
        (
            "admin",
            demo_pw,
            "admin",
            "CampusIQ Coordinator",
            "admin@campus.edu",
            "Academic & Student Affairs",
            "ADM-001",
            "Central Verification & Analytics Admin",
            "Oversees institutional achievement verification, NAAC/NIRF reporting, and SDG-4 quality education metrics.",
            "Dean Office · Academic Affairs",
            "Verification Governance, Institutional Analytics, Accreditation",
            "#1e293b",
            ts,
        ),
    ]

    conn.executemany(
        """
        INSERT INTO users (
            username, password_hash, role, full_name, email, department,
            roll_or_emp_id, semester_or_designation, bio, qualifications,
            skills_or_research, avatar_color, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        users,
    )
    conn.commit()

    uid = {
        row["username"]: row["id"]
        for row in conn.execute("SELECT id, username FROM users").fetchall()
    }

    records = [
        # Triveni (High Achiever)
        (uid["triveni"], "Smart India Hackathon — Grand Finale", "Hackathon", "Ministry of Education & AICTE", "2026-09-18", "National", "Winner (1st Place)", 45, "Built an AI-driven campus analytics platform aligned with SDG 4.", "", "https://sih.gov.in/verify/SIH2026-402", "verified", uid["dr.sharma"], "Verified with national finalist certificate.", ts, ts),
        (uid["triveni"], "AI/ML Research Internship", "Internship", "Persistent Systems, Pune", "2026-07-10", "National", "Completed (PPO Offered)", 40, "8-week summer internship developing customer segmentation pipelines using scikit-learn.", "", "https://example.com/cert/persistent-2026", "verified", uid["dr.sharma"], "Completion letter verified.", ts, ts),
        (uid["triveni"], "IEEE National Technical Paper Presentation", "Technical Competition", "IEEE Pune Section", "2026-03-22", "National", "Best Paper Award", 35, "Presented paper on K-Means clustering for student talent discovery.", "", "", "verified", uid["admin"], "Verified by coordinator.", ts, ts),
        (uid["triveni"], "Generative AI & MLOps Bootcamp", "Workshop", "Google Developer Groups", "2026-01-15", "University", "Certified Participant", 15, "Hands-on 3-day workshop on deploying ML models to cloud.", "", "", "verified", uid["dr.sharma"], "Verified.", ts, ts),
        (uid["triveni"], "Inter-Collegiate Chess Championship", "Sports", "Savitrivai Phule University Sports Board", "2025-11-08", "State", "Runner-Up (Silver)", 25, "Represented college chess team at state-level tournament.", "", "", "pending", None, "", "", ts),

        # Vaishnavi (High Achiever)
        (uid["vaishnavi"], "Smart India Hackathon — Grand Finale", "Hackathon", "Ministry of Education & AICTE", "2026-09-18", "National", "Winner (1st Place)", 45, "Led frontend architecture and QR-code verification workflow.", "", "", "verified", uid["dr.sharma"], "Team co-winner verified.", ts, ts),
        (uid["vaishnavi"], "Full-Stack Web Engineering Internship", "Internship", "Infosys Springboard", "2026-06-20", "National", "Completed with Distinction", 35, "Built REST APIs and responsive dashboards with SQL backends.", "", "", "verified", uid["admin"], "Verified.", ts, ts),
        (uid["vaishnavi"], "National UI/UX Designathon", "Technical Competition", "IIT Bombay Techfest", "2026-02-14", "National", "Top 5 Finalist", 30, "Designed accessible student portfolio experience.", "", "", "verified", uid["dr.sharma"], "Verified.", ts, ts),
        (uid["vaishnavi"], "Cloud Deployment & Docker Workshop", "Workshop", "AWS Academy", "2025-10-12", "University", "Certified", 15, "Containerized web applications for cloud hosting.", "", "", "verified", uid["dr.sharma"], "Verified.", ts, ts),

        # Aarav (High Achiever)
        (uid["aarav"], "National Robotics & Edge AI Challenge", "Hackathon", "IIT Madras", "2026-08-25", "National", "2nd Place", 40, "Autonomous rover navigation using lightweight vision models.", "", "", "verified", uid["dr.sharma"], "Verified.", ts, ts),
        (uid["aarav"], "State Inter-University Badminton", "Sports", "Maharashtra State Sports Council", "2026-04-05", "State", "Gold Medal", 35, "Men's singles champion representing university.", "", "", "verified", uid["admin"], "Sports office verified.", ts, ts),
        (uid["aarav"], "Computer Vision Internship", "Internship", "KPIT Technologies", "2026-06-01", "National", "Completed", 35, "Worked on lane-detection model optimization.", "", "", "verified", uid["dr.sharma"], "Verified.", ts, ts),

        # Kabir (High-Moderate)
        (uid["kabir"], "AWS Cloud Practitioner Certification", "Certification", "Amazon Web Services", "2026-05-19", "International", "Certified", 30, "Earned foundational AWS cloud certification.", "", "", "verified", uid["admin"], "Badge verified.", ts, ts),
        (uid["kabir"], "Campus CodeSprint 2026", "Technical Competition", "ACM Student Chapter", "2026-03-10", "University", "1st Place", 25, "Solved algorithmic challenges in 2 hours.", "", "", "verified", uid["dr.sharma"], "Verified.", ts, ts),
        (uid["kabir"], "Kubernetes Hands-on Workshop", "Workshop", "CNCF Community", "2026-01-28", "University", "Completed", 15, "Deployed microservices on k8s cluster.", "", "", "pending", None, "", "", ts),

        # Sneha (Moderate)
        (uid["sneha"], "National CyberSecurity CTF", "Technical Competition", "NCIIPC & AICTE", "2026-07-30", "National", "Top 15% Finalist", 25, "Solved web exploitation and cryptography challenges.", "", "", "verified", uid["admin"], "Verified.", ts, ts),
        (uid["sneha"], "Ethical Hacking & Network Defense", "Workshop", "Cisco Networking Academy", "2026-02-19", "University", "Certified", 15, "Completed 20-hour security lab.", "", "", "verified", uid["dr.sharma"], "Verified.", ts, ts),
        (uid["sneha"], "Open Source Hacktoberfest", "Hackathon", "DigitalOcean & GitHub", "2025-10-31", "International", "4 Merged PRs", 20, "Contributed documentation and bug fixes to Python libraries.", "", "", "verified", uid["dr.sharma"], "PRs verified.", ts, ts),

        # Rohan (Moderate)
        (uid["rohan"], "Inter-Department Athletics 400m", "Sports", "College Gymkhana", "2026-02-05", "Department", "1st Place", 15, "Won 400m sprint at annual sports meet.", "", "", "verified", uid["admin"], "Verified.", ts, ts),
        (uid["rohan"], "Python for Data Science", "Workshop", "Department of AIML", "2026-01-20", "Department", "Completed", 15, "Built exploratory data analysis notebooks.", "", "", "verified", uid["dr.sharma"], "Verified.", ts, ts),
        (uid["rohan"], "Mini-Hackathon: Campus Innovation", "Hackathon", "College Innovation Cell", "2026-08-12", "University", "Participant", 15, "Built prototype for library seat tracker.", "", "", "pending", None, "", "", ts),

        # Ananya (Emerging)
        (uid["ananya"], "SQL & Database Design Workshop", "Workshop", "CSI Student Branch", "2026-03-04", "Department", "Completed", 15, "Designed normalized ER schemas.", "", "", "verified", uid["dr.sharma"], "Verified.", ts, ts),
        (uid["ananya"], "Technical Blogathon", "Technical Competition", "College Editorial Club", "2026-04-18", "University", "3rd Place", 15, "Wrote article on responsible AI in education.", "", "", "verified", uid["admin"], "Verified.", ts, ts),

        # Priya (Emerging)
        (uid["priya"], "First-Year Coding Orientation", "Workshop", "Coding Club", "2026-09-02", "Department", "Completed", 10, "Completed introductory Python track.", "", "", "verified", uid["dr.sharma"], "Verified.", ts, ts),

        # Faculty: Dr. Rajesh Sharma
        (uid["dr.sharma"], "Clustering Student Achievement Profiles using K-Means for SDG-4 Analytics", "Publication", "IEEE Transactions on Learning Technologies", "2026-06-15", "International", "Published (SCI Indexed)", 50, "Proposed unsupervised clustering pipeline to identify emerging student talents.", "", "https://ieeexplore.ieee.org/", "verified", uid["admin"], "DOI verified.", ts, ts),
        (uid["dr.sharma"], "Smart Campus Analytics & Verification System", "Research Project", "AICTE MODROBS Grant", "2026-02-01", "National", "Principal Investigator (₹12.5L)", 45, "Funded project building centralized academic record analytics.", "", "", "verified", uid["admin"], "Sanction order verified.", ts, ts),
        (uid["dr.sharma"], "Automated Academic Credential Verification Engine", "Patent", "Indian Patent Office", "2025-12-10", "National", "Published Patent", 40, "System and method for QR-backed institutional verification.", "", "", "verified", uid["admin"], "Patent number verified.", ts, ts),
        (uid["dr.sharma"], "FDP on Generative AI & Outcome-Based Education", "Workshop / FDP", "NITTTR Bhopal", "2026-04-20", "National", "Resource Person", 25, "Delivered 5-day faculty development sessions.", "", "", "verified", uid["admin"], "Verified.", ts, ts),

        # Faculty: Prof. Meera Nair
        (uid["prof.meera"], "Zero-Trust Architecture for Campus Cloud Portals", "Publication", "Springer Journal of Cloud Computing", "2026-05-11", "International", "Published (Scopus)", 45, "Evaluated token-based access control for university portals.", "", "", "verified", uid["admin"], "Verified.", ts, ts),
        (uid["prof.meera"], "DST-SERB Seed Grant for Edge IoT Security", "Grant", "Dept. of Science & Technology", "2026-01-30", "National", "Co-Investigator (₹8.2L)", 40, "Securing campus IoT sensor networks.", "", "", "verified", uid["admin"], "Verified.", ts, ts),
        (uid["prof.meera"], "Best Faculty Mentor Award", "Award", "University Foundation Day", "2026-08-15", "University", "Awarded", 30, "Recognized for mentoring 4 national hackathon winning teams.", "", "", "pending", None, "", "", ts),
    ]

    conn.executemany(
        """
        INSERT INTO records (
            user_id, title, category, organization, event_date, level, outcome,
            points, description, certificate_file, credential_url, status,
            verified_by, verifier_note, verified_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        records,
    )

    notifications = [
        (uid["triveni"], "Achievement Verified", "Your 'Smart India Hackathon — Grand Finale' record was verified by Dr. Rajesh Sharma.", "success", 0, ts),
        (uid["triveni"], "Pending Verification", "Your 'Inter-Collegiate Chess Championship' record is awaiting coordinator review.", "info", 0, ts),
        (uid["vaishnavi"], "QR Portfolio Ready", "Your verified public portfolio and QR code are live and ready to share.", "success", 0, ts),
        (uid["dr.sharma"], "Verification Queue", "3 student/faculty records are currently pending your verification.", "warning", 0, ts),
        (uid["admin"], "Analytics Updated", "K-Means student clustering model updated across 8 active student profiles.", "info", 0, ts),
    ]
    conn.executemany(
        """
        INSERT INTO notifications (user_id, title, message, type, is_read, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        notifications,
    )
    conn.commit()
