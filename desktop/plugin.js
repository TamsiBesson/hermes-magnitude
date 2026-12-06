// Moitié « desktop » du plugin Magnitude pour Hermes.
// Fichier ESM non compilé : pas de JSX, seulement jsx()/jsxs().
// Seuls imports autorisés : @hermes/plugin-sdk, react, react/jsx-runtime.

import * as sdk from '@hermes/plugin-sdk'
import { useCallback, useEffect, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const host = sdk.host
const ROUTES = sdk.ROUTES_AREA ?? 'routes'
const NAV = sdk.SIDEBAR_NAV_AREA ?? 'sidebar.nav'
const PALETTE = sdk.PALETTE_AREA ?? 'palette'
const MODEL_ROW = sdk.MODEL_MENU_ROW_AREA // facultatif selon la version
const PATH = '/magnitude'

let rest = null // ctx.rest, fixé dans register()

const C = {
  border: 'var(--ui-border, rgba(127,127,127,.22))',
  card: 'var(--ui-surface-2, rgba(127,127,127,.06))',
  muted: 'var(--ui-text-tertiary, #8b9a9a)',
  accent: 'var(--ui-accent, #1f2bff)',
  ok: '#3ec98a',
  warn: '#e0a84a',
  bad: '#e06464'
}

// --------------------------------------------------------------------------
// Utilitaires
// --------------------------------------------------------------------------
function errMsg(e) {
  return e?.detail || e?.body?.detail || e?.data?.detail || e?.message || String(e)
}

async function api(path, opts) {
  if (!rest) throw new Error('Plugin non initialisé')
  return rest(path, opts)
}

function notify(kind, message) {
  try { host?.notify?.({ kind, message }) } catch (_) {}
}

function pick(obj, keys) {
  if (!obj || typeof obj !== 'object') return undefined
  for (const k of keys) {
    const v = obj[k]
    if (v !== undefined && v !== null && v !== '') return v
  }
  return undefined
}

function show(v) {
  if (v === undefined || v === null) return ''
  if (typeof v === 'object') return Object.values(v).filter(x => typeof x !== 'object').join(' · ')
  return String(v)
}

function fmtSize(v) {
  if (typeof v === 'number') {
    if (v > 1e6) return (v / 1e9).toFixed(1) + ' GB'
    return v.toFixed(1) + ' GB'
  }
  return show(v)
}

function sizeGb(v) {
  if (typeof v !== 'number') return undefined
  return v > 1e6 ? v / 1e9 : v
}

function modelInfo(m) {
  if (typeof m === 'string') return { id: m, label: m }
  const id = pick(m, ['id', 'model_id', 'modelId', 'ref', 'name'])
  return {
    id,
    label: pick(m, ['display_name', 'displayName', 'name', 'title', 'id']) ?? id,
    description: pick(m, ['description', 'summary']),
    quant: pick(m, ['quant', 'quantization']),
    size: pick(m, ['size', 'size_gb', 'sizeGb', 'size_bytes', 'sizeBytes', 'bytes', 'download_size']),
    status: pick(m, ['status', 'state']),
    speed: pick(m, ['speed', 'tok_s', 'tokens_per_second', 'estimated_speed', 'decode_tok_s']),
    context: pick(m, ['context', 'context_length', 'ctx', 'max_context']),
    fit: pick(m, ['fit', 'fits', 'placement', 'memory', 'offload']),
    raw: m
  }
}

// --------------------------------------------------------------------------
// Petits composants
// --------------------------------------------------------------------------
function Button({ children, onClick, kind = 'default', disabled, title }) {
  const primary = kind === 'primary'
  const danger = kind === 'danger'
  return jsx('button', {
    type: 'button',
    title,
    disabled,
    onClick,
    style: {
      padding: '6px 12px',
      borderRadius: 6,
      fontSize: 13,
      fontWeight: 600,
      cursor: disabled ? 'default' : 'pointer',
      opacity: disabled ? 0.5 : 1,
      border: primary ? 'none' : `1px solid ${C.border}`,
      background: primary ? C.accent : 'transparent',
      color: primary ? '#fff' : danger ? C.bad : 'inherit',
      whiteSpace: 'nowrap'
    },
    children
  })
}

function Chip({ children, tone }) {
  const color = tone === 'ok' ? C.ok : tone === 'warn' ? C.warn : tone === 'bad' ? C.bad : C.muted
  return jsx('span', {
    style: {
      display: 'inline-block',
      padding: '2px 8px',
      borderRadius: 5,
      fontSize: 12,
      fontWeight: 500,
      color,
      background: 'rgba(127,127,127,.10)',
      marginRight: 6,
      marginTop: 6
    },
    children
  })
}

function Section({ title, right, children }) {
  return jsxs('section', {
    style: { marginTop: 28 },
    children: [
      jsxs('div', {
        style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
        children: [jsx('h2', { style: { fontSize: 16, fontWeight: 600, margin: 0 }, children: title }), right ?? null]
      }),
      children
    ]
  })
}

function Muted({ children, style }) {
  return jsx('div', { style: { color: C.muted, fontSize: 13, lineHeight: 1.5, ...style }, children })
}

function Steps({ result, onRestart }) {
  if (!result) return null
  return jsxs('div', {
    style: { marginTop: 12, padding: 12, borderRadius: 8, border: `1px solid ${C.border}`, fontSize: 13 },
    children: [
      ...(result.steps || []).map((s, i) => jsx('div', { children: '✓ ' + s }, i)),
      result.note ? jsx(Muted, { style: { marginTop: 6 }, children: result.note }) : null,
      result.restart_gateway && host?.restartGateway
        ? jsx('div', {
            style: { marginTop: 10 },
            children: jsx(Button, { onClick: onRestart, children: 'Redémarrer la passerelle' })
          })
        : null
    ]
  })
}

// --------------------------------------------------------------------------
// Ligne de modèle
// --------------------------------------------------------------------------
function ModelRow({ m, active, served, bench, busy, onUse, onBench, onPull, onCancel, installed, diskFree }) {
  const i = modelInfo(m)
  const gb = sizeGb(i.size)
  const noRoom = !installed && gb !== undefined && diskFree !== undefined && gb > diskFree - 5
  const downloading = /download|pull|progress/i.test(show(i.status))
  return jsxs('div', {
    style: {
      display: 'flex', gap: 16, alignItems: 'flex-start', justifyContent: 'space-between',
      padding: '14px 0', borderTop: `1px solid ${C.border}`
    },
    children: [
      jsxs('div', {
        style: { minWidth: 0 },
        children: [
          jsxs('div', {
            style: { fontWeight: 600, fontSize: 14 },
            children: [
              i.label,
              active ? jsx('span', { style: { marginLeft: 8 }, children: jsx(Chip, { tone: 'ok', children: 'Actif dans Hermes' }) }) : null
            ]
          }),
          i.description ? jsx(Muted, { children: show(i.description) }) : null,
          jsxs('div', {
            children: [
              i.size !== undefined ? jsx(Chip, { children: fmtSize(i.size) }) : null,
              i.quant ? jsx(Chip, { children: show(i.quant) }) : null,
              i.fit ? jsx(Chip, { tone: /ssd|stream|offload|partial/i.test(show(i.fit)) ? 'warn' : 'ok', children: show(i.fit) }) : null,
              i.speed ? jsx(Chip, { children: show(i.speed) + (typeof i.speed === 'number' ? ' tok/s' : '') }) : null,
              i.context ? jsx(Chip, { children: 'Contexte ' + show(i.context) }) : null,
              i.status ? jsx(Chip, { tone: downloading ? 'warn' : undefined, children: show(i.status) }) : null,
              served ? jsx(Chip, { tone: 'ok', children: 'Servi' }) : null,
              noRoom ? jsx(Chip, { tone: 'bad', children: `Pas assez de place sur le SSD (${diskFree} Go libres)` }) : null
            ]
          }),
          bench
            ? jsx(Muted, {
                style: { marginTop: 6 },
                children: bench.error
                  ? '⚠ ' + bench.error
                  : `Mesure${bench.context_tokens_target ? ` (~${bench.context_tokens_target} tokens de contexte)` : ''} : ` +
                    `1er token ${bench.ttft_s} s · ${bench.tok_s ?? '?'} tok/s · ${bench.completion_tokens} tokens`
              })
            : null
        ]
      }),
      jsxs('div', {
        style: { display: 'flex', gap: 8, flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' },
        children: installed
          ? [
              jsx(Button, { disabled: busy, onClick: () => onBench(i.id, 0), title: 'Prompt court', children: 'Mesurer' }, 'b1'),
              jsx(Button, { disabled: busy, onClick: () => onBench(i.id, 30000), title: 'Contexte de ~30k tokens, comme une session agent', children: 'Mesurer 30k' }, 'b2'),
              downloading ? jsx(Button, { kind: 'danger', disabled: busy, onClick: () => onCancel(i.id), children: 'Annuler' }, 'c') : null,
              jsx(Button, { kind: 'primary', disabled: busy || active || downloading, onClick: () => onUse(i.id), children: active ? '✓ Utilisé' : 'Utiliser' }, 'u')
            ]
          : [jsx(Button, { disabled: busy, onClick: () => onPull(i.id), children: 'Télécharger' }, 'p')]
      })
    ]
  })
}

// --------------------------------------------------------------------------
// Page principale
// --------------------------------------------------------------------------
function MagnitudePage() {
  const [status, setStatus] = useState(null)
  const [hardware, setHardware] = useState(null)
  const [models, setModels] = useState([])
  const [reco, setReco] = useState([])
  const [jobs, setJobs] = useState([])
  const [bench, setBench] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)
  const [freeMem, setFreeMem] = useState(true)
  const [ref, setRef] = useState('')
  const [showReco, setShowReco] = useState(false)
  const runningJobs = useRef(0)

  const loadStatus = useCallback(async () => {
    try {
      const s = await api('/status')
      setStatus(s)
      if (s?.settings && typeof s.settings.free_memory === 'boolean') setFreeMem(s.settings.free_memory)
      setError(null)
    } catch (e) { setError(errMsg(e)) }
  }, [])

  const loadModels = useCallback(async () => {
    try { setModels((await api('/models')).models || []) } catch (e) { setError(errMsg(e)) }
  }, [])

  const loadHardware = useCallback(async () => {
    try { setHardware((await api('/hardware')).hardware) } catch (_) {}
  }, [])

  const loadReco = useCallback(async () => {
    setShowReco(true)
    try { setReco((await api('/recommend?limit=10')).models || []) } catch (e) { setError(errMsg(e)) }
  }, [])

  const hasBin = Boolean(status?.bin)
  useEffect(() => {
    if (hasBin) { loadModels(); loadHardware(); loadReco() }
  }, [hasBin, loadModels, loadHardware, loadReco])

  const loadJobs = useCallback(async () => {
    try {
      const j = (await api('/jobs')).jobs || []
      const running = j.filter(x => x.running).length
      if (runningJobs.current > 0 && running < runningJobs.current) { loadModels(); loadStatus() }
      runningJobs.current = running
      setJobs(j)
    } catch (_) {}
  }, [loadModels, loadStatus])

  useEffect(() => {
    loadStatus(); loadModels(); loadHardware(); loadJobs()
    const a = setInterval(loadStatus, 5000)
    const b = setInterval(loadJobs, 2000)
    return () => { clearInterval(a); clearInterval(b) }
  }, [loadStatus, loadModels, loadHardware, loadJobs])

  const act = useCallback(async (fn, okMsg) => {
    setBusy(true); setError(null)
    try {
      const r = await fn()
      if (okMsg) notify('info', okMsg)
      return r
    } catch (e) {
      setError(errMsg(e)); notify('error', errMsg(e))
    } finally {
      setBusy(false); loadStatus(); loadJobs()
    }
  }, [loadStatus, loadJobs])

  const onUse = id => act(async () => {
    const r = await api('/use', { method: 'POST', body: { model: id, free_memory: freeMem } })
    setResult(r); return r
  }, `Hermes bascule sur ${id} (Magnitude)`)

  const onBack = () => act(async () => {
    const r = await api('/back', { method: 'POST', body: {} })
    setResult(r); return r
  }, 'Retour au moteur intégré')

  const onInstall = desktop => act(() => api('/install', { method: 'POST', body: { desktop } }), 'Installation de Magnitude lancée')

  const onPull = id => act(() => api('/pull', { method: 'POST', body: { model: id } }), `Téléchargement lancé : ${id}`)
  const onCancel = id => act(() => api('/cancel', { method: 'POST', body: { model: id } }))
  const onServer = action => act(() => api('/server', { method: 'POST', body: { action } }))

  const onBench = async (id, ctxTokens) => {
    setBusy(true)
    setBench(b => ({ ...b, [id]: { ttft_s: '…', tok_s: '…', completion_tokens: '…', context_tokens_target: ctxTokens } }))
    try {
      const r = await api('/bench', { method: 'POST', body: { model: id, context_tokens: ctxTokens } })
      setBench(b => ({ ...b, [id]: r }))
    } catch (e) {
      setBench(b => ({ ...b, [id]: { error: errMsg(e) } }))
    } finally { setBusy(false) }
  }

  const onFreeMem = async v => {
    setFreeMem(v)
    try { await api('/settings', { method: 'POST', body: { free_memory: v } }) } catch (_) {}
  }

  const restartGateway = () => { try { host?.restartGateway?.() } catch (e) { notify('error', errMsg(e)) } }

  const h = status?.hermes || {}
  const served = new Set(status?.served_models || [])
  const installedIds = new Set(models.map(m => modelInfo(m).id))
  const engine = status?.builtin_engine || []

  const mc = status?.machine || {}
  const diskFree = typeof mc.disk_free_gb === 'number' ? mc.disk_free_gb : undefined
  const machineChips = [
    mc.chip,
    mc.memory_gb ? `${mc.memory_gb} Go de mémoire unifiée` : null,
    mc.memory_used_gb ? `${mc.memory_used_gb} Go utilisés` : null,
    diskFree !== undefined ? `${diskFree} Go libres sur le SSD` : null
  ].filter(Boolean)
  const hwEntries = hardware && typeof hardware === 'object'
    ? Object.entries(hardware).filter(([, v]) => v !== null && typeof v !== 'object').slice(0, 6)
    : []
  const installJob = jobs.find(j => j.kind === 'install' && j.running)

  return jsxs('div', {
    style: { maxWidth: 980, margin: '0 auto', padding: '40px 32px 80px', fontSize: 14 },
    children: [
      jsx(Muted, { children: 'Plugins /' }),
      jsx('h1', { style: { fontSize: 34, fontWeight: 700, margin: '4px 0 6px' }, children: 'Magnitude' }),
      jsx(Muted, {
        children: `Modèles MoE plus gros que la mémoire, servis par Magnitude (streaming SSD). ` +
          `Les changements s'appliquent au profil Hermes de ${status?.hermes_home ?? '…'}.`
      }),

      error
        ? jsx('div', {
            style: { marginTop: 16, padding: 12, borderRadius: 8, border: `1px solid ${C.bad}`, color: C.bad, whiteSpace: 'pre-wrap', fontSize: 13 },
            children: error
          })
        : null,

      // ---- Moteur actif ----
      jsx(Section, {
        title: 'Moteur actif dans Hermes',
        right: jsx(Chip, { tone: h.on_magnitude ? 'warn' : 'ok', children: h.on_magnitude ? 'Magnitude' : 'Moteur intégré' }),
        children: jsxs('div', {
          children: [
            jsxs('div', {
              style: { display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'center' },
              children: [
                jsxs('div', {
                  children: [
                    jsx('div', { style: { fontWeight: 600 }, children: `${h.provider ?? '—'} / ${h.default ?? '—'}` }),
                    jsx(Muted, {
                      children: engine.length
                        ? `llama.cpp intégré en cours : ${engine.map(e => `${e.rss_gb} Go`).join(', ')} de mémoire occupée`
                        : 'llama.cpp intégré : aucun serveur en cours'
                    })
                  ]
                }),
                h.on_magnitude
                  ? jsx(Button, { disabled: busy, onClick: onBack, children: 'Revenir au moteur intégré' })
                  : null
              ]
            }),
            jsxs('label', {
              style: { display: 'flex', gap: 8, alignItems: 'center', marginTop: 12, fontSize: 13, cursor: 'pointer' },
              children: [
                jsx('input', { type: 'checkbox', checked: freeMem, onChange: e => onFreeMem(e.target.checked) }),
                'En passant sur Magnitude, couper le moteur intégré pour lui laisser toute la mémoire unifiée'
              ]
            }),
            jsx(Steps, { result, onRestart: restartGateway })
          ]
        })
      }),

      // ---- Installation ----
      status && !status.bin
        ? jsx(Section, {
            title: 'Installer Magnitude',
            right: jsx(Chip, { tone: 'bad', children: 'Non installé' }),
            children: jsxs('div', {
              style: { padding: 16, borderRadius: 8, border: `1px solid ${C.border}` },
              children: [
                jsx('div', { style: { fontWeight: 600, marginBottom: 4 }, children: "Magnitude n'est pas encore installé sur ce Mac" }),
                jsx(Muted, {
                  children: "Il faut Magnitude pour voir les modèles adaptés à ta machine, les télécharger et les faire tourner en streaming SSD. " +
                    "L'installeur officiel (magnitude.dev) vérifie la signature Apple de l'app et l'empreinte du téléchargement, puis installe Magnitude dans Applications."
                }),
                jsxs('div', {
                  style: { display: 'flex', gap: 8, marginTop: 12 },
                  children: [
                    jsx(Button, { kind: 'primary', disabled: busy || Boolean(installJob), onClick: () => onInstall(true), children: installJob ? 'Installation…' : 'Installer Magnitude' }),
                    jsx(Button, { disabled: busy || Boolean(installJob), onClick: () => onInstall(false), title: 'Sans app desktop', children: 'CLI seulement' })
                  ]
                })
              ]
            })
          })
        : null,

      // ---- Serveur ----
      !status?.bin ? null : jsx(Section, {
        title: 'Serveur Magnitude',
        right: jsx(Chip, { tone: status?.running ? 'ok' : 'bad', children: status ? (status.running ? 'En cours' : 'Arrêté') : '…' }),
        children: jsxs('div', {
          style: { display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'center' },
          children: [
            jsxs('div', {
              children: [
                jsx('div', { style: { fontWeight: 600 }, children: status?.bin ? (status.version || 'CLI magnitude détecté') : 'CLI magnitude introuvable' }),
                jsx(Muted, {
                  children: status?.bin
                    ? `${status.bin} · ${status.url}` + (status.served_models?.length ? ` · servi : ${status.served_models.join(', ')}` : '')
                    : "Installe Magnitude depuis magnitude.dev, ou indique le chemin du binaire dans Réglages → Plugins → Magnitude."
                })
              ]
            }),
            jsxs('div', {
              style: { display: 'flex', gap: 8 },
              children: [
                jsx(Button, { disabled: busy || !status?.bin, onClick: () => onServer('open_app'), children: "Ouvrir l'app" }),
                status?.running
                  ? jsx(Button, { disabled: busy, onClick: () => onServer('stop'), children: 'Arrêter' })
                  : jsx(Button, { kind: 'primary', disabled: busy || !status?.bin, onClick: () => onServer('start'), children: 'Démarrer' })
              ]
            })
          ]
        })
      }),

      // ---- Machine ----
      machineChips.length || hwEntries.length
        ? jsx(Section, {
            title: 'Cette machine',
            children: jsx('div', {
              children: [
                ...machineChips.map(t => jsx(Chip, { children: t }, t)),
                ...hwEntries.map(([k, v]) => jsx(Chip, { children: `${k} : ${show(v)}` }, 'hw-' + k))
              ]
            })
          })
        : null,

      // ---- Téléchargements ----
      jobs.length
        ? jsx(Section, {
            title: 'Tâches',
            children: jsx('div', {
              children: jobs.map(j =>
                jsxs('div', {
                  style: { padding: '10px 0', borderTop: `1px solid ${C.border}` },
                  children: [
                    jsxs('div', {
                      style: { fontWeight: 600, fontSize: 13 },
                      children: [j.label, ' ', jsx(Chip, { tone: j.running ? 'warn' : j.returncode === 0 ? 'ok' : 'bad', children: j.running ? `en cours · ${Math.round(j.elapsed)} s` : j.returncode === 0 ? 'terminé' : `échec (${j.returncode})` })]
                    }),
                    jsx('pre', {
                      style: { margin: '6px 0 0', fontSize: 11, color: C.muted, whiteSpace: 'pre-wrap', maxHeight: 90, overflow: 'auto' },
                      children: (j.log || '').split(/\r|\n/).filter(Boolean).slice(-4).join('\n')
                    })
                  ]
                }, j.id))
            })
          })
        : null,

      // ---- Modèles installés ----
      !status?.bin ? null : jsx(Section, {
        title: `Modèles installés${models.length ? ` (${models.length})` : ''}`,
        right: jsx(Button, { disabled: busy, onClick: loadModels, children: 'Actualiser' }),
        children: models.length
          ? jsx('div', {
              children: models.map(m => {
                const i = modelInfo(m)
                return jsx(ModelRow, {
                  m, installed: true, busy, diskFree,
                  active: h.on_magnitude && h.default === i.id,
                  served: served.has(i.id),
                  bench: bench[i.id],
                  onUse, onBench, onPull, onCancel
                }, i.id)
              })
            })
          : jsx(Muted, { children: status?.bin ? 'Aucun modèle pour le moment : télécharges-en un ci-dessous.' : '—' })
      }),

      // ---- Ajouter ----
      !status?.bin ? null : jsx(Section, {
        title: 'Modèles recommandés pour ce Mac',
        right: jsx(Button, { disabled: busy, onClick: loadReco, children: 'Actualiser' }),
        children: jsxs('div', {
          children: [
            jsxs('div', {
              style: { display: 'flex', gap: 8 },
              children: [
                jsx('input', {
                  value: ref,
                  onChange: e => setRef(e.target.value),
                  placeholder: 'ID Magnitude, lien Hugging Face ou owner/repo:QUANT',
                  style: { flex: 1, padding: '7px 10px', borderRadius: 6, border: `1px solid ${C.border}`, background: 'transparent', color: 'inherit', fontSize: 13 }
                }),
                jsx(Button, { kind: 'primary', disabled: busy || !ref.trim(), onClick: () => { onPull(ref.trim()); setRef('') }, children: 'Télécharger' })
              ]
            }),
            showReco
              ? jsx('div', {
                  style: { marginTop: 8 },
                  children: reco.length
                    ? reco.map(m => {
                        const i = modelInfo(m)
                        return jsx(ModelRow, {
                          m, installed: installedIds.has(i.id), busy, diskFree,
                          active: h.on_magnitude && h.default === i.id,
                          served: served.has(i.id), bench: bench[i.id],
                          onUse, onBench, onPull, onCancel
                        }, 'r-' + i.id)
                      })
                    : jsx(Muted, { children: 'Chargement des recommandations…' })
                })
              : null
          ]
        })
      })
    ]
  })
}

// --------------------------------------------------------------------------
// Réglages (Réglages → Plugins → Magnitude)
// --------------------------------------------------------------------------
function SettingsPage() {
  const [s, setS] = useState({ bin: '', url: '', api_key: '', free_memory: true })
  const [saved, setSaved] = useState('')
  useEffect(() => { api('/settings').then(setS).catch(e => setSaved(errMsg(e))) }, [])
  const field = (key, label, placeholder) => jsxs('label', {
    style: { display: 'block', marginBottom: 14, fontSize: 13 },
    children: [
      jsx('div', { style: { fontWeight: 600, marginBottom: 4 }, children: label }),
      jsx('input', {
        value: s[key] ?? '',
        placeholder,
        onChange: e => setS({ ...s, [key]: e.target.value }),
        style: { width: '100%', padding: '7px 10px', borderRadius: 6, border: `1px solid ${C.border}`, background: 'transparent', color: 'inherit' }
      })
    ]
  })
  return jsxs('div', {
    style: { padding: 24, maxWidth: 620 },
    children: [
      field('bin', 'Chemin du CLI magnitude', 'détection automatique'),
      field('url', 'URL du serveur', 'http://127.0.0.1:10100'),
      field('api_key', 'Clé API (seulement pour un serveur distant)', ''),
      jsx(Button, {
        kind: 'primary',
        onClick: async () => {
          try { setS(await api('/settings', { method: 'POST', body: s })); setSaved('Enregistré') } catch (e) { setSaved(errMsg(e)) }
        },
        children: 'Enregistrer'
      }),
      saved ? jsx(Muted, { style: { marginTop: 8 }, children: saved }) : null
    ]
  })
}

// --------------------------------------------------------------------------
// Enregistrement
// --------------------------------------------------------------------------
export default {
  id: 'hermes-magnitude', // = nom du dossier du plugin
  name: 'Magnitude',
  defaultEnabled: false,
  register(ctx) {
    rest = (path, opts) => ctx.rest(path, opts)

    ctx.registerMany([
      { id: 'page', area: ROUTES, data: { path: PATH }, render: () => jsx(MagnitudePage, {}) },
      { id: 'nav', area: NAV, data: { path: PATH, label: 'Magnitude', codicon: 'server' } },
      {
        id: 'open',
        area: PALETTE,
        data: { id: 'magnitude.open', label: 'Magnitude : ouvrir', keywords: ['magnitude', 'moe', 'ssd', 'local'], run: () => host?.navigate?.(PATH) }
      },
      {
        id: 'back',
        area: PALETTE,
        data: {
          id: 'magnitude.back',
          label: 'Magnitude : revenir au moteur intégré',
          keywords: ['magnitude', 'llama', 'local'],
          run: async () => {
            try { await api('/back', { method: 'POST', body: {} }); notify('info', 'Retour au moteur intégré — redémarre la passerelle') } catch (e) { notify('error', errMsg(e)) }
          }
        }
      }
    ])

    if (MODEL_ROW) {
      ctx.register({
        id: 'model-badge',
        area: MODEL_ROW,
        data: { decorate: ({ provider }) => (String(provider || '').includes('magnitude') ? { badge: 'Magnitude' } : null) }
      })
    }

    ctx.registerSettingsPage?.({
      id: 'magnitude',
      title: 'Magnitude',
      icon: 'server',
      render: () => jsx(MagnitudePage, {}),
      children: [{ id: 'advanced', title: 'Réglages avancés', render: () => jsx(SettingsPage, {}) }]
    })
  }
}
