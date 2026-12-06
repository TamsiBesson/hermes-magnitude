"""Logique partagée du plugin Magnitude pour Hermes.

Pilote Magnitude (CLI `magnitude` + API locale sur 127.0.0.1:10100) et bascule
Hermes entre son moteur llama.cpp intégré et Magnitude.

Utilisé par :
  - dashboard/plugin_api.py  (backend REST de la page desktop)
  - __init__.py              (commande /magnitude et `hermes magnitude ...`)

Aucune dépendance hors stdlib, sauf PyYAML (déjà présent dans Hermes) en option.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import signal
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path
from typing import Any

PROVIDER = "custom:magnitude"
DEFAULT_URL = "http://127.0.0.1:10100"
IS_WINDOWS = os.name == "nt"

_LOCK = threading.RLock()
_JOBS: dict[str, dict[str, Any]] = {}
_SERVE: dict[str, Any] = {"proc": None}
_LLAMA_EXE = re.compile(r"^((?:[^ ]| (?!-))*?/)?llama-server(?: |$)")


# --------------------------------------------------------------------------- #
# Emplacements
# --------------------------------------------------------------------------- #
def hermes_home() -> Path:
    """Dossier Hermes du profil courant : le plugin host fixe HERMES_HOME par profil."""
    return Path(os.environ.get("HERMES_HOME") or (Path.home() / ".hermes")).expanduser()


def data_dir() -> Path:
    d = hermes_home() / "plugin-data" / "magnitude"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _state_path() -> Path:
    return data_dir() / "state.json"


def load_state() -> dict[str, Any]:
    try:
        return json.loads(_state_path().read_text())
    except Exception:
        return {}


def save_state(state: dict[str, Any]) -> None:
    p = _state_path()
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, indent=2, ensure_ascii=False))
    tmp.replace(p)


def settings() -> dict[str, Any]:
    s = load_state().get("settings", {})
    return {
        "bin": s.get("bin") or os.environ.get("MAGNITUDE_BIN") or "",
        "url": (s.get("url") or os.environ.get("MAGNITUDE_URL") or DEFAULT_URL).rstrip("/"),
        "api_key": s.get("api_key") or os.environ.get("MAGNITUDE_API_KEY") or "",
        "free_memory": s.get("free_memory", True),
    }


def update_settings(new: dict[str, Any]) -> dict[str, Any]:
    with _LOCK:
        st = load_state()
        cur = st.get("settings", {})
        for k in ("bin", "url", "api_key", "free_memory"):
            if k in new:
                cur[k] = new[k]
        st["settings"] = cur
        save_state(st)
    return settings()


# --------------------------------------------------------------------------- #
# Lancer des commandes
# --------------------------------------------------------------------------- #
def _env() -> dict[str, str]:
    """PATH élargi : un gateway lancé depuis l'app GUI n'a souvent pas
    /opt/homebrew/bin ni ~/.local/bin, alors que le CLI npm a besoin de node."""
    env = dict(os.environ)
    extra = [
        "/opt/homebrew/bin",
        "/usr/local/bin",
        str(Path.home() / ".local" / "bin"),
        str(Path.home() / ".magnitude" / "bin"),
        str(Path.home() / ".npm-global" / "bin"),
        str(Path.home() / ".hermes" / "bin"),
    ]
    parts = env.get("PATH", "").split(os.pathsep)
    env["PATH"] = os.pathsep.join(parts + [p for p in extra if p not in parts])
    env["HERMES_HOME"] = str(hermes_home())
    return env


def find_magnitude() -> str | None:
    s = settings()
    if s["bin"] and Path(s["bin"]).expanduser().exists():
        return str(Path(s["bin"]).expanduser())
    found = shutil.which("magnitude", path=_env()["PATH"])
    if found:
        return found
    for c in (
        Path.home() / ".magnitude" / "bin" / "magnitude",
        # App desktop : le CLI est livré dans le bundle (cf. install.sh officiel).
        Path("/Applications/Magnitude.app/Contents/Resources/magnitude"),
        Path.home() / "Applications" / "Magnitude.app" / "Contents" / "Resources" / "magnitude",
    ):
        if c.exists():
            return str(c)
    return None


def find_hermes() -> list[str] | None:
    found = shutil.which("hermes", path=_env()["PATH"])
    return [found] if found else None


class MagnitudeError(RuntimeError):
    pass


def run(cmd: list[str], timeout: float = 60) -> subprocess.CompletedProcess:
    try:
        return subprocess.run(
            cmd, capture_output=True, text=True, timeout=timeout, env=_env()
        )
    except FileNotFoundError as e:
        raise MagnitudeError(f"Commande introuvable : {cmd[0]}") from e
    except subprocess.TimeoutExpired as e:
        raise MagnitudeError(f"Délai dépassé ({timeout}s) : {' '.join(cmd)}") from e


def mag(args: list[str], timeout: float = 60) -> subprocess.CompletedProcess:
    b = find_magnitude()
    if not b:
        raise MagnitudeError(
            "CLI `magnitude` introuvable. Installe Magnitude (magnitude.dev) "
            "ou indique son chemin dans Réglages → Plugins → Magnitude."
        )
    return run([b, *args], timeout=timeout)


def parse_json(text: str) -> Any:
    text = (text or "").strip()
    if not text:
        return None
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass
    # Certains CLI impriment des logs avant le JSON : on prend le dernier bloc valide.
    for start_char in ("{", "["):
        i = text.find(start_char)
        while i != -1:
            try:
                return json.loads(text[i:])
            except json.JSONDecodeError:
                i = text.find(start_char, i + 1)
    for line in reversed(text.splitlines()):
        try:
            return json.loads(line)
        except json.JSONDecodeError:
            continue
    return None


def mag_json(args: list[str], timeout: float = 60) -> Any:
    r = mag([*args, "--json"], timeout=timeout)
    data = parse_json(r.stdout)
    if r.returncode != 0 and data is None:
        raise MagnitudeError((r.stderr or r.stdout or "erreur inconnue").strip()[-800:])
    return data


def as_list(data: Any, *keys: str) -> list[Any]:
    if isinstance(data, list):
        return data
    if isinstance(data, dict):
        for k in (*keys, "models", "items", "data", "results", "recommendations"):
            v = data.get(k)
            if isinstance(v, list):
                return v
    return []


# --------------------------------------------------------------------------- #
# API HTTP de Magnitude
# --------------------------------------------------------------------------- #
def _headers() -> dict[str, str]:
    h = {"Content-Type": "application/json"}
    key = settings()["api_key"]
    if key:
        h["Authorization"] = f"Bearer {key}"
    return h


def health(timeout: float = 2.0) -> bool:
    try:
        req = urllib.request.Request(settings()["url"] + "/health", headers=_headers())
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return 200 <= r.status < 300
    except Exception:
        return False


def served_models() -> list[str]:
    try:
        req = urllib.request.Request(
            settings()["url"] + "/inference/v1/models", headers=_headers()
        )
        with urllib.request.urlopen(req, timeout=5) as r:
            data = json.loads(r.read().decode())
        return [m.get("id") for m in as_list(data) if isinstance(m, dict) and m.get("id")]
    except Exception:
        return []


# --------------------------------------------------------------------------- #
# Serveur Magnitude
# --------------------------------------------------------------------------- #
def start_server(wait: float = 45.0) -> dict[str, Any]:
    if health():
        return {"running": True, "started": False}
    with _LOCK:
        p = _SERVE.get("proc")
        if p is None or p.poll() is not None:
            b = find_magnitude()
            if not b:
                raise MagnitudeError("CLI `magnitude` introuvable.")
            log = open(data_dir() / "serve.log", "ab")
            kwargs: dict[str, Any] = {"stdout": log, "stderr": subprocess.STDOUT, "env": _env()}
            if IS_WINDOWS:
                kwargs["creationflags"] = 0x00000200  # CREATE_NEW_PROCESS_GROUP
            else:
                kwargs["start_new_session"] = True
            _SERVE["proc"] = subprocess.Popen([b, "serve"], **kwargs)
    deadline = time.time() + wait
    while time.time() < deadline:
        if health():
            return {"running": True, "started": True}
        p = _SERVE.get("proc")
        if p is not None and p.poll() is not None:
            break
        time.sleep(0.5)
    return {"running": health(), "started": True, "log": tail(data_dir() / "serve.log")}


def stop_server() -> dict[str, Any]:
    with _LOCK:
        p = _SERVE.get("proc")
        if p is not None and p.poll() is None:
            p.terminate()
            try:
                p.wait(10)
            except subprocess.TimeoutExpired:
                p.kill()
            _SERVE["proc"] = None
            return {"stopped": True}
    # Serveur lancé ailleurs (app desktop Magnitude) : on décharge juste les modèles.
    try:
        mag(["models", "stop"], timeout=30)
    except MagnitudeError:
        pass
    return {
        "stopped": False,
        "note": "Serveur lancé hors du plugin (app Magnitude) : modèles déchargés, "
        "quitte l'app Magnitude pour l'arrêter complètement.",
    }


def open_app() -> dict[str, Any]:
    r = mag(["app", "open"], timeout=30)
    return {"ok": r.returncode == 0, "output": (r.stdout or r.stderr).strip()[-500:]}


# --------------------------------------------------------------------------- #
# Tâches longues (téléchargements, chargement)
# --------------------------------------------------------------------------- #
def tail(path: Path, n: int = 4000) -> str:
    try:
        with open(path, "rb") as f:
            f.seek(0, os.SEEK_END)
            size = f.tell()
            f.seek(max(0, size - n))
            return f.read().decode(errors="replace")
    except Exception:
        return ""


def start_job(kind: str, args: list[str], label: str) -> dict[str, Any]:
    b = find_magnitude()
    if not b:
        raise MagnitudeError("CLI `magnitude` introuvable.")
    jid = uuid.uuid4().hex[:10]
    log_path = data_dir() / f"job-{jid}.log"
    log = open(log_path, "wb")
    proc = subprocess.Popen(
        [b, *args], stdout=log, stderr=subprocess.STDOUT, env=_env(),
        **({} if IS_WINDOWS else {"start_new_session": True}),
    )
    with _LOCK:
        _JOBS[jid] = {
            "id": jid, "kind": kind, "label": label, "args": args,
            "proc": proc, "log": log_path, "started": time.time(),
        }
    return job_info(jid)


def job_info(jid: str) -> dict[str, Any]:
    j = _JOBS.get(jid)
    if not j:
        raise MagnitudeError(f"Tâche inconnue : {jid}")
    rc = j["proc"].poll()
    return {
        "id": jid, "kind": j["kind"], "label": j["label"],
        "running": rc is None, "returncode": rc,
        "elapsed": round(time.time() - j["started"], 1),
        "log": tail(j["log"], 1500),
    }


def jobs() -> list[dict[str, Any]]:
    with _LOCK:
        ids = list(_JOBS)
    out = [job_info(i) for i in ids]
    # On oublie les tâches finies depuis plus de 10 min.
    with _LOCK:
        for j in out:
            if not j["running"] and j["elapsed"] > 600:
                _JOBS.pop(j["id"], None)
    return sorted(out, key=lambda j: -j["elapsed"])


def pull(model: str) -> dict[str, Any]:
    return start_job("pull", ["models", "pull", model], f"Téléchargement de {model}")


def cancel(model: str) -> dict[str, Any]:
    r = mag(["models", "cancel", model], timeout=30)
    return {"ok": r.returncode == 0, "output": (r.stdout or r.stderr).strip()[-500:]}


# --------------------------------------------------------------------------- #
# Config Hermes
# --------------------------------------------------------------------------- #
def config_path() -> Path:
    return hermes_home() / "config.yaml"


def read_config() -> dict[str, Any]:
    try:
        import yaml  # type: ignore
        return yaml.safe_load(config_path().read_text()) or {}
    except Exception:
        return {}


def _yaml_set(key: str, value: Any) -> None:
    import yaml  # type: ignore
    p = config_path()
    cfg = read_config()
    node = cfg
    parts = key.split(".")
    for part in parts[:-1]:
        node = node.setdefault(part, {})
    if value is None:
        node.pop(parts[-1], None)
    else:
        node[parts[-1]] = value
    if p.exists():
        shutil.copy2(p, p.with_suffix(".yaml.bak-magnitude"))
    p.write_text(yaml.safe_dump(cfg, sort_keys=False, allow_unicode=True))


def config_set(key: str, value: Any) -> None:
    """`hermes config set` d'abord (garde les commentaires), sinon édition YAML."""
    if value is not None:
        h = find_hermes()
        if h:
            sval = json.dumps(value) if isinstance(value, bool) else str(value)
            try:
                r = run([*h, "config", "set", key, sval], timeout=30)
                if r.returncode == 0:
                    return
            except MagnitudeError:
                pass
    _yaml_set(key, value)


