"""Risk classifier for the diff of an order against the base line (Station 4).

Run the copy that lives on the base line, never the one in the change:
    git show construcao:factory/risk.py | python3 -
"""

import subprocess
from typing import Iterable, Tuple

BASE = "construcao"
# Logins, money, orders from the counter to the kitchen, stock, settings, packages, the factory itself and the approved design.
# The screen that registers products is not here: what it sends is checked by services/produtos.py, which is.
HIGH = (
    "auth",
    "entrar",
    "sessao",
    "acesso",
    "services/loja",
    "security",
    "deps.py",
    "config.py",
    "dinheiro",
    "formato",
    "pagament",
    "caixa",
    "relatorio",
    "venda",
    "pedido",
    "fila",
    "cozinha",
    "cancela",
    "estoque",
    "catalogo",
    "schemas/produtos",
    "services/produtos",
    "migrations",
    "secret",
    ".github/",
    "factory/",
    "docker-compose",
    "pyproject.toml",
    "package.json",
    "DESIGN.md",
    "theme.css",
)
LOW = (".md", ".css", ".txt", ".png")
# Written by the package managers: nobody reads them line by line.
GENERATED = ("uv.lock", "package-lock.json")
# The pictures the screen tests take. The reviewer opens them; they have no lines to count.
PICTURES = "docs/telas/"
MAX_DIFF_LINES = 1000


def _is_test_file(path: str) -> bool:
    return "/tests/" in path or path.startswith("tests/") or ".test." in path or ".spec." in path


def risk(rows: Iterable[Tuple[int, int, str]]) -> str:
    """Classify a list of (added, removed, path) diff entries."""
    items = [row for row in rows if not row[2].endswith(GENERATED) and not (row[2].startswith(PICTURES) and row[2].endswith(".png"))]
    if not items:
        return "low: no changes"
    if sum(added + removed for added, removed, _ in items) > MAX_DIFF_LINES:
        return "high: too big to check"
    for _, removed, path in items:
        # A component is named in PascalCase: pages/Estoque.tsx is as much about stock as services/estoque.py.
        if any(word.lower() in path.lower() for word in HIGH):
            return f"high: {path}"
        if _is_test_file(path) and removed > 0:
            return "high: removed test lines"
    if all(path.endswith(LOW) for _, _, path in items):
        return "low: words and looks only"
    return "medium: normal code"


def _parse_numstat(output: str) -> list[Tuple[int, int, str]]:
    rows: list[Tuple[int, int, str]] = []
    for line in output.splitlines():
        if not line.strip():
            continue
        added, removed, path = line.split("\t", 2)
        rows.append((999 if added == "-" else int(added), 999 if removed == "-" else int(removed), path))
    return rows


if __name__ == "__main__":
    out = subprocess.check_output(["git", "diff", "--numstat", "--no-renames", f"{BASE}...HEAD"], text=True)
    print(risk(_parse_numstat(out)))
