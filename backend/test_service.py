import io
import os
import tempfile
import unittest
from unittest.mock import patch
import pymupdf
from docx import Document
from fastapi.testclient import TestClient
from .main import app, Entry, index


class KnowledgeTests(unittest.TestCase):
    def test_long_document(self):
        chunks = index(Entry(title="Example", category="Test", published=True,
                             body="sample " * 520 + "final marker"))
        self.assertGreater(len(chunks), 1)
        self.assertTrue(chunks[-1][0].endswith("final marker"))
        for _, vector in chunks:
            self.assertEqual(len(vector), 384)
            self.assertAlmostEqual(sum(x*x for x in vector), 1, places=5)

    def test_publication(self):
        with tempfile.TemporaryDirectory() as path, patch.dict(os.environ, {
            "RAG_DATABASE_URL": "", "RAG_SQLITE": path + "/test.db", "RAG_TOKEN": "x"*40
        }):
            client = TestClient(app)
            self.assertEqual(client.post("/list").status_code, 401)
            client.headers["Authorization"] = "Bearer " + "x"*40
            def post(action, **body):
                response = client.post("/"+action, json=body)
                self.assertEqual(response.status_code, 200, response.text)
                return response.json()
            item = dict(title="Outside work", category="Hobbies", body="I spend weekends hiking mountain trails.")
            query = "What does Jaimil enjoy doing in his spare time?"
            item["id"] = post("save", **item)["id"]
            self.assertFalse(post("search", query=query)["matches"])
            post("save", **item, published=True)
            matches = post("search", query="What outdoor activities does he enjoy on weekends?")["matches"]
            self.assertIn("hiking", matches[0]["text"])
            post("save", **item)
            self.assertFalse(post("search", query="weekends hiking")["matches"])
            post("save", **item, published=True)
            post("delete", id=item["id"])
            self.assertFalse(post("search", query="weekends hiking")["matches"])
            doc = Document()
            doc.add_paragraph("Sample document")
            data = io.BytesIO()
            doc.save(data)
            with pymupdf.open() as pdf:
                pdf.new_page().insert_text((25,25),"Sample document")
                files = {"a.pdf":pdf.tobytes(),"a.docx":data.getvalue(),"a.txt":b"Sample document"}
            for name, content in files.items():
                result = client.post("/extract",files={"file":(name, content)})
                self.assertEqual(result.json()["body"], "Sample document")
            self.assertEqual(post("list")["entries"], [])
