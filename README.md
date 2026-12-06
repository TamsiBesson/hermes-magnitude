# hermes-magnitude

> Hermes Agent plugin for **[Magnitude](https://magnitude.dev)** ([magnitudedev/magnitude](https://github.com/magnitudedev/magnitude), Apache-2.0): installs the Magnitude CLI, runs it as a background service, and brings a Magnitude-style models page into Hermes Desktop — run MoE models larger than your memory (SSD expert streaming), switch Hermes between engines in one click. Docs below are in French.

## Crédits

Tout le travail d'inférence est fait par **[Magnitude](https://magnitude.dev)**, le moteur
d'inférence local open source de Magnitude AI : profilage de la machine, recommandations,
noyaux ajustés au matériel, streaming des experts MoE depuis le SSD.

- Site : https://magnitude.dev · Documentation : https://docs.magnitude.dev
- Code source : https://github.com/magnitudedev/magnitude (licence Apache-2.0)

Ce plugin est un projet indépendant, **non affilié à Magnitude AI ni à Nous Research**.
Il n'embarque aucun code de Magnitude : il installe le CLI officiel avec l'installeur officiel,
le pilote via ses commandes documentées (`magnitude … --json`) et reprend la présentation de
l'app Magnitude (palette, cartes de modèles, carte mémoire) dans une page Hermes.

![Aperçu de la page (données d'exemple)](docs/apercu.png)

## Ce que fait le plugin

**À l'installation, sans rien demander :**
1. télécharge l'installeur officiel (`https://magnitude.dev/install.sh`) et installe le **CLI seul**
   dans `~/.magnitude` (pas d'app, aucun droit administrateur) ;
2. lance `magnitude serve` **en arrière-plan** : sur macOS, un LaunchAgent utilisateur
   (`~/Library/LaunchAgents/dev.magnitude.serve.hermes.plist`) qui démarre avec la session et
   relance le serveur s'il s'arrête.

Si l'app Magnitude ou le service officiel tournent déjà, le plugin les utilise tels quels.

**Dans Hermes Desktop** (Réglages → Plugins → Magnitude, ou « Magnitude » dans la barre latérale) :
- **carte d'état** : modèle chargé, mémoire unifiée (poids · cache · calcul · autres apps · libre),
  part des experts gardés en mémoire en streaming, modèle utilisé par Hermes ;
- **Tes modèles** : vitesse estimée sur une longue conversation, taille, état
  (Charger · En cours · Arrêter · progression du téléchargement), mesure réelle
  (délai avant 1er token + tok/s, en prompt court ou ~30k tokens) ;
- **Recommandés pour ta machine** : la sélection de Magnitude, avec la répartition
  mémoire / SSD de chaque modèle et une alerte si le SSD manque de place ;
- **Utiliser dans Hermes** : Hermes passe sur `custom:magnitude`, le moteur llama.cpp intégré est
  coupé pour libérer la mémoire ; **Revenir au moteur intégré** remet tout comme avant.

Aussi en conversation (`/magnitude status|models|use|back|bench|start|stop`) et dans le terminal
(`hermes magnitude …`).

## Installation

```bash
hermes plugins install TamsiBesson/hermes-magnitude --enable
# pour un profil précis :
hermes -p <profil> plugins install TamsiBesson/hermes-magnitude --enable
```

Puis, si la page n'apparaît pas tout de suite : Réglages → Plugins → Desktop plugins → activer
**hermes-magnitude**, et `hermes gateway restart`.

## Réglages avancés

Réglages → Plugins → Magnitude → Réglages avancés :
- service en arrière-plan (démarrage avec la session macOS) — activé par défaut ;
- couper le moteur llama.cpp de Hermes en passant sur Magnitude — activé par défaut ;
- chemin du CLI, URL du serveur, clé API (serveur distant).

Pour tout retirer : décocher le service en arrière-plan (supprime le LaunchAgent), désinstaller
le plugin, puis suivre la désinstallation de Magnitude dans sa documentation.

## Structure

```
hermes-magnitude/
├── plugin.yaml            manifeste
├── __init__.py            /magnitude + `hermes magnitude`
├── magnitude_core.py      installation, service, CLI Magnitude, bascule Hermes, mesure
├── dashboard/
│   ├── manifest.json      { "name": "hermes-magnitude", "api": "plugin_api.py" }
│   └── plugin_api.py      routes REST → /api/plugins/hermes-magnitude/*
├── desktop/plugin.js      page, barre latérale, palette, badge du menu des modèles, réglages
└── docs/apercu.png
```

Journaux : `<HERMES_HOME>/plugin-data/magnitude/bootstrap.log` (installation) et
`~/.magnitude/logs/serve.log` (serveur).

## Licence

Plugin : MIT. Magnitude : Apache-2.0, © Magnitude AI — https://github.com/magnitudedev/magnitude
