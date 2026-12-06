// hermes-magnitude — moitié « desktop » du plugin.
//
// Pilote Magnitude (https://magnitude.dev · https://github.com/magnitudedev/magnitude),
// le moteur d'inférence local open source (Apache-2.0) de Magnitude AI. Cette page
// reprend la présentation de l'app Magnitude (palette slate/blue, cartes de modèles,
// carte d'état mémoire) ; elle n'en contient aucun code.
//
// Fichier ESM non compilé : pas de JSX, seulement jsx()/jsxs().
// Seuls imports autorisés : @hermes/plugin-sdk, react, react/jsx-runtime.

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

let rest = null
let openExternal = url => { try { window.open(url, '_blank') } catch (_) {} }

// Palette de l'app Magnitude (thème sombre).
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
// Utilitaires
// --------------------------------------------------------------------------
const errMsg = e => e?.detail || e?.body?.detail || e?.data?.detail || e?.message || String(e)
const STALE = "Le backend du plugin n'est pas à jour : redémarre la passerelle (hermes gateway restart)."
async function api(path, opts) {
  if (!rest) throw new Error('Plugin non initialisé')
  try {
    return await rest(path, opts)
  } catch (e) {
    // Page plus récente que le backend servi par la passerelle → un seul message clair.
    if (e?.status === 404 || /\b404\b/.test(String(e?.message || e))) throw new Error(STALE)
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
  if (gb >= 100) return `${Math.round(gb)} Go`
  if (gb >= 1) return `${gb.toFixed(gb < 10 ? 1 : 0).replace('.', ',')} Go`
  return `${Math.round(bytes / 1024 ** 2)} Mo`
}
const speed = v => (typeof v === 'number' ? `~${Math.round(v)} tok/s` : null)
const ctxLabel = v => (typeof v === 'number' ? `${Math.round(v / 1024)}K` : null)

// --------------------------------------------------------------------------
// Briques visuelles (inspirées de l'app Magnitude)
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

// Carte de modèle : même grille que l'app (marque · titre/détails · vitesse · taille · action).
function ModelCard({ m, action, active, onToggle, expandable, children }) {
  const details = [
    m.quant,
    m.source,
    m.context ? `contexte ${ctxLabel(m.context)}` : null,
    m.drafter ? 'drafter' : null,
    m.developer
  ].filter(Boolean)
  const speedLine = m.fit === 'no_fit' ? 'Ne rentre pas'
    : m.fit === 'unsupported' ? 'Non pris en charge'
      : m.measuring ? 'Mesure…'
        : m.streamed ? 'streaming SSD' : m.speed ? 'longue conversation' : 'vitesse inconnue'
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
                    children: '★ Choix Magnitude'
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
                    jsx('span', { style: { display: 'block', fontSize: 11, color: M.s500 }, children: 'sur le disque' })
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
      jsx('p', { style: { margin: '0 0 8px', fontSize: 12, fontWeight: 500, color: M.s300 }, children: `Comment ${m.quant || 'ce modèle'} tourne sur ta machine` }),
      jsx(Bar, { height: 8, parts: [{ value: p.memory, color: M.blue }, { value: p.disk, color: M.s500 }] }),
      jsx(Legend, { items: [
        { color: M.blue, value: size(p.memory), label: 'en mémoire' },
        p.disk ? { color: M.s500, value: size(p.disk), label: m.streamed ? 'lus depuis le SSD (experts froids)' : 'lus depuis le SSD à la demande' } : null
      ] }),
      m.streamed && m.floor_speed
        ? jsx('p', { style: { margin: '8px 0 0', fontSize: 11, color: M.s500 }, children: `Entre ${speed(m.floor_speed)} et ${speed(m.speed)} selon les experts gardés en mémoire.` })
        : null
    ]
  })
}

function Progress({ m, onCancel }) {
  const p = m.progress || {}
  const frac = p.total ? p.done / p.total : null
  const label = m.state === 'Optimizing'
    ? `Optimisation ${frac !== null ? Math.round(frac * 100) + ' %' : ''}`
    : p.total ? `${size(p.done)} / ${size(p.total)}` : 'En attente…'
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
      m.state !== 'Optimizing' ? jsx(Button, { variant: 'ghost', onClick: onCancel, children: 'Annuler' }) : null
    ]
  })
}

