"""Agent half of the hermes-magnitude plugin.

Adds the /magnitude chat command and the `hermes magnitude ...` terminal command.
All logic lives in magnitude_core.py (shared with the page backend); messages come
from magnitude_i18n.py, in Hermes' display language (English by default).
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import magnitude_core as core  # noqa: E402
from magnitude_i18n import tr  # noqa: E402


def _step(s, lang: str) -> str:
    if isinstance(s, dict) and s.get("key"):
        return tr(s["key"], lang, **(s.get("vars") or {}))
    return str(s)


def run_command(argv: list[str]) -> str:
    cmd = argv[0] if argv else "status"
    arg = argv[1] if len(argv) > 1 else ""
    lang = core.hermes_language()
    try:
        if cmd in ("help", "-h", "--help"):
            return tr("cli.help", lang)
        if cmd == "status":
            s = core.status()
            h = s["hermes"]
            boot = s["bootstrap"]
            lines = [
                tr("cli.server", lang, state=tr("cli.running" if s["running"] else "cli.stopped", lang), url=s["url"]),
                tr("cli.cli", lang, path=f"{s['bin'] or tr('cli.not_found', lang)} {s['version'] or ''}".rstrip()),
                tr("cli.hermes", lang, provider=h["provider"], model=h["default"]),
                tr("cli.engine", lang, n=len(s["builtin_engine"])),
                tr("cli.bootstrap", lang, phase=boot["phase"]) + (f" ({boot['error']})" if boot.get("error") else ""),
            ]
            if s["served_models"]:
                lines.append(tr("cli.served", lang, models=", ".join(s["served_models"])))
            return "\n".join(lines)
        if cmd == "models":
            ms = core.models()["models"]
            return "\n".join(
                f"- {m['name']}{' · ' + m['quant'] if m.get('quant') else ''}"
                f"{' · ~' + str(round(m['speed'])) + ' tok/s' if m.get('speed') else ''}"
                f"{' · ' + tr('cli.loaded', lang) if m.get('residency') == 'Ready' else ''}"
                for m in ms) or tr("cli.no_models", lang)
        if cmd == "use":
            if not arg:
                return tr("cli.usage_use", lang)
            r = core.use_magnitude(arg)
            return "\n".join(["✓ " + _step(x, lang) for x in r["steps"]] + [_step(r["note"], lang)])
        if cmd == "back":
            r = core.back_to_builtin()
            return "\n".join("✓ " + _step(x, lang) for x in r["steps"]) + "\n" + tr("cli.restart", lang)
        if cmd == "bench":
            if not arg:
                return tr("cli.usage_bench", lang)
            ctx = 0
            if len(argv) > 2:
                if not argv[2].isdigit():
                    return tr("cli.invalid_context_tokens", lang, value=argv[2])
                ctx = int(argv[2])
            b = core.bench(arg, ctx)
            return tr("cli.bench", lang, model=b["model"], ttft=b["ttft_s"] if b["ttft_s"] is not None else "?", tps=b["tok_s"] if b["tok_s"] is not None else "?",
                      n=b["completion_tokens"], prompt=b["prompt_tokens"] if b["prompt_tokens"] is not None else "?")
        if cmd == "start":
            r = core.start_server()
            return tr("cli.server_started" if r.get("started") else "cli.server_already_running", lang)
        if cmd == "stop":
            r = core.stop_server()
            if r.get("note"):
                return _step(r["note"], lang)
            return tr("cli.server_stopped" if r.get("stopped") else "cli.server_external", lang)
        return tr("cli.help", lang)
    except core.MagnitudeError as e:
        return tr("cli.error", lang, message=tr("err." + e.code, lang, **e.vars))


def _slash_handler(*args, **kwargs):
    """Hermes handler: fn(raw_args: str) -> str (a list is accepted too)."""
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
    parser.add_argument("rest", nargs="*", help="model, then context tokens for bench")


def _cli_handler(args) -> int:
    print(run_command([args.action, *args.rest]))
    return 0


def register(ctx) -> None:
    try:
        ctx.register_command("magnitude", _slash_handler,
                             "Control Magnitude (SSD streaming for large MoE models)",
                             args_hint="status | models | use <model> | back | bench <model>",
                             argument_mode="text")
    except Exception as e:  # ne jamais casser le chargement de Hermes
        print(f"[magnitude] /magnitude command not registered: {e}", file=sys.stderr)
    try:
        ctx.register_cli_command("magnitude", "Control Magnitude from the terminal",
                                 _cli_setup, _cli_handler)
    except Exception as e:
        print(f"[magnitude] CLI subcommand not registered: {e}", file=sys.stderr)