def hermes_model() -> dict[str, Any]:
    cfg = read_config()
    m = cfg.get("model") if isinstance(cfg.get("model"), dict) else {}
    lr = cfg.get("local_runtime") if isinstance(cfg.get("local_runtime"), dict) else {}
    return {
        "provider": m.get("provider"),
        "default": m.get("default"),
        "base_url": m.get("base_url"),
        "local_runtime_enabled": lr.get("enabled"),
        "on_magnitude": str(m.get("provider") or "").endswith("magnitude"),
        "config_path": str(config_path()),
    }


# --------------------------------------------------------------------------- #
# Moteur llama.cpp géré par Hermes
# --------------------------------------------------------------------------- #
def managed_llama_pids() -> list[dict[str, Any]]:
    if IS_WINDOWS:
        return []
    try:
        out = subprocess.run(
            ["ps", "-axo", "pid=,rss=,command="], capture_output=True, text=True, timeout=10
        ).stdout
    except Exception:
        return []
    home = str(hermes_home())
    root = str(Path.home() / ".hermes")
    res = []
    for line in out.splitlines():
        line = line.strip()
        if "llama-server" not in line:
            continue
        try:
            pid_s, rss_s, cmd = line.split(None, 2)
        except ValueError:
            continue
        # L'exécutable lui-même doit être llama-server (pas un shell dont la ligne
        # de commande contient le mot). Le chemin peut contenir des espaces
        # (« Application Support ») mais pas « -option » avant le binaire.
        m = _LLAMA_EXE.match(cmd)
        if not m:
            continue
        exe_dir = m.group(1) or ""
        if home in exe_dir or root in exe_dir or "hermes" in exe_dir.lower():
            res.append({"pid": int(pid_s), "rss_gb": round(int(rss_s) / 1048576, 1), "command": cmd[:200]})
    return res


