import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Download,
  ExternalLink,
  FileText,
  Home,
  LogOut,
  Maximize2,
  Menu,
  Plus,
  RotateCcw,
  RotateCw,
  Search,
  ShieldCheck,
  Trash2,
  UploadCloud,
  UserPlus,
  Users,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { api, assetUrl } from './lib/api'

const UNITS = ['FSA', 'LFR']
const SESSION_STORAGE_KEY = 'canhotos.session'
const UI_STORAGE_KEY = 'canhotos.ui'

const STATUS_META = {
  pendente: {
    label: 'Pendente',
    icon: CalendarDays,
    chip: 'bg-amber-100 text-amber-700 border-amber-200',
    panel: 'border-amber-200 bg-amber-50/80 text-amber-700',
    dot: 'bg-amber-400',
  },
  conferido: {
    label: 'Conferido',
    icon: CheckCircle2,
    chip: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    panel: 'border-emerald-200 bg-emerald-50/80 text-emerald-700',
    dot: 'bg-emerald-500',
  },
  reprovado: {
    label: 'Reprovado',
    icon: XCircle,
    chip: 'bg-red-100 text-red-700 border-red-200',
    panel: 'border-red-200 bg-red-50/80 text-red-700',
    dot: 'bg-red-500',
  },
}

function getAllowedUnits(user) {
  if (!user) return []
  if (user.role === 'master') return UNITS
  return [...new Set([user.unit, ...(user.allowed_units || [])].filter(Boolean))]
}

function readStorageJson(key, fallback = null) {
  try {
    const value = window.localStorage.getItem(key)
    return value ? JSON.parse(value) : fallback
  } catch {
    return fallback
  }
}

function writeStorageJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage can be unavailable in private browsing; the app still works for the current session.
  }
}

function removeStorageItem(key) {
  try {
    window.localStorage.removeItem(key)
  } catch {
    // Ignore storage cleanup failures.
  }
}

function readStoredSession() {
  const session = readStorageJson(SESSION_STORAGE_KEY)
  return session?.token && session?.user ? session : null
}

function readStoredUi() {
  return readStorageJson(UI_STORAGE_KEY, {}) || {}
}

function updateStoredUi(patch) {
  writeStorageJson(UI_STORAGE_KEY, { ...readStoredUi(), ...patch })
}

function viewForUser(view, user) {
  if (!user) return 'dashboard'
  if (user.role === 'master') return ['dashboard', 'canhotos', 'users', 'menu'].includes(view) ? view : 'dashboard'
  if (user.role === 'admin') return ['dashboard', 'canhotos', 'menu'].includes(view) ? view : 'dashboard'
  return 'driver'
}

function unitForUser(unit, user) {
  const allowedUnits = getAllowedUnits(user)
  return allowedUnits.includes(unit) ? unit : (allowedUnits[0] || 'FSA')
}

function formatDateTime(value) {
  if (!value) return '-'
  return value.replace('T', ' ').slice(0, 16)
}

