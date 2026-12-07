// hermes-magnitude — desktop half of the plugin.
//
// Drives Magnitude (https://magnitude.dev · https://github.com/magnitudedev/magnitude),
// the open-source (Apache-2.0) local inference engine by Magnitude AI. This page follows
// the look of the Magnitude app (slate/blue palette, model cards, memory status card);
// it contains none of its code.
//
// Uncompiled ESM: no JSX, only jsx()/jsxs(). Allowed imports: @hermes/plugin-sdk, react,
// react/jsx-runtime. Strings: English by default, translated through ctx.i18n (MESSAGES).

import * as sdk from '@hermes/plugin-sdk'
import { useCallback, useEffect, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const host = sdk.host
const ROUTES = sdk.ROUTES_AREA ?? 'routes'
const NAV = sdk.SIDEBAR_NAV_AREA ?? 'sidebar.nav'
const PALETTE = sdk.PALETTE_AREA ?? 'palette'
const MODEL_ROW = sdk.MODEL_MENU_ROW_AREA
const PATH = '/magnitude'

const MAGNITUDE_SITE = 'https://magnitude.dev'
const MAGNITUDE_REPO = 'https://github.com/magnitudedev/magnitude'
const PLUGIN_REPO = 'https://github.com/TamsiBesson/hermes-magnitude'
// Plugin icon (original artwork, docs/icon.svg) — not the Magnitude logo.
const ICON = 'data:image/svg+xml,' + encodeURIComponent("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 128 128\" role=\"img\" aria-label=\"hermes-magnitude\"> <defs> <linearGradient id=\"bg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"> <stop offset=\"0\" stop-color=\"#1e293b\"/> <stop offset=\"1\" stop-color=\"#0b1421\"/> </linearGradient> <linearGradient id=\"bar\" x1=\"0\" y1=\"1\" x2=\"0\" y2=\"0\"> <stop offset=\"0\" stop-color=\"#0284c7\"/> <stop offset=\"1\" stop-color=\"#7dd3fc\"/> </linearGradient> <linearGradient id=\"hot\" x1=\"0\" y1=\"1\" x2=\"0\" y2=\"0\"> <stop offset=\"0\" stop-color=\"#7c3aed\"/> <stop offset=\"1\" stop-color=\"#c4b5fd\"/> </linearGradient> <radialGradient id=\"glow\" cx=\"0.5\" cy=\"0.5\" r=\"0.5\"> <stop offset=\"0\" stop-color=\"#a78bfa\" stop-opacity=\".55\"/> <stop offset=\"1\" stop-color=\"#a78bfa\" stop-opacity=\"0\"/> </radialGradient> </defs> <rect x=\"4\" y=\"4\" width=\"120\" height=\"120\" rx=\"28\" fill=\"url(#bg)\"/> <rect x=\"4.5\" y=\"4.5\" width=\"119\" height=\"119\" rx=\"27.5\" fill=\"none\" stroke=\"#334155\"/> <g fill=\"#475569\"> <rect x=\"26\" y=\"96\" width=\"10\" height=\"6\" rx=\"2\" opacity=\".55\"/> <rect x=\"42\" y=\"96\" width=\"10\" height=\"6\" rx=\"2\" opacity=\".7\"/> <rect x=\"58\" y=\"96\" width=\"10\" height=\"6\" rx=\"2\" opacity=\".85\"/> <rect x=\"74\" y=\"96\" width=\"10\" height=\"6\" rx=\"2\"/> <rect x=\"90\" y=\"96\" width=\"10\" height=\"6\" rx=\"2\" opacity=\".55\"/> </g> <rect x=\"26\" y=\"70\" width=\"12\" height=\"20\" rx=\"4\" fill=\"url(#bar)\" opacity=\".75\"/> <rect x=\"44\" y=\"58\" width=\"12\" height=\"32\" rx=\"4\" fill=\"url(#bar)\" opacity=\".85\"/> <rect x=\"62\" y=\"44\" width=\"12\" height=\"46\" rx=\"4\" fill=\"url(#bar)\"/> <rect x=\"80\" y=\"30\" width=\"12\" height=\"60\" rx=\"4\" fill=\"url(#hot)\"/> <circle cx=\"86\" cy=\"22\" r=\"14\" fill=\"url(#glow)\"/> <circle cx=\"86\" cy=\"22\" r=\"4.5\" fill=\"#ede9fe\"/> </svg>")

const PLUGIN_ID = 'hermes-magnitude'
let rest = null
let i18n = null
let openExternal = url => { try { window.open(url, '_blank') } catch (_) {} }

// Magnitude app palette (dark theme).
const M = {
  s200: '#e2e8f0', s300: '#cbd5e1', s400: '#94a3b8', s500: '#64748b', s600: '#475569',
  s700: '#334155', s750: '#293548', s800: '#1e293b', s850: '#172131', s900: '#0f1826',
  blue: '#38bdf8', blue6: '#0284c7', blueBg: 'rgba(12,74,110,.35)', green: '#4dd4a8',
  violet: '#a78bfa', orange: '#fdba74', red: '#f87171',
  font: "'Inter Variable', Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  mono: "'Martian Mono', ui-monospace, SFMono-Regular, Menlo, monospace"
}
const LAB_COLORS = ['#38bdf8', '#a78bfa', '#4dd4a8', '#fdba74', '#f2b8c6', '#7dd3fc']

// --------------------------------------------------------------------------
// i18n — English by default, other languages via ctx.i18n (Hermes falls back to English)
// --------------------------------------------------------------------------
const MESSAGES = {
  en: {
    'dir': 'ltr',
    'stale': 'The plugin backend is out of date: restart the gateway (hermes gateway restart).',
    'notInit': 'Plugin not initialized',
    'unit.gb': 'GB', 'unit.mb': 'MB', 'fmt.decimal': '.',
    'detail.context': 'context {ctx}',
    'detail.drafter': 'drafter',
    'fit.no': "Doesn't fit", 'fit.unsupported': 'Not supported', 'measuring': 'Measuring…',
    'speed.streamed': 'SSD streaming', 'speed.long': 'long conversation', 'speed.unknown': 'speed unknown',
    'badge.pick': '★ Magnitude pick',
    'onDisk': 'on disk',
    'placement.title': 'How {quant} runs on your machine', 'placement.thisModel': 'this model',
    'placement.memory': 'in memory', 'placement.diskExperts': 'read from the SSD (cold experts)', 'placement.diskOnDemand': 'read from the SSD on demand',
    'placement.range': 'Between {low} and {high} depending on which experts stay in memory.',
    'progress.optimizing': 'Optimizing {pct}', 'progress.waiting': 'Waiting…',
    'loading': 'Loading…',
    'boot.failed': 'Magnitude installation failed',
    'boot.waiting': 'Magnitude is being installed by another Hermes profile…',
    'boot.installing': 'Installing Magnitude (CLI) in the background…',
    'boot.desc': 'Magnitude CLI {version} from its official GitHub release, checked against a pinned SHA-256 and Magnitude\'s Apple signature, installed in ~/.magnitude (no administrator rights), then started as a background service. Nothing to do on your side.',
    'status.stopped': 'Magnitude service stopped', 'status.loadingModel': 'Loading {name}{pct}', 'status.noModel': 'No model loaded',
    'svc.background': 'Background · starts with macOS', 'svc.autostart': 'Start at login enabled', 'svc.external': 'Service outside the plugin',
    'mem.unified': 'Unified memory', 'mem.memory': 'Memory', 'mem.weights': 'weights', 'mem.cache': 'cache ({ctx})', 'mem.compute': 'compute',
    'mem.other': 'other apps (incl. Hermes)', 'mem.free': 'free',
    'stream.experts': '{pct} of experts kept in memory', 'stream.disk': '{size} read from the SSD',
    'hermes.builtin': 'Hermes uses {model} on its built-in llama.cpp engine',
    'hermes.magnitude': 'Hermes uses {model} via Magnitude',
    'btn.cancel': 'Cancel', 'btn.retry': 'Retry', 'btn.stop': 'Stop', 'btn.shutdown': 'Shut down', 'btn.start': 'Start',
    'btn.back': 'Back to the built-in engine', 'btn.useCurrent': 'Use {name} in Hermes', 'btn.restartGateway': 'Restart the gateway',
    'btn.load': '▶ Load', 'btn.measure': 'Measure', 'btn.measure30k': 'Measure 30k', 'btn.measure30kTitle': '~30k tokens of context, like an agent session',
    'btn.remove': 'Remove', 'btn.useInHermes': 'Use in Hermes', 'btn.refresh': 'Refresh', 'btn.download': 'Download · {size}', 'btn.downloadPlain': 'Download', 'btn.save': 'Save',
    'credits.short': 'Engine: {magnitude} by Magnitude AI — open source under the Apache-2.0 license ({repo}).',
    'credits.full': 'Engine: {magnitude} by Magnitude AI — open source under the Apache-2.0 license ({repo}). This plugin ({plugin}) is an independent project, not affiliated with Magnitude AI or Nous Research; it drives the official Magnitude CLI and follows the look of the Magnitude app.',
    'toast.loadStarted': 'Loading started', 'toast.downloadStarted': 'Download started: {id}', 'toast.removed': 'Model removed',
    'toast.usingMagnitude': 'Hermes now uses Magnitude', 'toast.backBuiltin': 'Back to the built-in engine',
    'toast.backRestart': 'Back to the built-in engine — restart the gateway',
    'state.downloadFailed': 'Download failed', 'state.loadingPct': 'Loading {pct}', 'state.running': 'Running', 'state.stopping': 'Stopping…',
    'section.mine': 'Your models', 'section.freeDisk': '{size} free on the SSD',
    'mine.startService': 'Start the service to see your models.', 'mine.empty': 'No models yet: pick one from the recommendations below.',
    'bench.pending': 'Measuring…', 'bench.result': 'First token: {ttft} s · generation: {tps} tok/s · {prompt} prompt tokens',
    'section.reco': 'Recommended for your machine', 'reco.evaluating': 'Magnitude is evaluating your machine…',
    'reco.measuring': 'Measuring the machine (only once)…', 'reco.none': 'Nothing more to recommend.',
    'reco.deficit': '{size} of memory short to run it here, even with streaming.',
    'reco.noRoom': 'Not enough space: {size} to download, {free} free.', 'reco.hf': 'View on Hugging Face',
    'section.add': 'Add from Hugging Face', 'add.placeholder': 'owner/repo, owner/repo:QUANT or Hugging Face link',
    'settings.advanced': 'Advanced settings',
    'settings.background': 'Run Magnitude in the background (macOS service, starts at login)',
    'settings.freeMemory': "Stop Hermes' llama.cpp engine when Hermes switches to Magnitude",
    'settings.bin': 'Magnitude CLI path', 'settings.binPh': 'auto-detected (~/.magnitude/bin/magnitude)',
    'settings.url': 'Server URL', 'settings.apiKey': 'API key (remote server only)', 'saved': 'Saved',
    'palette.open': 'Magnitude: open', 'palette.back': 'Magnitude: back to the built-in engine'
  },
  fr: {
    'stale': "Le backend du plugin n'est pas à jour : redémarre la passerelle (hermes gateway restart).",
    'notInit': 'Plugin non initialisé',
    'unit.gb': 'Go', 'unit.mb': 'Mo', 'fmt.decimal': ',',
    'detail.context': 'contexte {ctx}',
    'fit.no': 'Ne rentre pas', 'fit.unsupported': 'Non pris en charge', 'measuring': 'Mesure…',
    'speed.streamed': 'streaming SSD', 'speed.long': 'longue conversation', 'speed.unknown': 'vitesse inconnue',
    'badge.pick': '★ Choix Magnitude',
    'onDisk': 'sur le disque',
    'placement.title': 'Comment {quant} tourne sur ta machine', 'placement.thisModel': 'ce modèle',
    'placement.memory': 'en mémoire', 'placement.diskExperts': 'lus depuis le SSD (experts froids)', 'placement.diskOnDemand': 'lus depuis le SSD à la demande',
    'placement.range': 'Entre {low} et {high} selon les experts gardés en mémoire.',
    'progress.optimizing': 'Optimisation {pct}', 'progress.waiting': 'En attente…',
    'loading': 'Chargement…',
    'boot.failed': "L'installation de Magnitude a échoué",
    'boot.waiting': 'Installation de Magnitude en cours dans un autre profil Hermes…',
    'boot.installing': 'Installation de Magnitude (CLI) en arrière-plan…',
    'boot.desc': "CLI Magnitude {version} depuis sa release GitHub officielle, vérifié par une empreinte SHA-256 figée et la signature Apple de Magnitude, installé dans ~/.magnitude (aucun droit administrateur), puis lancé en service d'arrière-plan. Rien à faire de ton côté.",
    'status.stopped': 'Service Magnitude arrêté', 'status.loadingModel': 'Chargement de {name}{pct}', 'status.noModel': 'Aucun modèle chargé',
    'svc.background': 'En arrière-plan · démarre avec macOS', 'svc.autostart': 'Démarrage auto activé', 'svc.external': 'Service hors plugin',
    'mem.unified': 'Mémoire unifiée', 'mem.memory': 'Mémoire', 'mem.weights': 'poids', 'mem.cache': 'cache ({ctx})', 'mem.compute': 'calcul',
    'mem.other': 'autres apps (dont Hermes)', 'mem.free': 'libre',
    'stream.experts': '{pct} des experts gardés en mémoire', 'stream.disk': '{size} lus depuis le SSD',
    'hermes.builtin': 'Hermes utilise {model} sur son moteur llama.cpp intégré',
    'hermes.magnitude': 'Hermes utilise {model} via Magnitude',
    'btn.cancel': 'Annuler', 'btn.retry': 'Réessayer', 'btn.stop': 'Arrêter', 'btn.shutdown': 'Couper', 'btn.start': 'Démarrer',
    'btn.back': 'Revenir au moteur intégré', 'btn.useCurrent': 'Utiliser {name} dans Hermes', 'btn.restartGateway': 'Redémarrer la passerelle',
    'btn.load': '▶ Charger', 'btn.measure': 'Mesurer', 'btn.measure30k': 'Mesurer 30k', 'btn.measure30kTitle': '~30k tokens de contexte, comme une session agent',
    'btn.remove': 'Supprimer', 'btn.useInHermes': 'Utiliser dans Hermes', 'btn.refresh': 'Actualiser', 'btn.download': 'Télécharger · {size}', 'btn.downloadPlain': 'Télécharger', 'btn.save': 'Enregistrer',
    'credits.short': 'Moteur : {magnitude} par Magnitude AI — open source sous licence Apache-2.0 ({repo}).',
    'credits.full': "Moteur : {magnitude} par Magnitude AI — open source sous licence Apache-2.0 ({repo}). Ce plugin ({plugin}) est un projet indépendant, non affilié à Magnitude AI ni à Nous Research ; il pilote le CLI officiel de Magnitude et reprend le style de l'app Magnitude.",
    'toast.loadStarted': 'Chargement lancé', 'toast.downloadStarted': 'Téléchargement lancé : {id}', 'toast.removed': 'Modèle supprimé',
    'toast.usingMagnitude': 'Hermes utilise maintenant Magnitude', 'toast.backBuiltin': 'Retour au moteur intégré',
    'toast.backRestart': 'Retour au moteur intégré — redémarre la passerelle',
    'state.downloadFailed': 'Échec du téléchargement', 'state.loadingPct': 'Chargement {pct}', 'state.running': 'En cours', 'state.stopping': 'Arrêt…',
    'section.mine': 'Tes modèles', 'section.freeDisk': '{size} libres sur le SSD',
    'mine.startService': 'Démarre le service pour voir tes modèles.', 'mine.empty': 'Aucun modèle pour le moment : choisis-en un dans les recommandations ci-dessous.',
    'bench.pending': 'Mesure en cours…', 'bench.result': '1er token : {ttft} s · génération : {tps} tok/s · {prompt} tokens de prompt',
    'section.reco': 'Recommandés pour ta machine', 'reco.evaluating': 'Magnitude évalue ta machine…',
    'reco.measuring': 'Mesure de la machine en cours (une seule fois)…', 'reco.none': 'Rien de plus à recommander.',
    'reco.deficit': 'Il manque {size} de mémoire pour le faire tourner ici, même en streaming.',
    'reco.noRoom': 'Pas assez de place : {size} à télécharger, {free} libres.', 'reco.hf': 'Voir sur Hugging Face',
    'section.add': 'Ajouter depuis Hugging Face', 'add.placeholder': 'owner/repo, owner/repo:QUANT ou lien Hugging Face',
    'settings.advanced': 'Réglages avancés',
    'settings.background': 'Faire tourner Magnitude en arrière-plan (service macOS, démarre avec la session)',
    'settings.freeMemory': 'Couper le moteur llama.cpp de Hermes quand Hermes passe sur Magnitude',
    'settings.bin': 'Chemin du CLI magnitude', 'settings.binPh': 'détection automatique (~/.magnitude/bin/magnitude)',
    'settings.url': 'URL du serveur', 'settings.apiKey': 'Clé API (seulement pour un serveur distant)', 'saved': 'Enregistré',
    'palette.open': 'Magnitude : ouvrir', 'palette.back': 'Magnitude : revenir au moteur intégré'
  },
  de: {
    'stale': 'Das Plugin-Backend ist nicht aktuell: Gateway neu starten (hermes gateway restart).',
    'notInit': 'Plugin nicht initialisiert',
    'fmt.decimal': ',',
    'detail.context': 'Kontext {ctx}',
    'fit.no': 'Passt nicht', 'fit.unsupported': 'Nicht unterstützt', 'measuring': 'Messung…',
    'speed.streamed': 'SSD-Streaming', 'speed.long': 'lange Unterhaltung', 'speed.unknown': 'Geschwindigkeit unbekannt',
    'badge.pick': '★ Magnitude-Empfehlung',
    'onDisk': 'auf der Festplatte',
    'placement.title': 'So läuft {quant} auf deinem Rechner', 'placement.thisModel': 'dieses Modell',
    'placement.memory': 'im Speicher', 'placement.diskExperts': 'von der SSD gelesen (kalte Experten)', 'placement.diskOnDemand': 'bei Bedarf von der SSD gelesen',
    'placement.range': 'Zwischen {low} und {high}, je nachdem, welche Experten im Speicher bleiben.',
    'progress.optimizing': 'Optimierung {pct}', 'progress.waiting': 'Warten…',
    'loading': 'Wird geladen…',
    'boot.failed': 'Installation von Magnitude fehlgeschlagen',
    'boot.waiting': 'Magnitude wird gerade von einem anderen Hermes-Profil installiert…',
    'boot.installing': 'Magnitude (CLI) wird im Hintergrund installiert…',
    'boot.desc': 'Magnitude-CLI {version} aus der offiziellen GitHub-Release, geprüft gegen eine feste SHA-256-Prüfsumme und Magnitudes Apple-Signatur, installiert in ~/.magnitude (keine Administratorrechte), danach als Hintergrunddienst gestartet. Du musst nichts tun.',
    'status.stopped': 'Magnitude-Dienst gestoppt', 'status.loadingModel': '{name} wird geladen{pct}', 'status.noModel': 'Kein Modell geladen',
    'svc.background': 'Im Hintergrund · startet mit macOS', 'svc.autostart': 'Start bei Anmeldung aktiviert', 'svc.external': 'Dienst außerhalb des Plugins',
    'mem.unified': 'Gemeinsamer Arbeitsspeicher', 'mem.memory': 'Arbeitsspeicher', 'mem.weights': 'Gewichte', 'mem.cache': 'Cache ({ctx})', 'mem.compute': 'Berechnung',
    'mem.other': 'andere Apps (inkl. Hermes)', 'mem.free': 'frei',
    'stream.experts': '{pct} der Experten im Speicher', 'stream.disk': '{size} von der SSD gelesen',
    'hermes.builtin': 'Hermes nutzt {model} mit seiner integrierten llama.cpp-Engine',
    'hermes.magnitude': 'Hermes nutzt {model} über Magnitude',
    'btn.cancel': 'Abbrechen', 'btn.retry': 'Erneut versuchen', 'btn.stop': 'Stoppen', 'btn.shutdown': 'Beenden', 'btn.start': 'Starten',
    'btn.back': 'Zurück zur integrierten Engine', 'btn.useCurrent': '{name} in Hermes verwenden', 'btn.restartGateway': 'Gateway neu starten',
    'btn.load': '▶ Laden', 'btn.measure': 'Messen', 'btn.measure30k': '30k messen', 'btn.measure30kTitle': '~30k Tokens Kontext, wie in einer Agent-Sitzung',
    'btn.remove': 'Entfernen', 'btn.useInHermes': 'In Hermes verwenden', 'btn.refresh': 'Aktualisieren', 'btn.download': 'Herunterladen · {size}', 'btn.downloadPlain': 'Herunterladen', 'btn.save': 'Speichern',
    'credits.short': 'Engine: {magnitude} von Magnitude AI — Open Source unter der Apache-2.0-Lizenz ({repo}).',
    'credits.full': 'Engine: {magnitude} von Magnitude AI — Open Source unter der Apache-2.0-Lizenz ({repo}). Dieses Plugin ({plugin}) ist ein unabhängiges Projekt, nicht mit Magnitude AI oder Nous Research verbunden; es steuert die offizielle Magnitude-CLI und übernimmt das Design der Magnitude-App.',
    'toast.loadStarted': 'Laden gestartet', 'toast.downloadStarted': 'Download gestartet: {id}', 'toast.removed': 'Modell entfernt',
    'toast.usingMagnitude': 'Hermes nutzt jetzt Magnitude', 'toast.backBuiltin': 'Zurück zur integrierten Engine',
    'toast.backRestart': 'Zurück zur integrierten Engine — Gateway neu starten',
    'state.downloadFailed': 'Download fehlgeschlagen', 'state.loadingPct': 'Laden {pct}', 'state.running': 'Läuft', 'state.stopping': 'Wird gestoppt…',
    'section.mine': 'Deine Modelle', 'section.freeDisk': '{size} frei auf der SSD',
    'mine.startService': 'Starte den Dienst, um deine Modelle zu sehen.', 'mine.empty': 'Noch keine Modelle: wähle eines aus den Empfehlungen unten.',
    'bench.pending': 'Messung läuft…', 'bench.result': 'Erstes Token: {ttft} s · Generierung: {tps} tok/s · {prompt} Prompt-Tokens',
    'section.reco': 'Empfohlen für deinen Rechner', 'reco.evaluating': 'Magnitude bewertet deinen Rechner…',
    'reco.measuring': 'Rechner wird vermessen (nur einmal)…', 'reco.none': 'Keine weiteren Empfehlungen.',
    'reco.deficit': 'Es fehlen {size} Arbeitsspeicher, um es hier auszuführen, selbst mit Streaming.',
    'reco.noRoom': 'Nicht genug Platz: {size} zum Herunterladen, {free} frei.', 'reco.hf': 'Auf Hugging Face ansehen',
    'section.add': 'Von Hugging Face hinzufügen', 'add.placeholder': 'owner/repo, owner/repo:QUANT oder Hugging-Face-Link',
    'settings.advanced': 'Erweiterte Einstellungen',
    'settings.background': 'Magnitude im Hintergrund ausführen (macOS-Dienst, startet bei der Anmeldung)',
    'settings.freeMemory': 'Die llama.cpp-Engine von Hermes stoppen, wenn Hermes zu Magnitude wechselt',
    'settings.bin': 'Pfad der Magnitude-CLI', 'settings.binPh': 'automatisch erkannt (~/.magnitude/bin/magnitude)',
    'settings.url': 'Server-URL', 'settings.apiKey': 'API-Schlüssel (nur für einen entfernten Server)', 'saved': 'Gespeichert',
    'palette.open': 'Magnitude: öffnen', 'palette.back': 'Magnitude: zurück zur integrierten Engine'
  },
  es: {
    'stale': 'El backend del plugin no está actualizado: reinicia el gateway (hermes gateway restart).',
    'notInit': 'Plugin no inicializado',
    'fmt.decimal': ',',
    'detail.context': 'contexto {ctx}',
    'fit.no': 'No cabe', 'fit.unsupported': 'No compatible', 'measuring': 'Midiendo…',
    'speed.streamed': 'streaming desde SSD', 'speed.long': 'conversación larga', 'speed.unknown': 'velocidad desconocida',
    'badge.pick': '★ Elección de Magnitude',
    'onDisk': 'en disco',
    'placement.title': 'Cómo funciona {quant} en tu equipo', 'placement.thisModel': 'este modelo',
    'placement.memory': 'en memoria', 'placement.diskExperts': 'leídos del SSD (expertos fríos)', 'placement.diskOnDemand': 'leídos del SSD bajo demanda',
    'placement.range': 'Entre {low} y {high} según los expertos que se mantengan en memoria.',
    'progress.optimizing': 'Optimizando {pct}', 'progress.waiting': 'En espera…',
    'loading': 'Cargando…',
    'boot.failed': 'Falló la instalación de Magnitude',
    'boot.waiting': 'Otro perfil de Hermes está instalando Magnitude…',
    'boot.installing': 'Instalando Magnitude (CLI) en segundo plano…',
    'boot.desc': 'CLI de Magnitude {version} desde su release oficial de GitHub, verificada con un SHA-256 fijo y la firma de Apple de Magnitude, instalada en ~/.magnitude (sin permisos de administrador) y luego iniciada como servicio en segundo plano. No tienes que hacer nada.',
    'status.stopped': 'Servicio de Magnitude detenido', 'status.loadingModel': 'Cargando {name}{pct}', 'status.noModel': 'Ningún modelo cargado',
    'svc.background': 'En segundo plano · se inicia con macOS', 'svc.autostart': 'Inicio con la sesión activado', 'svc.external': 'Servicio fuera del plugin',
    'mem.unified': 'Memoria unificada', 'mem.memory': 'Memoria', 'mem.weights': 'pesos', 'mem.cache': 'caché ({ctx})', 'mem.compute': 'cálculo',
    'mem.other': 'otras apps (incl. Hermes)', 'mem.free': 'libre',
    'stream.experts': '{pct} de los expertos en memoria', 'stream.disk': '{size} leídos del SSD',
    'hermes.builtin': 'Hermes usa {model} con su motor llama.cpp integrado',
    'hermes.magnitude': 'Hermes usa {model} a través de Magnitude',
    'btn.cancel': 'Cancelar', 'btn.retry': 'Reintentar', 'btn.stop': 'Detener', 'btn.shutdown': 'Apagar', 'btn.start': 'Iniciar',
    'btn.back': 'Volver al motor integrado', 'btn.useCurrent': 'Usar {name} en Hermes', 'btn.restartGateway': 'Reiniciar el gateway',
    'btn.load': '▶ Cargar', 'btn.measure': 'Medir', 'btn.measure30k': 'Medir 30k', 'btn.measure30kTitle': '~30k tokens de contexto, como una sesión de agente',
    'btn.remove': 'Eliminar', 'btn.useInHermes': 'Usar en Hermes', 'btn.refresh': 'Actualizar', 'btn.download': 'Descargar · {size}', 'btn.downloadPlain': 'Descargar', 'btn.save': 'Guardar',
    'credits.short': 'Motor: {magnitude} de Magnitude AI — código abierto con licencia Apache-2.0 ({repo}).',
    'credits.full': 'Motor: {magnitude} de Magnitude AI — código abierto con licencia Apache-2.0 ({repo}). Este plugin ({plugin}) es un proyecto independiente, sin relación con Magnitude AI ni con Nous Research; controla la CLI oficial de Magnitude y sigue el estilo de la app de Magnitude.',
    'toast.loadStarted': 'Carga iniciada', 'toast.downloadStarted': 'Descarga iniciada: {id}', 'toast.removed': 'Modelo eliminado',
    'toast.usingMagnitude': 'Hermes ahora usa Magnitude', 'toast.backBuiltin': 'De vuelta al motor integrado',
    'toast.backRestart': 'De vuelta al motor integrado — reinicia el gateway',
    'state.downloadFailed': 'Falló la descarga', 'state.loadingPct': 'Cargando {pct}', 'state.running': 'En ejecución', 'state.stopping': 'Deteniendo…',
    'section.mine': 'Tus modelos', 'section.freeDisk': '{size} libres en el SSD',
    'mine.startService': 'Inicia el servicio para ver tus modelos.', 'mine.empty': 'Aún no hay modelos: elige uno de las recomendaciones de abajo.',
    'bench.pending': 'Midiendo…', 'bench.result': 'Primer token: {ttft} s · generación: {tps} tok/s · {prompt} tokens de prompt',
    'section.reco': 'Recomendados para tu equipo', 'reco.evaluating': 'Magnitude está evaluando tu equipo…',
    'reco.measuring': 'Midiendo el equipo (solo una vez)…', 'reco.none': 'No hay más recomendaciones.',
    'reco.deficit': 'Faltan {size} de memoria para ejecutarlo aquí, incluso con streaming.',
    'reco.noRoom': 'No hay espacio suficiente: {size} por descargar, {free} libres.', 'reco.hf': 'Ver en Hugging Face',
    'section.add': 'Añadir desde Hugging Face', 'add.placeholder': 'owner/repo, owner/repo:QUANT o enlace de Hugging Face',
    'settings.advanced': 'Ajustes avanzados',
    'settings.background': 'Ejecutar Magnitude en segundo plano (servicio de macOS, se inicia con la sesión)',
    'settings.freeMemory': 'Detener el motor llama.cpp de Hermes cuando Hermes pase a Magnitude',
    'settings.bin': 'Ruta de la CLI de Magnitude', 'settings.binPh': 'detección automática (~/.magnitude/bin/magnitude)',
    'settings.url': 'URL del servidor', 'settings.apiKey': 'Clave de API (solo para un servidor remoto)', 'saved': 'Guardado',
    'palette.open': 'Magnitude: abrir', 'palette.back': 'Magnitude: volver al motor integrado'
  },
  ja: {
    'stale': 'プラグインのバックエンドが最新ではありません。ゲートウェイを再起動してください（hermes gateway restart）。',
    'notInit': 'プラグインが初期化されていません',
    'detail.context': 'コンテキスト {ctx}',
    'fit.no': '収まりません', 'fit.unsupported': '非対応', 'measuring': '計測中…',
    'speed.streamed': 'SSD ストリーミング', 'speed.long': '長い会話', 'speed.unknown': '速度不明',
    'badge.pick': '★ Magnitude のおすすめ',
    'onDisk': 'ディスク上',
    'placement.title': 'このマシンでの {quant} の動き方', 'placement.thisModel': 'このモデル',
    'placement.memory': 'メモリ内', 'placement.diskExperts': 'SSD から読み込み（使用頻度の低いエキスパート）', 'placement.diskOnDemand': '必要に応じて SSD から読み込み',
    'placement.range': 'メモリに残るエキスパートに応じて {low}〜{high}。',
    'progress.optimizing': '最適化中 {pct}', 'progress.waiting': '待機中…',
    'loading': '読み込み中…',
    'boot.failed': 'Magnitude のインストールに失敗しました',
    'boot.waiting': '別の Hermes プロファイルが Magnitude をインストール中です…',
    'boot.installing': 'Magnitude（CLI）をバックグラウンドでインストール中…',
    'boot.desc': 'Magnitude CLI {version} を公式の GitHub リリースから取得し、固定の SHA-256 と Magnitude の Apple 署名で検証して ~/.magnitude にインストール（管理者権限は不要）、バックグラウンドサービスとして起動します。操作は不要です。',
    'status.stopped': 'Magnitude サービスは停止しています', 'status.loadingModel': '{name} を読み込み中{pct}', 'status.noModel': '読み込まれたモデルはありません',
    'svc.background': 'バックグラウンド · macOS と同時に起動', 'svc.autostart': 'ログイン時の起動が有効', 'svc.external': 'プラグイン外のサービス',
    'mem.unified': 'ユニファイドメモリ', 'mem.memory': 'メモリ', 'mem.weights': '重み', 'mem.cache': 'キャッシュ（{ctx}）', 'mem.compute': '計算',
    'mem.other': 'ほかのアプリ（Hermes を含む）', 'mem.free': '空き',
    'stream.experts': 'エキスパートの {pct} をメモリに保持', 'stream.disk': 'SSD から {size} を読み込み',
    'hermes.builtin': 'Hermes は内蔵の llama.cpp エンジンで {model} を使用中',
    'hermes.magnitude': 'Hermes は Magnitude 経由で {model} を使用中',
    'btn.cancel': 'キャンセル', 'btn.retry': '再試行', 'btn.stop': '停止', 'btn.shutdown': '終了', 'btn.start': '起動',
    'btn.back': '内蔵エンジンに戻す', 'btn.useCurrent': 'Hermes で {name} を使う', 'btn.restartGateway': 'ゲートウェイを再起動',
    'btn.load': '▶ 読み込む', 'btn.measure': '計測', 'btn.measure30k': '30k で計測', 'btn.measure30kTitle': 'エージェントのセッションと同じく約 3 万トークンのコンテキスト',
    'btn.remove': '削除', 'btn.useInHermes': 'Hermes で使う', 'btn.refresh': '更新', 'btn.download': 'ダウンロード · {size}', 'btn.downloadPlain': 'ダウンロード', 'btn.save': '保存',
    'credits.short': 'エンジン: Magnitude AI の {magnitude} — Apache-2.0 ライセンスのオープンソース（{repo}）。',
    'credits.full': 'エンジン: Magnitude AI の {magnitude} — Apache-2.0 ライセンスのオープンソース（{repo}）。このプラグイン（{plugin}）は Magnitude AI および Nous Research とは無関係の独立したプロジェクトで、Magnitude 公式 CLI を操作し、Magnitude アプリのデザインを踏襲しています。',
    'toast.loadStarted': '読み込みを開始しました', 'toast.downloadStarted': 'ダウンロードを開始しました: {id}', 'toast.removed': 'モデルを削除しました',
    'toast.usingMagnitude': 'Hermes は Magnitude を使用しています', 'toast.backBuiltin': '内蔵エンジンに戻しました',
    'toast.backRestart': '内蔵エンジンに戻しました — ゲートウェイを再起動してください',
    'state.downloadFailed': 'ダウンロードに失敗しました', 'state.loadingPct': '読み込み中 {pct}', 'state.running': '実行中', 'state.stopping': '停止中…',
    'section.mine': 'あなたのモデル', 'section.freeDisk': 'SSD の空き容量 {size}',
    'mine.startService': 'モデルを表示するにはサービスを起動してください。', 'mine.empty': 'まだモデルがありません。下のおすすめから選んでください。',
    'bench.pending': '計測中…', 'bench.result': '最初のトークン: {ttft} 秒 · 生成: {tps} tok/s · プロンプト {prompt} トークン',
    'section.reco': 'このマシンへのおすすめ', 'reco.evaluating': 'Magnitude がマシンを評価しています…',
    'reco.measuring': 'マシンを計測中（初回のみ）…', 'reco.none': 'これ以上のおすすめはありません。',
    'reco.deficit': 'ストリーミングを使っても、ここで動かすにはメモリが {size} 足りません。',
    'reco.noRoom': '空き容量が足りません: ダウンロード {size}、空き {free}。', 'reco.hf': 'Hugging Face で見る',
    'section.add': 'Hugging Face から追加', 'add.placeholder': 'owner/repo、owner/repo:QUANT、または Hugging Face のリンク',
    'settings.advanced': '詳細設定',
    'settings.background': 'Magnitude をバックグラウンドで実行（macOS サービス、ログイン時に起動）',
    'settings.freeMemory': 'Hermes が Magnitude に切り替わったら Hermes の llama.cpp エンジンを停止',
    'settings.bin': 'Magnitude CLI のパス', 'settings.binPh': '自動検出（~/.magnitude/bin/magnitude）',
    'settings.url': 'サーバー URL', 'settings.apiKey': 'API キー（リモートサーバーのみ）', 'saved': '保存しました',
    'palette.open': 'Magnitude: 開く', 'palette.back': 'Magnitude: 内蔵エンジンに戻す'
  },
  zh: {
    'stale': '插件后端不是最新版本：请重启网关（hermes gateway restart）。',
    'notInit': '插件未初始化',
    'detail.context': '上下文 {ctx}',
    'fit.no': '放不下', 'fit.unsupported': '不支持', 'measuring': '测量中…',
    'speed.streamed': 'SSD 流式加载', 'speed.long': '长对话', 'speed.unknown': '速度未知',
    'badge.pick': '★ Magnitude 推荐',
    'onDisk': '磁盘占用',
    'placement.title': '{quant} 在你的机器上如何运行', 'placement.thisModel': '该模型',
    'placement.memory': '在内存中', 'placement.diskExperts': '从 SSD 读取（冷专家）', 'placement.diskOnDemand': '按需从 SSD 读取',
    'placement.range': '介于 {low} 和 {high} 之间，取决于留在内存中的专家。',
    'progress.optimizing': '正在优化 {pct}', 'progress.waiting': '等待中…',
    'loading': '加载中…',
    'boot.failed': 'Magnitude 安装失败',
    'boot.waiting': '另一个 Hermes 配置文件正在安装 Magnitude…',
    'boot.installing': '正在后台安装 Magnitude（CLI）…',
    'boot.desc': '从官方 GitHub 发布获取 Magnitude CLI {version}，用固定的 SHA-256 和 Magnitude 的 Apple 签名校验后安装到 ~/.magnitude（无需管理员权限），然后作为后台服务运行。你无需任何操作。',
    'status.stopped': 'Magnitude 服务已停止', 'status.loadingModel': '正在加载 {name}{pct}', 'status.noModel': '未加载模型',
    'svc.background': '后台运行 · 随 macOS 启动', 'svc.autostart': '已启用登录时启动', 'svc.external': '插件之外的服务',
    'mem.unified': '统一内存', 'mem.memory': '内存', 'mem.weights': '权重', 'mem.cache': '缓存（{ctx}）', 'mem.compute': '计算',
    'mem.other': '其他应用（含 Hermes）', 'mem.free': '可用',
    'stream.experts': '{pct} 的专家保留在内存中', 'stream.disk': '从 SSD 读取 {size}',
    'hermes.builtin': 'Hermes 正在用内置 llama.cpp 引擎运行 {model}',
    'hermes.magnitude': 'Hermes 正在通过 Magnitude 运行 {model}',
    'btn.cancel': '取消', 'btn.retry': '重试', 'btn.stop': '停止', 'btn.shutdown': '关闭', 'btn.start': '启动',
    'btn.back': '切回内置引擎', 'btn.useCurrent': '在 Hermes 中使用 {name}', 'btn.restartGateway': '重启网关',
    'btn.load': '▶ 加载', 'btn.measure': '测量', 'btn.measure30k': '30k 测量', 'btn.measure30kTitle': '约 3 万个 token 的上下文，相当于一次智能体会话',
    'btn.remove': '删除', 'btn.useInHermes': '在 Hermes 中使用', 'btn.refresh': '刷新', 'btn.download': '下载 · {size}', 'btn.downloadPlain': '下载', 'btn.save': '保存',
    'credits.short': '引擎：Magnitude AI 的 {magnitude} — 采用 Apache-2.0 许可证的开源项目（{repo}）。',
    'credits.full': '引擎：Magnitude AI 的 {magnitude} — 采用 Apache-2.0 许可证的开源项目（{repo}）。本插件（{plugin}）是独立项目，与 Magnitude AI 和 Nous Research 无关；它调用 Magnitude 官方 CLI，并沿用 Magnitude 应用的界面风格。',
    'toast.loadStarted': '已开始加载', 'toast.downloadStarted': '已开始下载：{id}', 'toast.removed': '模型已删除',
    'toast.usingMagnitude': 'Hermes 现在使用 Magnitude', 'toast.backBuiltin': '已切回内置引擎',
    'toast.backRestart': '已切回内置引擎 — 请重启网关',
    'state.downloadFailed': '下载失败', 'state.loadingPct': '加载中 {pct}', 'state.running': '运行中', 'state.stopping': '正在停止…',
    'section.mine': '你的模型', 'section.freeDisk': 'SSD 可用空间 {size}',
    'mine.startService': '启动服务后即可查看你的模型。', 'mine.empty': '还没有模型：从下方推荐中选一个吧。',
    'bench.pending': '测量中…', 'bench.result': '首个 token：{ttft} 秒 · 生成：{tps} tok/s · 提示词 {prompt} 个 token',
    'section.reco': '为你的机器推荐', 'reco.evaluating': 'Magnitude 正在评估你的机器…',
    'reco.measuring': '正在测量机器（仅一次）…', 'reco.none': '没有更多推荐。',
    'reco.deficit': '即使使用流式加载，在这里运行也还差 {size} 内存。',
    'reco.noRoom': '空间不足：需下载 {size}，可用 {free}。', 'reco.hf': '在 Hugging Face 上查看',
    'section.add': '从 Hugging Face 添加', 'add.placeholder': 'owner/repo、owner/repo:QUANT 或 Hugging Face 链接',
    'settings.advanced': '高级设置',
    'settings.background': '在后台运行 Magnitude（macOS 服务，登录时启动）',
    'settings.freeMemory': 'Hermes 切换到 Magnitude 时停止 Hermes 的 llama.cpp 引擎',
    'settings.bin': 'Magnitude CLI 路径', 'settings.binPh': '自动检测（~/.magnitude/bin/magnitude）',
    'settings.url': '服务器 URL', 'settings.apiKey': 'API 密钥（仅限远程服务器）', 'saved': '已保存',
    'palette.open': 'Magnitude：打开', 'palette.back': 'Magnitude：切回内置引擎'
  },
  'zh-hant': {
    'stale': '外掛後端不是最新版本：請重新啟動閘道（hermes gateway restart）。',
    'notInit': '外掛未初始化',
    'detail.context': '上下文 {ctx}',
    'fit.no': '放不下', 'fit.unsupported': '不支援', 'measuring': '測量中…',
    'speed.streamed': 'SSD 串流載入', 'speed.long': '長對話', 'speed.unknown': '速度未知',
    'badge.pick': '★ Magnitude 推薦',
    'onDisk': '磁碟佔用',
    'placement.title': '{quant} 在你的電腦上如何執行', 'placement.thisModel': '此模型',
    'placement.memory': '在記憶體中', 'placement.diskExperts': '從 SSD 讀取（冷專家）', 'placement.diskOnDemand': '依需求從 SSD 讀取',
    'placement.range': '介於 {low} 與 {high} 之間，取決於留在記憶體中的專家。',
    'progress.optimizing': '正在最佳化 {pct}', 'progress.waiting': '等待中…',
    'loading': '載入中…',
    'boot.failed': 'Magnitude 安裝失敗',
    'boot.waiting': '另一個 Hermes 設定檔正在安裝 Magnitude…',
    'boot.installing': '正在背景安裝 Magnitude（CLI）…',
    'boot.desc': '從官方 GitHub 發佈取得 Magnitude CLI {version}，以固定的 SHA-256 與 Magnitude 的 Apple 簽章驗證後安裝到 ~/.magnitude（不需要管理員權限），然後以背景服務執行。你不需要做任何事。',
    'status.stopped': 'Magnitude 服務已停止', 'status.loadingModel': '正在載入 {name}{pct}', 'status.noModel': '未載入模型',
    'svc.background': '背景執行 · 隨 macOS 啟動', 'svc.autostart': '已啟用登入時啟動', 'svc.external': '外掛以外的服務',
    'mem.unified': '統一記憶體', 'mem.memory': '記憶體', 'mem.weights': '權重', 'mem.cache': '快取（{ctx}）', 'mem.compute': '運算',
    'mem.other': '其他應用程式（含 Hermes）', 'mem.free': '可用',
    'stream.experts': '{pct} 的專家保留在記憶體中', 'stream.disk': '從 SSD 讀取 {size}',
    'hermes.builtin': 'Hermes 正以內建 llama.cpp 引擎執行 {model}',
    'hermes.magnitude': 'Hermes 正透過 Magnitude 執行 {model}',
    'btn.cancel': '取消', 'btn.retry': '重試', 'btn.stop': '停止', 'btn.shutdown': '關閉', 'btn.start': '啟動',
    'btn.back': '切回內建引擎', 'btn.useCurrent': '在 Hermes 中使用 {name}', 'btn.restartGateway': '重新啟動閘道',
    'btn.load': '▶ 載入', 'btn.measure': '測量', 'btn.measure30k': '30k 測量', 'btn.measure30kTitle': '約 3 萬個 token 的上下文，相當於一次代理工作階段',
    'btn.remove': '移除', 'btn.useInHermes': '在 Hermes 中使用', 'btn.refresh': '重新整理', 'btn.download': '下載 · {size}', 'btn.downloadPlain': '下載', 'btn.save': '儲存',
    'credits.short': '引擎：Magnitude AI 的 {magnitude} — 採用 Apache-2.0 授權的開放原始碼專案（{repo}）。',
    'credits.full': '引擎：Magnitude AI 的 {magnitude} — 採用 Apache-2.0 授權的開放原始碼專案（{repo}）。本外掛（{plugin}）是獨立專案，與 Magnitude AI 和 Nous Research 無關；它操作 Magnitude 官方 CLI，並沿用 Magnitude 應用程式的介面風格。',
    'toast.loadStarted': '已開始載入', 'toast.downloadStarted': '已開始下載：{id}', 'toast.removed': '模型已移除',
    'toast.usingMagnitude': 'Hermes 現在使用 Magnitude', 'toast.backBuiltin': '已切回內建引擎',
    'toast.backRestart': '已切回內建引擎 — 請重新啟動閘道',
    'state.downloadFailed': '下載失敗', 'state.loadingPct': '載入中 {pct}', 'state.running': '執行中', 'state.stopping': '正在停止…',
    'section.mine': '你的模型', 'section.freeDisk': 'SSD 可用空間 {size}',
    'mine.startService': '啟動服務後即可查看你的模型。', 'mine.empty': '還沒有模型：從下方推薦中挑一個吧。',
    'bench.pending': '測量中…', 'bench.result': '首個 token：{ttft} 秒 · 生成：{tps} tok/s · 提示詞 {prompt} 個 token',
    'section.reco': '為你的電腦推薦', 'reco.evaluating': 'Magnitude 正在評估你的電腦…',
    'reco.measuring': '正在測量電腦（僅一次）…', 'reco.none': '沒有更多推薦。',
    'reco.deficit': '即使使用串流載入，在這裡執行仍缺少 {size} 記憶體。',
    'reco.noRoom': '空間不足：需下載 {size}，可用 {free}。', 'reco.hf': '在 Hugging Face 上查看',
    'section.add': '從 Hugging Face 新增', 'add.placeholder': 'owner/repo、owner/repo:QUANT 或 Hugging Face 連結',
    'settings.advanced': '進階設定',
    'settings.background': '在背景執行 Magnitude（macOS 服務，登入時啟動）',
    'settings.freeMemory': 'Hermes 切換到 Magnitude 時停止 Hermes 的 llama.cpp 引擎',
    'settings.bin': 'Magnitude CLI 路徑', 'settings.binPh': '自動偵測（~/.magnitude/bin/magnitude）',
    'settings.url': '伺服器 URL', 'settings.apiKey': 'API 金鑰（僅限遠端伺服器）', 'saved': '已儲存',
    'palette.open': 'Magnitude：開啟', 'palette.back': 'Magnitude：切回內建引擎'
  },
  ru: {
    'stale': 'Бэкенд плагина устарел: перезапустите шлюз (hermes gateway restart).',
    'notInit': 'Плагин не инициализирован',
    'unit.gb': 'ГБ', 'unit.mb': 'МБ', 'fmt.decimal': ',',
    'detail.context': 'контекст {ctx}',
    'fit.no': 'Не помещается', 'fit.unsupported': 'Не поддерживается', 'measuring': 'Измерение…',
    'speed.streamed': 'потоковая загрузка с SSD', 'speed.long': 'длинный диалог', 'speed.unknown': 'скорость неизвестна',
    'badge.pick': '★ Выбор Magnitude',
    'onDisk': 'на диске',
    'placement.title': 'Как {quant} работает на вашем компьютере', 'placement.thisModel': 'эта модель',
    'placement.memory': 'в памяти', 'placement.diskExperts': 'читается с SSD (холодные эксперты)', 'placement.diskOnDemand': 'читается с SSD по запросу',
    'placement.range': 'От {low} до {high} в зависимости от того, какие эксперты остаются в памяти.',
    'progress.optimizing': 'Оптимизация {pct}', 'progress.waiting': 'Ожидание…',
    'loading': 'Загрузка…',
    'boot.failed': 'Не удалось установить Magnitude',
    'boot.waiting': 'Magnitude устанавливается другим профилем Hermes…',
    'boot.installing': 'Установка Magnitude (CLI) в фоновом режиме…',
    'boot.desc': 'CLI Magnitude {version} из официального релиза на GitHub, проверенный по зафиксированной SHA-256 и подписи Apple от Magnitude, устанавливается в ~/.magnitude (без прав администратора) и запускается как фоновая служба. Вам ничего не нужно делать.',
    'status.stopped': 'Служба Magnitude остановлена', 'status.loadingModel': 'Загрузка {name}{pct}', 'status.noModel': 'Модель не загружена',
    'svc.background': 'В фоне · запускается вместе с macOS', 'svc.autostart': 'Запуск при входе включён', 'svc.external': 'Служба вне плагина',
    'mem.unified': 'Объединённая память', 'mem.memory': 'Память', 'mem.weights': 'веса', 'mem.cache': 'кэш ({ctx})', 'mem.compute': 'вычисления',
    'mem.other': 'другие приложения (включая Hermes)', 'mem.free': 'свободно',
    'stream.experts': '{pct} экспертов хранится в памяти', 'stream.disk': '{size} читается с SSD',
    'hermes.builtin': 'Hermes использует {model} на встроенном движке llama.cpp',
    'hermes.magnitude': 'Hermes использует {model} через Magnitude',
    'btn.cancel': 'Отмена', 'btn.retry': 'Повторить', 'btn.stop': 'Остановить', 'btn.shutdown': 'Выключить', 'btn.start': 'Запустить',
    'btn.back': 'Вернуться к встроенному движку', 'btn.useCurrent': 'Использовать {name} в Hermes', 'btn.restartGateway': 'Перезапустить шлюз',
    'btn.load': '▶ Загрузить', 'btn.measure': 'Измерить', 'btn.measure30k': 'Измерить 30k', 'btn.measure30kTitle': '~30 тыс. токенов контекста, как в сессии агента',
    'btn.remove': 'Удалить', 'btn.useInHermes': 'Использовать в Hermes', 'btn.refresh': 'Обновить', 'btn.download': 'Скачать · {size}', 'btn.downloadPlain': 'Скачать', 'btn.save': 'Сохранить',
    'credits.short': 'Движок: {magnitude} от Magnitude AI — открытый код под лицензией Apache-2.0 ({repo}).',
    'credits.full': 'Движок: {magnitude} от Magnitude AI — открытый код под лицензией Apache-2.0 ({repo}). Этот плагин ({plugin}) — независимый проект, не связанный с Magnitude AI или Nous Research; он управляет официальным CLI Magnitude и повторяет оформление приложения Magnitude.',
    'toast.loadStarted': 'Загрузка начата', 'toast.downloadStarted': 'Скачивание начато: {id}', 'toast.removed': 'Модель удалена',
    'toast.usingMagnitude': 'Hermes теперь использует Magnitude', 'toast.backBuiltin': 'Возврат к встроенному движку',
    'toast.backRestart': 'Возврат к встроенному движку — перезапустите шлюз',
    'state.downloadFailed': 'Ошибка скачивания', 'state.loadingPct': 'Загрузка {pct}', 'state.running': 'Работает', 'state.stopping': 'Остановка…',
    'section.mine': 'Ваши модели', 'section.freeDisk': 'Свободно на SSD: {size}',
    'mine.startService': 'Запустите службу, чтобы увидеть свои модели.', 'mine.empty': 'Моделей пока нет: выберите одну из рекомендаций ниже.',
    'bench.pending': 'Измерение…', 'bench.result': 'Первый токен: {ttft} с · генерация: {tps} tok/s · токенов в промпте: {prompt}',
    'section.reco': 'Рекомендации для вашего компьютера', 'reco.evaluating': 'Magnitude оценивает ваш компьютер…',
    'reco.measuring': 'Измерение компьютера (один раз)…', 'reco.none': 'Больше рекомендаций нет.',
    'reco.deficit': 'Чтобы запустить её здесь даже с потоковой загрузкой, не хватает {size} памяти.',
    'reco.noRoom': 'Недостаточно места: нужно скачать {size}, свободно {free}.', 'reco.hf': 'Открыть на Hugging Face',
    'section.add': 'Добавить с Hugging Face', 'add.placeholder': 'owner/repo, owner/repo:QUANT или ссылка на Hugging Face',
    'settings.advanced': 'Дополнительные настройки',
    'settings.background': 'Запускать Magnitude в фоне (служба macOS, запуск при входе)',
    'settings.freeMemory': 'Останавливать движок llama.cpp в Hermes при переключении на Magnitude',
    'settings.bin': 'Путь к CLI Magnitude', 'settings.binPh': 'определяется автоматически (~/.magnitude/bin/magnitude)',
    'settings.url': 'URL сервера', 'settings.apiKey': 'Ключ API (только для удалённого сервера)', 'saved': 'Сохранено',
    'palette.open': 'Magnitude: открыть', 'palette.back': 'Magnitude: вернуться к встроенному движку'
  },
  ar: {
    'dir': 'rtl',
    'stale': 'الواجهة الخلفية للإضافة غير محدّثة: أعد تشغيل البوابة (hermes gateway restart).',
    'notInit': 'لم تتم تهيئة الإضافة',
    'detail.context': 'سياق {ctx}',
    'fit.no': 'لا يتسع', 'fit.unsupported': 'غير مدعوم', 'measuring': 'جارٍ القياس…',
    'speed.streamed': 'بثّ من SSD', 'speed.long': 'محادثة طويلة', 'speed.unknown': 'السرعة غير معروفة',
    'badge.pick': '★ اختيار Magnitude',
    'onDisk': 'على القرص',
    'placement.title': 'كيف يعمل {quant} على جهازك', 'placement.thisModel': 'هذا النموذج',
    'placement.memory': 'في الذاكرة', 'placement.diskExperts': 'يُقرأ من SSD (الخبراء غير النشطين)', 'placement.diskOnDemand': 'يُقرأ من SSD عند الحاجة',
    'placement.range': 'بين {low} و{high} حسب الخبراء المحتفَظ بهم في الذاكرة.',
    'progress.optimizing': 'جارٍ التحسين {pct}', 'progress.waiting': 'في الانتظار…',
    'loading': 'جارٍ التحميل…',
    'boot.failed': 'فشل تثبيت Magnitude',
    'boot.waiting': 'ملف تعريف آخر في Hermes يثبّت Magnitude حاليًا…',
    'boot.installing': 'جارٍ تثبيت Magnitude (واجهة سطر الأوامر) في الخلفية…',
    'boot.desc': 'واجهة سطر أوامر Magnitude ‏{version} من إصدارها الرسمي على GitHub، يُتحقَّق منها ببصمة SHA-256 ثابتة وتوقيع Apple الخاص بـ Magnitude، وتُثبَّت في ‎~/.magnitude (دون صلاحيات المسؤول)، ثم تعمل كخدمة في الخلفية. لا شيء عليك فعله.',
    'status.stopped': 'خدمة Magnitude متوقفة', 'status.loadingModel': 'جارٍ تحميل {name}{pct}', 'status.noModel': 'لا يوجد نموذج محمَّل',
    'svc.background': 'في الخلفية · يبدأ مع macOS', 'svc.autostart': 'التشغيل عند تسجيل الدخول مفعَّل', 'svc.external': 'خدمة خارج الإضافة',
    'mem.unified': 'الذاكرة الموحّدة', 'mem.memory': 'الذاكرة', 'mem.weights': 'الأوزان', 'mem.cache': 'ذاكرة التخزين المؤقت ({ctx})', 'mem.compute': 'الحوسبة',
    'mem.other': 'تطبيقات أخرى (منها Hermes)', 'mem.free': 'متاح',
    'stream.experts': '{pct} من الخبراء في الذاكرة', 'stream.disk': '{size} تُقرأ من SSD',
    'hermes.builtin': 'يستخدم Hermes ‏{model} على محرك llama.cpp المدمج',
    'hermes.magnitude': 'يستخدم Hermes ‏{model} عبر Magnitude',
    'btn.cancel': 'إلغاء', 'btn.retry': 'إعادة المحاولة', 'btn.stop': 'إيقاف', 'btn.shutdown': 'إيقاف التشغيل', 'btn.start': 'تشغيل',
    'btn.back': 'العودة إلى المحرك المدمج', 'btn.useCurrent': 'استخدام {name} في Hermes', 'btn.restartGateway': 'إعادة تشغيل البوابة',
    'btn.load': '▶ تحميل', 'btn.measure': 'قياس', 'btn.measure30k': 'قياس 30k', 'btn.measure30kTitle': 'سياق من نحو 30 ألف رمز، مثل جلسة وكيل',
    'btn.remove': 'حذف', 'btn.useInHermes': 'استخدام في Hermes', 'btn.refresh': 'تحديث', 'btn.download': 'تنزيل · {size}', 'btn.downloadPlain': 'تنزيل', 'btn.save': 'حفظ',
    'credits.short': 'المحرك: {magnitude} من Magnitude AI — مفتوح المصدر بترخيص Apache-2.0 ‏({repo}).',
    'credits.full': 'المحرك: {magnitude} من Magnitude AI — مفتوح المصدر بترخيص Apache-2.0 ‏({repo}). هذه الإضافة ({plugin}) مشروع مستقل لا يتبع Magnitude AI ولا Nous Research؛ فهي تشغّل واجهة سطر الأوامر الرسمية لـ Magnitude وتتبع تصميم تطبيق Magnitude.',
    'toast.loadStarted': 'بدأ التحميل', 'toast.downloadStarted': 'بدأ التنزيل: {id}', 'toast.removed': 'تم حذف النموذج',
    'toast.usingMagnitude': 'يستخدم Hermes الآن Magnitude', 'toast.backBuiltin': 'تمت العودة إلى المحرك المدمج',
    'toast.backRestart': 'تمت العودة إلى المحرك المدمج — أعد تشغيل البوابة',
    'state.downloadFailed': 'فشل التنزيل', 'state.loadingPct': 'جارٍ التحميل {pct}', 'state.running': 'قيد التشغيل', 'state.stopping': 'جارٍ الإيقاف…',
    'section.mine': 'نماذجك', 'section.freeDisk': '{size} متاحة على SSD',
    'mine.startService': 'شغّل الخدمة لرؤية نماذجك.', 'mine.empty': 'لا توجد نماذج بعد: اختر واحدًا من التوصيات أدناه.',
    'bench.pending': 'جارٍ القياس…', 'bench.result': 'أول رمز: {ttft} ث · التوليد: {tps} tok/s · ‏{prompt} رمزًا في الموجّه',
    'section.reco': 'موصى به لجهازك', 'reco.evaluating': 'يقيّم Magnitude جهازك…',
    'reco.measuring': 'جارٍ قياس الجهاز (مرة واحدة فقط)…', 'reco.none': 'لا توجد توصيات أخرى.',
    'reco.deficit': 'ينقصه {size} من الذاكرة ليعمل هنا، حتى مع البث.',
    'reco.noRoom': 'لا توجد مساحة كافية: {size} للتنزيل، والمتاح {free}.', 'reco.hf': 'عرض على Hugging Face',
    'section.add': 'إضافة من Hugging Face', 'add.placeholder': 'owner/repo أو owner/repo:QUANT أو رابط Hugging Face',
    'settings.advanced': 'إعدادات متقدمة',
    'settings.background': 'تشغيل Magnitude في الخلفية (خدمة macOS، تبدأ عند تسجيل الدخول)',
    'settings.freeMemory': 'إيقاف محرك llama.cpp في Hermes عند انتقال Hermes إلى Magnitude',
    'settings.bin': 'مسار واجهة سطر أوامر Magnitude', 'settings.binPh': 'اكتشاف تلقائي (‎~/.magnitude/bin/magnitude)',
    'settings.url': 'عنوان URL للخادم', 'settings.apiKey': 'مفتاح API (للخادم البعيد فقط)', 'saved': 'تم الحفظ',
    'palette.open': 'Magnitude: فتح', 'palette.back': 'Magnitude: العودة إلى المحرك المدمج'
  }
}

const fill = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? String(vars[k]) : m))
// Hermes calls a message function with the arguments given to t(); unknown placeholders stay
// as {name}, which lets rich() turn them into links.
const toBundle = msgs => Object.fromEntries(Object.entries(msgs).map(([k, v]) => [k, vars => fill(v, vars)]))
function t(key, vars) {
  if (i18n?.t) {
    try {
      const out = i18n.t(key, vars)
      if (out !== key) return out
    } catch (_) {}
  }
  const en = MESSAGES.en[key]
  return en != null ? fill(en, vars) : key
}
// A translated sentence containing React elements ({magnitude}, {repo}, {plugin}).
function rich(key, parts) {
  return t(key).split(/(\{\w+\})/).map((chunk, i) => {
    const m = /^\{(\w+)\}$/.exec(chunk)
    return m && parts[m[1]] ? jsx('span', { children: parts[m[1]] }, i) : chunk
  })
}
// Re-render on a locale switch (the hook subscribes to Hermes' locale store).
function useLocaleRefresh() {
  try { sdk.usePluginI18n?.(PLUGIN_ID) } catch (_) {}
}