def free_builtin_engine() -> dict[str, Any]:
    """Coupe le moteur intégré pour rendre sa mémoire unifiée à Magnitude."""
    st = load_state()
    if "prev_local_runtime_enabled" not in st:
        st["prev_local_runtime_enabled"] = hermes_model()["local_runtime_enabled"]
        save_state(st)
    config_set("local_runtime.enabled", False)
    killed = []
    for p in managed_llama_pids():
        try:
            os.kill(p["pid"], signal.SIGTERM)
            killed.append(p)
        except Exception:
            pass
    return {"killed": killed}


# --------------------------------------------------------------------------- #
# Bascule
# --------------------------------------------------------------------------- #
def use_magnitude(model: str, free_memory: bool | None = None) -> dict[str, Any]:
    if not model:
        raise MagnitudeError("Aucun modèle indiqué.")
    if free_memory is None:
        free_memory = bool(settings()["free_memory"])
    steps: list[str] = []

    srv = start_server()
    if not srv.get("running"):
        raise MagnitudeError("Le serveur Magnitude ne démarre pas.\n" + srv.get("log", "")[-800:])
    steps.append("Serveur Magnitude prêt" + (" (démarré)" if srv.get("started") else ""))

    with _LOCK:
        st = load_state()
        cur = hermes_model()
        if not cur["on_magnitude"]:
            st["previous_model"] = {k: cur[k] for k in ("provider", "default", "base_url")}
            save_state(st)

    r = mag(["connections", "connect", "hermes", "--set-model", model], timeout=60)
    if r.returncode == 0:
        steps.append("Hermes connecté à Magnitude (magnitude connections connect hermes)")
    else:
        # Repli : on écrit nous-mêmes le modèle ; l'entrée provider doit déjà exister.
        config_set("model.provider", PROVIDER)
        config_set("model.default", model)
        steps.append("Connexion Magnitude en échec, modèle écrit à la main : "
                     + (r.stderr or r.stdout).strip()[-300:])

    if free_memory:
        fr = free_builtin_engine()
        n = len(fr["killed"])
        steps.append(f"Moteur intégré coupé ({n} processus llama-server arrêté(s))" if n
                     else "Moteur intégré désactivé (aucun serveur en cours)")

    job = start_job("load", ["models", "load", model], f"Chargement de {model}")
    steps.append("Chargement du modèle lancé")
    return {"ok": True, "steps": steps, "job": job, "hermes": hermes_model(),
            "note": "Ouvre une nouvelle conversation pour utiliser le modèle."}


