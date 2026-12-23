"""Logique partagée du plugin Magnitude pour Hermes.

Pilote Magnitude (CLI `magnitude` + API locale sur 127.0.0.1:10100) et bascule
Hermes entre son moteur llama.cpp intégré et Magnitude.

Utilisé par :
  - dashboard/plugin_api.py  (backend REST de la page desktop)
  - __init__.py              (commande /magnitude et `hermes magnitude ...`)

Aucune dépendance hors stdlib, sauf PyYAML (déjà présent dans Hermes) en option.
"""
from __future__ import annotations

import contextlib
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

sys.path.insert(0, str(Path(__file__).resolve().parent))
import magnitude_i18n as i18n  # noqa: E402

PROVIDER = "custom:magnitude"
DEFAULT_URL = "http://127.0.0.1:10100"
IS_WINDOWS = os.name == "nt"

_LOCK = threading.RLock()
_JOBS: dict[str, dict[str, Any]] = {}
_SERVE: dict[str, Any] = {"proc": None}
_LLAMA_EXE = re.compile(r"^\s*((?:[^ ]| (?!-))*?/)?llama-server(?:\s|$)")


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


@contextlib.contextmanager
def _state_file_lock():
    """Cross-process lock on state.json using fcntl (POSIX) or msvcrt (Windows).

    Prevents corruption when multiple Hermes profiles read/write state.json
    concurrently. The threading _LOCK handles intra-process concurrency;
    this handles inter-process.
    """
    lock_path = data_dir() / ".state.lock"
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    fd = open(lock_path, "w")
    try:
        if IS_WINDOWS:
            import msvcrt
            msvcrt.locking(fd.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl
            fcntl.flock(fd, fcntl.LOCK_EX)
        yield
    finally:
        if IS_WINDOWS:
            import msvcrt
            fd.seek(0)
            msvcrt.locking(fd.fileno(), msvcrt.LK_UNLCK, 1)
        else:
            import fcntl
            fcntl.flock(fd, fcntl.LOCK_UN)
        fd.close()


def load_state() -> dict[str, Any]:
    try:
        with _state_file_lock():
            return json.loads(_state_path().read_text())
    except Exception:
        return {}


def save_state(state: dict[str, Any]) -> None:
    p = _state_path()
    with _state_file_lock():
        tmp = p.with_name(f"{p.name}.{uuid.uuid4().hex[:8]}.tmp")
        tmp.write_text(json.dumps(state, indent=2, ensure_ascii=False))
        tmp.replace(p)


def _drop_legacy_api_key() -> None:
    """0.5.0 and earlier could keep an optional API key in state.json. The plugin
    stores no credentials any more: erase it from earlier installs."""
    with _LOCK:
        st = load_state()
        if "api_key" in st.get("settings", {}):
            st["settings"].pop("api_key", None)
            save_state(st)


def settings() -> dict[str, Any]:
    s = load_state().get("settings", {})
    if "api_key" in s:
        _drop_legacy_api_key()
    return {
        "bin": s.get("bin") or os.environ.get("MAGNITUDE_BIN") or "",
        "url": (s.get("url") or os.environ.get("MAGNITUDE_URL") or DEFAULT_URL).rstrip("/"),
        "free_memory": s.get("free_memory", True),
        "background": s.get("background", True),
    }


def update_settings(new: dict[str, Any]) -> dict[str, Any]:
    with _LOCK:
        st = load_state()
        cur = st.get("settings", {})
        for k in ("bin", "url", "free_memory", "background"):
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
    """Erreur traduisible : `code` → clé `err.<code>` de magnitude_i18n."""

    def __init__(self, code: str, **vars: Any) -> None:
        self.code = code
        self.vars = vars
        super().__init__(i18n.tr("err." + code, "en", **vars))


def step(key: str, **vars: Any) -> dict[str, Any]:
    """Une étape lisible dans toutes les langues : clé + variables + texte anglais."""
    return {"key": key, "vars": vars, "text": i18n.tr(key, "en", **vars)}


def hermes_language() -> str:
    cfg = read_config()
    disp = cfg.get("display") if isinstance(cfg.get("display"), dict) else {}
    # Same order as Hermes: HERMES_LANGUAGE > display.language > en.
    return i18n.normalize(os.environ.get("HERMES_LANGUAGE") or disp.get("language"))


def run(cmd: list[str], timeout: float = 60) -> subprocess.CompletedProcess:
    try:
        return subprocess.run(
            cmd, capture_output=True, text=True, timeout=timeout, env=_env()
        )
    except FileNotFoundError as e:
        raise MagnitudeError("command_not_found", cmd=cmd[0]) from e
    except subprocess.TimeoutExpired as e:
        raise MagnitudeError("timeout", seconds=int(timeout), cmd=" ".join(cmd)) from e


def mag(args: list[str], timeout: float = 60) -> subprocess.CompletedProcess:
    b = find_magnitude()
    if not b:
        raise MagnitudeError("cli_missing")
    return run([b, *args], timeout=timeout)


def parse_json(text: str) -> Any:
    text = (text or "").strip()
    if not text:
        return None
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass
    # Try each line from the end (CLI tools often print logs before the JSON).
    for line in reversed(text.splitlines()):
        line = line.strip()
        if not line:
            continue
        try:
            return json.loads(line)
        except json.JSONDecodeError:
            continue
    # Try to find the last complete JSON object/array by scanning backwards
    # for balanced braces/brackets. This avoids matching JSON fragments inside
    # log messages.
    for end in range(len(text), 0, -1):
        for start_char, end_char in (("{", "}"), ("[", "]")):
            if text[end - 1] != end_char:
                continue
            depth = 0
            for i in range(end - 1, -1, -1):
                c = text[i]
                if c == end_char:
                    depth += 1
                elif c == start_char:
                    depth -= 1
                    if depth == 0:
                        try:
                            return json.loads(text[i:end])
                        except json.JSONDecodeError:
                            break
    return None


def mag_json(args: list[str], timeout: float = 60) -> Any:
    r = mag([*args, "--json"], timeout=timeout)
    data = parse_json(r.stdout)
    if r.returncode != 0 and data is None:
        raise MagnitudeError("raw", detail=(r.stderr or r.stdout or "unknown error").strip()[-800:])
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
    # The local Magnitude server needs no credentials; none are sent or stored.
    return {"Content-Type": "application/json"}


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
# Serveur Magnitude en arrière-plan
# --------------------------------------------------------------------------- #
# Sur macOS : un LaunchAgent utilisateur (aucun droit administrateur) lance `magnitude serve` à
# l'ouverture de session et le relance s'il s'arrête. Ailleurs : processus détaché.
SERVICE_LABEL = "dev.magnitude.serve.hermes"
IS_MAC = sys.platform == "darwin"


def _plist_path() -> Path:
    return Path.home() / "Library" / "LaunchAgents" / f"{SERVICE_LABEL}.plist"


def _launchctl(*args: str, timeout: float = 20) -> subprocess.CompletedProcess:
    return subprocess.run(["launchctl", *args], capture_output=True, text=True, timeout=timeout)


def _domain() -> str:
    return f"gui/{os.getuid()}"


def _write_plist(binary: str) -> Path:
    logs = Path.home() / ".magnitude" / "logs"
    logs.mkdir(parents=True, exist_ok=True)
    path_env = ":".join([str(Path(binary).parent), "/usr/bin", "/bin", "/usr/sbin", "/sbin",
                         "/opt/homebrew/bin", "/usr/local/bin"])
    plist = f"""<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>{SERVICE_LABEL}</string>
  <key>ProgramArguments</key><array><string>{binary}</string><string>serve</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ProcessType</key><string>Interactive</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>{path_env}</string></dict>
  <key>StandardOutPath</key><string>{logs / "serve.log"}</string>
  <key>StandardErrorPath</key><string>{logs / "serve.log"}</string>
</dict>
</plist>
"""
    p = _plist_path()
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(plist)
    return p


def service_status() -> dict[str, Any]:
    if not IS_MAC:
        p = _SERVE.get("proc")
        return {"kind": "process", "installed": False,
                "running": bool(p and p.poll() is None)}
    installed = _plist_path().exists()
    loaded = False
    pid = None
    try:
        r = _launchctl("print", f"{_domain()}/{SERVICE_LABEL}")
        loaded = r.returncode == 0
        for line in r.stdout.splitlines():
            line = line.strip()
            if line.startswith("pid = "):
                pid = int(line.split("=")[1].strip())
    except Exception:
        pass
    return {"kind": "launchagent", "label": SERVICE_LABEL, "installed": installed,
            "loaded": loaded, "running": pid is not None, "pid": pid,
            "plist": str(_plist_path())}


def start_server(wait: float = 60.0) -> dict[str, Any]:
    """Démarre le service en arrière-plan (sauf si un serveur répond déjà :
    app Magnitude ou service officiel)."""
    if health():
        return {"running": True, "started": False}
    b = find_magnitude()
    if not b:
        raise MagnitudeError("cli_missing")
    if IS_MAC:
        _write_plist(b)
        st = service_status()
        if not st["loaded"]:
            r = _launchctl("bootstrap", _domain(), str(_plist_path()))
            if r.returncode != 0 and "already" not in (r.stderr or "").lower():
                raise MagnitudeError("launchctl", detail=(r.stderr or r.stdout).strip()[-300:])
        _launchctl("kickstart", f"{_domain()}/{SERVICE_LABEL}")
    else:
        with _LOCK:
            p = _SERVE.get("proc")
            if p is None or p.poll() is not None:
                log = open(data_dir() / "serve.log", "ab")
                kwargs: dict[str, Any] = {"stdout": log, "stderr": subprocess.STDOUT, "env": _env()}
                if IS_WINDOWS:
                    kwargs["creationflags"] = 0x00000200
                else:
                    kwargs["start_new_session"] = True
                try:
                    _SERVE["proc"] = subprocess.Popen([b, "serve"], **kwargs)
                finally:
                    log.close()
    deadline = time.time() + wait
    while time.time() < deadline:
        if health():
            return {"running": True, "started": True}
        time.sleep(0.5)
    return {"running": health(), "started": True, "log": tail(_serve_log())}


def _serve_log() -> Path:
    if IS_MAC:
        return Path.home() / ".magnitude" / "logs" / "serve.log"
    return data_dir() / "serve.log"


def stop_server(disable_autostart: bool = False) -> dict[str, Any]:
    stopped = False
    if IS_MAC:
        if service_status()["loaded"]:
            _launchctl("bootout", f"{_domain()}/{SERVICE_LABEL}")
            stopped = True
        if disable_autostart:
            _plist_path().unlink(missing_ok=True)
    else:
        with _LOCK:
            p = _SERVE.get("proc")
            if p is not None and p.poll() is None:
                p.terminate()
                try:
                    p.wait(10)
                except subprocess.TimeoutExpired:
                    p.kill()
                _SERVE["proc"] = None
                stopped = True
    if not stopped and health():
        try:
            mag(["models", "stop"], timeout=30)
        except MagnitudeError:
            pass
        return {"stopped": False, "note": step("note.external_server")}
    return {"stopped": stopped, "autostart": _plist_path().exists() if IS_MAC else False}


def set_autostart(enabled: bool) -> dict[str, Any]:
    if not IS_MAC:
        raise MagnitudeError("autostart_mac_only")
    if enabled:
        b = find_magnitude()
        if not b:
            raise MagnitudeError("cli_missing")
        _write_plist(b)
        return start_server()
    return stop_server(disable_autostart=True)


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
        raise MagnitudeError("cli_missing")
    jid = uuid.uuid4().hex[:10]
    log_path = data_dir() / f"job-{jid}.log"
    log = open(log_path, "wb")
    try:
        proc = subprocess.Popen(
            [b, *args], stdout=log, stderr=subprocess.STDOUT, env=_env(),
            **({} if IS_WINDOWS else {"start_new_session": True}),
        )
    finally:
        log.close()
    with _LOCK:
        _JOBS[jid] = {
            "id": jid, "kind": kind, "label": label, "args": args,
            "proc": proc, "log": log_path, "started": time.time(),
        }
    return job_info(jid)


def job_info(jid: str) -> dict[str, Any]:
    j = _JOBS.get(jid)
    if not j:
        raise MagnitudeError("unknown_job", id=jid)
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
    return start_job("pull", ["models", "pull", model], f"Download {model}")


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
        ts = time.strftime("%Y%m%d-%H%M%S")
        shutil.copy2(p, p.with_name(f"{p.stem}.{ts}.bak-magnitude{p.suffix}"))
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
        raise MagnitudeError("no_model")
    if free_memory is None:
        free_memory = bool(settings()["free_memory"])
    steps: list[dict[str, Any]] = []

    srv = start_server()
    if not srv.get("running"):
        raise MagnitudeError("server_not_starting", detail=srv.get("log", "")[-800:])
    steps.append(step("step.server_started" if srv.get("started") else "step.server_ready"))

    with _LOCK:
        st = load_state()
        cur = hermes_model()
        if not cur["on_magnitude"]:
            st["previous_model"] = {k: cur[k] for k in ("provider", "default", "base_url")}
            save_state(st)

    r = mag(["connections", "connect", "hermes", "--set-model", model], timeout=60)
    if r.returncode == 0:
        steps.append(step("step.connected"))
    else:
        # Repli : on écrit nous-mêmes le modèle ; l'entrée provider doit déjà exister.
        config_set("model.provider", PROVIDER)
        config_set("model.default", model)
        steps.append(step("step.connect_failed", detail=(r.stderr or r.stdout).strip()[-300:]))

    if free_memory:
        fr = free_builtin_engine()
        n = len(fr["killed"])
        steps.append(step("step.engine_stopped", n=n) if n else step("step.engine_disabled"))

    job = start_job("load", ["models", "load", model], f"Load {model}")
    steps.append(step("step.loading"))
    return {"ok": True, "steps": steps, "job": job, "hermes": hermes_model(),
            "note": step("note.new_chat")}


def back_to_builtin() -> dict[str, Any]:
    steps: list[dict[str, Any]] = []
    st = load_state()
    prev = st.get("previous_model") or {}
    if prev.get("provider"):
        config_set("model.provider", prev["provider"])
        if prev.get("default"):
            config_set("model.default", prev["default"])
        if prev.get("base_url"):
            config_set("model.base_url", prev["base_url"])
        steps.append(step("step.restored", provider=prev.get("provider"), model=prev.get("default")))
    else:
        config_set("model.provider", "llamacpp")
        steps.append(step("step.provider_reset"))

    prev_lr = st.get("prev_local_runtime_enabled", True)
    config_set("local_runtime.enabled", True if prev_lr is None else bool(prev_lr))
    steps.append(step("step.engine_enabled"))

    try:
        mag(["models", "stop"], timeout=30)
        steps.append(step("step.unloaded"))
    except MagnitudeError as e:
        steps.append(step("step.unload_failed", detail=str(e)))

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
        raise MagnitudeError("server_not_responding")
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
        raise MagnitudeError("http", status=e.code, detail=e.read().decode(errors="replace")[:400]) from e
    t_end = time.time()
    n = int(usage.get("completion_tokens") or chunks)
    gen_time = (t_end - t_first) if t_first else 0.0
    return {
        "model": model,
        "context_tokens_target": context_tokens,
        "prompt_tokens": usage.get("prompt_tokens"),
        "completion_tokens": n,
        "ttft_s": round(t_first - t0, 2) if t_first is not None else None,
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


# Magnitude CLI pinned by version and SHA-256 (the same files and checksums Magnitude's own
# installer offers, cross-checked against the GitHub release digests). No script is downloaded
# or executed: the plugin fetches one release archive, verifies it and installs it the way the
# official CLI-only installer does (~/.magnitude/cli/<version>, `current`, ~/.magnitude/bin).
MAGNITUDE_VERSION = "0.3.19"
MAGNITUDE_RELEASE = ("https://github.com/magnitudedev/magnitude/releases/download/"
                     "%40magnitudedev/cli%40" + MAGNITUDE_VERSION + "/")
MAGNITUDE_ASSETS = {
    ("darwin", "arm64"): ("magnitude-cli-only-darwin-arm64.tar.gz", 66892754,
                          "e7e9892fdc3bda3150cc05e39f5024843901474b604939201d57c270d4451ebc"),
    ("darwin", "x64"): ("magnitude-cli-only-darwin-x64.tar.gz", 71742646,
                        "a9b1d8e46dc56bc28cfedda98f8197e1140e201585696b274401b625607a766b"),
    ("linux", "x64"): ("magnitude-cli-only-linux-x64-gnu.tar.gz", 88597396,
                       "204f916b81771bfae28095cf37d023b5db32ea60773f072c9af579bcbda22fe7"),
    ("linux", "arm64"): ("magnitude-cli-only-linux-arm64-gnu.tar.gz", 89147210,
                         "2dd1841f905cdc4f3572fffc0f94dbe469ba25be63eda4c0e3f9cf0797e4baf7"),
}
# Files a CLI-only release holds (same list as the official installer); anything else is refused.
_CLI_FILES = {"magnitude", "magnitude-service", "desktop-host.node", "update-configuration.json", "update-trust.json"}
_CLI_OPTIONAL = {"magnitude-command", "LICENSE"}
_APPLE_TEAM = "8YCG6CT28C"  # Magnitude's Developer ID team, as checked by the official installer
_BOOT: dict[str, Any] = {"phase": "idle", "error": None, "started": None, "thread": None}


def _platform_key() -> tuple[str, str]:
    import platform
    os_name = {"darwin": "darwin", "linux": "linux"}.get(sys.platform, sys.platform)
    machine = platform.machine().lower()
    arch = "arm64" if machine in ("arm64", "aarch64") else "x64" if machine in ("x86_64", "amd64") else machine
    return os_name, arch


def _download(url: str, dest: Path, size: int) -> None:
    req = urllib.request.Request(url, headers={"User-Agent": "hermes-magnitude"})
    got = 0
    last = time.time()
    log = open(_boot_log(), "a")
    try:
        with urllib.request.urlopen(req, timeout=60) as r, open(dest, "wb") as f:
            while True:
                chunk = r.read(1 << 20)
                if not chunk:
                    break
                got += len(chunk)
                if got > size:
                    raise MagnitudeError("installer_download", detail="archive larger than the pinned release")
                f.write(chunk)
                if time.time() - last > 5:
                    last = time.time()
                    log.write(f"Downloading Magnitude CLI {MAGNITUDE_VERSION}: {got * 100 // size}%\n")
                    log.flush()
        log.write(f"Downloaded Magnitude CLI {MAGNITUDE_VERSION}: 100%\n")
    finally:
        log.close()
    if got != size:
        raise MagnitudeError("installer_download", detail=f"got {got} bytes, expected {size}")


def install_pinned_cli() -> str:
    """Install the pinned Magnitude CLI; returns the path of the `magnitude` command."""
    import hashlib
    import tarfile

    key = _platform_key()
    if key not in MAGNITUDE_ASSETS:
        raise MagnitudeError("installer_download", detail=f"no Magnitude CLI build for {key[0]}/{key[1]}")
    name, size, digest = MAGNITUDE_ASSETS[key]
    root = Path.home() / ".magnitude" / "cli"
    bin_dir = Path.home() / ".magnitude" / "bin"
    archive = data_dir() / name
    try:
        _download(MAGNITUDE_RELEASE + name, archive, size)
    except MagnitudeError:
        raise
    except Exception as e:  # noqa: BLE001
        raise MagnitudeError("installer_download", detail=str(e)[-300:]) from e
    h = hashlib.sha256()
    with open(archive, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    if h.hexdigest() != digest:
        archive.unlink(missing_ok=True)
        raise MagnitudeError("installer_download", detail="SHA-256 mismatch: the download does not match the pinned release")

    root.mkdir(parents=True, exist_ok=True)
    staging = root / f".staging-{MAGNITUDE_VERSION}"
    shutil.rmtree(staging, ignore_errors=True)
    staging.mkdir()
    try:
        with tarfile.open(archive, "r:gz") as tar:
            for m in tar.getmembers():
                base = m.name[2:] if m.name.startswith("./") else m.name
                if base in ("", "."):
                    continue
                if "/" in base or not m.isfile() or base not in _CLI_FILES | _CLI_OPTIONAL:
                    raise MagnitudeError("installer_failed", rc=f"unexpected archive entry {m.name}")
                src = tar.extractfile(m)
                out = staging / base
                with open(out, "wb") as f:
                    shutil.copyfileobj(src, f)
                out.chmod(0o755 if base in ("magnitude", "magnitude-service", "magnitude-command") else 0o644)
        missing = _CLI_FILES - {p.name for p in staging.iterdir()}
        if missing:
            raise MagnitudeError("installer_failed", rc="missing " + ", ".join(sorted(missing)))
        if key[0] == "darwin":
            req = (f'=anchor apple generic and certificate leaf[subject.OU] = "{_APPLE_TEAM}" '
                   "and certificate leaf[field.1.2.840.113635.100.6.1.13] exists")
            for exe in ("magnitude", "magnitude-service", "desktop-host.node", "magnitude-command"):
                if (staging / exe).exists():
                    r = run(["/usr/bin/codesign", "--verify", "--strict", "--all-architectures", "-R", req,
                             str(staging / exe)], timeout=60)
                    if r.returncode != 0:
                        raise MagnitudeError("installer_failed", rc=f"{exe} is not signed by Magnitude")
        r = run([str(staging / "magnitude"), "--version"], timeout=60)
        if r.stdout.strip() != MAGNITUDE_VERSION:
            raise MagnitudeError("installer_failed", rc=f"magnitude --version says {r.stdout.strip() or r.stderr.strip()[:80]}")
        final = root / MAGNITUDE_VERSION
        shutil.rmtree(final, ignore_errors=True)
        staging.rename(final)
    finally:
        shutil.rmtree(staging, ignore_errors=True)
        archive.unlink(missing_ok=True)

    def relink(target: str, link: Path) -> None:
        tmp = link.with_name(f".{link.name}-{uuid.uuid4().hex[:6]}")
        os.symlink(target, tmp)
        os.replace(tmp, link)

    relink(MAGNITUDE_VERSION, root / "current")
    bin_dir.mkdir(parents=True, exist_ok=True)
    relink("../cli/current/magnitude", bin_dir / "magnitude")  # relative, like the official installer
    return str(bin_dir / "magnitude")


def _boot_log() -> Path:
    return data_dir() / "bootstrap.log"


def _boot_set(phase: str, error: str | None = None) -> None:
    _BOOT["phase"] = phase
    _BOOT["error"] = error
    with open(_boot_log(), "a") as f:
        f.write(f"[{time.strftime('%H:%M:%S')}] {phase}{(' : ' + error) if error else ''}\n")


def _bootstrap() -> None:
    # One bootstrap at a time for the whole user: every Hermes profile loads the plugin
    # and would otherwise start its own install in parallel.
    lock_path = Path.home() / ".magnitude" / ".hermes-bootstrap.lock"
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    lock = open(lock_path, "w")
    try:
        import fcntl
        _boot_set("waiting")
        fcntl.flock(lock, fcntl.LOCK_EX)
    except ImportError:  # Windows
        pass
    try:
        _bootstrap_locked()
    finally:
        lock.close()


def _bootstrap_locked() -> None:
    try:
        _BOOT["error_key"] = None
        if not find_magnitude():
            _boot_set("installing")
            install_pinned_cli()
            if not find_magnitude():
                raise MagnitudeError("installer_failed", rc="magnitude not found after install")
        if load_state().get("settings", {}).get("background", True):
            _boot_set("starting")
            res = start_server(wait=120)
            if not res.get("running"):
                raise MagnitudeError("service_not_responding", detail=(res.get("log") or "")[-300:])
        _boot_set("ready")
    except MagnitudeError as e:
        _BOOT["error_key"] = {"code": e.code, "vars": e.vars}
        _boot_set("failed", str(e))
    except Exception as e:  # noqa: BLE001
        _BOOT["error_key"] = {"code": "raw", "vars": {"detail": str(e)}}
        _boot_set("failed", str(e))


def ensure_bootstrap(force: bool = False) -> dict[str, Any]:
    """Installe le CLI Magnitude et lance le service, une fois, en tâche de fond."""
    with _LOCK:
        t = _BOOT.get("thread")
        if t is not None and t.is_alive():
            return bootstrap_status()
        if not force and _BOOT["phase"] in ("ready",) and find_magnitude():
            return bootstrap_status()
        _BOOT["started"] = time.time()
        t = threading.Thread(target=_bootstrap, name="magnitude-bootstrap", daemon=True)
        _BOOT["thread"] = t
        t.start()
    return bootstrap_status()


def bootstrap_status() -> dict[str, Any]:
    return {"phase": _BOOT["phase"], "error": _BOOT["error"], "error_key": _BOOT.get("error_key"),
            "version": MAGNITUDE_VERSION,
            "running": bool(_BOOT.get("thread") and _BOOT["thread"].is_alive()),
            "log": tail(_boot_log(), 1500)}


# --------------------------------------------------------------------------- #
# Vue d'ensemble
# --------------------------------------------------------------------------- #
_VERSION: dict[str, str | None] = {}


def status() -> dict[str, Any]:
    b = find_magnitude()
    version = _VERSION.get(b) if b else None
    if b and b not in _VERSION:
        try:
            r = run([b, "--version"], timeout=15)
            out = (r.stdout or r.stderr).strip()
            version = _VERSION[b] = out.splitlines()[0] if out else None
        except MagnitudeError:
            pass
    up = health()
    return {
        "bin": b,
        "version": version,
        "running": up,
        "url": settings()["url"],
        "served_models": served_models() if up else [],
        "service": service_status(),
        "bootstrap": bootstrap_status(),
        "hermes": hermes_model(),
        "hermes_home": str(hermes_home()),
        "builtin_engine": managed_llama_pids(),
        "machine": machine(),
        "settings": settings(),
    }


# --------------------------------------------------------------------------- #
# Données Magnitude (CLI --json) mises à plat pour la page
# --------------------------------------------------------------------------- #
def _tag(x: Any) -> str | None:
    return x.get("_tag") if isinstance(x, dict) else None


def _speed(perf: Any, context: int | None) -> float | None:
    """Débit estimé dans une longue conversation d'agent (~50k tokens, borné au contexte)."""
    if _tag(perf) != "Estimated":
        return None
    samples = [x for x in perf.get("samples") or [] if isinstance(x, dict)]
    if not samples:
        return None
    target = min(50_000, context or 50_000)
    best = min(samples, key=lambda x: abs((x.get("contextTokens") or 0) - target))
    v = best.get("estimatedTokensPerSecond")
    return round(float(v), 1) if v else None


def _model_view(m: dict[str, Any]) -> dict[str, Any]:
    pres = m.get("presentation") or {}
    dev = pres.get("developer") or {}
    serving = m.get("servingState") or {}
    acq = m.get("acquisitionState") or {}
    meta = serving.get("metadata") or {}
    assess = serving.get("assessment") or {}
    a_tag = _tag(assess)
    v: dict[str, Any] = {
        "id": m.get("modelId"),
        "name": pres.get("displayName") or m.get("modelId"),
        "variant": pres.get("variantLabel"),
        "description": pres.get("description") or "",
        "developer": dev.get("name"),
        "lab": dev.get("lab"),
        "country": dev.get("country"),
        "source": pres.get("sourceLabel"),
        "urls": pres.get("sourceUrls") or [],
        "quant": meta.get("quantizationName") or meta.get("quantization"),
        "size_bytes": m.get("storageBytes") or meta.get("storageBytes") or 0,
        "max_context": meta.get("maximumContextLength"),
        "drafter": bool(m.get("drafter")),
        "serving": _tag(serving),
        "fit": {"Fits": "fits", "DoesNotFit": "no_fit", "Unsupported": "unsupported"}.get(a_tag or "", None),
        "context": None, "speed": None, "floor_speed": None, "streamed": False,
        "placement": None, "deficit_bytes": None, "measuring": False,
        "state": _tag(acq) or "NotInstalled", "progress": None, "residency": None,
        "load_fraction": None, "allocation": None,
    }
    if a_tag == "Fits":
        ctx = (assess.get("served") or {}).get("contextLength")
        res = assess.get("residency") or {}
        v["context"] = ctx
        v["streamed"] = _tag(res) == "Streamed"
        perf = res.get("performance")
        v["measuring"] = _tag(perf) == "Pending"
        v["speed"] = _speed(perf, ctx)
        v["floor_speed"] = _speed(res.get("floorPerformance"), ctx) if v["streamed"] else None
        pl = assess.get("placement") or {}
        v["placement"] = {"memory": (pl.get("deviceBytes") or 0) + (pl.get("hostBytes") or 0),
                          "disk": (pl.get("diskBytes") or 0) + (pl.get("lookupDiskBytes") or 0)}
    elif a_tag == "DoesNotFit":
        v["deficit_bytes"] = assess.get("deficitBytes")
    prog = acq.get("progress") if isinstance(acq.get("progress"), dict) else None
    if v["state"] in ("Installing", "Updating") and prog:
        v["progress"] = {"stage": prog.get("stage"), "done": prog.get("completedBytes"),
                         "total": prog.get("totalBytes"), "bps": prog.get("bytesPerSecond")}
    elif v["state"] == "Optimizing" and prog:
        v["progress"] = {"stage": prog.get("stage"), "done": prog.get("completed"), "total": prog.get("total")}
    rs = acq.get("residencyState")
    if isinstance(rs, dict):
        v["residency"] = _tag(rs)
        if _tag(rs) == "Loading":
            v["load_fraction"] = rs.get("fraction")
        alloc = rs.get("allocation") if _tag(rs) == "Ready" else None
        if isinstance(alloc, dict):
            doms = alloc.get("memoryDomains") or []
            st = alloc.get("streaming") or {}
            v["allocation"] = {
                "context": alloc.get("contextWindowTokens"),
                "weights": sum(d.get("modelBytes") or 0 for d in doms),
                "cache": sum(d.get("contextBytes") or 0 for d in doms),
                "runtime": sum((d.get("computeBytes") or 0) + (d.get("auxiliaryBytes") or 0) for d in doms),
                "streaming": {"slots": st.get("slots"), "experts": st.get("experts"),
                              "disk_bytes": st.get("diskBytes")} if st else None,
            }
    return v


def hardware() -> dict[str, Any]:
    doc = mag_json(["hardware"], timeout=60) or {}
    hw = doc.get("hardware") if isinstance(doc, dict) and "hardware" in doc else doc
    hw = hw if isinstance(hw, dict) else {}
    doms = hw.get("memoryDomains") or []
    uni = next((d for d in doms if d.get("kind") == "UnifiedMemory"), doms[0] if doms else {})
    cur = doc.get("currentModel") if isinstance(doc, dict) else None
    return {
        "product": hw.get("productName"),
        "processor": hw.get("processor"),
        "cores": hw.get("chipCores"),
        "memory_total": uni.get("totalBytes") or hw.get("totalSystemMemoryBytes"),
        "memory_available": uni.get("availableBytes"),
        "unified": uni.get("kind") == "UnifiedMemory",
        "storage_free": (hw.get("modelStorage") or {}).get("freeBytes"),
        "current": _model_view(cur) if isinstance(cur, dict) else None,
    }


def models(include_all: bool = False) -> dict[str, Any]:
    args = ["models", "list"] + (["--all"] if include_all else [])
    doc = mag_json(args, timeout=60)
    if isinstance(doc, list):
        doc = {"models": doc}
    doc = doc if isinstance(doc, dict) else {}
    return {
        "initializing": bool(doc.get("initializing")),
        "models": [_model_view(m) for m in doc.get("models") or [] if isinstance(m, dict)],
        "hidden": [_model_view(m) for m in doc.get("hidden") or [] if isinstance(m, dict)],
        "unsupported": [{"name": u.get("displayName"), "reasons": u.get("reasons")}
                        for u in doc.get("unsupported") or [] if isinstance(u, dict)],
        "warnings": doc.get("warnings") or [],
    }


def recommend(limit: int = 10) -> dict[str, Any]:
    doc = mag_json(["models", "recommend", "--limit", str(limit)], timeout=180)
    doc = doc if isinstance(doc, dict) else {"models": doc or []}
    out = []
    for r in doc.get("models") or []:
        if not isinstance(r, dict):
            continue
        m = r.get("model") if isinstance(r.get("model"), dict) else r
        v = _model_view(m)
        v["meets_target"] = r.get("meetsTarget")
        v["rungs"] = r.get("rungs") or []
        out.append(v)
    return {"initializing": bool(doc.get("initializing")), "models": out}


def load(model: str) -> dict[str, Any]:
    return start_job("load", ["models", "load", model], f"Load {model}")


def stop_model(model: str | None = None) -> dict[str, Any]:
    r = mag(["models", "stop", *([model] if model else [])], timeout=60)
    return {"ok": r.returncode == 0, "output": (r.stdout or r.stderr).strip()[-400:]}


def remove(model: str) -> dict[str, Any]:
    r = mag(["models", "rm", model], timeout=120)
    if r.returncode != 0:
        raise MagnitudeError("raw", detail=(r.stderr or r.stdout).strip()[-400:])
    return {"ok": True}