// --------------------------------------------------------------------------
// Helpers
// --------------------------------------------------------------------------
function errMsg(e) {
  const d = e?.detail ?? e?.body?.detail ?? e?.data?.detail
  if (d && typeof d === 'object' && d.code) {
    const out = t('err.' + d.code, d.vars)
    return out === 'err.' + d.code ? d.message : out
  }
  return d || e?.message || String(e)
}
function stepText(st) {
  if (!st || typeof st !== 'object') return String(st ?? '')
  const out = t(st.key, st.vars)
  return out === st.key ? st.text : out
}
async function api(path, opts) {
  if (!rest) throw new Error(t('notInit'))
  try {
    return await rest(path, opts)
  } catch (e) {
    // Page newer than the backend served by the gateway → one clear message.
    if (e?.status === 404 || /\b404\b/.test(String(e?.message || e))) throw new Error(t('stale'))
    throw e
  }
}
const post = (path, body = {}) => api(path, { method: 'POST', body })
let lastToast = { msg: '', t: 0 }
function notify(kind, message) {
  const now = Date.now()
  if (message === lastToast.msg && now - lastToast.t < 60000) return // pas de pile de notifications identiques
  lastToast = { msg: message, t: now }
  try { host?.notify?.({ kind, message }) } catch (_) {}
}