def back_to_builtin() -> dict[str, Any]:
    steps: list[str] = []
    st = load_state()
    prev = st.get("previous_model") or {}
    if prev.get("provider"):
        config_set("model.provider", prev["provider"])
        if prev.get("default"):
            config_set("model.default", prev["default"])
        if prev.get("base_url"):
            config_set("model.base_url", prev["base_url"])
        steps.append(f"Modèle restauré : {prev.get('provider')} / {prev.get('default')}")
    else:
        config_set("model.provider", "llamacpp")
        steps.append("Fournisseur remis sur llamacpp (aucun modèle précédent mémorisé) : "
                     "choisis le modèle dans Réglages → Fournisseurs.")

    prev_lr = st.get("prev_local_runtime_enabled", True)
    config_set("local_runtime.enabled", True if prev_lr is None else bool(prev_lr))
    steps.append("Moteur intégré réactivé")

    try:
        mag(["models", "stop"], timeout=30)
        steps.append("Modèles Magnitude déchargés")
    except MagnitudeError as e:
        steps.append(f"Magnitude non déchargé : {e}")

    st.pop("previous_model", None)
    st.pop("prev_local_runtime_enabled", None)
    save_state(st)
    return {"ok": True, "steps": steps, "hermes": hermes_model(), "restart_gateway": True}


