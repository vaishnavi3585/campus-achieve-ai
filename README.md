# CampusAchieve AI — Student & Faculty Achievement Management System

AI-Powered Campus Achievement Management System built with **React.js**, **Python FastAPI**, **MongoDB**, and **OCR / NLP / Machine Learning**.

## Features
- **Role-Based Access Control**:
  - **Faculty / Admin**: View all student records, search by Name/PRN/Faculty ID, review certificates, approve/reject with remarks, view K-Means AI analytics, and export **Excel (`.xlsx`)** & **PDF (`.pdf`)** reports.
  - **Students**: Register/login, upload certificates (`PDF`/`JPG`/`PNG`), track verification status, and view personal analytics only.
- **Categories**: `Internship`, `Workshop`, `NSS`, `Sports`, `Nakshatra`, `Other`.
- **AI/ML Pipeline**:
  - **OCR**: `rapidocr-onnxruntime` (images) + `pypdf` (PDFs)
  - **NLP**: Keyword, date, and PRN extraction
  - **ML Classification**: `scikit-learn` TF-IDF + Logistic Regression
  - **Duplicate Detection**: TF-IDF cosine similarity
  - **AI Analytics**: K-Means clustering

## Run Locally
```bash
pip install -r requirements.txt
cd frontend && npm install && npm run build && cd ..
python app.py
```
Open `http://localhost:8000`.

## Deploy to Render (Free / 1-Click Blueprint)
1. Push this folder to a GitHub repository.
2. Go to [Render Dashboard](https://dashboard.render.com) → **New +** → **Blueprint** (or **Web Service**).
3. Connect your GitHub repo (`render.yaml` is preconfigured).
4. Optional: Set `MONGO_URI` (e.g. MongoDB Atlas connection string) in Environment Variables. If omitted, it persists automatically using `mongomock` (`mongo_store.json`).

## Deploy with Docker
```bash
docker build -t campus-achieve-ai .
docker run -p 8000:8000 -e SECRET_KEY=your-secret campus-achieve-ai
```