function size(bytes) {
  if (typeof bytes !== 'number' || !isFinite(bytes)) return '—'
  const gb = bytes / 1024 ** 3
  if (gb >= 100) return `${Math.round(gb)} ${t('unit.gb')}`
  if (gb >= 1) return `${gb.toFixed(gb < 10 ? 1 : 0).replace('.', t('fmt.decimal'))} ${t('unit.gb')}`
  return `${Math.round(bytes / 1024 ** 2)} ${t('unit.mb')}`
}
const speed = v => (typeof v === 'number' ? `~${Math.round(v)} tok/s` : null)
const ctxLabel = v => (typeof v === 'number' ? `${Math.round(v / 1024)}K` : null)

// --------------------------------------------------------------------------
// Building blocks (inspired by the Magnitude app)
// --------------------------------------------------------------------------
function Button({ children, onClick, variant = 'outline', disabled, title, small = true, style }) {
  const base = {
    display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap',
    height: small ? 28 : 32, padding: small ? '0 10px' : '0 14px', borderRadius: 6,
    fontSize: 12.5, fontWeight: 500, fontFamily: M.font,
    cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.45 : 1, position: 'relative', zIndex: 2
  }
  const v = variant === 'primary'
    ? { background: M.blue6, color: '#fff', border: `1px solid ${M.blue6}` }
    : variant === 'ghost'
      ? { background: 'transparent', color: M.s400, border: '1px solid transparent' }
      : { background: M.s850, color: M.s200, border: `1px solid ${M.s700}` }
  return jsx('button', { type: 'button', title, disabled, onClick: e => { e.stopPropagation(); onClick?.(e) }, style: { ...base, ...v, ...style }, children })
}

