# hermes-magnitude

![Magnitude for Hermes Agent](docs/banner.png)

**Run local AI models bigger than your RAM — right inside [Hermes Agent](https://github.com/NousResearch/hermes-agent).**

Big Mixture-of-Experts models only use a few percent of their weights for each token.
[Magnitude](https://magnitude.dev) takes advantage of that: it keeps the *hot* experts in memory
and streams the rest from your SSD, so a model that would never fit in RAM still answers at
interactive speed. This plugin brings it to Hermes: it installs Magnitude, keeps it running in the
background, shows which models suit your machine and switches Hermes to them in one click.
Free, private, offline — nothing leaves your computer.

Magnitude's own estimates on a MacBook Pro M5 Max with 64 GB, in a long agent conversation:

| Model | On disk | In memory / from the SSD | Speed |
|---|---|---|---|
| Qwen4 35B-A3B (4-bit) | 42.5 GB | 21.2 / 20.4 GB | ~108 tok/s |
| Qwen3.8 Flash Next, 180B (2-bit) | 62.7 GB | 35.9 / 26.8 GB | ~68 tok/s |
| Nemotron 3.5 Super 120B-A12B (2-bit) | 55.4 GB | 40.6 / 11.9 GB | ~16 tok/s |
| DeepSeek V4.1 Flash (2-bit) | 232.7 GB | 40 / 191.7 GB | ~12 tok/s |

Your numbers depend on your chip, memory and SSD: the page shows Magnitude's estimates for *your*
machine and lets you measure the real speed (time to first token and tok/s) in one click.

## Credits

All the inference work is done by **[Magnitude](https://magnitude.dev)**, the open-source local
inference engine by Magnitude AI: machine profiling, recommendations, hardware-tuned kernels,
streaming of MoE experts from the SSD.

- Website: https://magnitude.dev · Docs: https://docs.magnitude.dev
- Source code: https://github.com/magnitudedev/magnitude (Apache-2.0 license)

This plugin is an independent project, **not affiliated with Magnitude AI or Nous Research**.
It bundles no Magnitude code: it installs the official CLI with the official installer, drives
it through its documented commands (`magnitude … --json`) and follows the look of the Magnitude
app (palette, model cards, memory card) in a Hermes page.

## What it does

**On install, with no prompt:**
1. downloads the Magnitude CLI (version pinned in `magnitude_core.py`) from Magnitude's official
   GitHub release, checks it against a pinned SHA-256 and, on macOS, against Magnitude's Apple
   Developer ID signature, then installs it in `~/.magnitude` like Magnitude's own CLI-only
   installer (no app, no script run, no administrator rights);
2. runs `magnitude serve` **in the background**: on macOS, a per-user LaunchAgent
   (`~/Library/LaunchAgents/dev.magnitude.serve.hermes.plist`) that starts at login and
   restarts the server if it stops.

If the Magnitude app or the official service is already running, the plugin uses it as is.
When several Hermes profiles load the plugin at once, a lock makes sure Magnitude is
installed only once.

**In Hermes Desktop** (Settings → Plugins → Magnitude, or "Magnitude" in the sidebar):
- **status card**: loaded model, unified memory (weights · cache · compute · other apps · free),
  share of experts kept in memory when streaming, model Hermes is using;
- **Your models**: estimated speed in a long conversation, size, state
  (Load · Running · Stop · download progress), real measurement
  (time to first token + tok/s, short prompt or ~30k tokens);
- **Recommended for your machine**: Magnitude's picks, with each model's memory / SSD split
  and a warning when the SSD lacks space;
- **Use in Hermes**: Hermes switches to `custom:magnitude` and the built-in llama.cpp engine is
  stopped to free memory; **Back to the built-in engine** restores everything.

Also available in chats (`/magnitude status|models|use|back|bench|start|stop`) and in the
terminal (`hermes magnitude …`).

## Disclosure

What the plugin does on your machine, so you know before installing:

- **Network:** downloads one archive, the Magnitude CLI pinned by version and SHA-256, from
  `github.com/magnitudedev/magnitude/releases`; model downloads go to Hugging Face through
  Magnitude, only when you click Download. Magnitude itself may update through its own updater.
- **Shell commands:** runs the `magnitude` CLI, `codesign` (signature check), `launchctl` (macOS
  service), `ps` and `sysctl`/`vm_stat` (memory figures), and `hermes config set` to switch models.
- **Background process:** `magnitude serve`, kept alive by a per-user LaunchAgent; untick
  "Run Magnitude in the background" in Advanced settings to remove it.
- **Files outside the plugin:** `~/.magnitude` (CLI, logs), `~/Library/LaunchAgents/dev.magnitude.serve.hermes.plist`,
  and the active profile's `config.yaml` (model, `local_runtime.enabled`) when you switch engines.
  Switching to Magnitude stops Hermes' own `llama-server` to free memory (optional).
- **No telemetry, no credentials** read or stored by the plugin.

## Languages

English by default. The page and the `/magnitude` command follow Hermes' language:
**English, French, German, Spanish, Japanese, Simplified Chinese, Traditional Chinese,
Russian and Arabic** (right-to-left layout). Any missing string falls back to English.

Only the English and French texts were written by a native speaker; the other translations
were made by AI and have not been proofread yet. Corrections are welcome: page strings are in
`MESSAGES` at the top of `desktop/plugin.js`, backend and command strings in `magnitude_i18n.py`.

## Install

```bash
hermes plugins install TamsiBesson/hermes-magnitude --enable
# for a specific profile:
hermes -p <profile> plugins install TamsiBesson/hermes-magnitude --enable
```

If the page does not show up right away: Settings → Plugins → Desktop plugins → enable
**hermes-magnitude**, then `hermes gateway restart`.

## Advanced settings

Settings → Plugins → Magnitude → Advanced settings:
- run in the background (macOS service started at login) — on by default;
- stop Hermes' llama.cpp engine when switching to Magnitude — on by default;
- CLI path, server URL.

To remove everything: untick the background service (removes the LaunchAgent), uninstall the
plugin, then follow the uninstall steps in Magnitude's documentation.

## Layout

```
hermes-magnitude/
├── plugin.yaml            manifest
├── __init__.py            /magnitude + `hermes magnitude`
├── magnitude_core.py      install, service, Magnitude CLI, Hermes switch, benchmark
├── magnitude_i18n.py      backend and command messages (9 languages)
├── dashboard/
│   ├── manifest.json      { "name": "hermes-magnitude", "api": "plugin_api.py" }
│   └── plugin_api.py      REST routes → /api/plugins/hermes-magnitude/*
├── desktop/plugin.js      page, sidebar, palette, model-menu badge, settings, page strings
└── docs/preview.png
```

Logs: `<HERMES_HOME>/plugin-data/magnitude/bootstrap.log` (install) and
`~/.magnitude/logs/serve.log` (server).

## En français

**Fais tourner en local des modèles d'IA plus gros que ta RAM, directement dans Hermes.**
Les gros modèles MoE n'utilisent que quelques pourcents de leurs poids à chaque token :
[Magnitude](https://magnitude.dev) garde en mémoire les experts les plus sollicités et lit le reste
sur le SSD, si bien qu'un modèle de 180B tourne sur un Mac de 64 Go. Le plugin installe Magnitude,
le fait tourner en arrière-plan, montre les modèles adaptés à ta machine et y bascule Hermes en un
clic. Gratuit, privé, hors ligne. L'interface suit la langue de Hermes. Installation :
`hermes plugins install TamsiBesson/hermes-magnitude --enable`.

## License

Plugin: MIT. Magnitude: Apache-2.0, © Magnitude AI — https://github.com/magnitudedev/magnitude

## Badges

This repo earned the **YOLO** and **Pair Extraordinaire** GitHub badges through a co-authored PR between @TamsiBesson and Mistral Vibe.

