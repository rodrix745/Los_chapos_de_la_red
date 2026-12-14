import React, { useCallback, useEffect, useMemo, useState } from 'react';

// ============================================================================
// CONFIGURACIÓN Y CLIENTE HTTP (/api/v1)
// ============================================================================

const API_BASE_URL =
  (typeof window !== 'undefined' &&
    (window as unknown as { __FINLEARN_API_URL__?: string }).__FINLEARN_API_URL__) ||
  '/api/v1';

const TOKEN_STORAGE_KEYS = [
  'finlearn_access_token',
  'finlearn_token',
  'access_token',
  'accessToken',
  'token',
];

function getStoredToken(): string | null {
  for (const storage of [localStorage, sessionStorage]) {
    for (const key of TOKEN_STORAGE_KEYS) {
      const val = storage.getItem(key);
      if (!val) continue;
      if (val.startsWith('eyJ')) return val;
      try {
        const parsed = JSON.parse(val) as Record<string, unknown>;
        const nested =
          (typeof parsed.accessToken === 'string' && parsed.accessToken) ||
          (typeof parsed.access_token === 'string' && parsed.access_token) ||
          (typeof parsed.token === 'string' && parsed.token);
        if (nested) return nested;
      } catch {
        return val;
      }
    }
  }
  return null;
}

function saveStoredToken(token: string | null) {
  for (const storage of [localStorage, sessionStorage]) {
    for (const key of TOKEN_STORAGE_KEYS) {
      if (token) {
        storage.setItem(key, token);
      } else {
        storage.removeItem(key);
      }
    }
  }
}

function formatCOP(amount: number | undefined | null): string {
  const safe = typeof amount === 'number' && !Number.isNaN(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(safe);
}

class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  tokenOverride?: string | null
): Promise<T> {
  const token = tokenOverride !== undefined ? tokenOverride : getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const response = await fetch(`${API_BASE_URL}${normalizedPath}`, {
    ...options,
    headers,
  });

  if (response.status === 204) {
    return {} as T;
  }

  let raw: unknown = null;
  try {
    raw = await response.json();
  } catch {
    raw = null;
  }

  if (!response.ok) {
    const errObj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const msg =
      (typeof errObj.message === 'string' && errObj.message) ||
      (typeof errObj.error === 'string' && errObj.error) ||
      `Error HTTP ${response.status}`;
    throw new ApiError(msg, response.status, raw);
  }

  if (raw && typeof raw === 'object' && 'data' in (raw as Record<string, unknown>)) {
    return (raw as { data: T }).data;
  }
  return raw as T;
}

// ============================================================================
// TIPOS DE DOMINIO (ALINEADOS CON OPENAPI 3.0.3)
// ============================================================================

type TabKey = 'learn' | 'budgets' | 'simulator' | 'gamification' | 'profile' | 'admin';

interface UserProfile {
  id: string;
  email: string;
  nickname: string;
  role: 'player' | 'admin' | string;
  is_active?: boolean;
  xp?: number;
  level?: number;
}

interface GamificationSummary {
  xp: number;
  level: number;
  next_level_xp?: number;
  streak_days?: number;
  current_streak?: number;
}

interface BadgeItem {
  id: string;
  code?: string;
  name: string;
  description: string;
  unlocked?: boolean;
  earned?: boolean;
  unlocked_at?: string | null;
}

interface LessonSummary {
  id: string;
  title: string;
  summary?: string;
  status?: string;
  xp_reward?: number;
  completed?: boolean;
  quiz_id?: string | null;
}

interface LearningModule {
  id: string;
  title: string;
  lessons?: LessonSummary[];
}

interface LearningPath {
  id: string;
  title: string;
  description?: string;
  modules?: LearningModule[];
  lessons?: LessonSummary[];
}

interface LessonDetail extends LessonSummary {
  content: string;
  quiz?: { id: string; title?: string } | null;
}

interface QuizOption {
  id: string;
  text: string;
}

interface QuizQuestion {
  id: string;
  prompt?: string;
  question_text?: string;
  options: QuizOption[];
}

interface QuizDetail {
  id: string;
  title: string;
  passing_score?: number;
  questions: QuizQuestion[];
}

interface QuizAttemptResult {
  score: number;
  passed: boolean;
  xp_earned?: number;
  feedback?: Array<{
    question_id: string;
    is_correct: boolean;
    explanation?: string;
  }>;
}

interface DistributionRule {
  id: string;
  name: string;
  needs_pct: number;
  wants_pct: number;
  savings_pct: number;
}

interface BudgetDraftItem {
  name: string;
  bucket: 'NEEDS' | 'WANTS' | 'SAVINGS';
  amount_cop: number;
}

interface BudgetRecord {
  id: string;
  month: number;
  year: number;
  monthly_income_cop: number;
  rule_id?: string;
  needs_allocated_cop?: number;
  wants_allocated_cop?: number;
  savings_allocated_cop?: number;
  needs_spent_cop?: number;
  wants_spent_cop?: number;
  savings_spent_cop?: number;
  alerts?: string[];
  items?: BudgetDraftItem[];
}

interface AiExplanation {
  source: 'EXTERNAL_AI' | 'LOCAL_FALLBACK' | string;
  summary: string;
  recommendations: string[];
  created_at?: string;
}

interface SimulationScenario {
  id: string;
  title: string;
  description: string;
  difficulty?: string;
  initial_balance_cop?: number;
  initial_savings_cop?: number;
  initial_debt_cop?: number;
}

interface SimulationChoiceOption {
  id?: string;
  code?: string;
  choice?: string;
  label: string;
  description?: string;
}

interface SimulationState {
  id: string;
  scenario_id?: string;
  current_day: number;
  status: 'IN_PROGRESS' | 'COMPLETED' | 'FAILED' | string;
  balance_cop: number;
  savings_cop: number;
  debt_cop: number;
  wellbeing_score?: number;
  daily_event?: {
    title?: string;
    description?: string;
    options?: SimulationChoiceOption[];
  };
  last_feedback?: string;
}

interface SimulationSummary {
  score: number;
  diagnosis: string;
  xp_earned?: number;
  final_balance_cop?: number;
  final_savings_cop?: number;
  final_debt_cop?: number;
  unlocked_badges?: BadgeItem[];
}

// ============================================================================
// ACTIVOS VISUALES DE FINLEARN (COMPATIBLE CON ES2015 Y VITE)
// ============================================================================

interface FinLearnAssetOverrides {
  mascotUrl?: string;
  textureUrl?: string;
  brandUrl?: string;
}

function getRuntimeAssetOverrides(): FinLearnAssetOverrides {
  if (typeof window === 'undefined') return {};
  return (
    (window as unknown as { __FINLEARN_ASSETS__?: FinLearnAssetOverrides })
      .__FINLEARN_ASSETS__ || {}
  );
}

const RUNTIME_ASSETS = getRuntimeAssetOverrides();
const REAL_MASCOT_URL = RUNTIME_ASSETS.mascotUrl || null;
const REAL_TEXTURE_URL = RUNTIME_ASSETS.textureUrl || null;
const REAL_BRAND_URL = RUNTIME_ASSETS.brandUrl || null;