function Dot({ color, spin }) {
  if (spin) {
    return jsx('span', {
      style: { width: 12, height: 12, borderRadius: '50%', border: `2px solid ${M.s700}`, borderTopColor: M.blue, display: 'inline-block', animation: 'hmspin .8s linear infinite', flexShrink: 0 }
    })
  }
  return jsx('span', { style: { width: 7, height: 7, borderRadius: '50%', background: color, display: 'inline-block', flexShrink: 0 } })
}

function Status({ tone = 'muted', busy, children, title }) {
  const color = tone === 'running' ? M.green : tone === 'failed' ? M.red : tone === 'warning' ? M.orange : M.s500
  return jsxs('span', {
    title,
    style: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color, whiteSpace: 'nowrap' },
    children: [busy ? jsx(Dot, { spin: true }) : tone === 'running' ? jsx(Dot, { color: M.green }) : null, children]
  })
}

function Section({ title, aside, children, style }) {
  return jsxs('section', {
    style: { marginTop: 32, ...style },
    children: [
      jsxs('div', {
        style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 28, marginBottom: 12 },
        children: [
          jsx('h2', { style: { margin: 0, fontSize: 14, fontWeight: 600, color: M.s200 }, children: title }),
          aside ? jsx('span', { style: { display: 'flex', alignItems: 'center', gap: 12, fontSize: 12, color: M.s500 }, children: aside }) : null
        ]
      }),
      children
    ]
  })
}

