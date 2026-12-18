from typing import Any, Dict, List
import numpy as np
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler

from database import get_conn


def compute_student_clusters(k: int = 3) -> Dict[str, Any]:
    """
    Applies K-Means clustering (scikit-learn) on student achievement profiles
    using 4 engineered features:
      1. total_records
      2. total_points
      3. national_intl_count
      4. category_diversity
    Returns cluster assignments, centroids, Silhouette Score, WCSS, and insights.
    """
    conn = get_conn()
    try:
        students = conn.execute(
            """
            SELECT id, username, full_name, department, roll_or_emp_id, avatar_color
            FROM users
            WHERE role = 'student'
            ORDER BY id ASC
            """
        ).fetchall()

        records = conn.execute(
            """
            SELECT user_id, category, level, points, status
            FROM records
            WHERE status != 'rejected'
            """
        ).fetchall()
    finally:
        conn.close()

    if not students:
        return {
            "k": 0,
            "silhouette_score": 0.0,
            "wcss": 0.0,
            "students": [],
            "cluster_summary": [],
        }

    records_by_user: Dict[int, List[Any]] = {s["id"]: [] for s in students}
    for r in records:
        if r["user_id"] in records_by_user:
            records_by_user[r["user_id"]].append(r)

    rows = []
    for s in students:
        recs = records_by_user[s["id"]]
        total_records = len(recs)
        verified_count = sum(1 for r in recs if r["status"] == "verified")
        total_points = sum(int(r["points"] or 0) for r in recs)
        national_intl = sum(
            1 for r in recs if r["level"] in ("National", "International")
        )
        diversity = len({r["category"] for r in recs})
        rows.append(
            {
                "id": s["id"],
                "username": s["username"],
                "full_name": s["full_name"],
                "department": s["department"],
                "roll_or_emp_id": s["roll_or_emp_id"],
                "avatar_color": s["avatar_color"],
                "total_records": total_records,
                "verified_count": verified_count,
                "total_points": total_points,
                "national_intl_count": national_intl,
                "category_diversity": diversity,
            }
        )

    n_samples = len(rows)
    effective_k = max(1, min(k, n_samples))

    features = np.array(
        [
            [
                r["total_records"],
                r["total_points"],
                r["national_intl_count"],
                r["category_diversity"],
            ]
            for r in rows
        ],
        dtype=float,
    )

    if effective_k < 2 or n_samples < 3:
        for r in rows:
            r["cluster_id"] = 0
            r["cluster_label"] = "Emerging Talent"
            r["recommendation"] = "Participate in upcoming hackathons and workshops."
        return {
            "k": effective_k,
            "silhouette_score": 0.0,
            "wcss": 0.0,
            "students": rows,
            "cluster_summary": [
                {
                    "cluster_id": 0,
                    "label": "All Students",
                    "count": n_samples,
                    "avg_points": round(float(np.mean(features[:, 1])), 1),
                    "avg_records": round(float(np.mean(features[:, 0])), 1),
                    "color": "#4f46e5",
                }
            ],
        }

    scaler = StandardScaler()
    scaled = scaler.fit_transform(features)

    model = KMeans(n_clusters=effective_k, random_state=42, n_init=10)
    raw_labels = model.fit_predict(scaled)
    wcss = round(float(model.inertia_), 2)

    unique_labels = len(set(raw_labels))
    sil_score = (
        round(float(silhouette_score(scaled, raw_labels)), 3)
        if 1 < unique_labels < n_samples
        else 0.0
    )

    # Order clusters from highest average total_points to lowest
    cluster_means = {}
    for c_id in range(effective_k):
        idx = [i for i, lbl in enumerate(raw_labels) if lbl == c_id]
        cluster_means[c_id] = (
            float(np.mean([rows[i]["total_points"] for i in idx])) if idx else 0.0
        )

    ordered_ids = sorted(cluster_means.keys(), key=lambda c: cluster_means[c], reverse=True)
    tier_meta = [
        {
            "label": "High Achiever",
            "color": "#10b981",
            "recommendation": "Nominate for Dean's Merit List, research fellowships, and peer mentorship.",
        },
        {
            "label": "Moderate / Consistent",
            "color": "#4f46e5",
            "recommendation": "Encourage national-level hackathons, internships, and technical paper submissions.",
        },
        {
            "label": "Emerging Talent",
            "color": "#f59e0b",
            "recommendation": "Guide toward foundational workshops, campus clubs, and faculty mentoring.",
        },
    ]

    remap = {}
    for rank, orig_id in enumerate(ordered_ids):
        meta = tier_meta[min(rank, len(tier_meta) - 1)]
        remap[orig_id] = {
            "rank": rank,
            "label": meta["label"],
            "color": meta["color"],
            "recommendation": meta["recommendation"],
        }

    for i, r in enumerate(rows):
        info = remap[int(raw_labels[i])]
        r["cluster_id"] = info["rank"]
        r["cluster_label"] = info["label"]
        r["cluster_color"] = info["color"]
        r["recommendation"] = info["recommendation"]

    summary = []
    for rank in range(len(ordered_ids)):
        members = [r for r in rows if r["cluster_id"] == rank]
        if not members:
            continue
        summary.append(
            {
                "cluster_id": rank,
                "label": members[0]["cluster_label"],
                "color": members[0]["cluster_color"],
                "recommendation": members[0]["recommendation"],
                "count": len(members),
                "avg_points": round(sum(m["total_points"] for m in members) / len(members), 1),
                "avg_records": round(sum(m["total_records"] for m in members) / len(members), 1),
                "avg_diversity": round(sum(m["category_diversity"] for m in members) / len(members), 1),
            }
        )

    return {
        "k": effective_k,
        "silhouette_score": sil_score,
        "wcss": wcss,
        "students": sorted(rows, key=lambda x: x["total_points"], reverse=True),
        "cluster_summary": summary,
    }
