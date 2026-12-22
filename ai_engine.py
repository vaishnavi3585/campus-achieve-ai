import re
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np
from PIL import Image
from pypdf import PdfReader
from sklearn.cluster import KMeans
from sklearn.ensemble import RandomForestClassifier
from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS, TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import silhouette_score
from sklearn.metrics.pairwise import cosine_similarity
from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC

CATEGORIES = ["Internship", "Workshop", "NSS", "Sports", "Nakshatra", "Other"]

def extract_text_from_file(file_path: Path) -> str:
    """Fast, low-memory OCR using Tesseract (Docker/Linux) or RapidOCR fallback, plus pypdf."""
    ext = file_path.suffix.lower()
    if ext == ".pdf":
        try:
            reader = PdfReader(str(file_path))
            pages = [(p.extract_text() or "") for p in reader.pages[:3]]
            return " ".join(pages).strip()
        except Exception:
            return ""
    if ext in {".png", ".jpg", ".jpeg", ".webp"}:
        try:
            with Image.open(file_path) as img:
                rgb = img.convert("RGB")
                rgb.thumbnail((1024, 1024))
                try:
                    import pytesseract

                    text = pytesseract.image_to_string(rgb, timeout=6)
                    if text and text.strip():
                        return text.strip()
                except Exception:
                    pass
                try:
                    from rapidocr_onnxruntime import RapidOCR

                    ocr = RapidOCR()
                    result, _ = ocr(np.array(rgb))
                    if result:
                        return " ".join(item[1] for item in result if len(item) >= 2).strip()
                except Exception:
                    pass
        except Exception:
            return ""
    return ""


def extract_nlp_info(text: str) -> Dict[str, Any]:
    """NLP preprocessing: clean text, extract dates, PRN patterns, and top keywords."""
    cleaned = re.sub(r"\s+", " ", text or "").strip()
    tokens = re.findall(r"[a-zA-Z]{3,}", cleaned.lower())
    keywords: List[str] = []
    seen = set()
    for t in tokens:
        if t not in ENGLISH_STOP_WORDS and t not in seen:
            seen.add(t)
            keywords.append(t)
        if len(keywords) >= 10:
            break

    dates = re.findall(
        r"\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4})\b",
        cleaned,
        flags=re.IGNORECASE,
    )
    prns = re.findall(r"\b20\d{10}\b", cleaned)
    return {
        "clean_text": cleaned,
        "keywords": keywords,
        "detected_dates": dates[:3],
        "detected_prns": prns[:2],
    }


