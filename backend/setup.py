"""Generate development-only secrets without printing them."""
from pathlib import Path
from secrets import token_urlsafe
from dotenv import dotenv_values

path = Path(".env.local")
current = dotenv_values(path)
with path.open("a") as f:
    for name, value in {
        "RAG_URL": "http://127.0.0.1:8010",
        "RAG_TOKEN": token_urlsafe(32),
        "LOCAL_ADMIN_KEY": token_urlsafe(32),
    }.items():
        if name not in current:
            f.write(f"\n{name}={value}\n")
path.chmod(0o600)