# --------------------------------------------------------------------------- #
# Mesure de vitesse
# --------------------------------------------------------------------------- #
_FILLER = (
    "Le rapport trimestriel détaille les ventes par région, les coûts logistiques "
    "et les écarts au budget pour chaque ligne de produit. "
)


def bench(model: str, context_tokens: int = 0, max_tokens: int = 200) -> dict[str, Any]:
    """Mesure le délai avant le premier token et la vitesse de génération (streaming)."""
    if not health():
        raise MagnitudeError("Le serveur Magnitude ne répond pas.")
    prompt = "Écris un paragraphe d'environ 150 mots sur l'histoire du métro parisien."
    if context_tokens > 0:
        # ~1,3 token par mot en français → nombre de répétitions approximatif.
        reps = max(1, int(context_tokens / (len(_FILLER.split()) * 1.3)))
        prompt = (_FILLER * reps) + "\n\nRésume ce document en un paragraphe."
    body = json.dumps({
        "model": model,
        "messages": [{"role": "user", "content": prompt}],
        "max_tokens": max_tokens,
        "stream": True,
        "stream_options": {"include_usage": True},
    }).encode()
    req = urllib.request.Request(
        settings()["url"] + "/inference/v1/chat/completions",
        data=body, headers=_headers(), method="POST",
    )
    t0 = time.time()
    t_first = None
    chunks = 0
    usage: dict[str, Any] = {}
    try:
        with urllib.request.urlopen(req, timeout=900) as r:
            for raw in r:
                line = raw.decode(errors="replace").strip()
                if not line.startswith("data:"):
                    continue
                payload = line[5:].strip()
                if payload == "[DONE]":
                    break
                try:
                    ev = json.loads(payload)
                except json.JSONDecodeError:
                    continue
                if ev.get("usage"):
                    usage = ev["usage"]
                for ch in ev.get("choices") or []:
                    d = ch.get("delta") or {}
                    if d.get("content") or d.get("reasoning_content") or d.get("reasoning"):
                        if t_first is None:
                            t_first = time.time()
                        chunks += 1
    except urllib.error.HTTPError as e:
        raise MagnitudeError(f"HTTP {e.code} : {e.read().decode(errors='replace')[:400]}") from e
    t_end = time.time()
    n = int(usage.get("completion_tokens") or chunks)
    gen_time = (t_end - t_first) if t_first else 0.0
    return {
        "model": model,
        "context_tokens_target": context_tokens,
        "prompt_tokens": usage.get("prompt_tokens"),
        "completion_tokens": n,
        "ttft_s": round((t_first or t_end) - t0, 2),
        "tok_s": round((n - 1) / gen_time, 1) if gen_time > 0 and n > 1 else None,
        "total_s": round(t_end - t0, 2),
    }