// --------------------------------------------------------------------------
// Carte d'état (modèle chargé, mémoire, service, Hermes)
// --------------------------------------------------------------------------
function StatusCard({ status, hw, models, busy, onStartStop, onUse, onBack, onRetry, onRestart, lastSteps }) {
  const boot = status?.bootstrap || {}
  const svc = status?.service || {}
  const h = status?.hermes || {}
  const current = hw?.current || (models || []).find(m => m.residency === 'Ready') || null
  const loading = (models || []).find(m => m.residency === 'Loading' || m.residency === 'Requested')
  const card = { border: `1px solid ${M.s750}`, borderRadius: 8, background: M.s850, color: M.s200, overflow: 'hidden' }

  if (!status) return jsx('div', { style: { ...card, padding: 16, color: M.s500, fontSize: 13 }, children: 'Chargement…' })

  if (!status.bin) {
    const failed = boot.phase === 'failed'
    return jsxs('div', {
      style: { ...card, padding: 16 },
      children: [
        jsxs('div', {
          style: { display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, fontWeight: 500 },
          children: [
            failed ? jsx(Dot, { color: M.red }) : jsx(Dot, { spin: true }),
            failed ? "L'installation de Magnitude a échoué" : boot.phase === 'waiting' ? 'Installation de Magnitude en cours dans un autre profil Hermes…' : 'Installation de Magnitude (CLI) en arrière-plan…'
          ]
        }),
        jsx('p', {
          style: { margin: '8px 0 0', fontSize: 12, color: M.s400, lineHeight: 1.5 },
          children: failed
            ? boot.error
            : "Installeur officiel de magnitude.dev : CLI dans ~/.magnitude (aucun droit administrateur), puis service lancé en arrière-plan. Rien à faire de ton côté."
        }),
        boot.log ? jsx('pre', {
          style: { margin: '10px 0 0', maxHeight: 110, overflow: 'auto', fontSize: 10.5, lineHeight: 1.5, color: M.s500, fontFamily: M.mono, whiteSpace: 'pre-wrap' },
          children: boot.log.split(/\r|\n/).filter(Boolean).slice(-6).join('\n')
        }) : null,
        failed ? jsx('div', { style: { marginTop: 10 }, children: jsx(Button, { onClick: onRetry, disabled: busy, children: 'Réessayer' }) }) : null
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
      // Ligne du haut
      jsxs('div', {
        style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24, padding: '14px 16px 0', minHeight: 42 },
        children: [
          jsxs('span', {
            style: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, fontSize: 13, fontWeight: 500 },
            children: [
              indicator,
              jsx('span', {
                style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
                children: !ready ? 'Service Magnitude arrêté'
                  : loading ? `Chargement de ${loading.name}${loading.load_fraction != null ? ` · ${Math.round(loading.load_fraction * 100)} %` : ''}`
                    : current ? `${current.name}${current.quant ? ' · ' + current.quant : ''}` : 'Aucun modèle chargé'
              })
            ]
          }),
          jsxs('span', {
            style: { display: 'flex', alignItems: 'center', gap: 18, flexShrink: 0 },
            children: [
              jsx('span', {
                style: { fontSize: 11, color: M.s500, whiteSpace: 'nowrap' },
                children: svc.kind === 'launchagent'
                  ? (svc.running ? 'En arrière-plan · démarre avec macOS' : svc.installed ? 'Démarrage auto activé' : 'Service hors plugin')
                  : status.version || ''
              }),
              jsx(Button, { onClick: onStartStop, disabled: busy, style: { width: 90, justifyContent: 'center' }, children: ready ? (current ? 'Arrêter' : 'Couper') : 'Démarrer' })
            ]
          })
        ]
      }),
      // Mémoire
      memTotal ? jsxs('div', {
        style: { padding: '12px 16px 13px' },
        children: [
          jsxs('div', {
            style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 6, fontSize: 11, color: M.s400 },
            children: [
              jsx('span', { style: { color: M.s300, fontWeight: 500 }, children: hw?.unified ? 'Mémoire unifiée' : 'Mémoire' }),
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
            a ? { color: M.blue, value: size(a.weights), label: 'poids' } : null,
            a ? { color: M.violet, value: size(a.cache), label: `cache (${ctxLabel(a.context)})` } : null,
            a ? { color: M.s500, value: size(a.runtime), label: 'calcul' } : null,
            { color: M.s600, value: size(other), label: 'autres apps (dont Hermes)' },
            hw?.memory_available != null ? { color: M.s750, outline: true, value: size(hw.memory_available), label: 'libre' } : null
          ] }),
          st && st.experts ? jsxs('div', {
            style: { display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '4px 16px', marginTop: 10, paddingTop: 9, borderTop: `1px solid ${M.s750}`, fontSize: 11, color: M.s400 },
            children: [
              jsxs('span', { children: [jsx('strong', { style: { color: M.s200, fontSize: 12 }, children: `${Math.round((st.slots / st.experts) * 100)} %` }), ' des experts gardés en mémoire'] }),
              st.disk_bytes ? jsx('span', { children: `${size(st.disk_bytes)} lus depuis le SSD` }) : null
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
            children: ['Hermes utilise ', jsx('strong', { style: { color: M.s200, fontWeight: 500 }, children: `${h.default ?? '—'}` }), h.on_magnitude ? ' via Magnitude' : ' sur son moteur llama.cpp intégré']
          }),
          h.on_magnitude
            ? jsx(Button, { onClick: onBack, disabled: busy, children: 'Revenir au moteur intégré' })
            : current ? jsx(Button, { variant: 'primary', onClick: () => onUse(current.id), disabled: busy, children: `Utiliser ${current.name} dans Hermes` }) : null
        ]
      }),
      lastSteps ? jsxs('div', {
        style: { padding: '8px 16px 12px', borderTop: `1px solid ${M.s750}`, fontSize: 12, color: M.s400 },
        children: [
          ...(lastSteps.steps || []).map((s, i) => jsx('div', { children: '✓ ' + s }, i)),
          lastSteps.note ? jsx('div', { style: { marginTop: 4, color: M.s500 }, children: lastSteps.note }) : null,
          lastSteps.restart_gateway && host?.restartGateway ? jsx('div', { style: { marginTop: 8 }, children: jsx(Button, { onClick: onRestart, children: 'Redémarrer la passerelle' }) }) : null
        ]
      }) : null
    ]
  })
}