function localDateTimeString(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0')
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join('-') + ' ' + [
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join(':')
}

function isPdfPath(path = '') {
  return /\.pdf(?:$|\?)/i.test(path)
}

function createDashboard(canhotos) {
  const base = {
    total: canhotos.length,
    pendente: 0,
    conferido: 0,
    reprovado: 0,
    units: Object.fromEntries(
      UNITS.map((unit) => [
        unit,
        {
          total: 0,
          pendente: 0,
          conferido: 0,
          reprovado: 0,
        },
      ]),
    ),
  }

  canhotos.forEach((item) => {
    base[item.status] += 1
    base.units[item.unit].total += 1
    base.units[item.unit][item.status] += 1
  })

  return base
}

function StatusBadge({ status }) {
  const meta = STATUS_META[status] || STATUS_META.pendente
  return (
    <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${meta.chip}`}>
      <span className={`h-2 w-2 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  )
}

function NfDisplay({ value }) {
  if (value) {
    return <span className="text-slate-700">{value}</span>
  }

  return (
    <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700">
      Sem NF
    </span>
  )
}

function MockReceipt({ item, className = '' }) {
  return (
    <div className={`flex min-h-72 flex-col justify-between rounded border border-slate-200 bg-white p-5 shadow-inner ${className}`}>
      <div className="space-y-3">
        <div className="h-3 w-24 rounded bg-slate-300" />
        <div className="h-2 w-full rounded bg-slate-200" />
        <div className="h-2 w-5/6 rounded bg-slate-200" />
        <div className="h-2 w-4/5 rounded bg-slate-200" />
        <div className="grid grid-cols-2 gap-2 pt-4">
          {Array.from({ length: 10 }).map((_, index) => (
            <div key={index} className="h-2 rounded bg-blue-100" />
          ))}
        </div>
      </div>
      <div className="border-t border-dashed border-slate-300 pt-4 text-xs text-slate-500">
        <p>{item?.nf_number || 'NF pendente'}</p>
      </div>
    </div>
  )
}

function Sidebar({ user, view, setView, selectedUnit, setSelectedUnit, onLogout }) {
  const allowedUnits = getAllowedUnits(user)
  const nav = [
    { id: 'dashboard', label: 'Dashboard', icon: Home, roles: ['master', 'admin'] },
    { id: 'canhotos', label: 'Canhotos', icon: ClipboardList, roles: ['master', 'admin'] },
    { id: 'users', label: 'Usuarios', icon: Users, roles: ['master'] },
  ].filter((item) => item.roles.includes(user.role))

  return (
    <aside className="hidden min-h-screen w-64 flex-col bg-slate-950 text-white shadow-2xl lg:flex">
      <div className="flex items-center gap-3 border-b border-white/10 px-6 py-6">
        <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-blue-600">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <div>
          <p className="text-lg font-bold leading-none">CANHOTOS</p>
          <p className="text-xs text-slate-300">Sistema de Gestao</p>
        </div>
      </div>

      <div className="px-4 py-5">
        <div className="rounded bg-blue-700/80 px-4 py-2 text-sm font-bold uppercase tracking-wide">
          {user.role === 'master' ? 'Master' : selectedUnit}
        </div>

        {allowedUnits.length > 1 && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            {allowedUnits.map((unit) => (
              <button
                key={unit}
                type="button"
                onClick={() => setSelectedUnit(unit)}
                className={`rounded border px-3 py-2 text-sm font-semibold transition ${
                  selectedUnit === unit
                    ? 'border-blue-400 bg-blue-600'
                    : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                }`}
              >
                {unit}
              </button>
            ))}
          </div>
        )}
      </div>

      <nav className="flex-1 space-y-1 px-3">
        {nav.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setView(id)}
            className={`flex w-full items-center gap-3 rounded px-4 py-3 text-left text-sm font-medium transition ${
              view === id ? 'bg-blue-600 text-white shadow-lg shadow-blue-950/40' : 'text-slate-200 hover:bg-white/10'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </nav>

      <div className="border-t border-white/10 p-4">
        <button
          type="button"
          onClick={onLogout}
          className="mb-4 flex w-full items-center gap-3 rounded px-4 py-3 text-left text-sm font-medium text-slate-200 hover:bg-white/10"
        >
          <LogOut className="h-4 w-4" />
          Sair
        </button>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-sm font-bold text-blue-700">
            {user.name.slice(0, 1)}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="text-xs capitalize text-slate-300">{user.role}{user.unit ? ` - ${user.unit}` : ''}</p>
          </div>
        </div>
      </div>
    </aside>
  )
}

function Topbar({ user, view, setView, selectedUnit }) {
  return (
    <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur lg:px-8">
      <div className="flex items-center gap-3">
        <button
          type="button"
          className="flex h-10 w-10 items-center justify-center rounded border border-slate-200 text-slate-700 lg:hidden"
          onClick={() => setView(view === 'menu' ? 'dashboard' : 'menu')}
        >
          <Menu className="h-5 w-5" />
        </button>
        <div>
          <p className="text-sm font-semibold text-slate-500">
            {user.role === 'master' ? 'Visao Master' : `Unidade ${selectedUnit}`}
          </p>
          <h1 className="text-xl font-bold text-slate-950 lg:text-2xl">
            {view === 'users' ? 'Usuarios e Acessos' : view === 'canhotos' ? 'Canhotos' : 'Dashboard'}
          </h1>
        </div>
      </div>
        <div className="flex items-center gap-3">
        <div className="hidden rounded border border-slate-200 px-3 py-2 text-sm text-slate-600 sm:block">
          Periodo: <span className="font-semibold text-slate-900">Hoje</span>
        </div>
      </div>
    </header>
  )
}

function LoadingScreen() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
      <div className="rounded border border-slate-200 bg-white px-6 py-5 text-center shadow-lg">
        <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-4 border-blue-100 border-t-blue-700" />
        <p className="text-sm font-bold text-slate-700">Carregando sessao...</p>
      </div>
    </main>
  )
}

function LoginScreen({ onLogin }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    setError('')
    setLoading(true)

    try {
      await onLogin({ email, password })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen bg-slate-100">
      <div className="grid min-h-screen lg:grid-cols-[1.05fr_0.95fr]">
        <section className="flex flex-col bg-slate-950 px-8 py-10 text-white lg:px-14">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded bg-blue-600">
              <ShieldCheck className="h-7 w-7" />
            </div>
            <div>
              <p className="text-xl font-bold leading-none">CANHOTOS</p>
              <p className="text-sm text-slate-300">Sistema de Gestao</p>
            </div>
          </div>

          <div className="flex flex-1 items-center">
            <div className="max-w-xl py-16">
              <p className="mb-4 inline-flex rounded-full border border-emerald-400/30 px-3 py-1 text-sm text-emerald-200">
                FSA + LFR
              </p>
              <h1 className="text-4xl font-black leading-tight tracking-normal md:text-5xl">
                Gestao leve de canhotos para operacao logistica.
              </h1>
            </div>
          </div>
        </section>

        <section className="flex items-center justify-center px-5 py-10">
          <form onSubmit={submit} className="w-full max-w-md rounded border border-slate-200 bg-white p-6 shadow-xl shadow-slate-200/80">
            <div className="mb-6">
              <h2 className="text-2xl font-black text-slate-950">Entrar</h2>
              <p className="mt-1 text-sm text-slate-500">Informe suas credenciais para acessar.</p>
            </div>

            <label className="mb-4 block">
              <span className="mb-1 block text-sm font-semibold text-slate-700">Email</span>
              <input
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                type="email"
                className="w-full rounded border border-slate-300 px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                required
              />
            </label>

            <label className="mb-5 block">
              <span className="mb-1 block text-sm font-semibold text-slate-700">Senha</span>
              <input
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                type="password"
                className="w-full rounded border border-slate-300 px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                required
              />
            </label>

            {error && (
              <div className="mb-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-blue-200 transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-70"
            >
              <ShieldCheck className="h-4 w-4" />
              {loading ? 'Entrando...' : 'Entrar'}
            </button>
          </form>
        </section>
      </div>
    </main>
  )
}

function MasterDashboard({ dashboard, setView, setSelectedUnit, onBackupImages, backupLoading }) {
  const statCards = [
    { label: 'Total de Canhotos', value: dashboard.total, icon: ClipboardCheck, sub: `FSA: ${dashboard.units.FSA.total} | LFR: ${dashboard.units.LFR.total}`, tone: 'border-blue-200 bg-blue-50/70 text-blue-700' },
    { label: 'Pendentes', value: dashboard.pendente, icon: CalendarDays, sub: `FSA: ${dashboard.units.FSA.pendente} | LFR: ${dashboard.units.LFR.pendente}`, tone: STATUS_META.pendente.panel },
    { label: 'Conferidos', value: dashboard.conferido, icon: CheckCircle2, sub: `FSA: ${dashboard.units.FSA.conferido} | LFR: ${dashboard.units.LFR.conferido}`, tone: STATUS_META.conferido.panel },
    { label: 'Reprovados', value: dashboard.reprovado, icon: XCircle, sub: `FSA: ${dashboard.units.FSA.reprovado} | LFR: ${dashboard.units.LFR.reprovado}`, tone: STATUS_META.reprovado.panel },
  ]

  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {statCards.map(({ label, value, icon: Icon, sub, tone }) => (
          <article key={label} className={`rounded border p-5 shadow-sm ${tone}`}>
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-bold">{label}</p>
                <p className="mt-3 text-3xl font-black text-slate-950">{value}</p>
                <p className="mt-2 text-xs text-slate-700">{sub}</p>
              </div>
              <Icon className="h-10 w-10" />
            </div>
          </article>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <section className="rounded border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-black text-slate-950">Resumo por Unidade</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {UNITS.map((unit) => {
              const item = dashboard.units[unit]
              const percent = item.total ? Math.round((item.conferido / item.total) * 100) : 0

              return (
                <article key={unit} className="rounded border border-slate-200 p-5">
                  <div className="mb-5 flex items-center justify-between">
                    <h3 className={`text-2xl font-black ${unit === 'FSA' ? 'text-blue-700' : 'text-emerald-700'}`}>{unit}</h3>
                    <Building2 className={`h-6 w-6 ${unit === 'FSA' ? 'text-blue-700' : 'text-emerald-700'}`} />
                  </div>
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <Metric label="Total" value={item.total} />
                    <Metric label="Pendentes" value={item.pendente} tone="text-amber-600" />
                    <Metric label="Conferidos" value={item.conferido} tone="text-emerald-600" />
                    <Metric label="Reprovados" value={item.reprovado} tone="text-red-600" />
                  </div>
                  <div className="mt-6 flex items-center gap-3">
                    <div className="h-2 flex-1 rounded-full bg-slate-200">
                      <div
                        className={`h-2 rounded-full ${unit === 'FSA' ? 'bg-blue-600' : 'bg-emerald-600'}`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    <span className="text-sm font-bold text-slate-700">{percent}%</span>
                  </div>
                </article>
              )
            })}
          </div>
        </section>

        <section className="rounded border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-black text-slate-950">Acoes Rapidas</h2>
          <div className="space-y-2">
            {UNITS.map((unit) => (
              <button
                key={unit}
                type="button"
                onClick={() => {
                  setSelectedUnit(unit)
                  setView('canhotos')
                }}
                className="flex w-full items-center justify-between rounded border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50"
              >
                Ver canhotos da unidade {unit}
                <ClipboardList className="h-4 w-4" />
              </button>
            ))}
            <button
              type="button"
              onClick={() => setView('users')}
              className="flex w-full items-center justify-between rounded border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50"
            >
              Gerenciar usuarios
              <Users className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onBackupImages}
              disabled={backupLoading}
              className="flex w-full items-center justify-between rounded border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {backupLoading ? 'Gerando backup...' : 'Backup das imagens'}
              <Download className="h-4 w-4" />
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}

function Metric({ label, value, tone = 'text-slate-950' }) {
  return (
    <div>
      <p className="text-xs font-bold text-slate-500">{label}</p>
      <p className={`mt-2 text-2xl font-black ${tone}`}>{value}</p>
    </div>
  )
}

function AdminDashboard({ unit, canhotos, setView }) {
  const dashboard = createDashboard(canhotos)
  const items = [
    { label: 'Total', value: dashboard.total, icon: ClipboardList, tone: 'text-blue-700 bg-blue-50 border-blue-200' },
    { label: 'Pendentes', value: dashboard.pendente, icon: CalendarDays, tone: STATUS_META.pendente.panel },
    { label: 'Conferidos', value: dashboard.conferido, icon: CheckCircle2, tone: STATUS_META.conferido.panel },
    { label: 'Reprovados', value: dashboard.reprovado, icon: AlertTriangle, tone: STATUS_META.reprovado.panel },
  ]

  return (
    <div className="space-y-5">
      <div className="rounded border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold uppercase tracking-wide text-blue-700">Unidade {unit}</p>
            <h2 className="mt-1 text-2xl font-black text-slate-950">Canhotos da operacao</h2>
          </div>
          <button
            type="button"
            onClick={() => setView('canhotos')}
            className="inline-flex items-center gap-2 rounded bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-blue-100 hover:bg-blue-700"
          >
            <ClipboardList className="h-4 w-4" />
            Abrir lista
          </button>
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {items.map(({ label, value, icon: Icon, tone }) => (
          <article key={label} className={`rounded border p-5 shadow-sm ${tone}`}>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-bold">{label}</p>
                <p className="mt-3 text-3xl font-black text-slate-950">{value}</p>
              </div>
              <Icon className="h-9 w-9" />
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}

function CanhotosPage({ user, selectedUnit, canhotos, users, onReview, onDelete, onCreateCanhoto, onUpdateNf, onSelectUnit }) {
  const [filters, setFilters] = useState({
    from: '',
    to: '',
    driver: '',
    status: '',
    order: '',
    missingNf: false,
  })
  const [selectedId, setSelectedId] = useState(canhotos[0]?.id || null)
  const [detailsOpen, setDetailsOpen] = useState(true)
  const [reviewObservation, setReviewObservation] = useState(canhotos[0]?.observation || '')
  const [showCreate, setShowCreate] = useState(false)
  const [imageViewerOpen, setImageViewerOpen] = useState(false)
  const [nfEditor, setNfEditor] = useState({ id: null, value: '' })
  const [nfSaving, setNfSaving] = useState(false)

  const drivers = users.filter((item) => item.role === 'driver')
  const selectedUnitDrivers = drivers.filter((item) => item.unit === selectedUnit)
  const allowedUnits = getAllowedUnits(user)

  const visibleItems = useMemo(() => {
    return canhotos
      .filter((item) => allowedUnits.includes(item.unit))
      .filter((item) => item.unit === selectedUnit)
      .filter((item) => (filters.driver ? String(item.driver_id) === filters.driver : true))
      .filter((item) => (filters.status ? item.status === filters.status : true))
      .filter((item) =>
        filters.order
          ? item.nf_number?.includes(filters.order)
          : true,
      )
      .filter((item) => (filters.missingNf ? !item.nf_number : true))
      .filter((item) => (filters.from ? item.created_at.slice(0, 10) >= filters.from : true))
      .filter((item) => (filters.to ? item.created_at.slice(0, 10) <= filters.to : true))
  }, [allowedUnits, canhotos, filters, selectedUnit])

  const active = detailsOpen ? (visibleItems.find((item) => item.id === selectedId) || visibleItems[0] || null) : null
  const nfDraft = active && nfEditor.id === active.id ? nfEditor.value : (active?.nf_number || '')

  function updateFilter(key, value) {
    setFilters((current) => ({ ...current, [key]: value }))
  }

  function selectItem(item) {
    setSelectedId(item.id)
    setDetailsOpen(true)
    setImageViewerOpen(false)
    setReviewObservation(item.observation || '')
    setNfEditor({ id: item.id, value: item.nf_number || '' })
  }

  function review(status) {
    if (!active) return
    onReview(active.id, status, reviewObservation).catch((error) =>
      window.alert(error.message || 'Nao foi possivel atualizar o canhoto.'),
    )
  }

  function deleteActive() {
    if (!active) return
    const confirmed = window.confirm(`Apagar o canhoto ${active.nf_number || `#${active.id}`}?`)
    if (!confirmed) return
    onDelete(active.id).catch((error) => window.alert(error.message || 'Nao foi possivel apagar o canhoto.'))
    setDetailsOpen(false)
  }

  async function createFromModal(data) {
    const created = await onCreateCanhoto(data)
    if (created?.id) {
      if (created.unit && created.unit !== selectedUnit) {
        onSelectUnit?.(created.unit)
      }
      setSelectedId(created.id)
      setDetailsOpen(true)
      setReviewObservation(created.observation || '')
    }
    setShowCreate(false)
  }

  async function saveNf() {
    if (!active) return
    setNfSaving(true)

    try {
      const updated = await onUpdateNf(active.id, nfDraft)
      setNfEditor({ id: active.id, value: updated?.nf_number || '' })
    } catch (error) {
      window.alert(error.message || 'Nao foi possivel salvar a NF.')
    } finally {
      setNfSaving(false)
    }
  }
  const [imageLoaded, setImageLoaded] = useState(false)

  useEffect(() => {
    setImageLoaded(false)
  }, [active?.image_path])

  useEffect(() => {
    // Preload next image in the visible list
    if (!active) return
    const idx = visibleItems.findIndex((it) => it.id === active.id)
    const next = visibleItems[idx + 1]
    if (next && next.image_path) {
      const img = new Image()
      img.src = assetUrl(next.image_path)
    }
  }, [active, visibleItems])

  return (
    <div className="flex flex-col lg:flex-row gap-5">
      <section className="w-full lg:w-3/5 max-h-[calc(100vh-120px)] overflow-auto rounded border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-3">
          <div>
            <h2 className="text-xl font-black text-slate-950">Canhotos - {selectedUnit}</h2>
            <p className="text-sm text-slate-500">Gerencie os canhotos da sua unidade.</p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 rounded bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-blue-100 hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Novo Canhoto
          </button>
        </div>

        <div className="grid gap-2 border-b border-slate-200 p-3 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1fr_minmax(180px,1fr)_auto]">
          <Field label="Data inicial">
            <input type="date" value={filters.from} onChange={(event) => updateFilter('from', event.target.value)} className="control" />
          </Field>
          <Field label="Data final">
            <input type="date" value={filters.to} onChange={(event) => updateFilter('to', event.target.value)} className="control" />
          </Field>
          <Field label="Motorista">
            <select value={filters.driver} onChange={(event) => updateFilter('driver', event.target.value)} className="control">
              <option value="">Todos</option>
              {selectedUnitDrivers.map((driver) => (
                <option key={driver.id} value={driver.id}>{driver.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Status">
            <select value={filters.status} onChange={(event) => updateFilter('status', event.target.value)} className="control">
              <option value="">Todos</option>
              {Object.entries(STATUS_META).map(([key, value]) => (
                <option key={key} value={key}>{value.label}</option>
              ))}
            </select>
          </Field>
          <Field label="NF">
            <div>
              <input
                value={filters.order}
                onChange={(event) => updateFilter('order', event.target.value)}
                className="control"
                placeholder="Buscar NF"
              />
            </div>
          </Field>
          <div className="flex items-end">
            <button
              type="button"
              onClick={() => setFilters({ from: '', to: '', driver: '', status: '', order: '', missingNf: false })}
              className="h-11 w-full rounded border border-slate-300 px-3 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              Limpar
            </button>
          </div>
          
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-0 text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="w-6 px-2 py-2" />
                <th className="px-3 py-2">ID</th>
                <th className="px-3 py-2">Data/Hora</th>
                <th className="px-3 py-2">Motorista</th>
                <th className="px-3 py-2">NF</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleItems.map((item) => (
                <tr
                  key={item.id}
                  onClick={() => selectItem(item)}
                  className={`cursor-pointer ${active?.id === item.id ? 'bg-blue-50/70' : 'hover:bg-slate-50'}`}
                >
                  <td className="px-2 py-2">
                    <div className="flex items-center">
                      <div className={`h-3 w-3 rounded ${active?.id === item.id ? 'bg-blue-600' : 'border border-slate-300'} `} />
                    </div>
                  </td>
                  <td className="px-3 py-2 font-semibold text-slate-500">#{item.id}</td>
                  <td className="px-3 py-2 text-slate-700">{formatDateTime(item.created_at)}</td>
                  <td className="px-3 py-2 font-semibold text-slate-900">{item.driver_name || item.uploaded_by_name || '-'}</td>
                  <td className="px-3 py-2"><NfDisplay value={item.nf_number} /></td>
                  <td className="px-3 py-2"><StatusBadge status={item.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <aside className="w-full lg:w-2/5 sticky top-3 self-start max-h-[calc(100vh-80px)] overflow-auto rounded border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="font-black text-slate-950">Visualizador</h2>
        </div>
        {active ? (
          <div className="space-y-4 p-3">
            <div className="w-full">
              {active.image_path && isPdfPath(active.image_path) ? (
                <object data={assetUrl(active.image_path)} type="application/pdf" className="h-[55vh] w-full rounded bg-slate-100">
                  <a href={assetUrl(active.image_path)} target="_blank" rel="noreferrer" className="text-sm font-bold text-blue-700">
                    Abrir PDF
                  </a>
                </object>
              ) : active.image_path ? (
                <div className="relative flex items-center justify-center rounded bg-slate-100">
                  {!imageLoaded && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="h-28 w-28 animate-pulse rounded bg-slate-200" />
                    </div>
                  )}
                  <img
                    src={assetUrl(active.image_path)}
                    alt={`Canhoto ${active.id}`}
                    loading="lazy"
                    onLoad={() => setImageLoaded(true)}
                    className={`max-h-[55vh] w-full object-contain transition-opacity ${imageLoaded ? 'opacity-100' : 'opacity-0'}`}
                  />
                </div>
              ) : (
                <div className="flex h-[55vh] items-center justify-center rounded bg-slate-50">
                  <div className="text-center text-sm text-slate-500">
                    <div className="text-3xl">📄</div>
                    <div className="mt-2 font-bold">Este registro ainda não possui imagem anexada.</div>
                  </div>
                </div>
              )}
            </div>

            <dl className="grid grid-cols-[120px_minmax(0,1fr)] gap-2 text-sm">
              <dt className="font-bold text-slate-500">Cliente</dt>
              <dd className="text-slate-900">{active.client_name || '-'}</dd>
              <dt className="font-bold text-slate-500">NF</dt>
              <dd className="text-slate-900">
                <div className="grid gap-2">
                  <input
                    type="text"
                    value={nfDraft}
                    onChange={(event) => setNfEditor({ id: active.id, value: event.target.value })}
                    className="control"
                    placeholder="Digite a NF do canhoto"
                  />
                  <button
                    type="button"
                    onClick={saveNf}
                    disabled={nfSaving}
                    className="inline-flex items-center justify-center rounded bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:bg-slate-400 hover:bg-blue-700"
                  >
                    {nfSaving ? 'Salvando...' : 'Salvar NF'}
                  </button>
                </div>
              </dd>
              <dt className="font-bold text-slate-500">Transportadora</dt>
              <dd className="text-slate-900">{active.carrier || active.transportadora || '-'}</dd>
              <dt className="font-bold text-slate-500">Data</dt>
              <dd className="text-slate-900">{formatDateTime(active.created_at)}</dd>
              <dt className="font-bold text-slate-500">Status</dt>
              <dd className="text-slate-900"><StatusBadge status={active.status} /></dd>
              {active.observation && (
                <>
                  <dt className="font-bold text-slate-500">Observações</dt>
                  <dd className="text-slate-900">{active.observation}</dd>
                </>
              )}
            </dl>

            <div className="flex items-center gap-3 pt-3">
              {active.image_path && !isPdfPath(active.image_path) && (
                <>
                  <button type="button" onClick={() => setImageViewerOpen(true)} className="rounded bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700">
                    Zoom
                  </button>
                  <a href={assetUrl(active.image_path)} download className="rounded border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50">
                    Download
                  </a>
                  <a href={assetUrl(active.image_path)} target="_blank" rel="noreferrer" className="rounded border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50">
                    Abrir em nova guia
                  </a>
                </>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-3 2xl:grid-cols-1">
              <button
                type="button"
                onClick={() => review('conferido')}
                className="rounded bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-700"
              >
                Conferir
              </button>
              <button
                type="button"
                onClick={() => review('reprovado')}
                className="rounded bg-red-600 px-4 py-3 text-sm font-bold text-white hover:bg-red-700"
              >
                Reprovar
              </button>
              <button
                type="button"
                onClick={deleteActive}
                className="inline-flex items-center justify-center gap-2 rounded border border-red-300 px-4 py-3 text-sm font-bold text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-4 w-4" />
                Apagar
              </button>
            </div>
          </div>
        ) : (
          <div className="p-3 text-sm text-slate-500">Selecione um canhoto para visualizar.</div>
        )}
      </aside>
      {imageViewerOpen && active?.image_path && !isPdfPath(active.image_path) && (
        <ImageViewerModal
          src={assetUrl(active.image_path)}
          title={active.nf_number ? `NF ${active.nf_number}` : `Canhoto #${active.id} sem NF`}
          onClose={() => setImageViewerOpen(false)}
        />
      )}
      {showCreate && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-black text-slate-950">Novo Canhoto</h2>
                <p className="text-sm text-slate-500">Cadastro manual pela operacao.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="flex h-9 w-9 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <CanhotoUploadForm
              user={user}
              selectedUnit={selectedUnit}
              availableUnits={allowedUnits}
              drivers={drivers}
              showUnitSelect={user.role === 'master'}
              showDriverSelect
              onCreateCanhoto={createFromModal}
              submitLabel="Cadastrar"
              onCancel={() => setShowCreate(false)}
            />
          </div>
        </div>
      )}
    </div>
  )
}