function Link({ href, children }) {
  return jsx('a', {
    href,
    onClick: e => { e.preventDefault(); e.stopPropagation(); openExternal(href) },
    style: { color: M.blue, textDecoration: 'none', cursor: 'pointer', position: 'relative', zIndex: 2 },
    children
  })
}

function LabMark({ name, lab }) {
  const key = String(lab || name || '?')
  const color = LAB_COLORS[[...key].reduce((a, c) => a + c.charCodeAt(0), 0) % LAB_COLORS.length]
  return jsx('span', {
    style: {
      width: 40, height: 40, borderRadius: 10, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: M.s800, border: `1px solid ${M.s750}`, color, fontWeight: 700, fontSize: 16
    },
    children: key.replace(/[^a-z0-9]/gi, '').slice(0, 1).toUpperCase()
  })
}

function Bar({ parts, height = 7, track = M.s750 }) {
  const total = parts.reduce((s, p) => s + (p.value || 0), 0)
  return jsx('div', {
    style: { display: 'flex', gap: 2, width: '100%', height, borderRadius: 3, overflow: 'hidden', background: track },
    children: parts.filter(p => p.value > 0).map((p, i) => jsx('div', {
      style: { width: `${(p.value / (p.of || total)) * 100}%`, background: p.color, height: '100%', flexShrink: 0, marginLeft: p.right ? 'auto' : undefined }
    }, i))
  })
}