function Credits({ compact }) {
  return jsxs('p', {
    style: { margin: compact ? '6px 0 0' : '40px 0 0', fontSize: 11.5, lineHeight: 1.6, color: M.s500 },
    children: [
      'Moteur : ', jsx(Link, { href: MAGNITUDE_SITE, children: 'Magnitude' }),
      ' par Magnitude AI — open source sous licence Apache-2.0 (',
      jsx(Link, { href: MAGNITUDE_REPO, children: 'github.com/magnitudedev/magnitude' }), ').',
      compact ? null : jsxs('span', { children: [
        ' Ce plugin (', jsx(Link, { href: PLUGIN_REPO, children: 'hermes-magnitude' }),
        ") est un projet indépendant, non affilié à Magnitude AI ni à Nous Research ; il pilote le CLI officiel et reprend le style de l'app Magnitude."
      ] })
    ]
  })
}

// --------------------------------------------------------------------------
// Page
// --------------------------------------------------------------------------
function MagnitudePage() {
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
  useEffect(() => { loadStatus(); const t = setInterval(loadStatus, 4000); return () => clearInterval(t) }, [loadStatus])
  useEffect(() => { if (hasBin && up) { loadData(); loadReco() } }, [hasBin, up, loadData, loadReco])

  // Rafraîchit plus vite pendant un téléchargement ou un chargement.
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

  const onLoad = id => act(() => post('/load', { model: id }), 'Chargement lancé')
  const onStop = () => act(() => post('/stop'))
  const onPull = id => act(() => post('/pull', { model: id }), `Téléchargement lancé : ${id}`)
  const onCancel = id => act(() => post('/cancel', { model: id }))
  const onRemove = id => act(() => post('/remove', { model: id }), 'Modèle supprimé')
  const onUse = id => act(async () => { const r = await post('/use', { model: id, free_memory: status?.settings?.free_memory ?? true }); setSteps(r); return r }, 'Hermes utilise maintenant Magnitude')
  const onBack = () => act(async () => { const r = await post('/back'); setSteps(r); return r }, 'Retour au moteur intégré')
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
    if (m.state === 'InstallFailed' || m.state === 'UpdateFailed') return [jsx(Status, { tone: 'failed', children: 'Échec du téléchargement' }, 's'), jsx(Button, { onClick: () => onPull(m.id), children: 'Réessayer' }, 'b')]
    switch (m.residency) {
      case 'Requested': case 'Loading':
        return [jsx(Status, { busy: true, children: m.load_fraction != null ? `Chargement ${Math.round(m.load_fraction * 100)} %` : 'Chargement…' }, 's'), jsx(Button, { onClick: onStop, children: 'Arrêter' }, 'b')]
      case 'Ready':
        return [jsx(Status, { tone: 'running', children: 'En cours' }, 's'), jsx(Button, { onClick: onStop, disabled: busy, children: 'Arrêter' }, 'b')]
      case 'Stopping': return jsx(Status, { busy: true, children: 'Arrêt…' })
    }
    if (m.fit === 'no_fit') return jsx(Status, { tone: 'warning', children: 'Ne rentre pas' })
    if (m.measuring) return jsx(Status, { busy: true, children: 'Mesure…' })
    return jsx(Button, { onClick: () => onLoad(m.id), disabled: busy || !up, children: '▶ Charger' })
  }

  return jsxs('div', {
    style: { maxWidth: 900, margin: '0 auto', padding: '36px 28px 72px', fontFamily: M.font, color: M.s200, fontSize: 13 },
    children: [
      jsx('style', { children: '@keyframes hmspin{to{transform:rotate(360deg)}}' }),
      jsxs('div', {
        style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 16 },
        children: [
          jsx('h1', { style: { margin: 0, fontSize: 26, fontWeight: 650, letterSpacing: '-0.01em' }, children: 'Magnitude' }),
          jsx('span', { style: { fontSize: 12, color: M.s500 }, children: status?.version || '' })
        ]
      }),
      jsx(Credits, { compact: true }),

      error ? jsx('div', { style: { marginTop: 16, padding: '10px 12px', borderRadius: 8, border: `1px solid ${M.red}`, color: M.red, fontSize: 12.5, whiteSpace: 'pre-wrap' }, children: error }) : null,

      jsx('div', { style: { marginTop: 20 }, children: jsx(StatusCard, { status, hw, models: mine?.models, busy, onStartStop, onUse, onBack, onRetry, onRestart: restart, lastSteps: steps }) }),

      // Vos modèles
      hasBin ? jsx(Section, {
        title: 'Tes modèles',
        aside: storageFree != null ? `${size(storageFree)} libres sur le SSD` : null,
        children: !up ? jsx('p', { style: { color: M.s500, margin: 0 }, children: 'Démarre le service pour voir tes modèles.' })
          : !mine ? jsx('p', { style: { color: M.s500, margin: 0 }, children: 'Chargement…' })
            : mine.models.length === 0 ? jsx('p', { style: { color: M.s500, margin: 0 }, children: 'Aucun modèle pour le moment : choisis-en un dans les recommandations ci-dessous.' })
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
                              jsx(Button, { disabled: m.residency !== 'Ready', onClick: () => onBench(m.id, 0), children: 'Mesurer' }),
                              jsx(Button, { disabled: m.residency !== 'Ready', onClick: () => onBench(m.id, 30000), title: '~30k tokens de contexte, comme une session agent', children: 'Mesurer 30k' }),
                              jsx(Button, { variant: 'ghost', disabled: busy || m.residency === 'Ready', onClick: () => onRemove(m.id), children: 'Supprimer' })
                            ] }),
                            jsx(Button, { variant: 'primary', disabled: busy || (status?.hermes?.on_magnitude && status?.hermes?.default === m.id), onClick: () => onUse(m.id), children: 'Utiliser dans Hermes' })
                          ]
                        }),
                        bench[m.id] ? jsx('p', {
                          style: { margin: 0, fontSize: 12, color: bench[m.id].error ? M.red : M.s400 },
                          children: bench[m.id].pending ? 'Mesure en cours…'
                            : bench[m.id].error ? bench[m.id].error
                              : `1er token : ${bench[m.id].ttft_s} s · génération : ${bench[m.id].tok_s ?? '?'} tok/s · ${bench[m.id].prompt_tokens ?? '?'} tokens de prompt`
                        }) : null
                      ]
                    }) : null
                  }, m.id))
                })
      }) : null,

      // Recommandés
      hasBin && up ? jsx(Section, {
        title: 'Recommandés pour ta machine',
        aside: jsx(Button, { variant: 'ghost', onClick: loadReco, children: 'Actualiser' }),
        children: !reco ? jsx('p', { style: { color: M.s500, margin: 0 }, children: 'Magnitude évalue ta machine…' })
          : reco.error ? jsx('p', { style: { color: M.red, margin: 0 }, children: reco.error })
            : reco.initializing && recos.length === 0 ? jsx('p', { style: { color: M.s500, margin: 0 }, children: 'Mesure de la machine en cours (une seule fois)…' })
              : recos.length === 0 ? jsx('p', { style: { color: M.s500, margin: 0 }, children: 'Rien de plus à recommander.' })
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
                              ? jsx('p', { style: { margin: 0, fontSize: 12, color: M.orange }, children: `Il manque ${size(m.deficit_bytes)} de mémoire pour le faire tourner ici, même en streaming.` })
                              : jsx(Placement, { m }),
                            jsxs('div', {
                              style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
                              children: [
                                jsx('span', { style: { fontSize: 12, color: noRoom ? M.red : M.s500 }, children: noRoom ? `Pas assez de place : ${size(m.size_bytes)} à télécharger, ${size(storageFree)} libres.` : (m.urls?.[0] ? jsx(Link, { href: m.urls[0], children: 'Voir sur Hugging Face' }) : '') }),
                                jsx(Button, { variant: 'primary', disabled: busy || noRoom || m.fit === 'no_fit', onClick: () => onPull(m.id), children: `Télécharger · ${size(m.size_bytes)}` })
                              ]
                            })
                          ]
                        }) : null
                      }, 'r-' + m.id)
                    })
                  })
      }) : null,

      // Ajouter
      hasBin && up ? jsx(Section, {
        title: 'Ajouter depuis Hugging Face',
        children: jsxs('div', {
          style: { display: 'flex', gap: 8 },
          children: [
            jsx('input', {
              value: ref, onChange: e => setRef(e.target.value),
              placeholder: 'owner/repo, owner/repo:QUANT ou lien Hugging Face',
              style: { flex: 1, height: 32, padding: '0 10px', borderRadius: 6, border: `1px solid ${M.s700}`, background: M.s900, color: M.s200, fontSize: 12.5, fontFamily: M.font }
            }),
            jsx(Button, { variant: 'primary', small: false, disabled: busy || !ref.trim(), onClick: () => { onPull(ref.trim()); setRef('') }, children: 'Télécharger' })
          ]
        })
      }) : null,

      jsx(Credits, {})
    ]
  })
}