# --------------------------------------------------------------------------- #
# Machine (sans Magnitude)
# --------------------------------------------------------------------------- #
def _sysctl(name: str) -> str:
    try:
        return subprocess.run(["sysctl", "-n", name], capture_output=True, text=True,
                              timeout=5).stdout.strip()
    except Exception:
        return ""


def machine() -> dict[str, Any]:
    info: dict[str, Any] = {}
    chip = _sysctl("machdep.cpu.brand_string")
    if chip:
        info["chip"] = chip
    mem = _sysctl("hw.memsize")
    if mem.isdigit():
        info["memory_gb"] = round(int(mem) / 1024**3)
    try:
        out = subprocess.run(["vm_stat"], capture_output=True, text=True, timeout=5).stdout
        page = 16384
        first = out.splitlines()[0] if out else ""
        if "page size of" in first:
            page = int(first.split("page size of")[1].split()[0])
        vals = {}
        for line in out.splitlines()[1:]:
            if ":" in line:
                k, v = line.split(":", 1)
                v = v.strip().rstrip(".")
                if v.isdigit():
                    vals[k.strip()] = int(v)
        used = (vals.get("Pages active", 0) + vals.get("Pages wired down", 0)
                + vals.get("Pages occupied by compressor", 0)) * page
        if used:
            info["memory_used_gb"] = round(used / 1024**3, 1)
    except Exception:
        pass
    try:
        du = shutil.disk_usage(str(Path.home()))
        info["disk_free_gb"] = round(du.free / 1024**3)
    except Exception:
        pass
    return info


INSTALLER_URL = "https://magnitude.dev/install.sh"


def install_magnitude(desktop: bool = True) -> dict[str, Any]:
    """Lance l'installeur officiel de Magnitude (vérifie signature Apple + sha256)."""
    script = data_dir() / "install.sh"
    r = run(["curl", "-fsSL", "--proto", "=https", INSTALLER_URL, "-o", str(script)], timeout=60)
    if r.returncode != 0:
        raise MagnitudeError("Téléchargement de l'installeur impossible : " + (r.stderr or "").strip()[-300:])
    args = ["sh", str(script)] + (["--desktop"] if desktop else [])
    jid = uuid.uuid4().hex[:10]
    log_path = data_dir() / f"job-{jid}.log"
    proc = subprocess.Popen(args, stdout=open(log_path, "wb"), stderr=subprocess.STDOUT, env=_env(),
                            **({} if IS_WINDOWS else {"start_new_session": True}))
    with _LOCK:
        _JOBS[jid] = {"id": jid, "kind": "install",
                      "label": "Installation de Magnitude" + (" (app)" if desktop else " (CLI)"),
                      "args": args, "proc": proc, "log": log_path, "started": time.time()}
    return job_info(jid)


# --------------------------------------------------------------------------- #
# Vue d'ensemble
# --------------------------------------------------------------------------- #
def status() -> dict[str, Any]:
    b = find_magnitude()
    version = None
    if b:
        try:
            r = run([b, "--version"], timeout=15)
            version = (r.stdout or r.stderr).strip().splitlines()[0] if (r.stdout or r.stderr) else None
        except MagnitudeError:
            pass
    up = health()
    return {
        "bin": b,
        "version": version,
        "running": up,
        "url": settings()["url"],
        "served_models": served_models() if up else [],
        "plugin_started_server": bool(_SERVE.get("proc") and _SERVE["proc"].poll() is None),
        "hermes": hermes_model(),
        "hermes_home": str(hermes_home()),
        "builtin_engine": managed_llama_pids(),
        "machine": machine(),
        "settings": {k: v for k, v in settings().items() if k != "api_key"},
    }


def hardware() -> Any:
    return mag_json(["hardware"], timeout=60)


def models(include_all: bool = False) -> list[Any]:
    args = ["models", "list"] + (["--all"] if include_all else [])
    return as_list(mag_json(args, timeout=60))


def recommend(limit: int = 10) -> list[Any]:
    return as_list(mag_json(["models", "recommend", "--limit", str(limit)], timeout=120))
