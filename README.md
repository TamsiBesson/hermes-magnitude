# hermes-magnitude

![Magnitude for Hermes Agent](docs/banner.jpg)

A [Hermes Agent](https://github.com/NousResearch/hermes-agent) plugin for **[Magnitude](https://magnitude.dev)**:
it installs the Magnitude CLI, runs it as a background service and adds a Magnitude-style
models page to Hermes Desktop. Run MoE models larger than your memory (SSD expert streaming)
and switch Hermes between engines in one click.

![Preview of the page (sample data)](docs/preview.png)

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
1. downloads the official installer (`https://magnitude.dev/install.sh`) and installs the
   **CLI only** in `~/.magnitude` (no app, no administrator rights);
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

- **Network:** downloads `https://magnitude.dev/install.sh` (the official installer, which verifies
  what it downloads) and the Magnitude CLI from Magnitude's GitHub releases; model downloads go to
  Hugging Face through Magnitude, only when you click Download.
- **Shell commands:** runs that installer (`sh`), the `magnitude` CLI, `launchctl` (macOS service),
  `ps` and `sysctl`/`vm_stat` (memory figures), and `hermes config set` to switch models.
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
- CLI path, server URL, API key (remote server).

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

Plugin Hermes pour [Magnitude](https://magnitude.dev) : il installe le CLI officiel, le fait
tourner en arrière-plan et ajoute une page de modèles façon app Magnitude (streaming SSD des
gros MoE, bascule en un clic avec le moteur llama.cpp intégré, mesure des tok/s). L'interface
suit la langue de Hermes, français compris. Installation :
`hermes plugins install TamsiBesson/hermes-magnitude --enable`.

## License

Plugin: MIT. Magnitude: Apache-2.0, © Magnitude AI — https://github.com/magnitudedev/magnitude