// --------------------------------------------------------------------------
// Réglages avancés
// --------------------------------------------------------------------------
function SettingsPage() {
  const [s, setS] = useState(null)
  const [msg, setMsg] = useState('')
  useEffect(() => { api('/settings').then(setS).catch(e => setMsg(errMsg(e))) }, [])
  if (!s) return jsx('div', { style: { padding: 24, color: M.s500, fontFamily: M.font }, children: msg || 'Chargement…' })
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
    style: { padding: 24, maxWidth: 640, fontFamily: M.font },
    children: [
      check('background', 'Faire tourner Magnitude en arrière-plan (service macOS, démarre avec la session)'),
      check('free_memory', 'Couper le moteur llama.cpp de Hermes quand Hermes passe sur Magnitude'),
      field('bin', 'Chemin du CLI magnitude', 'détection automatique (~/.magnitude/bin/magnitude)'),
      field('url', 'URL du serveur', 'http://127.0.0.1:10100'),
      field('api_key', 'Clé API (seulement pour un serveur distant)', ''),
      jsx(Button, {
        variant: 'primary', small: false,
        onClick: async () => {
          try {
            const saved = await post('/settings', s)
            setS(saved)
            await post('/server', { action: 'autostart', enabled: Boolean(s.background) }).catch(() => {})
            setMsg('Enregistré')
          } catch (e) { setMsg(errMsg(e)) }
        },
        children: 'Enregistrer'
      }),
      msg ? jsx('div', { style: { marginTop: 8, fontSize: 12, color: M.s500 }, children: msg }) : null,
      jsx(Credits, {})
    ]
  })
}