function Legend({ items }) {
  return jsx('div', {
    style: { display: 'flex', flexWrap: 'wrap', gap: '6px 14px', marginTop: 8, fontSize: 11, color: M.s400 },
    children: items.filter(Boolean).map((it, i) => jsxs('span', {
      style: { display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' },
      children: [
        jsx('span', { style: { width: 6, height: 6, borderRadius: 2, background: it.color, boxShadow: it.outline ? `inset 0 0 0 1px ${M.s600}` : undefined } }),
        jsx('strong', { style: { color: M.s300, fontWeight: 500 }, children: it.value }),
        it.label
      ]
    }, i))
  })
}

// Model card: same grid as the app (mark · title/details · speed · size · action).
function ModelCard({ m, action, active, onToggle, expandable, children }) {
  const details = [
    m.quant,
    m.source,
    m.context ? t('detail.context', { ctx: ctxLabel(m.context) }) : null,
    m.drafter ? t('detail.drafter') : null,
    m.developer
  ].filter(Boolean)
  const speedLine = m.fit === 'no_fit' ? t('fit.no')
    : m.fit === 'unsupported' ? t('fit.unsupported')
      : m.measuring ? t('measuring')
        : m.streamed ? t('speed.streamed') : m.speed ? t('speed.long') : t('speed.unknown')
  return jsxs('div', {
    style: {
      position: 'relative', overflow: 'hidden', borderRadius: 12, background: M.s850,
      border: `1px solid ${active ? M.blue : M.s750}`, boxShadow: active ? `0 0 0 1px rgba(56,189,248,.3)` : 'none',
      transition: 'border-color .15s'
    },
    children: [
      jsxs('div', {
        onClick: expandable ? onToggle : undefined,
        style: {
          display: 'grid', gridTemplateColumns: 'auto minmax(0,1fr) auto', alignItems: 'center', gap: 16,
          padding: '12px 16px', cursor: expandable ? 'pointer' : 'default'
        },
        children: [
          jsx(LabMark, { name: m.name, lab: m.lab }),
          jsxs('span', {
            style: { minWidth: 0 },
            children: [
              jsxs('span', {
                style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 500, color: M.s200 },
                children: [
                  jsx('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, children: m.name }),
                  m.meets_target ? jsx('span', {
                    style: { fontSize: 11, fontWeight: 500, color: M.blue, background: M.blueBg, border: '1px solid rgba(56,189,248,.35)', borderRadius: 999, padding: '1px 8px' },
                    children: t('badge.pick')
                  }) : null
                ]
              }),
              jsx('span', {
                style: { display: 'block', marginTop: 2, fontSize: 12, color: M.s500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
                children: details.join(' · ')
              })
            ]
          }),
          jsxs('span', {
            style: { display: 'flex', alignItems: 'center', gap: 16 },
            children: [
              jsxs('span', {
                style: { display: 'grid', gridTemplateColumns: '92px 84px', gap: 16, textAlign: 'right' },
                children: [
                  jsxs('span', { children: [
                    jsx('span', { style: { display: 'block', fontSize: 15, fontWeight: 500, color: M.s200, fontVariantNumeric: 'tabular-nums' }, children: speed(m.speed) ?? '—' }),
                    jsx('span', { style: { display: 'block', fontSize: 11, color: m.fit === 'no_fit' ? M.orange : M.s500, whiteSpace: 'nowrap' }, children: speedLine })
                  ] }),
                  jsxs('span', { children: [
                    jsx('span', { style: { display: 'block', fontSize: 15, fontWeight: 500, color: M.s200, fontVariantNumeric: 'tabular-nums' }, children: size(m.size_bytes) }),
                    jsx('span', { style: { display: 'block', fontSize: 11, color: M.s500 }, children: t('onDisk') })
                  ] })
                ]
              }),
              action ? jsx('span', { style: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 120, justifyContent: 'flex-end' }, children: action }) : null,
              expandable ? jsx('span', { style: { color: active ? M.blue : M.s500, fontSize: 12, transform: active ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }, children: '▾' }) : null
            ]
          })
        ]
      }),
      children
    ]
  })
}

function Placement({ m }) {
  const p = m.placement
  if (!p || !(p.memory + p.disk)) return null
  return jsxs('div', {
    children: [
      jsx('p', { style: { margin: '0 0 8px', fontSize: 12, fontWeight: 500, color: M.s300 }, children: t('placement.title', { quant: m.quant || t('placement.thisModel') }) }),
      jsx(Bar, { height: 8, parts: [{ value: p.memory, color: M.blue }, { value: p.disk, color: M.s500 }] }),
      jsx(Legend, { items: [
        { color: M.blue, value: size(p.memory), label: t('placement.memory') },
        p.disk ? { color: M.s500, value: size(p.disk), label: m.streamed ? t('placement.diskExperts') : t('placement.diskOnDemand') } : null
      ] }),
      m.streamed && m.floor_speed
        ? jsx('p', { style: { margin: '8px 0 0', fontSize: 11, color: M.s500 }, children: t('placement.range', { low: speed(m.floor_speed), high: speed(m.speed) }) })
        : null
    ]
  })
}

function Progress({ m, onCancel }) {
  const p = m.progress || {}
  const frac = p.total ? p.done / p.total : null
  const label = m.state === 'Optimizing'
    ? t('progress.optimizing', { pct: frac !== null ? pct(frac) : '' })
    : p.total ? `${size(p.done)} / ${size(p.total)}` : t('progress.waiting')
  return jsxs('span', {
    style: { display: 'flex', alignItems: 'center', gap: 8 },
    children: [
      jsxs('span', {
        style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, width: 170 },
        children: [
          jsx('span', { style: { fontSize: 11, color: M.s400, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }, children: label + (p.bps ? ` · ${size(p.bps)}/s` : ''), title: p.stage }),
          jsx('span', {
            style: { width: '100%', height: 4, borderRadius: 999, background: M.s750, overflow: 'hidden' },
            children: frac !== null ? jsx('span', { style: { display: 'block', height: '100%', width: `${frac * 100}%`, background: M.blue } }) : null
          })
        ]
      }),
      m.state !== 'Optimizing' ? jsx(Button, { variant: 'ghost', onClick: onCancel, children: t('btn.cancel') }) : null
    ]
  })
}