def _build_models():
    training_samples = [
        # Internship
        ("Certificate of Internship completion summer industrial training software engineering company", "Internship"),
        ("Awarded internship offer letter and completion for 8 weeks AI ML intern at Persistent Systems", "Internship"),
        ("Successfully completed 6 weeks corporate internship in full stack web development Infosys", "Internship"),
        ("Industrial training internship project work stipend duration mentor evaluation", "Internship"),
        ("Certificate of appreciation for completing summer internship data science intern", "Internship"),
        # Workshop
        ("Certificate of participation in 3 day hands-on technical workshop on Generative AI and Cloud", "Workshop"),
        ("Attended national level workshop seminar bootcamp on cybersecurity and ethical hacking", "Workshop"),
        ("Successfully completed hands-on training workshop on Python FastAPI React Docker", "Workshop"),
        ("Technical skill development workshop session organized by IEEE CSI department", "Workshop"),
        ("Hands-on laboratory workshop on machine learning tools and frameworks", "Workshop"),
        # NSS
        ("National Service Scheme NSS special winter camp rural literacy cleanliness drive", "NSS"),
        ("NSS volunteer certificate blood donation camp tree plantation social service community", "NSS"),
        ("Awarded for active participation in NSS unit 7 day residential camp swachh bharat", "NSS"),
        ("National Service Scheme community outreach awareness rally social welfare", "NSS"),
        ("NSS volunteer service hours social responsibility university unit", "NSS"),
        # Sports
        ("Inter-university sports championship gold medal badminton athletics tournament", "Sports"),
        ("Annual sports meet 400m sprint cricket football volleyball runner up winner", "Sports"),
        ("District state level sports board kabaddi chess basketball tournament trophy", "Sports"),
        ("Certificate of merit in college gymkhana sports competition relay race", "Sports"),
        ("University sports council athletics track and field championship", "Sports"),
        # Nakshatra
        ("Nakshatra annual cultural and technical fest certificate of merit showcase", "Nakshatra"),
        ("Participated in Nakshatra 2026 tech expo dance drama singing art fest", "Nakshatra"),
        ("Winner at Nakshatra campus annual festival event college cultural committee", "Nakshatra"),
        ("Nakshatra talent hunt cultural night fashion show debate fest", "Nakshatra"),
        ("Certificate of achievement Nakshatra annual college fest", "Nakshatra"),
        # Other
        ("Certificate of appreciation hackathon coding competition technical paper publication", "Other"),
        ("Online certification course Coursera NPTEL Udemy completion badge", "Other"),
        ("Faculty development program FDP patent grant research award other achievement", "Other"),
    ]
    texts = [t for t, _ in training_samples]
    labels = [lbl for _, lbl in training_samples]

    model_defs = {
        "Logistic Regression": LogisticRegression(max_iter=1000, C=3.0),
        "SVM (Linear Kernel)": SVC(kernel="linear", probability=True, C=2.0, random_state=42),
        "Random Forest": RandomForestClassifier(n_estimators=100, random_state=42),
        "Naive Bayes": MultinomialNB(alpha=0.5),
    }

    cv = StratifiedKFold(n_splits=3, shuffle=True, random_state=42)
    trained = {}
    comparison = []
    for name, clf in model_defs.items():
        pipe = Pipeline([("tfidf", TfidfVectorizer(ngram_range=(1, 2), lowercase=True)), ("clf", clf)])
        scores = cross_val_score(pipe, texts, labels, cv=cv, scoring="accuracy")
        pipe.fit(texts, labels)
        trained[name] = pipe
        comparison.append(
            {
                "model": name,
                "cv_accuracy": round(float(np.mean(scores) * 100), 1),
                "samples": len(texts),
            }
        )
    return trained, comparison


_MODELS, _MODEL_COMPARISON = _build_models()
_CLASSIFIER = _MODELS["Logistic Regression"]


def get_model_comparison() -> List[Dict[str, Any]]:
    return _MODEL_COMPARISON


def classify_certificate(text: str) -> Dict[str, Any]:
    """Predicts certificate category using Logistic Regression, SVM, Random Forest, and Naive Bayes."""
    cleaned = (text or "").strip()
    if not cleaned:
        return {
            "predicted_category": "Workshop",
            "confidence": 0.2,
            "probabilities": {c: 0.2 for c in CATEGORIES},
            "model_predictions": [],
        }

    model_preds = []
    avg_probs = None
    classes = [str(c) for c in _CLASSIFIER.classes_]
    for name, pipe in _MODELS.items():
        probs = pipe.predict_proba([cleaned])[0]
        idx = int(np.argmax(probs))
        model_preds.append(
            {
                "model": name,
                "prediction": classes[idx],
                "confidence": round(float(probs[idx]), 3),
            }
        )
        avg_probs = probs if avg_probs is None else (avg_probs + probs)

    avg_probs = avg_probs / len(_MODELS)
    prob_map = {cls: round(float(p), 3) for cls, p in zip(classes, avg_probs)}
    best_idx = int(np.argmax(avg_probs))
    return {
        "predicted_category": classes[best_idx],
        "confidence": round(float(avg_probs[best_idx]), 3),
        "probabilities": prob_map,
        "model_predictions": model_preds,
    }


def detect_duplicate(
    candidate_text: str,
    existing_docs: List[Dict[str, Any]],
    threshold: float = 0.78,
) -> Dict[str, Any]:
    """Detects duplicate certificates via TF-IDF cosine similarity."""
    cleaned = (candidate_text or "").strip()
    if not cleaned or not existing_docs:
        return {
            "is_duplicate": False,
            "similarity_score": 0.0,
            "matched_id": None,
            "matched_title": None,
        }

    corpus = []
    meta = []
    for doc in existing_docs[:300]:
        combined = " ".join(
            [
                str(doc.get("title", "")),
                str(doc.get("organization", "")),
                str(doc.get("ocr_text", "")),
            ]
        ).strip()
        if combined:
            corpus.append(combined)
            meta.append(doc)

    if not corpus:
        return {
            "is_duplicate": False,
            "similarity_score": 0.0,
            "matched_id": None,
            "matched_title": None,
        }

    vec = TfidfVectorizer(stop_words="english")
    matrix = vec.fit_transform([cleaned] + corpus)
    sims = cosine_similarity(matrix[0:1], matrix[1:]).flatten()
    best_idx = int(np.argmax(sims))
    best_score = round(float(sims[best_idx]), 3)
    matched = meta[best_idx]
    return {
        "is_duplicate": best_score >= threshold,
        "similarity_score": best_score,
        "matched_id": matched["id"] if best_score >= threshold else None,
        "matched_title": matched["title"] if best_score >= threshold else None,
    }


