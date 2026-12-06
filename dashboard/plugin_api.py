"""Backend REST du plugin Magnitude → monté sous /api/plugins/magnitude/.

Les routes sont synchrones (def) : FastAPI les exécute dans un pool de threads,
ce qui évite de bloquer la boucle du gateway pendant les appels au CLI.
"""
from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import magnitude_core as core  # noqa: E402

router = APIRouter()


def _guard(fn, *a, **kw) -> Any:
    try:
        return fn(*a, **kw)
    except core.MagnitudeError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:  # on renvoie l'erreur à l'UI plutôt qu'un 500 muet
        raise HTTPException(status_code=500, detail=f"{type(e).__name__}: {e}")


@router.get("/status")
def status():
    return _guard(core.status)


@router.get("/hardware")
def hardware():
    return {"hardware": _guard(core.hardware)}


@router.get("/models")
def models(all: int = 0):
    return {"models": _guard(core.models, bool(all))}


@router.get("/recommend")
def recommend(limit: int = 10):
    return {"models": _guard(core.recommend, limit)}


@router.post("/server")
def server(body: dict):
    action = (body or {}).get("action")
    if action == "start":
        return _guard(core.start_server)
    if action == "stop":
        return _guard(core.stop_server)
    if action == "open_app":
        return _guard(core.open_app)
    raise HTTPException(status_code=400, detail="action attendue : start | stop | open_app")


@router.post("/install")
def install(body: dict | None = None):
    return _guard(core.install_magnitude, bool((body or {}).get("desktop", True)))


@router.post("/pull")
def pull(body: dict):
    return _guard(core.pull, (body or {}).get("model", "").strip())


@router.post("/cancel")
def cancel(body: dict):
    return _guard(core.cancel, (body or {}).get("model", "").strip())


@router.get("/jobs")
def jobs():
    return {"jobs": _guard(core.jobs)}


@router.post("/use")
def use(body: dict):
    body = body or {}
    return _guard(core.use_magnitude, body.get("model", "").strip(), body.get("free_memory"))


@router.post("/back")
def back(body: dict | None = None):
    return _guard(core.back_to_builtin)


@router.post("/bench")
def bench(body: dict):
    body = body or {}
    return _guard(
        core.bench,
        body.get("model", "").strip(),
        int(body.get("context_tokens") or 0),
        int(body.get("max_tokens") or 200),
    )


@router.get("/settings")
def get_settings():
    s = core.settings()
    s["api_key"] = "••••" if s["api_key"] else ""
    return s


@router.post("/settings")
def set_settings(body: dict):
    body = dict(body or {})
    if body.get("api_key") == "••••":
        body.pop("api_key")
    s = _guard(core.update_settings, body)
    s["api_key"] = "••••" if s["api_key"] else ""
    return s