// --------------------------------------------------------------------------
// Status card (loaded model, memory, service, Hermes)
// --------------------------------------------------------------------------
function StatusCard({ status, hw, models, busy, onStartStop, onUse, onBack, onRetry, onRestart, lastSteps }) {
  const boot = status?.bootstrap || {}
  const svc = status?.service || {}
  const h = status?.hermes || {}
  const current = hw?.current || (models || []).find(m => m.residency === 'Ready') || null
  const loading = (models || []).find(m => m.residency === 'Loading' || m.residency === 'Requested')
  const card = { border: `1px solid ${M.s750}`, borderRadius: 8, background: M.s850, color: M.s200, overflow: 'hidden' }

  if (!status) return jsx('div', { style: { ...card, padding: 16, color: M.s500, fontSize: 13 }, children: t('loading') })

  if (!status.bin) {
    const failed = boot.phase === 'failed'
    return jsxs('div', {
      style: { ...card, padding: 16 },
      children: [
        jsxs('div', {
          style: { display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, fontWeight: 500 },
          children: [
            failed ? jsx(Dot, { color: M.red }) : jsx(Dot, { spin: true }),
            failed ? t('boot.failed') : boot.phase === 'waiting' ? t('boot.waiting') : t('boot.installing')
          ]
        }),
        jsx('p', {
          style: { margin: '8px 0 0', fontSize: 12, color: M.s400, lineHeight: 1.5 },
          children: failed
            ? (boot.error_key ? errMsg({ detail: { ...boot.error_key, message: boot.error } }) : boot.error)
            : t('boot.desc', { version: boot.version || '' })
        }),
        boot.log ? jsx('pre', {
          style: { margin: '10px 0 0', maxHeight: 110, overflow: 'auto', fontSize: 10.5, lineHeight: 1.5, color: M.s500, fontFamily: M.mono, whiteSpace: 'pre-wrap' },
          children: boot.log.split(/\r|\n/).filter(Boolean).slice(-6).join('\n')
        }) : null,
        failed ? jsx('div', { style: { marginTop: 10 }, children: jsx(Button, { onClick: onRetry, disabled: busy, children: t('btn.retry') }) }) : null
      ]
    })
  }

  const memTotal = hw?.memory_total || null
  const a = current?.allocation
  const used = memTotal && hw?.memory_available != null ? memTotal - hw.memory_available : null
  const other = a && used != null ? Math.max(0, used - a.weights - a.cache - a.runtime) : used
  const st = a?.streaming
  const ready = status.running
  const indicator = !ready ? jsx(Dot, { color: M.s500 }) : loading ? jsx(Dot, { spin: true }) : current ? jsx(Dot, { color: M.green }) : jsx(Dot, { color: M.s400 })

  return jsxs('div', {
    style: card,
    children: [
      // Top row
      jsxs('div', {
        style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24, padding: '14px 16px 0', minHeight: 42 },
        children: [
          jsxs('span', {
            style: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, fontSize: 13, fontWeight: 500 },
            children: [
              indicator,
              jsx('span', {
                style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
                children: !ready ? t('status.stopped')
                  : loading ? t('status.loadingModel', { name: loading.name, pct: loading.load_fraction != null ? ' · ' + pct(loading.load_fraction) : '' })
                    : current ? `${current.name}${current.quant ? ' · ' + current.quant : ''}` : t('status.noModel')
              })
            ]
          }),
          jsxs('span', {
            style: { display: 'flex', alignItems: 'center', gap: 18, flexShrink: 0 },
            children: [
              jsx('span', {
                style: { fontSize: 11, color: M.s500, whiteSpace: 'nowrap' },
                children: svc.kind === 'launchagent'
                  ? (svc.running ? t('svc.background') : svc.installed ? t('svc.autostart') : t('svc.external'))
                  : status.version || ''
              }),
              jsx(Button, { onClick: onStartStop, disabled: busy, style: { width: 90, justifyContent: 'center' }, children: ready ? (current ? t('btn.stop') : t('btn.shutdown')) : t('btn.start') })
            ]
          })
        ]
      }),
      // Memory
      memTotal ? jsxs('div', {
        style: { padding: '12px 16px 13px' },
        children: [
          jsxs('div', {
            style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 6, fontSize: 11, color: M.s400 },
            children: [
              jsx('span', { style: { color: M.s300, fontWeight: 500 }, children: hw?.unified ? t('mem.unified') : t('mem.memory') }),
              jsxs('span', { children: [jsx('strong', { style: { fontSize: 12, fontWeight: 600, color: M.s200 }, children: used != null ? size(used) : '—' }), ` / ${size(memTotal)}`] })
            ]
          }),
          jsx(Bar, { parts: [
            { value: a?.weights || 0, color: M.blue, of: memTotal },
            { value: a?.cache || 0, color: M.violet, of: memTotal },
            { value: a?.runtime || 0, color: M.s500, of: memTotal },
            { value: other || 0, color: M.s600, of: memTotal, right: true }
          ] }),
          jsx(Legend, { items: [
            a ? { color: M.blue, value: size(a.weights), label: t('mem.weights') } : null,
            a ? { color: M.violet, value: size(a.cache), label: t('mem.cache', { ctx: ctxLabel(a.context) }) } : null,
            a ? { color: M.s500, value: size(a.runtime), label: t('mem.compute') } : null,
            { color: M.s600, value: size(other), label: t('mem.other') },
            hw?.memory_available != null ? { color: M.s750, outline: true, value: size(hw.memory_available), label: t('mem.free') } : null
          ] }),
          st && st.experts ? jsxs('div', {
            style: { display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '4px 16px', marginTop: 10, paddingTop: 9, borderTop: `1px solid ${M.s750}`, fontSize: 11, color: M.s400 },
            children: [
              jsx('span', { children: rich('stream.experts', { pct: jsx('strong', { style: { color: M.s200, fontSize: 12 }, children: pct(st.slots / st.experts) }) }) }),
              st.disk_bytes ? jsx('span', { children: t('stream.disk', { size: size(st.disk_bytes) }) }) : null
            ]
          }) : null
        ]
      }) : null,
      // Hermes
      jsxs('div', {
        style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '10px 16px', borderTop: `1px solid ${M.s750}`, background: M.s900 },
        children: [
          jsxs('span', {
            style: { fontSize: 12, color: M.s400, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
            children: rich(h.on_magnitude ? 'hermes.magnitude' : 'hermes.builtin', { model: jsx('strong', { style: { color: M.s200, fontWeight: 500 }, children: `${h.default ?? '—'}` }) })
          }),
          h.on_magnitude
            ? jsx(Button, { onClick: onBack, disabled: busy, children: t('btn.back') })
            : current ? jsx(Button, { variant: 'primary', onClick: () => onUse(current.id), disabled: busy, children: t('btn.useCurrent', { name: current.name }) }) : null
        ]
      }),
      lastSteps ? jsxs('div', {
        style: { padding: '8px 16px 12px', borderTop: `1px solid ${M.s750}`, fontSize: 12, color: M.s400 },
        children: [
          ...(lastSteps.steps || []).map((s, i) => jsx('div', { children: '✓ ' + stepText(s) }, i)),
          lastSteps.note ? jsx('div', { style: { marginTop: 4, color: M.s500 }, children: stepText(lastSteps.note) }) : null,
          lastSteps.restart_gateway && host?.restartGateway ? jsx('div', { style: { marginTop: 8 }, children: jsx(Button, { onClick: onRestart, children: t('btn.restartGateway') }) }) : null
        ]
      }) : null
    ]
  })
}

function Credits({ compact }) {
  return jsx('p', {
    style: { margin: compact ? '6px 0 0' : '40px 0 0', fontSize: 11.5, lineHeight: 1.6, color: M.s500 },
    children: rich(compact ? 'credits.short' : 'credits.full', {
      magnitude: jsx(Link, { href: MAGNITUDE_SITE, children: 'Magnitude' }),
      repo: jsx(Link, { href: MAGNITUDE_REPO, children: 'github.com/magnitudedev/magnitude' }),
      plugin: jsx(Link, { href: PLUGIN_REPO, children: 'hermes-magnitude' })
    })
  })
}