def compute_ai_analytics(
    students: List[Dict[str, Any]], certs: List[Dict[str, Any]], k: int = 3
) -> Dict[str, Any]:
    """K-Means clustering of student achievement profiles across the 5 categories."""
    if not students:
        return {"k": 0, "silhouette_score": 0.0, "wcss": 0.0, "students": [], "cluster_summary": []}

    certs_by_uid: Dict[int, List[Dict[str, Any]]] = {s["id"]: [] for s in students}
    for c in certs:
        if c.get("status") != "rejected" and c.get("user_id") in certs_by_uid:
            certs_by_uid[c["user_id"]].append(c)

    rows = []
    for s in students:
        recs = certs_by_uid[s["id"]]
        verified = sum(1 for r in recs if r.get("status") == "verified")
        points = sum(int(r.get("points") or 0) for r in recs)
        diversity = len({r.get("category") for r in recs})
        rows.append(
            {
                "id": s["id"],
                "full_name": s["full_name"],
                "prn": s.get("prn", ""),
                "department": s.get("department", ""),
                "total_certificates": len(recs),
                "verified_certificates": verified,
                "total_points": points,
                "category_diversity": diversity,
            }
        )

    n = len(rows)
    eff_k = max(1, min(k, n))
    X = np.array(
        [[r["total_certificates"], r["verified_certificates"], r["total_points"], r["category_diversity"]] for r in rows],
        dtype=float,
    )

    if eff_k < 2 or n < 3:
        for r in rows:
            r["cluster_label"] = "Emerging Talent"
            r["cluster_color"] = "#f59e0b"
        return {"k": eff_k, "silhouette_score": 0.0, "wcss": 0.0, "students": rows, "cluster_summary": []}

    scaled = StandardScaler().fit_transform(X)
    model = KMeans(n_clusters=eff_k, random_state=42, n_init=10)
    labels = model.fit_predict(scaled)
    wcss = round(float(model.inertia_), 2)
    uniq = len(set(labels))
    sil = round(float(silhouette_score(scaled, labels)), 3) if 1 < uniq < n else 0.0

    means = {}
    for c in range(eff_k):
        vals = [rows[i]["total_points"] for i, l in enumerate(labels) if l == c]
        means[c] = float(np.mean(vals)) if vals else 0.0
    ordered = sorted(means.keys(), key=lambda c: means[c], reverse=True)
    tiers = [
        ("High Achiever", "#059669", "Nominate for institutional honors, research grants & leadership."),
        ("Consistent Performer", "#1d4ed8", "Encourage national internships & cross-category participation."),
        ("Emerging Talent", "#d97706", "Recommend campus workshops, NSS drives & sports events."),
    ]
    remap = {orig: tiers[min(rank, len(tiers) - 1)] for rank, orig in enumerate(ordered)}

    for i, r in enumerate(rows):
        lbl, col, rec = remap[int(labels[i])]
        r["cluster_label"] = lbl
        r["cluster_color"] = col
        r["recommendation"] = rec

    summary = []
    for lbl, col, rec in tiers[: len(ordered)]:
        members = [r for r in rows if r["cluster_label"] == lbl]
        if members:
            summary.append(
                {
                    "label": lbl,
                    "color": col,
                    "recommendation": rec,
                    "count": len(members),
                    "avg_points": round(sum(m["total_points"] for m in members) / len(members), 1),
                }
            )

    return {
        "k": eff_k,
        "silhouette_score": sil,
        "wcss": wcss,
        "students": sorted(rows, key=lambda x: x["total_points"], reverse=True),
        "cluster_summary": summary,
    }