function ParrotMascotSVG({ className = 'w-36 h-36' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 180 200"
      className={`${className} drop-shadow-md select-none`}
      aria-label="Mascota FinLearn"
    >
      {/* Contorno blanco tipo sticker */}
      <g stroke="#FFFFFF" strokeWidth="10" strokeLinejoin="round" strokeLinecap="round">
        <path d="M92 26C116 26 132 45 130 70C129 94 118 118 98 134L72 174L60 166L76 132C64 118 62 92 66 66C70 42 78 26 92 26Z" fill="#10B981" />
        <polygon points="126,54 148,62 128,74" fill="#FDE68A" />
      </g>
      {/* Cola */}
      <path d="M78 124L54 172L66 176L88 130Z" fill="#047857" />
      <path d="M86 126L68 178L78 180L96 132Z" fill="#0EA5E9" />
      {/* Cuerpo */}
      <path
        d="M92 26C116 26 132 45 130 70C129 94 118 118 98 134C78 142 64 122 66 90C68 54 76 26 92 26Z"
        fill="#10B981"
      />
      {/* Pecho amarillo-lima */}
      <path
        d="M104 44C120 48 126 68 122 92C118 112 106 124 94 124C88 106 90 66 104 44Z"
        fill="#BEF264"
      />
      {/* Ala */}
      <path
        d="M84 68C100 66 110 82 104 106C98 122 82 126 74 112C68 98 72 70 84 68Z"
        fill="#059669"
      />
      {/* Pico */}
      <path d="M126 52C138 52 146 58 146 65C140 68 132 68 125 65Z" fill="#FDE68A" />
      <path d="M125 65C134 65 140 68 139 73C133 75 127 73 124 70Z" fill="#F59E0B" />
      {/* Gafas de sol */}
      <rect x="94" y="42" width="32" height="14" rx="6" fill="#0F172A" />
      <line x1="82" y1="48" x2="95" y2="48" stroke="#0F172A" strokeWidth="3.5" strokeLinecap="round" />
      <line x1="100" y1="45" x2="108" y2="52" stroke="#38BDF8" strokeWidth="2" strokeLinecap="round" />
      {/* Patas */}
      <circle cx="96" cy="136" r="5" fill="#FDBA74" />
      <circle cx="108" cy="136" r="5" fill="#FDBA74" />
    </svg>
  );
}

function BrandMascot({ className = 'w-36 h-36' }: { className?: string }) {
  if (REAL_MASCOT_URL) {
    return (
      <img
        src={REAL_MASCOT_URL}
        alt="Mascota FinLearn"
        className={`${className} object-contain drop-shadow-md select-none`}
      />
    );
  }
  return <ParrotMascotSVG className={className} />;
}