// --------------------------------------------------------------------------
// Page
// --------------------------------------------------------------------------
function MagnitudePage() {
  useLocaleRefresh()
  const [status, setStatus] = useState(null)
  const [hw, setHw] = useState(null)
  const [mine, setMine] = useState(null)
  const [reco, setReco] = useState(null)
  const [open, setOpen] = useState(undefined)
  const [bench, setBench] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [steps, setSteps] = useState(null)
  const [ref, setRef] = useState('')
  const timer = useRef(null)

  const loadStatus = useCallback(async () => {
    try { setStatus(await api('/status')); setError(null) } catch (e) { setError(errMsg(e)) }
  }, [])
  const loadData = useCallback(async () => {
    try { setMine(await api('/models')) } catch (_) {}
    try { setHw(await api('/hardware')) } catch (_) {}
  }, [])
  const loadReco = useCallback(async () => {
    try { setReco(await api('/recommend?limit=8')) } catch (e) { setReco({ error: errMsg(e), models: [] }) }
  }, [])

  const hasBin = Boolean(status?.bin)
  const up = Boolean(status?.running)
  useEffect(() => { loadStatus(); const iv = setInterval(loadStatus, 4000); return () => clearInterval(iv) }, [loadStatus])
  useEffect(() => { if (hasBin && up) { loadData(); loadReco() } }, [hasBin, up, loadData, loadReco])

  // Poll faster while a download or a load is in progress.
  const active = (mine?.models || []).some(m => ['Installing', 'Updating', 'Optimizing'].includes(m.state) || ['Loading', 'Requested', 'Stopping'].includes(m.residency))
  useEffect(() => {
    if (!hasBin || !up) return
    clearInterval(timer.current)
    timer.current = setInterval(loadData, active ? 1500 : 8000)
    return () => clearInterval(timer.current)
  }, [hasBin, up, active, loadData])

  const act = useCallback(async (fn, ok) => {
    setBusy(true); setError(null)
    try { const r = await fn(); if (ok) notify('info', ok); return r } catch (e) { setError(errMsg(e)); notify('error', errMsg(e)) } finally {
      setBusy(false); loadStatus(); loadData()
    }
  }, [loadStatus, loadData])

  const onLoad = id => act(() => post('/load', { model: id }), t('toast.loadStarted'))
  const onStop = () => act(() => post('/stop'))
  const onPull = id => act(() => post('/pull', { model: id }), t('toast.downloadStarted', { id }))
  const onCancel = id => act(() => post('/cancel', { model: id }))
  const onRemove = id => act(() => post('/remove', { model: id }), t('toast.removed'))
  const onUse = id => act(async () => { const r = await post('/use', { model: id, free_memory: status?.settings?.free_memory ?? true }); setSteps(r); return r }, t('toast.usingMagnitude'))
  const onBack = () => act(async () => { const r = await post('/back'); setSteps(r); return r }, t('toast.backBuiltin'))
  const onRetry = () => act(() => post('/bootstrap'))
  const onStartStop = () => {
    const current = hw?.current || (mine?.models || []).find(m => m.residency === 'Ready')
    if (status?.running && current) return act(() => post('/stop'))
    return act(() => post('/server', { action: status?.running ? 'stop' : 'start' }))
  }
  const onBench = async (id, ctx) => {
    setBench(b => ({ ...b, [id]: { pending: true, ctx } }))
    try { const r = await post('/bench', { model: id, context_tokens: ctx }); setBench(b => ({ ...b, [id]: r })) } catch (e) { setBench(b => ({ ...b, [id]: { error: errMsg(e) } })) }
  }
  const restart = () => { try { host?.restartGateway?.() } catch (e) { notify('error', errMsg(e)) } }

  const owned = new Set((mine?.models || []).map(m => m.id))
  const storageFree = hw?.storage_free ?? (status?.machine?.disk_free_gb != null ? status.machine.disk_free_gb * 1024 ** 3 : null)
  const recos = (reco?.models || []).filter(m => !owned.has(m.id))
  const openId = open === undefined ? recos[0]?.id : open

  const ownedAction = m => {
    if (['Installing', 'Updating', 'Optimizing'].includes(m.state)) return jsx(Progress, { m, onCancel: () => onCancel(m.id) })
    if (m.state === 'InstallFailed' || m.state === 'UpdateFailed') return [jsx(Status, { tone: 'failed', children: t('state.downloadFailed') }, 's'), jsx(Button, { onClick: () => onPull(m.id), children: t('btn.retry') }, 'b')]
    switch (m.residency) {
      case 'Requested': case 'Loading':
        return [jsx(Status, { busy: true, children: m.load_fraction != null ? t('state.loadingPct', { pct: pct(m.load_fraction) }) : t('loading') }, 's'), jsx(Button, { onClick: onStop, children: t('btn.stop') }, 'b')]
      case 'Ready':
        return [jsx(Status, { tone: 'running', children: t('state.running') }, 's'), jsx(Button, { onClick: onStop, disabled: busy, children: t('btn.stop') }, 'b')]
      case 'Stopping': return jsx(Status, { busy: true, children: t('state.stopping') })
    }
    if (m.fit === 'no_fit') return jsx(Status, { tone: 'warning', children: t('fit.no') })
    if (m.measuring) return jsx(Status, { busy: true, children: t('measuring') })
    return jsx(Button, { onClick: () => onLoad(m.id), disabled: busy || !up, children: t('btn.load') })
  }

  return jsxs('div', {
    dir: t('dir'),
    style: { maxWidth: 900, margin: '0 auto', padding: '36px 28px 72px', fontFamily: M.font, color: M.s200, fontSize: 13 },
    children: [
      jsx('style', { children: '@keyframes hmspin{to{transform:rotate(360deg)}}' }),
      jsxs('div', {
        style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 16 },
        children: [
          jsxs('span', {
            style: { display: 'flex', alignItems: 'center', gap: 12 },
            children: [
              jsx('img', { src: ICON, alt: '', width: 36, height: 36, style: { display: 'block', borderRadius: 9 } }),
              jsx('h1', { style: { margin: 0, fontSize: 26, fontWeight: 650, letterSpacing: '-0.01em' }, children: 'Magnitude' })
            ]
          }),
          jsx('span', { style: { fontSize: 12, color: M.s500 }, children: status?.version || '' })
        ]
      }),
      jsx(Credits, { compact: true }),

      error ? jsx('div', { style: { marginTop: 16, padding: '10px 12px', borderRadius: 8, border: `1px solid ${M.red}`, color: M.red, fontSize: 12.5, whiteSpace: 'pre-wrap' }, children: error }) : null,

      jsx('div', { style: { marginTop: 20 }, children: jsx(StatusCard, { status, hw, models: mine?.models, busy, onStartStop, onUse, onBack, onRetry, onRestart: restart, lastSteps: steps }) }),

      // Your models
      hasBin ? jsx(Section, {
        title: t('section.mine'),
        aside: storageFree != null ? t('section.freeDisk', { size: size(storageFree) }) : null,
        children: !up ? jsx('p', { style: { color: M.s500, margin: 0 }, children: t('mine.startService') })
          : !mine ? jsx('p', { style: { color: M.s500, margin: 0 }, children: t('loading') })
            : mine.models.length === 0 ? jsx('p', { style: { color: M.s500, margin: 0 }, children: t('mine.empty') })
              : jsx('div', {
                  style: { display: 'flex', flexDirection: 'column', gap: 8 },
                  children: mine.models.map(m => jsx(ModelCard, {
                    m,
                    action: ownedAction(m),
                    expandable: true,
                    active: open === m.id,
                    onToggle: () => setOpen(open === m.id ? null : m.id),
                    children: open === m.id ? jsxs('div', {
                      style: { borderTop: `1px solid ${M.s750}`, background: 'rgba(15,24,38,.4)', padding: 16, display: 'flex', flexDirection: 'column', gap: 14 },
                      children: [
                        jsx(Placement, { m }),
                        jsxs('div', {
                          style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
                          children: [
                            jsxs('span', { style: { display: 'flex', gap: 8 }, children: [
                              jsx(Button, { disabled: m.residency !== 'Ready', onClick: () => onBench(m.id, 0), children: t('btn.measure') }),
                              jsx(Button, { disabled: m.residency !== 'Ready', onClick: () => onBench(m.id, 30000), title: t('btn.measure30kTitle'), children: t('btn.measure30k') }),
                              jsx(Button, { variant: 'ghost', disabled: busy || m.residency === 'Ready', onClick: () => onRemove(m.id), children: t('btn.remove') })
                            ] }),
                            jsx(Button, { variant: 'primary', disabled: busy || (status?.hermes?.on_magnitude && status?.hermes?.default === m.id), onClick: () => onUse(m.id), children: t('btn.useInHermes') })
                          ]
                        }),
                        bench[m.id] ? jsx('p', {
                          style: { margin: 0, fontSize: 12, color: bench[m.id].error ? M.red : M.s400 },
                          children: bench[m.id].pending ? t('bench.pending')
                            : bench[m.id].error ? bench[m.id].error
                              : t('bench.result', { ttft: bench[m.id].ttft_s, tps: bench[m.id].tok_s ?? '?', prompt: bench[m.id].prompt_tokens ?? '?' })
                        }) : null
                      ]
                    }) : null
                  }, m.id))
                })
      }) : null,

      // Recommended
      hasBin && up ? jsx(Section, {
        title: t('section.reco'),
        aside: jsx(Button, { variant: 'ghost', onClick: loadReco, children: t('btn.refresh') }),
        children: !reco ? jsx('p', { style: { color: M.s500, margin: 0 }, children: t('reco.evaluating') })
          : reco.error ? jsx('p', { style: { color: M.red, margin: 0 }, children: reco.error })
            : reco.initializing && recos.length === 0 ? jsx('p', { style: { color: M.s500, margin: 0 }, children: t('reco.measuring') })
              : recos.length === 0 ? jsx('p', { style: { color: M.s500, margin: 0 }, children: t('reco.none') })
                : jsx('div', {
                    style: { display: 'flex', flexDirection: 'column', gap: 8 },
                    children: recos.map(m => {
                      const noRoom = storageFree != null && m.size_bytes > storageFree
                      const isOpen = openId === m.id
                      return jsx(ModelCard, {
                        m, expandable: true, active: isOpen,
                        onToggle: () => setOpen(isOpen ? null : m.id),
                        children: isOpen ? jsxs('div', {
                          style: { borderTop: `1px solid ${M.s750}`, background: 'rgba(15,24,38,.4)', padding: 16, display: 'flex', flexDirection: 'column', gap: 14 },
                          children: [
                            m.fit === 'no_fit'
                              ? jsx('p', { style: { margin: 0, fontSize: 12, color: M.orange }, children: t('reco.deficit', { size: size(m.deficit_bytes) }) })
                              : jsx(Placement, { m }),
                            jsxs('div', {
                              style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
                              children: [
                                jsx('span', { style: { fontSize: 12, color: noRoom ? M.red : M.s500 }, children: noRoom ? t('reco.noRoom', { size: size(m.size_bytes), free: size(storageFree) }) : (m.urls?.[0] ? jsx(Link, { href: m.urls[0], children: t('reco.hf') }) : '') }),
                                jsx(Button, { variant: 'primary', disabled: busy || noRoom || m.fit === 'no_fit', onClick: () => onPull(m.id), children: t('btn.download', { size: size(m.size_bytes) }) })
                              ]
                            })
                          ]
                        }) : null
                      }, 'r-' + m.id)
                    })
                  })
      }) : null,

      // Add
      hasBin && up ? jsx(Section, {
        title: t('section.add'),
        children: jsxs('div', {
          style: { display: 'flex', gap: 8 },
          children: [
            jsx('input', {
              value: ref, onChange: e => setRef(e.target.value),
              placeholder: t('add.placeholder'),
              style: { flex: 1, height: 32, padding: '0 10px', borderRadius: 6, border: `1px solid ${M.s700}`, background: M.s900, color: M.s200, fontSize: 12.5, fontFamily: M.font }
            }),
            jsx(Button, { variant: 'primary', small: false, disabled: busy || !ref.trim(), onClick: () => { onPull(ref.trim()); setRef('') }, children: t('btn.downloadPlain') })
          ]
        })
      }) : null,

      jsx(Credits, {})
    ]
  })
}

// --------------------------------------------------------------------------
// Advanced settings
// --------------------------------------------------------------------------
function SettingsPage() {
  useLocaleRefresh()
  const [s, setS] = useState(null)
  const [msg, setMsg] = useState('')
  useEffect(() => { api('/settings').then(setS).catch(e => setMsg(errMsg(e))) }, [])
  if (!s) return jsx('div', { style: { padding: 24, color: M.s500, fontFamily: M.font }, children: msg || t('loading') })
  const field = (key, label, placeholder) => jsxs('label', {
    style: { display: 'block', marginBottom: 14, fontSize: 13 },
    children: [
      jsx('div', { style: { fontWeight: 500, marginBottom: 4 }, children: label }),
      jsx('input', {
        value: s[key] ?? '', placeholder, onChange: e => setS({ ...s, [key]: e.target.value }),
        style: { width: '100%', height: 32, padding: '0 10px', borderRadius: 6, border: `1px solid ${M.s700}`, background: M.s900, color: M.s200 }
      })
    ]
  })
  const check = (key, label) => jsxs('label', {
    style: { display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, fontSize: 13, cursor: 'pointer' },
    children: [jsx('input', { type: 'checkbox', checked: Boolean(s[key]), onChange: e => setS({ ...s, [key]: e.target.checked }) }), label]
  })
  return jsxs('div', {
    dir: t('dir'),
    style: { padding: 24, maxWidth: 640, fontFamily: M.font },
    children: [
      check('background', t('settings.background')),
      check('free_memory', t('settings.freeMemory')),
      field('bin', t('settings.bin'), t('settings.binPh')),
      field('url', t('settings.url'), 'http://127.0.0.1:10100'),
      field('api_key', t('settings.apiKey'), ''),
      jsx(Button, {
        variant: 'primary', small: false,
        onClick: async () => {
          try {
            const saved = await post('/settings', s)
            setS(saved)
            await post('/server', { action: 'autostart', enabled: Boolean(s.background) }).catch(() => {})
            setMsg(t('saved'))
          } catch (e) { setMsg(errMsg(e)) }
        },
        children: t('btn.save')
      }),
      msg ? jsx('div', { style: { marginTop: 8, fontSize: 12, color: M.s500 }, children: msg }) : null,
      jsx(Credits, {})
    ]
  })
}

// --------------------------------------------------------------------------
// Registration
// --------------------------------------------------------------------------
export default {
  id: 'hermes-magnitude', // = nom du dossier du plugin
  name: 'Magnitude',
  defaultEnabled: true,
  register(ctx) {
    rest = (path, opts) => ctx.rest(path, opts)
    if (ctx.os?.openExternal) openExternal = url => ctx.os.openExternal(url)
    if (ctx.i18n?.register) {
      i18n = ctx.i18n
      const bundles = Object.fromEntries(Object.entries(MESSAGES).map(([loc, msgs]) => [loc, toBundle(msgs)]))
      ctx.i18n.register(bundles)
      // Backend messages (steps, errors) live in magnitude_i18n.py; merge them once available.
      ctx.rest('/i18n').then(server => {
        if (server && typeof server === 'object') {
          ctx.i18n.register(Object.fromEntries(Object.entries(server).map(([loc, msgs]) => [loc, toBundle(msgs)])))
        }
      }).catch(() => {})
    }

    ctx.registerMany([
      { id: 'page', area: ROUTES, data: { path: PATH }, render: () => jsx(MagnitudePage, {}) },
      { id: 'nav', area: NAV, data: { path: PATH, label: 'Magnitude', codicon: 'graph' } },
      { id: 'open', area: PALETTE, data: { id: 'magnitude.open', label: t('palette.open'), keywords: ['magnitude', 'moe', 'ssd', 'local', 'model'], run: () => host?.navigate?.(PATH) } },
      {
        id: 'back', area: PALETTE,
        data: {
          id: 'magnitude.back', label: t('palette.back'), keywords: ['magnitude', 'llama', 'local'],
          run: async () => { try { await post('/back'); notify('info', t('toast.backRestart')) } catch (e) { notify('error', errMsg(e)) } }
        }
      }
    ])

    if (MODEL_ROW) {
      ctx.register({
        id: 'model-badge', area: MODEL_ROW,
        data: { decorate: ({ provider }) => (String(provider || '').includes('magnitude') ? { badge: 'Magnitude' } : null) }
      })
    }

    ctx.registerSettingsPage?.({
      id: 'magnitude', title: 'Magnitude', icon: 'graph',
      render: () => jsx(MagnitudePage, {}),
      children: [{ id: 'advanced', title: t('settings.advanced'), render: () => jsx(SettingsPage, {}) }]
    })
  }
}
