# hermes-magnitude

> Hermes Agent plugin for [Magnitude](https://magnitude.dev): run MoE models larger than your memory (SSD expert streaming) from a native Hermes Desktop page, switch engines in one click, benchmark TTFT and tok/s. Docs below are in French.

Plugin Magnitude pour [Hermes Agent](https://github.com/NousResearch/hermes-agent).

Une page **Magnitude** dans Hermes Desktop pour utiliser des modèles MoE plus gros
que la mémoire (streaming d'experts depuis le SSD) sans quitter Hermes :

- démarrer / arrêter le serveur Magnitude, ouvrir son app ;
- voir les modèles installés et les modèles recommandés pour la machine, en télécharger ;
- **Utiliser** un modèle en un clic : Hermes passe sur `custom:magnitude`, le moteur
  llama.cpp intégré est coupé pour libérer la mémoire unifiée, le modèle est préchargé ;
- **Revenir au moteur intégré** en un clic (modèle précédent restauré) ;
- **Mesurer** : délai avant le premier token et tok/s, en prompt court ou avec ~30k tokens
  de contexte (le cas réel d'une session agent).

Aussi disponible dans les conversations (`/magnitude status|models|use|back|bench|start|stop`)
et dans le terminal (`hermes magnitude ...`).

## Prérequis

- Hermes Agent ≥ 0.21.5 avec l'app Desktop
- Magnitude installé (app ou CLI) : https://magnitude.dev

## Installation

```bash
hermes plugins install TamsiBesson/hermes-magnitude --enable
# pour un profil précis :
HERMES_HOME=~/.hermes/profiles/<profil> hermes plugins install TamsiBesson/hermes-magnitude --enable
```

Puis :

1. Hermes Desktop → **Réglages → Plugins → Desktop plugins** → activer **hermes-magnitude**
2. `hermes gateway restart` (charge le backend de la page)
3. **Magnitude** apparaît dans la barre latérale (et ⌘K → « Magnitude : ouvrir »)

Sans le catalogue : `git clone` puis `./install.sh --profile <profil>`.

## Ce que fait « Utiliser »

1. Démarre `magnitude serve` si le serveur ne répond pas sur `127.0.0.1:10100/health`
2. Mémorise le modèle Hermes actuel (pour le retour arrière)
3. `magnitude connections connect hermes --set-model <modèle>` (écrit le fournisseur
   `custom:magnitude` dans le `config.yaml` du profil)
4. Si la case est cochée : `local_runtime.enabled: false` et arrêt du `llama-server` géré par Hermes
5. `magnitude models load <modèle>` en tâche de fond

Ouvre ensuite une **nouvelle conversation**.

« Revenir au moteur intégré » restaure le fournisseur et le modèle d'avant, réactive
`local_runtime`, décharge Magnitude, puis propose de redémarrer la passerelle.

## Structure

```
hermes-magnitude/
├── plugin.yaml            manifeste (moitié agent)
├── __init__.py            /magnitude + `hermes magnitude`
├── magnitude_core.py      logique partagée (CLI Magnitude, config Hermes, bascule, mesure)
├── dashboard/
│   ├── manifest.json      { "name": "hermes-magnitude", "api": "plugin_api.py" }
│   └── plugin_api.py      routes REST → /api/plugins/hermes-magnitude/*
└── desktop/
    └── plugin.js          page, entrée de barre latérale, palette, badge menu modèles, réglages
```

Données du plugin : `<HERMES_HOME>/plugin-data/magnitude/` (état, `serve.log`, logs des téléchargements).

## Limites connues

- **Format JSON** de `magnitude models list --json` / `hardware --json` : non documenté ;
  la page lit les champs courants (`id`, `name`, `size`, `quant`, `status`…) et ignore le reste.
- **Arrêt du moteur intégré** : par config + `SIGTERM` sur le `llama-server` lancé depuis le
  dossier Hermes. Si Hermes le relance, utilise « Désactiver » dans Réglages → Fournisseurs.
- **`dashboard/manifest.json`** : le tableau de bord web peut demander d'autres champs ;
  sans effet sur l'app Desktop.

## Dépannage

- Page vide ou « Plugin non initialisé » : moitié desktop activée ? passerelle redémarrée ?
- « CLI magnitude introuvable » : Réglages → Plugins → hermes-magnitude → chemin du binaire
  (`which magnitude` dans un terminal).
- Le serveur ne démarre pas : voir `<HERMES_HOME>/plugin-data/magnitude/serve.log`.

## Licence

MIT