function TextureSurface({ className = '' }: { className?: string }) {
  if (REAL_TEXTURE_URL) {
    return (
      <img
        src={REAL_TEXTURE_URL}
        alt=""
        aria-hidden="true"
        className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${className}`}
      />
    );
  }
  return (
    <svg
      viewBox="0 0 600 800"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`absolute inset-0 w-full h-full pointer-events-none ${className}`}
    >
      <defs>
        <linearGradient id="finlearn-paint-bg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="50%" stopColor="#BEF264" />
          <stop offset="100%" stopColor="#34D399" />
        </linearGradient>
      </defs>
      <rect width="600" height="800" fill="url(#finlearn-paint-bg)" />
      <path
        d="M-60 220C120 140 280 340 660 180L660 520C340 640 160 440 -60 560Z"
        fill="#FACC15"
        opacity="0.45"
      />
      <path
        d="M-40 460C180 380 360 580 640 420L640 820L-40 820Z"
        fill="#10B981"
        opacity="0.32"
      />
    </svg>
  );
}

function ScenarioIllustration({ index }: { index: number }) {
  const variant = index % 3;
  if (variant === 0) {
    return (
      <svg viewBox="0 0 120 72" className="w-full h-24 rounded-2xl bg-[#F3F8EC] p-2">
        <circle cx="32" cy="22" r="9" fill="#FACC15" stroke="#CA8A04" strokeWidth="2" />
        <text x="29" y="25" fontSize="9" fontWeight="bold" fill="#854D0E">$</text>
        <ellipse cx="66" cy="42" rx="26" ry="18" fill="#10B981" />
        <circle cx="88" cy="39" r="6" fill="#059669" />
        <rect x="52" y="55" width="6" height="9" rx="2" fill="#047857" />
        <rect x="74" y="55" width="6" height="9" rx="2" fill="#047857" />
        <path d="M58 26H74" stroke="#064E3B" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  }
  if (variant === 1) {
    return (
      <svg viewBox="0 0 120 72" className="w-full h-24 rounded-2xl bg-[#FEF9EC] p-2">
        <path
          d="M60 10L86 20V38C86 52 74 61 60 65C46 61 34 52 34 38V20L60 10Z"
          fill="#F59E0B"
        />
        <path
          d="M50 38L57 45L72 30"
          stroke="#FFFFFF"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 72" className="w-full h-24 rounded-2xl bg-[#EFF8F6] p-2">
      <rect x="26" y="42" width="12" height="20" rx="3" fill="#38BDF8" />
      <rect x="46" y="32" width="12" height="30" rx="3" fill="#10B981" />
      <rect x="66" y="20" width="12" height="42" rx="3" fill="#059669" />
      <path
        d="M26 36L46 26L66 15L88 12"
        stroke="#F59E0B"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <polygon points="88,7 96,13 87,18" fill="#F59E0B" />
    </svg>
  );
}

function BadgeMedallionSVG({ unlocked, index }: { unlocked: boolean; index: number }) {
  const palette = unlocked
    ? ['#FACC15', '#F59E0B', '#10B981'][index % 3]
    : '#94A3B8';
  const rim = unlocked ? '#FEF08A' : '#E2E8F0';
  return (
    <svg viewBox="0 0 64 64" className="w-14 h-14 shrink-0">
      <polygon points="22,42 16,60 28,54 32,62 36,54 48,60 42,42" fill={unlocked ? '#059669' : '#CBD5E1'} />
      <circle cx="32" cy="28" r="20" fill={rim} stroke={palette} strokeWidth="4" />
      <circle cx="32" cy="28" r="14" fill={palette} />
      <path
        d="M32 19L34.8 24.6L41 25.5L36.5 29.9L37.6 36L32 33.1L26.4 36L27.5 29.9L23 25.5L29.2 24.6L32 19Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

// ============================================================================
// COMPONENTE PRINCIPAL DE LA APLICACIÓN
// ============================================================================

export function App() {
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<UserProfile | null>(null);
  const [gamification, setGamification] = useState<GamificationSummary>({
    xp: 0,
    level: 1,
    streak_days: 0,
  });
  const [activeTab, setActiveTab] = useState<TabKey>('learn');
  const [bootLoading, setBootLoading] = useState<boolean>(true);
  const [globalToast, setGlobalToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setGlobalToast({ type, text });
    window.setTimeout(() => {
      setGlobalToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const loadSession = useCallback(async (activeToken: string) => {
    try {
      const me = await apiRequest<UserProfile>('/users/me', {}, activeToken);
      setUser(me);
      try {
        const gam = await apiRequest<GamificationSummary>('/users/me/gamification', {}, activeToken);
        setGamification({
          xp: gam.xp ?? me.xp ?? 0,
          level: gam.level ?? me.level ?? 1,
          next_level_xp: gam.next_level_xp,
          streak_days: gam.streak_days ?? gam.current_streak ?? 0,
        });
      } catch {
        setGamification({
          xp: me.xp ?? 0,
          level: me.level ?? 1,
          streak_days: 0,
        });
      }
    } catch {
      saveStoredToken(null);
      setToken(null);
      setUser(null);
    } finally {
      setBootLoading(false);
    }
  }, []);

  useEffect(() => {
    if (token) {
      loadSession(token);
    } else {
      setBootLoading(false);
    }
  }, [token, loadSession]);

  const handleAuthenticated = (newToken: string, loggedUser?: UserProfile) => {
    saveStoredToken(newToken);
    setToken(newToken);
    if (loggedUser) {
      setUser(loggedUser);
    }
    notify('ok', 'Sesión iniciada correctamente.');
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Limpieza local garantizada (HU 1.4)
    } finally {
      saveStoredToken(null);
      setToken(null);
      setUser(null);
      setActiveTab('learn');
      if (typeof window !== 'undefined' && window.location.pathname === '/') {
        window.location.assign('/login');
      }
    }
  };

  if (bootLoading) {
    return (
      <div className="min-h-screen bg-[#F7F5F0] flex items-center justify-center text-slate-600 font-sans">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-medium">Conectando con FinLearn API (/api/v1)...</p>
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return <AuthPortal onAuthenticated={handleAuthenticated} />;
  }

  const levelProgress = gamification.xp % 200;
  const isAdmin = user.role === 'admin';

  const navItems: Array<{ key: TabKey; label: string; badge?: string; adminOnly?: boolean }> = [
    { key: 'learn', label: 'Aprender y Quizzes', badge: '01' },
    { key: 'budgets', label: 'Presupuesto COP + IA', badge: '02' },
    { key: 'simulator', label: 'Simulador 30 Días', badge: '03' },
    { key: 'gamification', label: 'Logros e Insignias', badge: '04' },
    { key: 'profile', label: 'Mi Perfil', badge: '05' },
    { key: 'admin', label: 'Administración', badge: 'Admin', adminOnly: true },
  ];

  return (
    <div className="min-h-screen bg-[#F7F5F0] text-[#141815] font-sans flex flex-col">
      {/* Barra Superior con la Identidad Visual Clara de FinLearn */}
      <header className="bg-white/95 backdrop-blur-sm border-b border-[#E6E3DC] sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {REAL_BRAND_URL ? (
              <img src={REAL_BRAND_URL} alt="FinLearn" className="h-9 w-auto object-contain" />
            ) : (
              <div className="w-10 h-10 rounded-2xl bg-[#9FE870] text-[#141815] font-extrabold flex items-center justify-center text-lg shadow-xs">
                F
              </div>
            )}
            <div className="flex items-center gap-2.5">
              <BrandMascot className="w-10 h-10" />
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-extrabold tracking-tight text-lg text-[#141815]">
                    FinLearn
                  </span>
                  <span className="text-[10px] uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-[#EEF7E6] text-[#2F6B1E] font-bold">
                    COP
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Hola, <strong className="text-[#141815]">{user.nickname || user.email}</strong>
                </p>
              </div>
            </div>
          </div>

          {/* Indicadores de XP, Nivel y Racha */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="bg-[#F7F5F0] border border-[#E6E3DC] rounded-full px-4 py-1.5 flex items-center gap-3.5">
              <div>
                <div className="flex items-center justify-between text-xs font-bold gap-3">
                  <span className="text-emerald-700">Nivel {gamification.level}</span>
                  <span className="text-[#141815]">{gamification.xp} XP</span>
                </div>
                <div className="w-24 h-1.5 bg-[#E2DFD7] rounded-full mt-1 overflow-hidden">
                  <div
                    className="h-full bg-[#65A30D] transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.round((levelProgress / 200) * 100))}%` }}
                  />
                </div>
              </div>
              <div className="h-6 w-px bg-[#E2DFD7]" />
              <div className="text-xs leading-tight">
                <span className="text-amber-600 font-extrabold">
                  {gamification.streak_days ?? 0}d
                </span>
                <p className="text-[10px] text-slate-500 font-medium">Racha</p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="text-xs font-bold px-4 py-2 rounded-full bg-[#F7F5F0] hover:bg-rose-50 hover:text-rose-700 border border-[#E6E3DC] transition cursor-pointer"
            >
              Cerrar sesión
            </button>
          </div>
        </div>

        {/* Pestañas tipo Píldora */}
        <nav className="border-t border-[#EFECE6] bg-[#FAF9F6]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex overflow-x-auto gap-2 py-2">
            {navItems
              .filter((item) => !item.adminOnly || isAdmin)
              .map((item) => {
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setActiveTab(item.key)}
                    className={`px-4 py-2 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap flex items-center gap-2 transition cursor-pointer ${
                      active
                        ? 'bg-[#9FE870] text-[#141815] shadow-xs'
                        : 'bg-white text-slate-600 border border-[#E6E3DC] hover:border-slate-300 hover:text-[#141815]'
                    }`}
                  >
                    {item.badge && (
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-md font-extrabold ${
                          active ? 'bg-white/70 text-[#141815]' : 'bg-[#F7F5F0] text-slate-500'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                    <span>{item.label}</span>
                  </button>
                );
              })}
          </div>
        </nav>
      </header>

      {/* Notificación Global */}
      {globalToast && (
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4">
          <div
            className={`px-4 py-3 rounded-xl text-sm font-medium border flex items-center justify-between ${
              globalToast.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <span>{globalToast.text}</span>
            <button
              type="button"
              onClick={() => setGlobalToast(null)}
              className="text-xs underline ml-4 cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {/* Contenido Principal por Módulo */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'learn' && (
          <LearningSection
            onXpUpdated={() => loadSession(token)}
            notify={notify}
          />
        )}
        {activeTab === 'budgets' && <BudgetsSection notify={notify} />}
        {activeTab === 'simulator' && (
          <SimulatorSection
            onRewardsEarned={() => loadSession(token)}
            notify={notify}
          />
        )}
        {activeTab === 'gamification' && (
          <GamificationSection gamification={gamification} />
        )}
        {activeTab === 'profile' && (
          <ProfileSection
            user={user}
            onProfileUpdated={(updated) => setUser(updated)}
            notify={notify}
          />
        )}
        {activeTab === 'admin' && isAdmin && <AdminSection notify={notify} />}
      </main>
    </div>
  );
}

// ============================================================================
// 1. PORTAL DE AUTENTICACIÓN (HU 1.1, HU 1.2, HU 1.4)
// ============================================================================

function AuthPortal({
  onAuthenticated,
}: {
  onAuthenticated: (token: string, user?: UserProfile) => void;
}) {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('aprendiz@finlearn.co');
  const [password, setPassword] = useState('Aprendiz1234!');
  const [nickname, setNickname] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);

    try {
      if (mode === 'login') {
        const res = await apiRequest<{
          accessToken?: string;
          access_token?: string;
          token?: string;
          user?: UserProfile;
        }>(
          '/auth/login',
          {
            method: 'POST',
            body: JSON.stringify({ email: email.trim(), password }),
          },
          null
        );
        const jwt = res.accessToken || res.access_token || res.token;
        if (!jwt) throw new Error('El servidor no devolvió un token JWT válido.');
        onAuthenticated(jwt, res.user);
      } else if (mode === 'register') {
        await apiRequest(
          '/auth/register',
          {
            method: 'POST',
            body: JSON.stringify({
              email: email.trim(),
              password,
              nickname: nickname.trim() || email.split('@')[0],
            }),
          },
          null
        );
        setInfoMsg('Cuenta creada con éxito. Ahora puedes iniciar sesión.');
        setMode('login');
      } else if (mode === 'reset') {
        if (!resetToken.trim()) {
          await apiRequest(
            '/auth/password-reset/request',
            {
              method: 'POST',
              body: JSON.stringify({ email: email.trim() }),
            },
            null
          );
          setInfoMsg(
            'Si el correo existe, se generó un token de recuperación. Ingrésalo abajo junto con tu nueva clave.'
          );
        } else {
          await apiRequest(
            '/auth/password-reset/confirm',
            {
              method: 'POST',
              body: JSON.stringify({ token: resetToken.trim(), new_password: newPassword }),
            },
            null
          );
          setInfoMsg('Contraseña actualizada. Ya puedes iniciar sesión.');
          setMode('login');
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error de autenticación.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] grid grid-cols-1 lg:grid-cols-12">
      {/* Columna Izquierda: Identidad Visual Original con Textura Real y Mascota */}
      <div className="lg:col-span-6 relative overflow-hidden p-6 sm:p-10 flex flex-col justify-between min-h-[420px]">
        <TextureSurface />

        {/* Tarjeta Superior de Propuesta de Valor */}
        <div className="relative z-10 bg-white rounded-3xl p-6 sm:p-7 shadow-sm max-w-lg">
          <p className="text-[11px] font-extrabold uppercase tracking-widest text-slate-500 mb-2">
            LEARN. PRACTICE. MOVE FORWARD.
          </p>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#141815] leading-tight">
            Your money.
            <br />
            Your next adventure.
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-3 leading-relaxed">
            Make sense of your finances with bite-sized lessons and a budget for everyday life in COP.
          </p>
        </div>

        {/* Mascota Central Real */}
        <div className="relative z-10 my-4 flex justify-center">
          <BrandMascot className="w-44 h-48 sm:w-52 sm:h-56 transform hover:scale-105 transition-transform duration-300" />
        </div>

        {/* Tarjeta Inferior con Pasos Numerados (01, 02, 03) */}
        <div className="relative z-10 bg-white rounded-3xl p-5 shadow-sm max-w-lg space-y-2.5">
          <div className="flex items-center gap-3 text-xs sm:text-sm font-bold text-[#141815]">
            <span className="text-xs font-extrabold text-slate-400">01</span>
            <span>Learn at your own pace</span>
          </div>
          <div className="flex items-center gap-3 text-xs sm:text-sm font-bold text-[#141815]">
            <span className="text-xs font-extrabold text-slate-400">02</span>
            <span>Practice with real-life examples</span>
          </div>
          <div className="flex items-center gap-3 text-xs sm:text-sm font-bold text-[#141815]">
            <span className="text-xs font-extrabold text-slate-400">03</span>
            <span>Simulate 30 days &amp; earn badges</span>
          </div>
        </div>
      </div>

      {/* Columna Derecha: Formulario de Acceso / Registro */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-12 bg-[#FAF9F6]">
        <div className="max-w-md w-full">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#141815] mb-1.5">
            {mode === 'login' && 'Good to see you.'}
            {mode === 'register' && 'Create your account.'}
            {mode === 'reset' && 'Reset your password.'}
          </h1>
          <p className="text-sm text-slate-500 mb-7">
            {mode === 'login' && 'Pick up your learning right where you left off.'}
            {mode === 'register' && 'Start learning personal finance in COP today.'}
            {mode === 'reset' && 'Request or confirm your password recovery token.'}
          </p>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 leading-tight">
            Tu dinero.
            <br />
            Tu próxima aventura.
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-3 leading-relaxed">
            Domina tus finanzas personales en pesos colombianos (COP) con microlecciones prácticas,
            presupuestos inteligentes y un simulador de 30 días.
          </p>
        </div>

        {/* Mascota Central con Contorno Sticker */}
        <div className="relative z-10 my-4 flex justify-center">
          <ParrotMascotSVG className="w-40 h-44 sm:w-48 sm:h-52 transform hover:scale-105 transition-transform duration-300" />
        </div>

        {/* Tarjeta Inferior con Pasos Numerados (01, 02, 03) */}
        <div className="relative z-10 bg-white/95 backdrop-blur-sm rounded-3xl p-5 shadow-md border border-white/80 max-w-lg space-y-2.5">
          <div className="flex items-center gap-3 text-xs sm:text-sm font-bold text-slate-800">
            <span className="w-7 h-7 rounded-lg bg-lime-200 text-emerald-950 font-extrabold flex items-center justify-center text-xs">
              01
            </span>
            <span>Aprende a tu propio ritmo con microlecciones</span>
          </div>
          <div className="flex items-center gap-3 text-xs sm:text-sm font-bold text-slate-800">
            <span className="w-7 h-7 rounded-lg bg-amber-200 text-amber-950 font-extrabold flex items-center justify-center text-xs">
              02
            </span>
            <span>Practica con presupuestos en COP y análisis IA</span>
          </div>
          <div className="flex items-center gap-3 text-xs sm:text-sm font-bold text-slate-800">
            <span className="w-7 h-7 rounded-lg bg-emerald-200 text-emerald-950 font-extrabold flex items-center justify-center text-xs">
              03
            </span>
            <span>Supera 30 días de decisiones reales y gana insignias</span>
          </div>
        </div>
      </div>

      {/* Columna Derecha: Formulario de Acceso / Registro */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-12 bg-[#FAF9F6]">
        <div className="max-w-md w-full bg-white border border-slate-200/90 rounded-3xl p-8 shadow-sm">
          <div className="flex items-center gap-2.5 mb-4">
            <span className="w-8 h-8 rounded-xl bg-[#9FE870] text-[#141815] font-extrabold flex items-center justify-center text-sm">
              F
            </span>
            <span className="font-extrabold text-[#141815] tracking-tight">FinLearn</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#141815] mb-1">
            {mode === 'login' && 'Good to see you.'}
            {mode === 'register' && 'Create your account.'}
            {mode === 'reset' && 'Reset your password.'}
          </h1>
          <p className="text-sm text-slate-500 mb-6">
            {mode === 'login' && 'Pick up your learning right where you left off.'}
            {mode === 'register' && 'Start learning personal finance in COP today.'}
            {mode === 'reset' && 'Request or confirm your password recovery token.'}
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Apodo / Nombre visible
                </label>
                <input
                  type="text"
                  required
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="Ej. SofiaFinanzas"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-emerald-600"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Correo electrónico
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-emerald-600"
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Contraseña</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-emerald-600"
                />
              </div>
            )}

            {mode === 'reset' && (
              <>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Token de recuperación (opcional en paso 1)
                  </label>
                  <input
                    type="text"
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Pega aquí el token recibido"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                {resetToken.trim() && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Nueva contraseña
                    </label>
                    <input
                      type="password"
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                )}
              </>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
                {errorMsg}
              </div>
            )}

            {infoMsg && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                {infoMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-full bg-[#9FE870] hover:bg-[#8ee05a] text-[#141815] font-extrabold text-sm transition cursor-pointer disabled:opacity-60"
            >
              {loading
                ? 'Procesando...'
                : mode === 'login'
                ? 'Log in ->'
                : mode === 'register'
                ? 'Create account ->'
                : resetToken.trim()
                ? 'Confirmar nueva clave'
                : 'Solicitar recuperación'}
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap justify-between gap-2 text-xs text-slate-600">
            {mode !== 'login' ? (
              <button
                type="button"
                onClick={() => setMode('login')}
                className="font-bold text-emerald-700 underline cursor-pointer"
              >
                Volver a iniciar sesión
              </button>
            ) : (
              <span>
                ¿Nuevo aquí?{' '}
                <button
                  type="button"
                  onClick={() => setMode('register')}
                  className="font-bold text-slate-900 underline cursor-pointer"
                >
                  Crear una cuenta
                </button>
              </span>
            )}
            <button
              type="button"
              onClick={() => setMode('reset')}
              className="text-slate-500 hover:text-slate-800 underline cursor-pointer"
            >
              ¿Olvidaste tu clave?
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 2. APRENDIZAJE Y QUIZZES (HU 3.1, HU 3.2)
// ============================================================================

function LearningSection({
  onXpUpdated,
  notify,
}: {
  onXpUpdated: () => void;
  notify: (type: 'ok' | 'err', text: string) => void;
}) {
  const [paths, setPaths] = useState<LearningPath[]>([]);
  const [selectedLesson, setSelectedLesson] = useState<LessonDetail | null>(null);
  const [quiz, setQuiz] = useState<QuizDetail | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [quizResult, setQuizResult] = useState<QuizAttemptResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const fetchPaths = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<LearningPath[] | { items: LearningPath[] }>('/learning-paths');
      const list = Array.isArray(res) ? res : res.items || [];
      setPaths(list);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error cargando rutas de aprendizaje.');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    fetchPaths();
  }, [fetchPaths]);

  const openLesson = async (lessonId: string) => {
    setQuiz(null);
    setQuizResult(null);
    setAnswers({});
    try {
      const detail = await apiRequest<LessonDetail>(`/lessons/${lessonId}`);
      setSelectedLesson(detail);
      const qId = detail.quiz_id || detail.quiz?.id;
      if (qId) {
        const qData = await apiRequest<QuizDetail>(`/quizzes/${qId}`);
        setQuiz(qData);
      }
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'No se pudo cargar la lección.');
    }
  };

  const handleCompleteLesson = async () => {
    if (!selectedLesson) return;
    setSubmitting(true);
    try {
      const res = await apiRequest<{ xp_earned?: number; already_completed?: boolean }>(
        `/lessons/${selectedLesson.id}/complete`,
        { method: 'POST' }
      );
      notify(
        'ok',
        res.already_completed
          ? 'Lección ya completada previamente (idempotencia verificada).'
          : `¡Lección completada! Ganaste +${res.xp_earned ?? 50} XP.`
      );
      setSelectedLesson({ ...selectedLesson, completed: true });
      onXpUpdated();
      fetchPaths();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error al completar la lección.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quiz) return;
    setSubmitting(true);
    try {
      const formattedAnswers = Object.entries(answers).map(([question_id, option_id]) => ({
        question_id,
        option_id,
      }));
      const result = await apiRequest<QuizAttemptResult>(`/quizzes/${quiz.id}/attempts`, {
        method: 'POST',
        body: JSON.stringify({ answers: formattedAnswers }),
      });
      setQuizResult(result);
      onXpUpdated();
      notify(
        result.passed ? 'ok' : 'err',
        result.passed
          ? `¡Quiz aprobado con ${result.score}%! +${result.xp_earned ?? 0} XP`
          : `Puntaje obtenido: ${result.score}%. Revisa la retroalimentación e inténtalo de nuevo.`
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error al enviar respuestas del quiz.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <p className="text-sm text-slate-500">Cargando catálogo de microlecciones...</p>;
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Columna Izquierda: Rutas y Lecciones */}
      <div className="lg:col-span-5 space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <h2 className="text-lg font-extrabold text-slate-900">Rutas de Aprendizaje</h2>
          <p className="text-xs text-slate-500 mt-1">
            Selecciona una microlección publicada para estudiar y presentar su evaluación (HU 3.1).
          </p>

          <div className="mt-4 space-y-4">
            {paths.length === 0 && (
              <p className="text-xs text-slate-500">No hay rutas publicadas aún.</p>
            )}
            {paths.map((path) => {
              const allLessons: LessonSummary[] = [
                ...(path.lessons || []),
                ...(path.modules || []).flatMap((m) => m.lessons || []),
              ];
              return (
                <div key={path.id} className="border border-slate-200 rounded-xl p-4 bg-slate-50/60">
                  <h3 className="font-bold text-slate-900 text-sm">{path.title}</h3>
                  {path.description && (
                    <p className="text-xs text-slate-500 mt-1">{path.description}</p>
                  )}
                  <div className="mt-3 space-y-2">
                    {allLessons.map((lesson) => {
                      const active = selectedLesson?.id === lesson.id;
                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          onClick={() => openLesson(lesson.id)}
                          className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between transition cursor-pointer ${
                            active
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-800 border-slate-200 hover:border-emerald-400'
                          }`}
                        >
                          <span>{lesson.title}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] ${
                              lesson.completed
                                ? active
                                  ? 'bg-white/20 text-white'
                                  : 'bg-emerald-100 text-emerald-800'
                                : active
                                ? 'bg-white/20 text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {lesson.completed ? 'Completada' : `+${lesson.xp_reward ?? 50} XP`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Columna Derecha: Lector de Lección y Quiz */}
      <div className="lg:col-span-7 space-y-6">
        {!selectedLesson ? (
          <div className="bg-white border border-[#E6E3DC] rounded-3xl p-10 text-center text-slate-500 flex flex-col items-center relative overflow-hidden">
            <div className="relative z-10 flex flex-col items-center">
              <BrandMascot className="w-32 h-36 mb-3" />
              <p className="font-extrabold text-[#141815] text-lg">
                ¡Elige tu próxima microlección a la izquierda!
              </p>
              <p className="text-xs mt-1.5 max-w-md text-slate-600">
                Estudia conceptos prácticos de ahorro, crédito e inflación en Colombia y gana XP al
                superar cada quiz.
              </p>
            </div>
          </div>
        ) : (
          <>
            <article className="bg-white border border-slate-200 rounded-2xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                    Microlección
                  </span>
                  <h2 className="text-xl font-extrabold text-slate-900">{selectedLesson.title}</h2>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleCompleteLesson}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
                >
                  {selectedLesson.completed ? 'Lección Completada ✓' : 'Marcar como completada'}
                </button>
              </div>
              <div className="mt-4 text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {selectedLesson.content}
              </div>
            </article>

            {/* Quiz Evaluativo (HU 3.2) */}
            {quiz && (
              <section className="bg-white border border-slate-200 rounded-2xl p-6">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                      Evaluación de Conocimiento (HU 3.2)
                    </span>
                    <h3 className="text-lg font-extrabold text-slate-900">{quiz.title}</h3>
                  </div>
                  {quiz.passing_score && (
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700">
                      Mínimo: {quiz.passing_score}%
                    </span>
                  )}
                </div>

                <form onSubmit={handleSubmitQuiz} className="space-y-5">
                  {quiz.questions.map((q, idx) => {
                    const fb = quizResult?.feedback?.find((item) => item.question_id === q.id);
                    return (
                      <div key={q.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                        <p className="text-sm font-bold text-slate-900 mb-3">
                          {idx + 1}. {q.prompt || q.question_text}
                        </p>
                        <div className="space-y-2">
                          {q.options.map((opt) => (
                            <label
                              key={opt.id}
                              className="flex items-center gap-2.5 p-2.5 rounded-lg bg-white border border-slate-200 hover:border-emerald-400 text-xs font-medium cursor-pointer"
                            >
                              <input
                                type="radio"
                                name={q.id}
                                value={opt.id}
                                checked={answers[q.id] === opt.id}
                                onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: opt.id }))}
                                required
                              />
                              <span>{opt.text}</span>
                            </label>
                          ))}
                        </div>
                        {fb && (
                          <div
                            className={`mt-3 p-2.5 rounded-lg text-xs font-medium ${
                              fb.is_correct
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-rose-50 text-rose-800 border border-rose-200'
                            }`}
                          >
                            {fb.is_correct ? '✓ Respuesta correcta. ' : '✕ Respuesta incorrecta. '}
                            {fb.explanation}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                  >
                    {submitting ? 'Calificando...' : 'Enviar respuestas del quiz'}
                  </button>
                </form>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 3. PRESUPUESTO EN COP + EXPLICACIÓN IA (HU 2.3, HU 4.4, HU 5.2)
// ============================================================================

function BudgetsSection({
  notify,
}: {
  notify: (type: 'ok' | 'err', text: string) => void;
}) {
  const now = new Date();
  const [rules, setRules] = useState<DistributionRule[]>([]);
  const [budgets, setBudgets] = useState<BudgetRecord[]>([]);
  const [selectedBudget, setSelectedBudget] = useState<BudgetRecord | null>(null);
  const [aiExplanation, setAiExplanation] = useState<AiExplanation | null>(null);

  const [month, setMonth] = useState<number>(now.getMonth() + 1);
  const [year, setYear] = useState<number>(now.getFullYear());
  const [incomeCop, setIncomeCop] = useState<number>(2500000);
  const [ruleId, setRuleId] = useState<string>('');
  const [items, setItems] = useState<BudgetDraftItem[]>([
    { name: 'Arriendo y servicios', bucket: 'NEEDS', amount_cop: 1100000 },
    { name: 'Mercado y transporte', bucket: 'NEEDS', amount_cop: 450000 },
    { name: 'Salidas y entretenimiento', bucket: 'WANTS', amount_cop: 500000 },
    { name: 'Fondo de emergencia', bucket: 'SAVINGS', amount_cop: 450000 },
  ]);
  const [saving, setSaving] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [rulesRes, budgetsRes] = await Promise.all([
        apiRequest<DistributionRule[] | { items: DistributionRule[] }>('/distribution-rules'),
        apiRequest<BudgetRecord[] | { items: BudgetRecord[] }>('/budgets'),
      ]);
      const rList = Array.isArray(rulesRes) ? rulesRes : rulesRes.items || [];
      const bList = Array.isArray(budgetsRes) ? budgetsRes : budgetsRes.items || [];
      setRules(rList);
      if (rList.length > 0 && !ruleId) {
        setRuleId(rList[0].id);
      }
      setBudgets(bList);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error cargando presupuestos.');
    }
  }, [notify, ruleId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeRule = useMemo(() => rules.find((r) => r.id === ruleId), [rules, ruleId]);

  const totals = useMemo(() => {
    const needs = items
      .filter((i) => i.bucket === 'NEEDS')
      .reduce((acc, i) => acc + (Number(i.amount_cop) || 0), 0);
    const wants = items
      .filter((i) => i.bucket === 'WANTS')
      .reduce((acc, i) => acc + (Number(i.amount_cop) || 0), 0);
    const savings = items
      .filter((i) => i.bucket === 'SAVINGS')
      .reduce((acc, i) => acc + (Number(i.amount_cop) || 0), 0);
    return { needs, wants, savings, total: needs + wants + savings };
  }, [items]);

  const handleCreateBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const created = await apiRequest<BudgetRecord>('/budgets', {
        method: 'POST',
        body: JSON.stringify({
          month,
          year,
          monthly_income_cop: Math.round(incomeCop),
          rule_id: ruleId,
          items: items.map((i) => ({
            ...i,
            amount_cop: Math.round(Number(i.amount_cop) || 0),
          })),
        }),
      });
      setSelectedBudget(created);
      setAiExplanation(null);
      notify('ok', 'Presupuesto en COP guardado correctamente.');
      loadData();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'No se pudo guardar el presupuesto.');
    } finally {
      setSaving(false);
    }
  };

  const handleInspectBudget = async (b: BudgetRecord) => {
    setAiExplanation(null);
    try {
      const detail = await apiRequest<BudgetRecord>(`/budgets/${b.id}`);
      setSelectedBudget(detail);
      try {
        const existingAi = await apiRequest<AiExplanation>(`/budgets/${b.id}/ai-explanation`);
        if (existingAi && existingAi.summary) {
          setAiExplanation(existingAi);
        }
      } catch {
        // Aún no tiene explicación generada
      }
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error consultando presupuesto.');
    }
  };

  const handleGenerateAi = async () => {
    if (!selectedBudget) return;
    setAiLoading(true);
    try {
      const explanation = await apiRequest<AiExplanation>(
        `/budgets/${selectedBudget.id}/ai-explanation`,
        { method: 'POST' }
      );
      setAiExplanation(explanation);
      notify('ok', `Análisis financiero generado (${explanation.source}).`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'No se pudo generar el análisis IA.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Formulario Planificador Mensual COP (HU 4.4) */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6">
        <h2 className="text-lg font-extrabold text-slate-900">
          Planificador de Presupuesto en COP (HU 4.4)
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Calcula tu distribución en pesos colombianos sin errores de redondeo y detecta déficits.
        </p>

        <form onSubmit={handleCreateBudget} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Mes (1-12)</label>
              <input
                type="number"
                min={1}
                max={12}
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Año</label>
              <input
                type="number"
                min={2024}
                max={2035}
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Ingreso Mensual (COP)</label>
              <input
                type="number"
                min={1}
                step={1000}
                value={incomeCop}
                onChange={(e) => setIncomeCop(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Regla de Distribución Porcentual
            </label>
            <select
              value={ruleId}
              onChange={(e) => setRuleId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {rules.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.needs_pct}% Necesidades / {r.wants_pct}% Gustos / {r.savings_pct}% Ahorro)
                </option>
              ))}
            </select>
          </div>

          {/* Vista previa de topes recomendados */}
          {activeRule && (
            <div className="grid grid-cols-3 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <div>
                <span className="text-slate-500">Tope Necesidades ({activeRule.needs_pct}%)</span>
                <p className="font-bold text-slate-900">
                  {formatCOP((incomeCop * activeRule.needs_pct) / 100)}
                </p>
                <p className="text-[11px] text-emerald-700">Asignado: {formatCOP(totals.needs)}</p>
              </div>
              <div>
                <span className="text-slate-500">Tope Gustos ({activeRule.wants_pct}%)</span>
                <p className="font-bold text-slate-900">
                  {formatCOP((incomeCop * activeRule.wants_pct) / 100)}
                </p>
                <p className="text-[11px] text-amber-700">Asignado: {formatCOP(totals.wants)}</p>
              </div>
              <div>
                <span className="text-slate-500">Meta Ahorro ({activeRule.savings_pct}%)</span>
                <p className="font-bold text-slate-900">
                  {formatCOP((incomeCop * activeRule.savings_pct) / 100)}
                </p>
                <p className="text-[11px] text-sky-700">Asignado: {formatCOP(totals.savings)}</p>
              </div>
            </div>
          )}

          {/* Rubros del Presupuesto */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">Rubros planeados</span>
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => [...prev, { name: 'Nuevo rubro', bucket: 'NEEDS', amount_cop: 100000 }])
                }
                className="text-xs font-bold text-emerald-700 underline cursor-pointer"
              >
                + Agregar rubro
              </button>
            </div>

            {items.map((item, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  value={item.name}
                  onChange={(e) => {
                    const copy = [...items];
                    copy[idx] = { ...copy[idx], name: e.target.value };
                    setItems(copy);
                  }}
                  className="col-span-5 px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
                <select
                  value={item.bucket}
                  onChange={(e) => {
                    const copy = [...items];
                    copy[idx] = {
                      ...copy[idx],
                      bucket: e.target.value as 'NEEDS' | 'WANTS' | 'SAVINGS',
                    };
                    setItems(copy);
                  }}
                  className="col-span-4 px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  <option value="NEEDS">Necesidades</option>
                  <option value="WANTS">Gustos</option>
                  <option value="SAVINGS">Ahorro</option>
                </select>
                <input
                  type="number"
                  step={1000}
                  value={item.amount_cop}
                  onChange={(e) => {
                    const copy = [...items];
                    copy[idx] = { ...copy[idx], amount_cop: Number(e.target.value) };
                    setItems(copy);
                  }}
                  className="col-span-3 px-2.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                />
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Guardando...' : `Guardar presupuesto (${formatCOP(totals.total)})`}
          </button>
        </form>
      </div>

      {/* Historial de Presupuestos y Análisis con IA (HU 2.3 & HU 5.2) */}
      <div className="lg:col-span-5 space-y-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <h3 className="text-base font-extrabold text-slate-900">Mis Presupuestos Guardados (HU 2.3)</h3>
          <div className="mt-3 space-y-2">
            {budgets.length === 0 && (
              <p className="text-xs text-slate-500">Aún no tienes presupuestos registrados.</p>
            )}
            {budgets.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => handleInspectBudget(b)}
                className={`w-full text-left p-3 rounded-xl border text-xs flex items-center justify-between transition cursor-pointer ${
                  selectedBudget?.id === b.id
                    ? 'border-emerald-600 bg-emerald-50/70'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div>
                  <p className="font-bold text-slate-900">
                    Periodo {String(b.month).padStart(2, '0')}/{b.year}
                  </p>
                  <p className="text-slate-500">Ingreso: {formatCOP(b.monthly_income_cop)}</p>
                </div>
                <span className="font-bold text-emerald-700">Ver análisis →</span>
              </button>
            ))}
          </div>
        </div>

        {/* Tarjeta Explicación IA (HU 5.2) */}
        {selectedBudget && (
          <div className="bg-slate-900 text-white rounded-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] uppercase tracking-wider font-bold text-emerald-400">
                  Asistente Educativo IA (HU 5.2)
                </p>
                <h4 className="text-base font-extrabold">
                  Diagnóstico {String(selectedBudget.month).padStart(2, '0')}/{selectedBudget.year}
                </h4>
              </div>
              <button
                type="button"
                disabled={aiLoading}
                onClick={handleGenerateAi}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                {aiLoading ? 'Analizando...' : 'Analizar con IA'}
              </button>
            </div>

            {selectedBudget.alerts && selectedBudget.alerts.length > 0 && (
              <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-800 text-xs text-rose-200 space-y-1">
                <p className="font-bold">Alertas de déficit detectadas:</p>
                {selectedBudget.alerts.map((al, i) => (
                  <p key={i}>• {al}</p>
                ))}
              </div>
            )}

            {aiExplanation ? (
              <div className="space-y-3 text-xs">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-emerald-300 font-mono text-[10px]">
                    Motor: {aiExplanation.source}
                  </span>
                </div>
                <p className="text-slate-200 leading-relaxed">{aiExplanation.summary}</p>
                {aiExplanation.recommendations?.length > 0 && (
                  <ul className="space-y-1.5 text-slate-300">
                    {aiExplanation.recommendations.map((rec, i) => (
                      <li key={i} className="bg-slate-800/70 p-2.5 rounded-lg">
                        • {rec}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-[10px] text-slate-400 pt-2 border-t border-slate-800">
                  Aviso legal: Contenido generado con fines exclusivamente educativos financieros; no constituye asesoría de inversión regulada.
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                Haz clic en <strong>Analizar con IA</strong> para recibir recomendaciones personalizadas sobre tu distribución en COP.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 4. SIMULADOR FINANCIERO DE 30 DÍAS (HU 4.1, HU 4.2, HU 4.3)
// ============================================================================

function SimulatorSection({
  onRewardsEarned,
  notify,
}: {
  onRewardsEarned: () => void;
  notify: (type: 'ok' | 'err', text: string) => void;
}) {
  const [scenarios, setScenarios] = useState<SimulationScenario[]>([]);
  const [simulation, setSimulation] = useState<SimulationState | null>(null);
  const [summary, setSummary] = useState<SimulationSummary | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiRequest<SimulationScenario[] | { items: SimulationScenario[] }>('/simulations/scenarios')
      .then((res) => {
        setScenarios(Array.isArray(res) ? res : res.items || []);
      })
      .catch((err) => {
        notify('err', err instanceof Error ? err.message : 'Error cargando escenarios.');
      });
  }, [notify]);

  const startSimulation = async (scenarioId: string) => {
    setLoading(true);
    setSummary(null);
    try {
      const created = await apiRequest<SimulationState>('/simulations', {
        method: 'POST',
        body: JSON.stringify({ scenario_id: scenarioId }),
      });
      setSimulation(created);
      notify('ok', 'Simulación de 30 días iniciada en el Día 1.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'No se pudo iniciar la simulación.');
    } finally {
      setLoading(false);
    }
  };

  const sendDecision = async (choiceValue: string) => {
    if (!simulation) return;
    setLoading(true);
    try {
      const updated = await apiRequest<SimulationState>(
        `/simulations/${simulation.id}/decisions`,
        {
          method: 'POST',
          body: JSON.stringify({
            day: simulation.current_day,
            choice: choiceValue,
          }),
        }
      );
      setSimulation(updated);

      if (updated.current_day > 30 || updated.status === 'COMPLETED' || updated.status === 'FAILED') {
        const finalSummary = await apiRequest<SimulationSummary>(
          `/simulations/${updated.id}/summary`
        );
        setSummary(finalSummary);
        onRewardsEarned();
      }
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error al registrar decisión diaria.');
    } finally {
      setLoading(false);
    }
  };

  const fetchSummary = async () => {
    if (!simulation) return;
    setLoading(true);
    try {
      const res = await apiRequest<SimulationSummary>(`/simulations/${simulation.id}/summary`);
      setSummary(res);
      onRewardsEarned();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Aún no puedes consultar el resumen.');
    } finally {
      setLoading(false);
    }
  };

  const defaultOptions: SimulationChoiceOption[] = [
    { choice: 'SAVE', label: 'Priorizar ahorro y evitar gasto impulsivo' },
    { choice: 'BALANCED', label: 'Mantener gasto moderado planificado' },
    { choice: 'SPEND', label: 'Asumir el gasto inmediato con liquidez/crédito' },
  ];

  const activeOptions =
    simulation?.daily_event?.options && simulation.daily_event.options.length > 0
      ? simulation.daily_event.options
      : defaultOptions;

  return (
    <div className="space-y-6">
      {!simulation ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <h2 className="text-lg font-extrabold text-slate-900">
            Simulador de Decisiones Financieras — 30 Días (HU 4.1)
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Elige un escenario económico y gestiona tu liquidez, ahorro y deuda jornada tras jornada.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-5">
            {scenarios.map((sc, idx) => (
              <div
                key={sc.id}
                className="border border-slate-200 rounded-2xl p-5 flex flex-col justify-between bg-slate-50/50 hover:border-emerald-400 transition"
              >
                <div>
                  <div className="mb-3">
                    <ScenarioIllustration index={idx} />
                  </div>
                  <span className="text-[11px] font-bold uppercase text-amber-700">
                    {sc.difficulty || 'Escenario Mensual'}
                  </span>
                  <h3 className="text-base font-extrabold text-slate-900 mt-1">{sc.title}</h3>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed">{sc.description}</p>
                  {sc.initial_balance_cop !== undefined && (
                    <p className="text-xs font-bold text-emerald-700 mt-3">
                      Liquidez inicial: {formatCOP(sc.initial_balance_cop)}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => startSimulation(sc.id)}
                  className="mt-4 w-full py-2.5 rounded-xl bg-slate-900 hover:bg-emerald-600 text-white text-xs font-bold transition cursor-pointer"
                >
                  Iniciar simulación →
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Barras de Estado en Tiempo Real (HU 4.2) */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <span className="text-xs font-bold uppercase text-emerald-700">
                  Jornada {Math.min(simulation.current_day, 30)} de 30
                </span>
                <h2 className="text-xl font-extrabold text-slate-900">
                  Tablero de Salud Financiera (COP)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSimulation(null);
                  setSummary(null);
                }}
                className="text-xs font-bold text-slate-500 hover:text-slate-900 underline cursor-pointer"
              >
                Cambiar escenario
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4">
              <div
                className={`p-4 rounded-xl border ${
                  simulation.balance_cop < 100000
                    ? 'bg-rose-50 border-rose-300 text-rose-900'
                    : 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                }`}
              >
                <span className="text-xs font-bold uppercase">Liquidez / Balance</span>
                <p className="text-xl font-extrabold mt-1">{formatCOP(simulation.balance_cop)}</p>
                {simulation.balance_cop < 100000 && (
                  <p className="text-[11px] font-bold text-rose-700 mt-1">
                    ¡Alerta de liquidez crítica!
                  </p>
                )}
              </div>

              <div className="p-4 rounded-xl border border-sky-200 bg-sky-50/60 text-sky-950">
                <span className="text-xs font-bold uppercase">Ahorro Acumulado</span>
                <p className="text-xl font-extrabold mt-1">{formatCOP(simulation.savings_cop)}</p>
              </div>

              <div
                className={`p-4 rounded-xl border ${
                  simulation.debt_cop > 500000
                    ? 'bg-amber-50 border-amber-300 text-amber-950'
                    : 'bg-slate-50 border-slate-200 text-slate-900'
                }`}
              >
                <span className="text-xs font-bold uppercase">Deuda Vigente</span>
                <p className="text-xl font-extrabold mt-1">{formatCOP(simulation.debt_cop)}</p>
              </div>
            </div>
          </div>

          {/* Carta del Día o Resumen Final (HU 4.1 / HU 4.3) */}
          {summary ? (
            <div className="bg-slate-900 text-white rounded-2xl p-6 space-y-4">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                Evaluación Final del Mes (HU 4.3)
              </p>
              <h3 className="text-2xl font-extrabold">Puntaje Financiero: {summary.score} / 100</h3>
              <p className="text-sm text-slate-200 leading-relaxed">{summary.diagnosis}</p>
              {summary.xp_earned !== undefined && (
                <p className="text-sm font-bold text-amber-400">
                  Recompensa acreditada: +{summary.xp_earned} XP
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  setSimulation(null);
                  setSummary(null);
                }}
                className="px-5 py-2.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold cursor-pointer"
              >
                Jugar nuevo escenario
              </button>
            </div>
          ) : simulation.current_day <= 30 && simulation.status === 'IN_PROGRESS' ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6">
              <span className="text-xs font-bold uppercase text-amber-700">
                Situación del Día {simulation.current_day}
              </span>
              <h3 className="text-lg font-extrabold text-slate-900 mt-1">
                {simulation.daily_event?.title || `Toma de decisión — Jornada ${simulation.current_day}`}
              </h3>
              <p className="text-sm text-slate-600 mt-2">
                {simulation.daily_event?.description ||
                  'Evalúa el impacto en tu flujo de caja antes de elegir cómo proceder hoy.'}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-5">
                {activeOptions.map((opt, i) => {
                  const val = opt.choice || opt.code || opt.id || `OPTION_${i + 1}`;
                  return (
                    <button
                      key={val}
                      type="button"
                      disabled={loading}
                      onClick={() => sendDecision(val)}
                      className="p-4 rounded-xl border border-slate-200 hover:border-emerald-600 hover:bg-emerald-50/40 text-left transition cursor-pointer disabled:opacity-50"
                    >
                      <p className="text-xs font-extrabold text-slate-900">{opt.label}</p>
                      {opt.description && (
                        <p className="text-[11px] text-slate-500 mt-1">{opt.description}</p>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center">
              <p className="font-bold text-slate-900">Has completado las 30 jornadas.</p>
              <button
                type="button"
                disabled={loading}
                onClick={fetchSummary}
                className="mt-3 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
              >
                Ver diagnóstico y reclamar XP
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 5. GAMIFICACIÓN E INSIGNIAS (HU 2.4, HU 2.5, HU 2.6, HU 2.7)
// ============================================================================

function GamificationSection({ gamification }: { gamification: GamificationSummary }) {
  const [badges, setBadges] = useState<BadgeItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<BadgeItem[] | { items: BadgeItem[] }>('/users/me/badges')
      .then((res) => {
        setBadges(Array.isArray(res) ? res : res.items || []);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <span className="text-xs font-bold uppercase text-emerald-700">Experiencia Total</span>
          <p className="text-3xl font-extrabold text-slate-900 mt-1">{gamification.xp} XP</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <span className="text-xs font-bold uppercase text-sky-700">Nivel Actual</span>
          <p className="text-3xl font-extrabold text-slate-900 mt-1">Nivel {gamification.level}</p>
          <p className="text-xs text-slate-500 mt-1">Avanzas cada 200 XP acumulados</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <span className="text-xs font-bold uppercase text-amber-700">Racha Diaria</span>
          <p className="text-3xl font-extrabold text-slate-900 mt-1">
            {gamification.streak_days ?? 0} días
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-6">
        <h2 className="text-lg font-extrabold text-slate-900">Vitrina de Insignias (HU 2.7)</h2>
        {loading ? (
          <p className="text-xs text-slate-500 mt-3">Cargando insignias...</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
            {badges.map((b, idx) => {
              const unlocked = Boolean(b.unlocked || b.earned || b.unlocked_at);
              return (
                <div
                  key={b.id}
                  className={`p-4 rounded-xl border flex items-center gap-3.5 ${
                    unlocked
                      ? 'bg-amber-50/60 border-amber-300'
                      : 'bg-slate-50 border-slate-200 opacity-70'
                  }`}
                >
                  <BadgeMedallionSVG unlocked={unlocked} index={idx} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-900 truncate">{b.name}</span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                          unlocked ? 'bg-amber-200 text-amber-950' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {unlocked ? 'Desbloqueada' : 'Bloqueada'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1.5">{b.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 6. PERFIL DE USUARIO (HU 2.1, HU 2.2)
// ============================================================================

function ProfileSection({
  user,
  onProfileUpdated,
  notify,
}: {
  user: UserProfile;
  onProfileUpdated: (u: UserProfile) => void;
  notify: (type: 'ok' | 'err', text: string) => void;
}) {
  const [nickname, setNickname] = useState(user.nickname || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const handleUpdateNickname = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await apiRequest<UserProfile>('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ nickname: nickname.trim() }),
      });
      onProfileUpdated({ ...user, ...updated, nickname: nickname.trim() });
      notify('ok', 'Apodo actualizado correctamente.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error actualizando perfil.');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/users/me/password', {
        method: 'PATCH',
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      notify('ok', 'Contraseña actualizada.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'No se pudo cambiar la contraseña.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <form onSubmit={handleUpdateNickname} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <h2 className="text-lg font-extrabold text-slate-900">Identidad del Aprendiz (HU 2.1)</h2>
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Correo electrónico</label>
          <input
            type="text"
            disabled
            value={user.email}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-100 text-slate-500 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Apodo visible</label>
          <input
            type="text"
            required
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
        >
          Guardar cambios
        </button>
      </form>

      <form onSubmit={handleChangePassword} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <h2 className="text-lg font-extrabold text-slate-900">Seguridad y Contraseña (HU 2.2)</h2>
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Contraseña actual</label>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Nueva contraseña</label>
          <input
            type="password"
            required
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
        >
          Actualizar contraseña
        </button>
      </form>
    </div>
  );
}

// ============================================================================
// 7. PANEL DE ADMINISTRACIÓN RBAC (HU 1.3, HU 5.1a, HU 5.1b)
// ============================================================================

function AdminSection({ notify }: { notify: (type: 'ok' | 'err', text: string) => void }) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [ruleName, setRuleName] = useState('Regla Conservadora 60/20/20');
  const [needsPct, setNeedsPct] = useState(60);
  const [wantsPct, setWantsPct] = useState(20);
  const [savingsPct, setSavingsPct] = useState(20);

  const loadUsers = useCallback(async () => {
    try {
      const res = await apiRequest<UserProfile[] | { items: UserProfile[] }>('/admin/users');
      setUsers(Array.isArray(res) ? res : res.items || []);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error listando usuarios.');
    }
  }, [notify]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const toggleRole = async (u: UserProfile) => {
    const nextRole = u.role === 'admin' ? 'player' : 'admin';
    try {
      await apiRequest(`/admin/users/${u.id}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      notify('ok', `Rol de ${u.email} actualizado a ${nextRole}.`);
      loadUsers();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'No se pudo cambiar el rol.');
    }
  };

  const toggleStatus = async (u: UserProfile) => {
    const nextStatus = u.is_active === false;
    try {
      await apiRequest(`/admin/users/${u.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: nextStatus }),
      });
      notify('ok', `Estado de ${u.email} actualizado.`);
      loadUsers();
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'No se pudo actualizar el estado.');
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/admin/distribution-rules', {
        method: 'POST',
        body: JSON.stringify({
          name: ruleName.trim(),
          needs_pct: Number(needsPct),
          wants_pct: Number(wantsPct),
          savings_pct: Number(savingsPct),
        }),
      });
      notify('ok', 'Regla de distribución COP creada.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error creando regla (verifica suma = 100%).');
    }
  };

  return (
    <div className="space-y-6">
      {/* Gestión de Usuarios RBAC (HU 1.3) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 overflow-x-auto">
        <h2 className="text-lg font-extrabold text-slate-900 mb-4">
          Gestión de Usuarios y Roles RBAC (HU 1.3)
        </h2>
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500">
              <th className="py-2.5 px-3">Correo</th>
              <th className="py-2.5 px-3">Apodo</th>
              <th className="py-2.5 px-3">Rol</th>
              <th className="py-2.5 px-3">Estado</th>
              <th className="py-2.5 px-3">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-slate-100">
                <td className="py-2.5 px-3 font-semibold">{u.email}</td>
                <td className="py-2.5 px-3">{u.nickname}</td>
                <td className="py-2.5 px-3">
                  <span className="px-2 py-0.5 rounded bg-slate-100 font-bold">{u.role}</span>
                </td>
                <td className="py-2.5 px-3">
                  {u.is_active === false ? (
                    <span className="text-rose-700 font-bold">Inactivo</span>
                  ) : (
                    <span className="text-emerald-700 font-bold">Activo</span>
                  )}
                </td>
                <td className="py-2.5 px-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => toggleRole(u)}
                    className="px-2.5 py-1 rounded bg-slate-900 text-white font-semibold cursor-pointer"
                  >
                    Cambiar rol
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleStatus(u)}
                    className="px-2.5 py-1 rounded border border-slate-300 font-semibold cursor-pointer"
                  >
                    {u.is_active === false ? 'Activar' : 'Suspender'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Creación de Reglas Porcentuales COP (HU 5.1a) */}
      <form onSubmit={handleCreateRule} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <h3 className="text-base font-extrabold text-slate-900">
          Crear Regla de Distribución Porcentual (HU 5.1a)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input
            type="text"
            required
            value={ruleName}
            onChange={(e) => setRuleName(e.target.value)}
            placeholder="Nombre de la regla"
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
          />
          <input
            type="number"
            value={needsPct}
            onChange={(e) => setNeedsPct(Number(e.target.value))}
            placeholder="% Necesidades"
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
          />
          <input
            type="number"
            value={wantsPct}
            onChange={(e) => setWantsPct(Number(e.target.value))}
            placeholder="% Gustos"
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
          />
          <input
            type="number"
            value={savingsPct}
            onChange={(e) => setSavingsPct(Number(e.target.value))}
            placeholder="% Ahorro"
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
          />
        </div>
        <button
          type="submit"
          className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
        >
          Publicar regla (Suma actual: {needsPct + wantsPct + savingsPct}%)
        </button>
      </form>
    </div>
  );
}

export const FinLearnApp = App;
export default App;