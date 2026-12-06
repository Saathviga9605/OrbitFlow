"""Fetch the knowledge-base source at its pinned commit into rag/knowledge_base/_source (data only; nothing there is executed)."""
import os
import subprocess

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEST = os.path.join(HERE, "rag", "knowledge_base", "_source")
REPO = "https://github.com/CrashingGuru/ITUAIReadiness"
COMMIT = "84010da9e9c443afcceeccb86d1700a662223395"

if not os.path.isdir(DEST):
    subprocess.check_call(["git", "clone", "--filter=blob:none", "--sparse", REPO, DEST])
    subprocess.check_call(["git", "-C", DEST, "sparse-checkout", "set", "simulation/server/knowledge/InputDocs"])
subprocess.check_call(["git", "-C", DEST, "checkout", COMMIT])
print("source ready at", DEST)

import urllib.request  # noqa: E402

SUPP = os.path.join(HERE, "rag", "knowledge_base", "_supplement")
os.makedirs(SUPP, exist_ok=True)
import sys  # noqa: E402
sys.path.insert(0, HERE)
from rag.ingest import SUPPLEMENT_DOCS  # noqa: E402

for name, meta in SUPPLEMENT_DOCS.items():   # saved under the file name the ingester expects, whatever the URL looks like
    dest = os.path.join(SUPP, name)
    if not os.path.exists(dest):
        req = urllib.request.Request(meta["url"], headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req) as r, open(dest, "wb") as f:
            f.write(r.read())
print("supplement ready at", SUPP)
