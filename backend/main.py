import io
import os
import re
import secrets
import unicodedata
import zipfile
from functools import lru_cache
from threading import Lock

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, UploadFile
from pydantic import BaseModel, ConfigDict, Field
from . import storage

load_dotenv(storage.ROOT.parent / ".env.local")
model_lock = Lock()


def authorize(authorization: str = Header("")):
    key = os.getenv("RAG_TOKEN", "")
    if len(key) < 32 or not secrets.compare_digest(authorization.encode(), f"Bearer {key}".encode()):
        raise HTTPException(401, "Unauthorized")


app = FastAPI(dependencies=[Depends(authorize)], docs_url=None, redoc_url=None, openapi_url=None)


class Entry(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    id: str | None = Field(default=None, max_length=36)
    title: str = Field(min_length=1, max_length=100)
    category: str = Field(min_length=1, max_length=60)
    body: str = Field(min_length=1, max_length=50000)
    published: bool = False


class Query(BaseModel):
    query: str = Field(min_length=1, max_length=1000)


class Identifier(BaseModel):
    id: str = Field(min_length=1, max_length=36)


@lru_cache(maxsize=1)
def encoder():
    from sentence_transformers import SentenceTransformer
    path = storage.ROOT / "model"
    source = str(path) if (path / "model.safetensors").exists() else "sentence-transformers/all-MiniLM-L6-v2"
    return SentenceTransformer(source, device="cpu", cache_folder=str(storage.ROOT / "cache"))


def clean(text):
    return re.sub(r"\s+", " ", unicodedata.normalize("NFKC", text).replace("\x00", "")).strip()


def index(item):
    if not item.published:
        return []
    with model_lock:
        model = encoder()
        body = clean(item.body)
        prefix = clean(f"{item.title} — {item.category}: ")
        tokenizer = model.tokenizer
        budget = min(200, model.max_seq_length - len(tokenizer.encode(prefix)) - 4)
        if budget < 40:
            raise HTTPException(422, "Shorten the title or category.")
        offsets = tokenizer(body, add_special_tokens=False, return_offsets_mapping=True)["offset_mapping"]
        chunks = []
        for i in range(0, len(offsets), budget - 24):
            end = min(i + budget, len(offsets))
            chunks.append(body[offsets[i][0]:offsets[end-1][1]])
            if end == len(offsets):
                break
        if not chunks or len(chunks) > 100:
            raise HTTPException(422, "Please use a shorter, text-based entry.")
        vectors = model.encode([prefix + chunk for chunk in chunks], normalize_embeddings=True)
        return list(zip(chunks, vectors.tolist()))


@app.post("/list")
def listing():
    return {"entries": storage.entries(), "store": "Postgres" if os.getenv("RAG_DATABASE_URL") else "SQLite"}


@app.post("/save")
def save(item: Entry):
    try:
        return {"id": storage.save(item, index(item))}
    except KeyError:
        raise HTTPException(404, "Entry no longer exists.")


@app.post("/delete")
def remove(item: Identifier):
    storage.delete(item.id)
    return {"ok": True}


@app.post("/search")
def search(item: Query):
    with model_lock:
        vector = encoder().encode(clean(item.query), normalize_embeddings=True)
    return {"matches": storage.search(vector.tolist())}


@app.post("/extract")
def extract(file: UploadFile):
    raw = file.file.read(4_000_001)
    if len(raw) > 4_000_000:
        raise HTTPException(413, "Use a file smaller than 4 MB.")
    ext = (file.filename or "").lower().split(".")[-1]
    try:
        if ext == "pdf":
            import pymupdf
            with pymupdf.open(stream=raw, filetype="pdf") as pdf:
                if len(pdf) > 60 or pdf.needs_pass:
                    raise ValueError()
                text = "\n".join(page.get_text() for page in pdf)
        elif ext == "docx":
            from docx import Document
            with zipfile.ZipFile(io.BytesIO(raw)) as archive:
                if sum(i.file_size for i in archive.infolist()) > 20_000_000:
                    raise ValueError()
            doc = Document(io.BytesIO(raw))
            text = "\n".join([p.text for p in doc.paragraphs] +
                             [" | ".join(c.text for c in r.cells) for t in doc.tables for r in t.rows])
        elif ext in ("txt", "md"):
            text = raw.decode("utf-8-sig")
        else:
            raise ValueError()
    except Exception:
        raise HTTPException(422, "Use a readable PDF (up to 60 pages), DOCX, TXT or Markdown file.")
    text = text.replace("\x00", "").strip()
    if not text or len(text) > 50000:
        raise HTTPException(422, "Use a document with 1–50,000 text characters. Scans need OCR first.")
    return {"body": text}