function ImageViewerModal({ src, title, onClose }) {
  const [zoom, setZoom] = useState(1)
  const [rotation, setRotation] = useState(0)

  const decreaseZoom = () => setZoom((current) => Math.max(0.5, Number((current - 0.25).toFixed(2))))
  const increaseZoom = () => setZoom((current) => Math.min(4, Number((current + 0.25).toFixed(2))))
  const reset = () => {
    setZoom(1)
    setRotation(0)
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-slate-950/95 px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-black">{title}</p>
          <p className="text-xs text-slate-300">{Math.round(zoom * 100)}%</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={decreaseZoom} className="viewer-button" title="Reduzir zoom">
            <ZoomOut className="h-5 w-5" />
          </button>
          <button type="button" onClick={increaseZoom} className="viewer-button" title="Aumentar zoom">
            <ZoomIn className="h-5 w-5" />
          </button>
          <button type="button" onClick={() => setRotation((current) => current - 90)} className="viewer-button" title="Girar para esquerda">
            <RotateCcw className="h-5 w-5" />
          </button>
          <button type="button" onClick={() => setRotation((current) => current + 90)} className="viewer-button" title="Girar para direita">
            <RotateCw className="h-5 w-5" />
          </button>
          <button type="button" onClick={reset} className="viewer-button text-xs font-black" title="Resetar visualizacao">
            1:1
          </button>
          <a href={src} target="_blank" rel="noreferrer" className="viewer-button" title="Abrir em nova aba">
            <ExternalLink className="h-5 w-5" />
          </a>
          <button type="button" onClick={onClose} className="viewer-button" title="Fechar">
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4">
        <div className="flex min-h-full items-center justify-center">
          <img
            src={src}
            alt={title}
            className="max-h-[78vh] max-w-[92vw] rounded bg-white object-contain shadow-2xl transition-transform origin-center"
            style={{ transform: `scale(${zoom}) rotate(${rotation}deg)`, transformOrigin: 'center center' }}
          />
        </div>
      </div>
    </div>
  )
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500">{label}</span>
      {children}
    </label>
  )
}