// --------------------------------------------------------------------------
// Enregistrement
// --------------------------------------------------------------------------
export default {
  id: 'hermes-magnitude', // = nom du dossier du plugin
  name: 'Magnitude',
  defaultEnabled: true,
  register(ctx) {
    rest = (path, opts) => ctx.rest(path, opts)
    if (ctx.os?.openExternal) openExternal = url => ctx.os.openExternal(url)

    ctx.registerMany([
      { id: 'page', area: ROUTES, data: { path: PATH }, render: () => jsx(MagnitudePage, {}) },
      { id: 'nav', area: NAV, data: { path: PATH, label: 'Magnitude', codicon: 'server' } },
      { id: 'open', area: PALETTE, data: { id: 'magnitude.open', label: 'Magnitude : ouvrir', keywords: ['magnitude', 'moe', 'ssd', 'local', 'modèle'], run: () => host?.navigate?.(PATH) } },
      {
        id: 'back', area: PALETTE,
        data: {
          id: 'magnitude.back', label: 'Magnitude : revenir au moteur intégré', keywords: ['magnitude', 'llama', 'local'],
          run: async () => { try { await post('/back'); notify('info', 'Retour au moteur intégré — redémarre la passerelle') } catch (e) { notify('error', errMsg(e)) } }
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
      id: 'magnitude', title: 'Magnitude', icon: 'server',
      render: () => jsx(MagnitudePage, {}),
      children: [{ id: 'advanced', title: 'Réglages avancés', render: () => jsx(SettingsPage, {}) }]
    })
  }
}
