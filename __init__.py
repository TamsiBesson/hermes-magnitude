"""Moitié « agent » du plugin Magnitude.

Ajoute :
  - la commande /magnitude dans les conversations Hermes
  - la sous-commande terminal `hermes magnitude ...`

Toute la logique vit dans magnitude_core.py (partagé avec le backend de la page).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import magnitude_core as core  # noqa: E402

HELP = """Commandes Magnitude :
  /magnitude status            état du serveur et du moteur actif
  /magnitude models            modèles installés dans Magnitude
  /magnitude use <modèle>      basculer Hermes sur Magnitude (libère le moteur intégré)
  /magnitude back              revenir au moteur llama.cpp intégré
  /magnitude bench <modèle>    mesurer délai avant 1er token + tok/s
  /magnitude start | stop      démarrer / arrêter le serveur Magnitude"""


def _model_name(m) -> str:
    if isinstance(m, dict):
        for k in ("id", "model_id", "modelId", "name"):
            if m.get(k):
                return str(m[k])
    return str(m)


def run_command(argv: list[str]) -> str:
    cmd = argv[0] if argv else "status"
    arg = argv[1] if len(argv) > 1 else ""
    try:
        if cmd in ("help", "-h", "--help"):
            return HELP
        if cmd == "status":
            s = core.status()
            h = s["hermes"]
            lines = [
                f"Magnitude : {'en marche' if s['running'] else 'arrêté'} ({s['url']})",
                f"CLI : {s['bin'] or 'introuvable'} {s['version'] or ''}".rstrip(),
                f"Hermes : {h['provider']} / {h['default']}",
                f"Moteur intégré : {len(s['builtin_engine'])} llama-server actif(s)",
                f"Installation auto : {s['bootstrap']['phase']}"
                + (f" ({s['bootstrap']['error']})" if s['bootstrap'].get('error') else ""),
            ]
            if s["served_models"]:
                lines.append("Servis : " + ", ".join(s["served_models"]))
            return "\n".join(lines)
        if cmd == "models":
            ms = core.models()["models"]
            return "\n".join(
                f"- {m['name']}{' · ' + m['quant'] if m.get('quant') else ''}"
                f"{' · ~' + str(m['speed']) + ' tok/s' if m.get('speed') else ''}"
                f"{' · en cours' if m.get('residency') == 'Ready' else ''}"
                for m in ms) or "Aucun modèle installé."
        if cmd == "use":
            if not arg:
                return "Usage : /magnitude use <modèle>"
            r = core.use_magnitude(arg)
            return "\n".join(["✓ " + s for s in r["steps"]] + [r["note"]])
        if cmd == "back":
            r = core.back_to_builtin()
            return "\n".join("✓ " + s for s in r["steps"]) + \
                "\nRedémarre la passerelle (hermes gateway restart) puis ouvre une nouvelle conversation."
        if cmd == "bench":
            if not arg:
                return "Usage : /magnitude bench <modèle> [tokens_de_contexte]"
            ctx = int(argv[2]) if len(argv) > 2 and argv[2].isdigit() else 0
            b = core.bench(arg, ctx)
            return (f"{b['model']} — 1er token : {b['ttft_s']} s · "
                    f"génération : {b['tok_s']} tok/s · {b['completion_tokens']} tokens "
                    f"(prompt : {b['prompt_tokens']})")
        if cmd == "start":
            return json.dumps(core.start_server(), ensure_ascii=False)
        if cmd == "stop":
            return json.dumps(core.stop_server(), ensure_ascii=False)
        return HELP
    except core.MagnitudeError as e:
        return f"Magnitude : {e}"


def _slash_handler(*args, **kwargs):
    """Handler Hermes : fn(raw_args: str) -> str. Tolère aussi une liste."""
    raw = kwargs.get("args", kwargs.get("text", kwargs.get("arguments", "")))
    for a in args:
        if isinstance(a, str):
            raw = a
            break
        if isinstance(a, (list, tuple)):
            raw = " ".join(map(str, a))
            break
    return run_command(str(raw or "").split())


def _cli_setup(parser) -> None:
    parser.add_argument("action", nargs="?", default="status",
                        help="status | models | use | back | bench | start | stop")
    parser.add_argument("rest", nargs="*", help="modèle, puis tokens de contexte pour bench")


def _cli_handler(args) -> int:
    print(run_command([args.action, *args.rest]))
    return 0


def register(ctx) -> None:
    try:
        ctx.register_command("magnitude", _slash_handler,
                             "Piloter Magnitude (streaming SSD des gros MoE)",
                             args_hint="status | models | use <modèle> | back | bench <modèle>",
                             argument_mode="text")
    except Exception as e:  # ne jamais casser le chargement de Hermes
        print(f"[magnitude] commande /magnitude non enregistrée : {e}", file=sys.stderr)
    try:
        ctx.register_cli_command("magnitude", "Piloter Magnitude depuis le terminal",
                                 _cli_setup, _cli_handler)
    except Exception as e:
        print(f"[magnitude] sous-commande CLI non enregistrée : {e}", file=sys.stderr)