function UsersPage({ users, onGrantAccess, onCreateUser }) {
  const admins = users.filter((item) => item.role === 'admin')
  const [selectedUserId, setSelectedUserId] = useState(admins[0]?.id || '')
  const [unit, setUnit] = useState('LFR')
  const [showCreate, setShowCreate] = useState(false)
  const [createError, setCreateError] = useState('')
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'driver',
    unit: 'FSA',
    active: true,
  })

  function updateCreateField(key, value) {
    setCreateForm((current) => ({ ...current, [key]: value }))
  }

  async function submitCreateUser(event) {
    event.preventDefault()
    setCreateError('')

    try {
      await onCreateUser({
        ...createForm,
        unit: createForm.role === 'master' ? null : createForm.unit,
      })
      setCreateForm({
        name: '',
        email: '',
        password: '',
        role: 'driver',
        unit: 'FSA',
        active: true,
      })
      setShowCreate(false)
    } catch (error) {
      setCreateError(error.message || 'Nao foi possivel criar o usuario.')
    }
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
      <section className="rounded border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 p-5">
          <div>
            <h2 className="text-xl font-black text-slate-950">Usuarios</h2>
            <p className="text-sm text-slate-500">Perfis master, admin e motorista.</p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 rounded bg-blue-600 px-4 py-3 text-sm font-bold text-white hover:bg-blue-700"
          >
            <UserPlus className="h-4 w-4" />
            Novo Usuario
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">Nome</th>
                <th className="px-5 py-3">Email</th>
                <th className="px-5 py-3">Perfil</th>
                <th className="px-5 py-3">Unidade</th>
                <th className="px-5 py-3">Acessos</th>
                <th className="px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50">
                  <td className="px-5 py-4 font-semibold text-slate-950">{item.name}</td>
                  <td className="px-5 py-4 text-slate-600">{item.email}</td>
                  <td className="px-5 py-4 capitalize text-slate-700">{item.role}</td>
                  <td className="px-5 py-4 text-slate-700">{item.unit || '-'}</td>
                  <td className="px-5 py-4 text-slate-700">{getAllowedUnits(item).join(', ') || '-'}</td>
                  <td className="px-5 py-4">
                    <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700">
                      {item.active ? 'Ativo' : 'Inativo'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <aside className="rounded border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded bg-blue-50 text-blue-700">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h2 className="font-black text-slate-950">Liberar unidade</h2>
            <p className="text-sm text-slate-500">Acesso extra para ADM.</p>
          </div>
        </div>

        <div className="space-y-4">
          <Field label="Administrador">
            <select value={selectedUserId} onChange={(event) => setSelectedUserId(event.target.value)} className="control">
              {admins.map((admin) => (
                <option key={admin.id} value={admin.id}>{admin.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Unidade extra">
            <select
              value={unit}
              onChange={(event) => {
                setUnit(event.target.value)
              }}
              className="control"
            >
              {UNITS.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </Field>
          <button
            type="button"
            onClick={() =>
              onGrantAccess(Number(selectedUserId), unit).catch((error) =>
                window.alert(error.message || 'Nao foi possivel autorizar o acesso.'),
              )
            }
            disabled={!selectedUserId}
            className="flex w-full items-center justify-center gap-2 rounded bg-blue-600 px-4 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-70"
          >
            <UserPlus className="h-4 w-4" />
            Autorizar acesso
          </button>
        </div>
      </aside>
      {showCreate && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 p-4">
          <form onSubmit={submitCreateUser} className="w-full max-w-lg rounded border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xl font-black text-slate-950">Novo Usuario</h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="flex h-9 w-9 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome">
                <input
                  value={createForm.name}
                  onChange={(event) => updateCreateField('name', event.target.value)}
                  className="control"
                  required
                />
              </Field>
              <Field label="Email">
                <input
                  value={createForm.email}
                  onChange={(event) => updateCreateField('email', event.target.value)}
                  className="control"
                  type="email"
                  required
                />
              </Field>
              <Field label="Senha">
                <input
                  value={createForm.password}
                  onChange={(event) => updateCreateField('password', event.target.value)}
                  className="control"
                  type="password"
                  required
                />
              </Field>
              <Field label="Perfil">
                <select
                  value={createForm.role}
                  onChange={(event) => updateCreateField('role', event.target.value)}
                  className="control"
                >
                  <option value="driver">Motorista</option>
                  <option value="admin">ADM</option>
                  <option value="master">Master</option>
                </select>
              </Field>
              {createForm.role !== 'master' && (
                <Field label="Unidade">
                  <select
                    value={createForm.unit}
                    onChange={(event) => updateCreateField('unit', event.target.value)}
                    className="control"
                  >
                    {UNITS.map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                </Field>
              )}
              <label className="flex items-center gap-3 pt-6 text-sm font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={createForm.active}
                  onChange={(event) => updateCreateField('active', event.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Ativo
              </label>
            </div>

            {createError && (
              <div className="mt-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {createError}
              </div>
            )}

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded border border-slate-300 px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded bg-blue-600 px-4 py-3 text-sm font-bold text-white hover:bg-blue-700"
              >
                Salvar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

function DriverApp({ user, canhotos, onCreateCanhoto, onLogout }) {
  const [tab, setTabState] = useState(() => readStoredUi().driverTab || 'send')
  const ownItems = canhotos.filter((item) => item.driver_id === user.id)

  function setTab(nextTab) {
    setTabState(nextTab)
    updateStoredUi({ driverTab: nextTab })
  }

  return (
    <main className="min-h-screen bg-slate-100 px-3 py-5">
      <div className="mx-auto flex min-h-[calc(100vh-40px)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-blue-200 bg-white shadow-2xl shadow-slate-300/70">
        <header className="flex items-center justify-between bg-blue-700 px-4 py-4 text-white">
          <div className="h-9 w-9" />
          <h1 className="text-base font-bold">{tab === 'send' ? 'Enviar Canhoto' : 'Meus Envios'}</h1>
          <div className="h-9 w-9" />
        </header>

        <div className="flex-1 overflow-y-auto">
          {tab === 'send' ? (
            <DriverSendForm user={user} onCreateCanhoto={onCreateCanhoto} setTab={setTab} />
          ) : (
            <DriverItems items={ownItems} />
          )}
        </div>

        <nav className="grid grid-cols-3 border-t border-slate-200 bg-white">
          <MobileNavButton icon={UploadCloud} label="Enviar" active={tab === 'send'} onClick={() => setTab('send')} />
          <MobileNavButton icon={ClipboardList} label="Meus Envios" active={tab === 'items'} onClick={() => setTab('items')} />
          <MobileNavButton icon={LogOut} label="Sair" onClick={onLogout} />
        </nav>
      </div>
    </main>
  )
}

function DriverSendForm({ user, onCreateCanhoto, setTab }) {
  const [sent, setSent] = useState(false)

  if (sent) {
    return (
      <div className="flex min-h-[560px] flex-col items-center justify-center px-6 text-center">
        <div className="mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-emerald-500 text-white">
          <CheckCircle2 className="h-14 w-14" />
        </div>
        <h2 className="text-xl font-black text-slate-950">Canhoto enviado com sucesso!</h2>
        <p className="mt-2 text-sm text-slate-500">Seu canhoto foi registrado.</p>
        <button
          type="button"
          onClick={() => {
            setSent(false)
            setTab('items')
          }}
          className="mt-8 w-full rounded bg-blue-700 px-4 py-3 text-sm font-bold text-white"
        >
          OK
        </button>
      </div>
    )
  }

  return (
    <CanhotoUploadForm
      user={user}
      selectedUnit={user.unit}
      availableUnits={[user.unit].filter(Boolean)}
      onCreateCanhoto={async (data) => {
        await onCreateCanhoto(data)
        setSent(true)
      }}
      submitLabel="Enviar"
      mobile
    />
  )
}

function CanhotoUploadForm({
  user,
  selectedUnit,
  availableUnits,
  drivers = [],
  showUnitSelect = false,
  showDriverSelect = false,
  onCreateCanhoto,
  submitLabel = 'Enviar',
  onCancel,
  mobile = false,
}) {
  const [unit, setUnit] = useState(selectedUnit || availableUnits[0] || '')
  const [driverId, setDriverId] = useState('')
  const [nfNumber, setNfNumber] = useState('')
  const [multipleNfs, setMultipleNfs] = useState(false)
  const [nfNumbers, setNfNumbers] = useState('')
  const [observation, setObservation] = useState('')
  const [filePreview, setFilePreview] = useState('')
  const [fileType, setFileType] = useState('')
  const [file, setFile] = useState(null)
  const [sending, setSending] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [previewOpen, setPreviewOpen] = useState(false)

  const unitDrivers = drivers.filter((driver) => driver.unit === unit)
  const hasSelectedFile = Boolean(filePreview)
  const selectedFileIsPdf = fileType === 'application/pdf'

  function onFileChange(event) {
    const selectedFile = event.target.files?.[0]
    if (!selectedFile) return
    if (filePreview.startsWith('blob:')) {
      URL.revokeObjectURL(filePreview)
    }
    setFile(selectedFile)
    setFileType(selectedFile.type)
    setFilePreview(URL.createObjectURL(selectedFile))
    setPreviewOpen(false)
  }

  async function submit(event) {
    event.preventDefault()
    if (sending) return

    const normalizedNfs = nfNumbers
      .split(/[\n,;]+/)
      .map((value) => value.replace(/\D+/g, ''))
      .filter(Boolean)

    if (multipleNfs && normalizedNfs.length === 0) {
      window.alert('Informe pelo menos uma NF.')
      return
    }

    if (multipleNfs && new Set(normalizedNfs).size !== normalizedNfs.length) {
      window.alert('Existe NF repetida na lista.')
      return
    }

    setSending(true)
    setUploadProgress(0)

    const selectedDriver = unitDrivers.find((driver) => String(driver.id) === String(driverId))

    try {
      await onCreateCanhoto({
        unit,
        driver_id: user.role === 'driver' ? user.id : (driverId ? Number(driverId) : null),
        driver_name: user.role === 'driver' ? user.name : (selectedDriver?.name || null),
        nf_number: multipleNfs ? '' : nfNumber,
        nf_numbers: multipleNfs ? normalizedNfs.join('\n') : '',
        observation,
        image_path: filePreview,
        image_file: file,
        onProgress: setUploadProgress,
      })
      setNfNumber('')
      setNfNumbers('')
      setMultipleNfs(false)
      setObservation('')
      if (filePreview.startsWith('blob:')) {
        URL.revokeObjectURL(filePreview)
      }
      setFilePreview('')
      setFileType('')
      setFile(null)
      setDriverId('')
    } catch (error) {
      window.alert(error.message || 'Nao foi possivel enviar o canhoto.')
    } finally {
      setSending(false)
      setUploadProgress(0)
    }
  }

  return (
    <form onSubmit={submit} className={`space-y-5 ${mobile ? 'p-5' : ''}`}>
      <label className="flex cursor-pointer flex-col items-center rounded border-2 border-dashed border-blue-200 bg-blue-50/60 p-6 text-center">
        {hasSelectedFile && selectedFileIsPdf ? (
          <div className="mb-4 flex h-44 w-full flex-col items-center justify-center rounded bg-white text-blue-700">
            <FileText className="h-12 w-12" />
            <span className="mt-2 text-sm font-bold">PDF selecionado</span>
          </div>
        ) : hasSelectedFile ? (
          <img src={filePreview} alt="Previa do canhoto" className="mb-4 h-44 w-full rounded bg-white object-contain" />
        ) : (
          <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-blue-100 text-blue-700">
            <Camera className="h-10 w-10" />
          </div>
        )}
        <span className="text-base font-black text-slate-950">
          {hasSelectedFile ? (selectedFileIsPdf ? 'PDF selecionado' : 'Foto selecionada') : (mobile ? 'Tire uma foto do canhoto' : 'Foto ou PDF do canhoto')}
        </span>
        <span className="mt-1 text-xs text-slate-500">
          {hasSelectedFile ? 'Confira antes de enviar.' : 'Documento legivel'}
        </span>
        <span className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded bg-blue-700 px-4 py-3 text-sm font-bold text-white">
          <Camera className="h-4 w-4" />
          {hasSelectedFile ? (mobile ? 'Trocar foto' : 'Trocar arquivo') : (mobile ? 'Tirar foto' : 'Selecionar arquivo')}
        </span>
        <input
          type="file"
          accept="image/*,application/pdf"
          capture={mobile ? 'environment' : undefined}
          onChange={onFileChange}
          className="sr-only"
          disabled={sending}
          required
        />
      </label>

      {hasSelectedFile && (
        <div className={mobile ? 'grid grid-cols-1 gap-3' : 'grid gap-3 sm:grid-cols-2'}>
          {selectedFileIsPdf ? (
            <a
              href={filePreview}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded border border-blue-200 bg-white px-4 py-3 text-sm font-bold text-blue-700 hover:bg-blue-50"
            >
              <ExternalLink className="h-4 w-4" />
              Visualizar PDF
            </a>
          ) : (
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded border border-blue-200 bg-white px-4 py-3 text-sm font-bold text-blue-700 hover:bg-blue-50"
            >
              <Maximize2 className="h-4 w-4" />
              Visualizar foto
            </button>
          )}
        </div>
      )}

      <div className={mobile ? 'space-y-5' : 'grid gap-4 sm:grid-cols-2'}>
        {showUnitSelect && (
          <Field label="Unidade">
            <select
              value={unit}
              onChange={(event) => {
                setUnit(event.target.value)
                setDriverId('')
              }}
              className="control"
            >
              {availableUnits.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </Field>
        )}

        {showDriverSelect && (
          <Field label="Motorista opcional">
            <select value={driverId} onChange={(event) => setDriverId(event.target.value)} className="control">
              <option value="">Sem motorista vinculado</option>
              {unitDrivers.map((driver) => (
                <option key={driver.id} value={driver.id}>{driver.name}</option>
              ))}
            </select>
          </Field>
        )}

        {!multipleNfs && (
          <Field label="NF opcional">
            <input
              value={nfNumber}
              onChange={(event) => setNfNumber(event.target.value)}
              className="control"
              placeholder="Digite o numero da NF"
              disabled={sending}
            />
          </Field>
        )}
      </div>

      <label className="flex items-center gap-3 rounded border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-bold text-slate-700">
        <input
          type="checkbox"
          checked={multipleNfs}
          onChange={(event) => setMultipleNfs(event.target.checked)}
          disabled={sending}
          className="h-4 w-4"
        />
        Varias NFs na mesma foto
      </label>

      {multipleNfs && (
        <Field label="NFs">
          <textarea
            value={nfNumbers}
            onChange={(event) => setNfNumbers(event.target.value)}
            className="min-h-28 w-full rounded border border-slate-300 px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            placeholder={'106248\n106249\n106250'}
            disabled={sending}
          />
        </Field>
      )}

      <Field label="Observacao opcional">
        <textarea
          value={observation}
          onChange={(event) => setObservation(event.target.value)}
          className="min-h-24 w-full rounded border border-slate-300 px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          placeholder="Digite uma observacao"
          disabled={sending}
        />
      </Field>

      {sending && (
        <div className="rounded border border-blue-100 bg-blue-50 p-3">
          <div className="mb-2 flex items-center justify-between text-xs font-bold text-blue-800">
            <span>Enviando</span>
            <span>{uploadProgress || 1}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-blue-100">
            <div className="h-full rounded-full bg-blue-700 transition-all" style={{ width: `${uploadProgress || 1}%` }} />
          </div>
        </div>
      )}

      <div className={onCancel ? 'flex justify-end gap-3' : ''}>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded border border-slate-300 px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50"
          >
            Cancelar
          </button>
        )}
        <button
          type="submit"
          disabled={sending}
          className={`${onCancel ? 'min-w-36' : 'w-full'} flex items-center justify-center gap-2 rounded bg-blue-700 px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-70`}
        >
          <UploadCloud className="h-4 w-4" />
          {sending ? 'Enviando...' : submitLabel}
        </button>
      </div>
      {previewOpen && hasSelectedFile && !selectedFileIsPdf && (
        <ImageViewerModal
          src={filePreview}
          title="Previa do canhoto"
          onClose={() => setPreviewOpen(false)}
        />
      )}
    </form>
  )
}

function DriverItems({ items }) {
  const [status, setStatus] = useState('')
  const filtered = status ? items.filter((item) => item.status === status) : items

  return (
    <div className="p-4">
      <div className="mb-4 flex gap-2 overflow-x-auto border-b border-slate-200 pb-3">
        {[['', 'Todos'], ['pendente', 'Pendentes'], ['conferido', 'Conferidos'], ['reprovado', 'Reprovados']].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setStatus(key)}
            className={`rounded-full px-3 py-2 text-xs font-bold ${status === key ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-600'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="space-y-3">
        {filtered.map((item) => (
          <article key={item.id} className="flex gap-3 rounded border border-slate-200 p-3">
            {item.image_path ? (
              <img src={assetUrl(item.image_path)} alt="Canhoto" className="h-20 w-20 rounded object-cover" />
            ) : (
              <MockReceipt item={item} className="h-20 min-h-0 w-20 overflow-hidden p-2" />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-black text-slate-950">NF: {item.nf_number || 'Sem NF'}</p>
              <p className="mt-1 text-xs text-slate-500">Enviado em: {formatDateTime(item.created_at)}</p>
              <div className="mt-2"><StatusBadge status={item.status} /></div>
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}

function MobileNavButton({ icon: Icon, label, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-center gap-1 py-3 text-xs font-bold ${active ? 'text-blue-700' : 'text-slate-500'}`}
    >
      <Icon className="h-5 w-5" />
      {label}
    </button>
  )
}

function App() {
  const storedSession = readStoredSession()
  const storedUi = readStoredUi()
  const [user, setUser] = useState(storedSession?.user || null)
  const [token, setToken] = useState(storedSession?.token || '')
  const [view, setViewState] = useState(() => viewForUser(storedUi.view, storedSession?.user))
  const [selectedUnit, setSelectedUnitState] = useState(() => unitForUser(storedUi.selectedUnit, storedSession?.user))
  const [canhotos, setCanhotos] = useState([])
  const [users, setUsers] = useState([])
  const [restoringSession, setRestoringSession] = useState(Boolean(storedSession?.token))
  const [backupLoading, setBackupLoading] = useState(false)

  const allowedUnits = getAllowedUnits(user)
  const scopedCanhotos = useMemo(() => {
    if (!user) return []
    if (user.role === 'driver') return canhotos.filter((item) => item.driver_id === user.id)
    if (user.role === 'master') return canhotos
    return canhotos.filter((item) => allowedUnits.includes(item.unit))
  }, [allowedUnits, canhotos, user])

  const selectedUnitItems = scopedCanhotos.filter((item) => item.unit === selectedUnit)
  const dashboard = createDashboard(scopedCanhotos)

  const loadData = useCallback(async (authToken, currentUser) => {
    if (!authToken || !currentUser) return []

    const [canhotosPayload, usersPayload] = await Promise.allSettled([
      api.listCanhotos(authToken),
      currentUser.role === 'master' ? api.listUsers(authToken) : Promise.resolve({ users: [] }),
    ])

    const nextCanhotos = canhotosPayload.status === 'fulfilled'
      ? (canhotosPayload.value.canhotos || canhotosPayload.value.data || [])
      : null

    if (nextCanhotos) {
      setCanhotos(nextCanhotos)
    }

    if (usersPayload.status === 'fulfilled') {
      setUsers(usersPayload.value.users || [])
    }

    return nextCanhotos || []
  }, [])

  function setView(nextView) {
    const resolvedView = viewForUser(nextView, user)
    setViewState(resolvedView)
    updateStoredUi({ view: resolvedView })
  }

  function setSelectedUnit(nextUnit) {
    const resolvedUnit = unitForUser(nextUnit, user)
    setSelectedUnitState(resolvedUnit)
    updateStoredUi({ selectedUnit: resolvedUnit })
  }

  useEffect(() => {
    const session = readStoredSession()

    if (!session?.token || !session?.user) {
      return
    }

    let active = true

    async function restore() {
      try {
        const mePayload = await api.me(session.token)
        if (!active) return

        const restoredUser = mePayload.user
        const ui = readStoredUi()
        const restoredView = viewForUser(ui.view, restoredUser)
        const restoredUnit = unitForUser(ui.selectedUnit, restoredUser)

        setUser(restoredUser)
        setToken(session.token)
        setSelectedUnitState(restoredUnit)
        setViewState(restoredView)
        writeStorageJson(SESSION_STORAGE_KEY, { token: session.token, user: restoredUser })
        updateStoredUi({ view: restoredView, selectedUnit: restoredUnit })
        await loadData(session.token, restoredUser)
      } catch {
        removeStorageItem(SESSION_STORAGE_KEY)
        if (active) {
          setUser(null)
          setToken('')
          setCanhotos([])
          setUsers([])
          setViewState('dashboard')
          setSelectedUnitState('FSA')
        }
      } finally {
        if (active) {
          setRestoringSession(false)
        }
      }
    }

    restore()

    return () => {
      active = false
    }
  }, [loadData])

  async function handleLogin(credentials) {
    const payload = await api.login(credentials)
    const loggedUser = payload.user
    const nextUi = readStoredUi()
    const nextUnit = unitForUser(nextUi.selectedUnit, loggedUser)
    const nextView = viewForUser(nextUi.view, loggedUser)

    setUser(loggedUser)
    setToken(payload.token)
    setSelectedUnitState(nextUnit)
    setViewState(nextView)
    writeStorageJson(SESSION_STORAGE_KEY, { token: payload.token, user: loggedUser })
    updateStoredUi({ selectedUnit: nextUnit, view: nextView })
    await loadData(payload.token, loggedUser)
  }

  function logout() {
    removeStorageItem(SESSION_STORAGE_KEY)
    setUser(null)
    setToken('')
    setCanhotos([])
    setUsers([])
    setViewState('dashboard')
    setSelectedUnitState('FSA')
    updateStoredUi({ view: 'dashboard', selectedUnit: 'FSA' })
  }

  async function reviewCanhoto(id, status, observation) {
    setCanhotos((current) =>
      current.map((item) =>
        item.id === id
          ? {
              ...item,
              status,
              observation,
              reviewed_by: user.id,
              reviewed_at: localDateTimeString(),
            }
          : item,
      ),
    )

    try {
      await api.reviewCanhoto(token, id, { status, observation })
    } catch (error) {
      const previous = canhotos.find((item) => item.id === id)
      if (previous) {
        setCanhotos((current) =>
          current.map((item) => (item.id === id ? previous : item)),
        )
      }
      throw error
    }
  }

  async function deleteCanhoto(id) {
    const deletedItem = canhotos.find((item) => item.id === id)
    setCanhotos((current) => current.filter((item) => item.id !== id))

    try {
      await api.deleteCanhoto(token, id)
    } catch (error) {
      if (deletedItem) {
        setCanhotos((current) => [deletedItem, ...current])
      }
      throw error
    }
  }

  async function updateCanhotoNf(id, nfNumber) {
    const previous = canhotos.find((item) => item.id === id)
    const normalizedNf = String(nfNumber || '').replace(/\D+/g, '')

    setCanhotos((current) =>
      current.map((item) => (item.id === id ? { ...item, nf_number: normalizedNf || null } : item)),
    )

    try {
      const payload = await api.updateCanhotoNf(token, id, { nf_number: normalizedNf })
      const updated = payload?.canhoto
      if (updated) {
        setCanhotos((current) => current.map((item) => (item.id === id ? updated : item)))
      }
      return updated
    } catch (error) {
      if (previous) {
        setCanhotos((current) => current.map((item) => (item.id === id ? previous : item)))
      }
      throw error
    }
  }

  async function createCanhoto(data) {
    const { image_file: imageFileToUpload, onProgress, ...canhotoData } = data
    const tempId = Date.now()
    const approvedOnUpload = ['master', 'admin'].includes(user.role)
    const item = {
      id: tempId,
      nf_number: data.nf_number || null,
      status: approvedOnUpload ? 'conferido' : 'pendente',
      uploaded_by: user.id,
      uploaded_by_name: user.name,
      uploaded_by_role: user.role,
      reviewed_by: approvedOnUpload ? user.id : null,
      reviewed_at: approvedOnUpload ? localDateTimeString() : null,
      created_at: localDateTimeString(),
      ...canhotoData,
    }
    setCanhotos((current) => [item, ...current])

    try {
      const formData = new FormData()
      formData.append('unit', data.unit)
      formData.append('nf_number', data.nf_number || '')
      formData.append('nf_numbers', data.nf_numbers || '')
      formData.append('driver_id', data.driver_id || '')
      formData.append('observation', data.observation || '')
      if (imageFileToUpload) {
        formData.append('image', imageFileToUpload)
      }
      const payload = await api.createCanhoto(token, formData, { onProgress })
      const createdItems = payload?.canhotos?.length ? payload.canhotos : (payload?.canhoto ? [payload.canhoto] : [item])
      const created = createdItems[0] || item
      if (createdItems.length) {
        setCanhotos((current) =>
          [
            ...createdItems,
            ...current.filter((currentItem) =>
              currentItem.id !== tempId && !createdItems.some((createdItem) => createdItem.id === currentItem.id),
            ),
          ],
        )
      }

      const freshCanhotos = await loadData(token, user)
      return freshCanhotos.find((currentItem) => currentItem.id === created.id) || created
    } catch (error) {
      setCanhotos((current) => current.filter((currentItem) => currentItem.id !== tempId))
      throw error
    }
  }

  async function createUser(data) {
    const localUser = {
      id: Date.now(),
      name: data.name,
      email: data.email,
      role: data.role,
      unit: data.role === 'master' ? null : data.unit,
      active: data.active,
      created_at: localDateTimeString(),
      allowed_units: data.role === 'master' ? UNITS : [data.unit],
    }

    setUsers((current) => [localUser, ...current])

    try {
      const payload = await api.createUser(token, data)
      if (payload?.user) {
        setUsers((current) =>
          current.map((currentUser) => (currentUser.id === localUser.id ? payload.user : currentUser)),
        )
      }
    } catch (error) {
      setUsers((current) => current.filter((currentUser) => currentUser.id !== localUser.id))
      throw error
    }
  }

  async function grantAccess(userId, unit) {
    const previousUser = users.find((item) => item.id === userId)

    setUsers((current) =>
      current.map((item) =>
        item.id === userId
          ? { ...item, allowed_units: [...new Set([...(item.allowed_units || []), unit])] }
          : item,
      ),
    )

    try {
      await api.grantAccess(token, userId, { unit })
    } catch (error) {
      setUsers((current) =>
        current.map((item) =>
          item.id === userId
            ? { ...item, allowed_units: previousUser?.allowed_units || [] }
            : item,
        ),
      )
      throw error
    }
  }

  async function backupImages() {
    if (!token || backupLoading) return

    setBackupLoading(true)
    try {
      const { blob, filename } = await api.backupImages(token)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (error) {
      window.alert(error.message || 'Nao foi possivel gerar o backup das imagens.')
    } finally {
      setBackupLoading(false)
    }
  }

  if (restoringSession && !user) {
    return <LoadingScreen />
  }

  if (!user) {
    return <LoginScreen onLogin={handleLogin} />
  }

  if (user.role === 'driver') {
    return (
      <DriverApp
        user={user}
        canhotos={scopedCanhotos}
        onCreateCanhoto={createCanhoto}
        onLogout={logout}
      />
    )
  }

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900">
      <div className="flex min-h-screen">
        <Sidebar
          user={user}
          view={view}
          setView={setView}
          selectedUnit={selectedUnit}
          setSelectedUnit={setSelectedUnit}
          onLogout={logout}
        />
        <div className="min-w-0 flex-1">
          <Topbar user={user} view={view} setView={setView} selectedUnit={selectedUnit} />
          <div className="p-4 lg:p-8">
            {view === 'dashboard' && user.role === 'master' && (
              <MasterDashboard
                dashboard={dashboard}
                setView={setView}
                setSelectedUnit={setSelectedUnit}
                onBackupImages={backupImages}
                backupLoading={backupLoading}
              />
            )}
            {view === 'dashboard' && user.role === 'admin' && (
              <AdminDashboard unit={selectedUnit} canhotos={selectedUnitItems} setView={setView} />
            )}
            {view === 'canhotos' && (
              <CanhotosPage
                user={user}
                selectedUnit={selectedUnit}
                canhotos={scopedCanhotos}
                users={users}
                onReview={reviewCanhoto}
                onDelete={deleteCanhoto}
                onCreateCanhoto={createCanhoto}
                onUpdateNf={updateCanhotoNf}
                onSelectUnit={setSelectedUnit}
              />
            )}
            {view === 'users' && user.role === 'master' && (
              <UsersPage users={users} onGrantAccess={grantAccess} onCreateUser={createUser} />
            )}
            {view === 'menu' && (
              <div className="grid gap-3">
                {['dashboard', 'canhotos', ...(user.role === 'master' ? ['users'] : [])].map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setView(item)}
                    className="rounded border border-slate-200 bg-white px-4 py-4 text-left font-bold capitalize shadow-sm"
                  >
                    {item === 'users' ? 'Usuarios' : item}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={logout}
                  className="rounded border border-slate-200 bg-white px-4 py-4 text-left font-bold text-red-700 shadow-sm"
                >
                  Sair
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  )
}

export default App
