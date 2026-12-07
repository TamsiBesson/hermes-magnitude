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

# Le plugin vient d'être chargé par la passerelle : on installe Magnitude (CLI)
# et on lance son service en arrière-plan si ce n'est pas déjà fait.
try:
    core.ensure_bootstrap()
except Exception:  # noqa: BLE001  ne jamais empêcher le chargement des routes
    pass


def _guard(fn, *a, **kw) -> Any:
    try:
        return fn(*a, **kw)
    except core.MagnitudeError as e:
        # Code + variables : la page traduit dans la langue de l'app (texte anglais en secours).
        raise HTTPException(status_code=400, detail={"code": e.code, "vars": e.vars, "message": str(e)})
    except Exception as e:  # on renvoie l'erreur à l'UI plutôt qu'un 500 muet
        raise HTTPException(status_code=500, detail=f"{type(e).__name__}: {e}")


@router.get("/i18n")
def i18n_messages():
    """Messages du backend (étapes, erreurs) dans toutes les langues, pour la page."""
    return core.i18n.MESSAGES


@router.get("/status")
def status():
    return _guard(core.status)


@router.get("/hardware")
def hardware():
    return _guard(core.hardware)


@router.get("/models")
def models(all: int = 0):
    return _guard(core.models, bool(all))


@router.get("/recommend")
def recommend(limit: int = 10):
    return _guard(core.recommend, limit)


@router.post("/server")
def server(body: dict):
    action = (body or {}).get("action")
    if action == "start":
        return _guard(core.start_server)
    if action == "stop":
        return _guard(core.stop_server)
    if action == "autostart":
        return _guard(core.set_autostart, bool(body.get("enabled", True)))
    raise HTTPException(status_code=400, detail="action attendue : start | stop | autostart")


@router.post("/bootstrap")
def bootstrap(body: dict | None = None):
    return _guard(core.ensure_bootstrap, True)


@router.post("/load")
def load(body: dict):
    return _guard(core.load, (body or {}).get("model", "").strip())


@router.post("/stop")
def stop(body: dict | None = None):
    return _guard(core.stop_model, ((body or {}).get("model") or "").strip() or None)


@router.post("/remove")
def remove(body: dict):
    return _guard(core.remove, (body or {}).get("model", "").strip())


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
