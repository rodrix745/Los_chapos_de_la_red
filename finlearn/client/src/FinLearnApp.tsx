import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';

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

function getInitials(nameOrEmail?: string): string {
  if (!nameOrEmail) return 'FL';
  const clean = nameOrEmail.split('@')[0].trim();
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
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

  let raw: unknown;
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
// TIPOS DE DOMINIO (ALINEADOS CON OPENAPI 3.0.3 Y MOCKUPS)
// ============================================================================

type MainNavKey = 'home' | 'learn' | 'budgets' | 'simulator';
type DrawerTabKey = 'badges' | 'profile' | 'admin';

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
  duration_minutes?: number;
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
  impacts?: string[];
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
    prompt?: string;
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
// ACTIVOS VISUALES DE LOS MOCKUPS (TEXTURAS PICTÓRICAS + MASCOTA STICKER)
// ============================================================================

interface FinLearnAssetOverrides {
  mascotUrl?: string;
  limeTextureUrl?: string;
  oceanTextureUrl?: string;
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

/**
 * Textura pictórica en tonos amarillo-lima-verde bosque (Mockups 01, 02, 03, 05, 07, 08)
 */
function LimePaintTexture({ className = '' }: { className?: string }) {
  if (RUNTIME_ASSETS.limeTextureUrl) {
    return (
      <img
        src={RUNTIME_ASSETS.limeTextureUrl}
        alt=""
        aria-hidden="true"
        className={`object-cover pointer-events-none ${className}`}
      />
    );
  }
  return (
    <svg
      viewBox="0 0 600 600"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`pointer-events-none ${className}`}
    >
      <defs>
        <linearGradient id="fl-lime-base" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#D9F99D" />
          <stop offset="45%" stopColor="#FDE047" />
          <stop offset="100%" stopColor="#65A30D" />
        </linearGradient>
        <radialGradient id="fl-lime-glow" cx="30%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#FEF9C3" stopOpacity="0.85" />
          <stop offset="60%" stopColor="#A3E635" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#15803D" stopOpacity="0.3" />
        </radialGradient>
      </defs>
      <rect width="600" height="600" fill="url(#fl-lime-base)" />
      <rect width="600" height="600" fill="url(#fl-lime-glow)" />
      <path
        d="M-50 180C110 90 270 310 650 140L650 380C320 510 140 310 -50 430Z"
        fill="#EAB308"
        opacity="0.38"
      />
      <path
        d="M-30 390C190 290 380 510 640 330L640 620L-30 620Z"
        fill="#4D7C0F"
        opacity="0.34"
      />
      <path
        d="M80 -20C210 140 120 340 310 620L170 620C20 380 90 160 -20 -20Z"
        fill="#ECFCCB"
        opacity="0.45"
      />
    </svg>
  );
}

/**
 * Textura pictórica en tonos azul-turquesa-esmeralda oceánico (Mockups 04, 06, 07, 08, 09)
 */
function OceanPaintTexture({ className = '' }: { className?: string }) {
  if (RUNTIME_ASSETS.oceanTextureUrl) {
    return (
      <img
        src={RUNTIME_ASSETS.oceanTextureUrl}
        alt=""
        aria-hidden="true"
        className={`object-cover pointer-events-none ${className}`}
      />
    );
  }
  return (
    <svg
      viewBox="0 0 600 600"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`pointer-events-none ${className}`}
    >
      <defs>
        <linearGradient id="fl-ocean-base" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#A5F3FC" />
          <stop offset="48%" stopColor="#0284C7" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>
        <radialGradient id="fl-ocean-swirl" cx="65%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.8" />
          <stop offset="55%" stopColor="#06B6D4" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#064E3B" stopOpacity="0.45" />
        </radialGradient>
      </defs>
      <rect width="600" height="600" fill="url(#fl-ocean-base)" />
      <rect width="600" height="600" fill="url(#fl-ocean-swirl)" />
      <path
        d="M-40 120C160 220 320 40 640 190L640 430C330 270 150 480 -40 360Z"
        fill="#0369A1"
        opacity="0.42"
      />
      <path
        d="M-20 410C180 310 390 520 630 370L630 620L-20 620Z"
        fill="#10B981"
        opacity="0.45"
      />
      <path
        d="M360 -20C280 180 460 360 290 620L430 620C570 380 410 170 490 -20Z"
        fill="#CFFAFE"
        opacity="0.35"
      />
    </svg>
  );
}

/**
 * Barra de progreso horizontal rellena con textura pictórica (Mockups 03, 04, 05, 06, 08, 09)
 */
function PainterlyProgressBar({
  percent,
  variant = 'ocean',
  heightClass = 'h-2.5',
  darkTrack = false,
}: {
  percent: number;
  variant?: 'ocean' | 'lime';
  heightClass?: string;
  darkTrack?: boolean;
}) {
  const safePct = Math.max(4, Math.min(100, Math.round(percent)));
  return (
    <div
      className={`w-full ${heightClass} rounded-full overflow-hidden ${
        darkTrack ? 'bg-[#223422]' : 'bg-[#E3E6DC]'
      }`}
    >
      <div
        className="h-full relative overflow-hidden rounded-full transition-all duration-500"
        style={{ width: `${safePct}%` }}
      >
        {variant === 'ocean' ? (
          <OceanPaintTexture className="absolute inset-0 w-full h-full" />
        ) : (
          <LimePaintTexture className="absolute inset-0 w-full h-full" />
        )}
      </div>
    </div>
  );
}

/**
 * Mascota Loro FinLearn con gafas de sol y contorno blanco tipo sticker
 */
function ParrotMascot({
  className = 'w-36 h-36',
  pose = 'standing',
}: {
  className?: string;
  pose?: 'standing' | 'flying';
}) {
  if (RUNTIME_ASSETS.mascotUrl) {
    return (
      <img
        src={RUNTIME_ASSETS.mascotUrl}
        alt="Mascota FinLearn"
        className={`${className} object-contain drop-shadow-md select-none`}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 200 200"
      className={`${className} drop-shadow-md select-none`}
      aria-label="Mascota FinLearn"
    >
      {/* Contorno blanco tipo sticker */}
      <g stroke="#FFFFFF" strokeWidth="11" strokeLinejoin="round" strokeLinecap="round">
        {pose === 'flying' && (
          <>
            <path d="M84 74C52 54 34 62 32 76C48 86 66 92 84 92Z" fill="#059669" />
            <path d="M116 74C148 54 166 62 168 76C152 86 134 92 116 92Z" fill="#10B981" />
          </>
        )}
        <path
          d="M100 28C122 28 136 46 134 72C133 96 122 118 104 134L78 174L66 166L82 132C70 118 68 92 72 68C76 44 84 28 100 28Z"
          fill="#10B981"
        />
        <polygon points="130,54 152,62 132,74" fill="#FDE68A" />
      </g>

      {/* Alas abiertas en pose flying */}
      {pose === 'flying' && (
        <>
          <path d="M84 74C52 54 34 62 32 76C48 86 66 92 84 92Z" fill="#059669" />
          <path d="M116 74C148 54 166 62 168 76C152 86 134 92 116 92Z" fill="#10B981" />
        </>
      )}

      {/* Plumas de cola */}
      <path d="M84 124L60 172L72 176L94 130Z" fill="#047857" />
      <path d="M92 126L74 178L84 180L102 132Z" fill="#0284C7" />

      {/* Cuerpo */}
      <path
        d="M100 28C122 28 136 46 134 72C133 96 122 118 104 134C84 142 70 122 72 90C74 56 82 28 100 28Z"
        fill="#10B981"
      />
      {/* Pecho amarillo-lima */}
      <path
        d="M110 46C125 50 131 70 127 92C123 112 111 124 100 124C94 106 96 68 110 46Z"
        fill="#BEF264"
      />
      {/* Ala plegada */}
      {pose === 'standing' && (
        <path
          d="M90 68C106 66 116 82 110 106C104 122 88 126 80 112C74 98 78 70 90 68Z"
          fill="#059669"
        />
      )}
      {/* Pico */}
      <path d="M130 52C142 52 150 58 150 65C144 68 136 68 129 65Z" fill="#FDE68A" />
      <path d="M129 65C138 65 144 68 143 73C137 75 131 73 128 70Z" fill="#F59E0B" />
      {/* Gafas de sol oscuras */}
      <rect x="100" y="42" width="32" height="14" rx="6" fill="#0F172A" />
      <line x1="88" y1="48" x2="101" y2="48" stroke="#0F172A" strokeWidth="3.5" strokeLinecap="round" />
      <line x1="106" y1="45" x2="114" y2="52" stroke="#38BDF8" strokeWidth="2" strokeLinecap="round" />
      {/* Patas */}
      <circle cx="102" cy="136" r="5" fill="#FDBA74" />
      <circle cx="114" cy="136" r="5" fill="#FDBA74" />
    </svg>
  );
}

function FinLearnLogo({ dark = false }: { dark?: boolean }) {
  if (RUNTIME_ASSETS.brandUrl) {
    return <img src={RUNTIME_ASSETS.brandUrl} alt="FinLearn" className="h-9 w-auto object-contain" />;
  }
  return (
    <div className="flex items-center gap-2 select-none">
      <ParrotMascot className="w-9 h-9" pose="standing" />
      <span
        className={`text-xl font-extrabold tracking-tight ${
          dark ? 'text-white' : 'text-[#122612]'
        }`}
      >
        FinLearn
      </span>
    </div>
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
  const [activeNav, setActiveNav] = useState<MainNavKey>('home');
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTabKey>('badges');
  const [bootLoading, setBootLoading] = useState<boolean>(() => Boolean(getStoredToken()));
  const [globalToast, setGlobalToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setGlobalToast({ type, text });
    window.setTimeout(() => {
      setGlobalToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const refreshGamificationAndUser = useCallback(async (activeToken: string) => {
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

  const handleClearInitialLesson = useCallback(() => {
    setSelectedLessonId(null);
  }, []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      try {
        const me = await apiRequest<UserProfile>('/users/me', {}, token);
        if (cancelled) return;
        setUser(me);
        try {
          const gam = await apiRequest<GamificationSummary>('/users/me/gamification', {}, token);
          if (cancelled) return;
          setGamification({
            xp: gam.xp ?? me.xp ?? 0,
            level: gam.level ?? me.level ?? 1,
            next_level_xp: gam.next_level_xp,
            streak_days: gam.streak_days ?? gam.current_streak ?? 0,
          });
        } catch {
          if (!cancelled) {
            setGamification({
              xp: me.xp ?? 0,
              level: me.level ?? 1,
              streak_days: 0,
            });
          }
        }
      } catch {
        if (!cancelled) {
          saveStoredToken(null);
          setToken(null);
          setUser(null);
        }
      } finally {
        if (!cancelled) {
          setBootLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleAuthenticated = (newToken: string, loggedUser?: UserProfile) => {
    saveStoredToken(newToken);
    setBootLoading(true);
    setToken(newToken);
    if (loggedUser) {
      setUser(loggedUser);
    }
    setActiveNav('home');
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
      setDrawerOpen(false);
      setActiveNav('home');
    }
  };

  if (bootLoading) {
    return (
      <div className="min-h-screen bg-[#F6F7F2] flex items-center justify-center text-[#122612] font-sans">
        <div className="flex flex-col items-center gap-3">
          <ParrotMascot className="w-16 h-16 animate-bounce" pose="flying" />
          <p className="text-sm font-bold">Cargando tu espacio en FinLearn...</p>
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return <AuthPortal onAuthenticated={handleAuthenticated} />;
  }

  const isDarkSim = activeNav === 'simulator';
  const initials = getInitials(user.nickname || user.email);
  const isAdmin = user.role === 'admin';

  const navLinks: Array<{ key: MainNavKey; label: string }> = [
    { key: 'home', label: 'Inicio' },
    { key: 'learn', label: 'Aprender' },
    { key: 'budgets', label: 'Mi presupuesto' },
    { key: 'simulator', label: 'Simulación' },
  ];

  const openLessonFromHome = (lessonId?: string) => {
    setSelectedLessonId(lessonId || null);
    setActiveNav('learn');
  };

  return (
    <div
      className={`min-h-screen font-sans flex flex-col transition-colors duration-300 ${
        isDarkSim ? 'bg-[#0D190D] text-[#F3F6F1]' : 'bg-[#F6F7F2] text-[#122612]'
      }`}
    >
      {/* Barra Superior Fiel a los Mockups 03 a 09 */}
      <header
        className={`border-b sticky top-0 z-30 transition-colors ${
          isDarkSim
            ? 'bg-[#0D190D]/95 border-[#1E311E]'
            : 'bg-white/95 border-[#E6E8DF]'
        } backdrop-blur-sm`}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-8 min-h-[72px] py-3.5 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              setSelectedLessonId(null);
              setActiveNav('home');
            }}
            className="cursor-pointer focus:outline-none"
          >
            <FinLearnLogo dark={isDarkSim} />
          </button>

          {/* Enlaces Centrales con Subrayado Verde Lima Activo */}
          <nav className="flex items-center gap-5 sm:gap-8 overflow-x-auto">
            {navLinks.map((item) => {
              const active = activeNav === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    if (item.key !== 'learn') setSelectedLessonId(null);
                    setActiveNav(item.key);
                  }}
                  className={`py-1.5 text-xs sm:text-sm font-bold whitespace-nowrap border-b-2 transition cursor-pointer ${
                    active
                      ? isDarkSim
                        ? 'border-[#98E665] text-white'
                        : 'border-[#7ED348] text-[#122612]'
                      : isDarkSim
                      ? 'border-transparent text-[#9FB09F] hover:text-white'
                      : 'border-transparent text-[#4B584B] hover:text-[#122612]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Avatar Circular Pictórico (JD) -> Abre Logros, Perfil y Admin */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              title="Tu perfil, insignias y configuración"
              className="w-10 h-10 rounded-full relative overflow-hidden flex items-center justify-center font-extrabold text-xs text-[#122612] shadow-xs ring-2 ring-white/80 hover:scale-105 transition cursor-pointer"
            >
              <LimePaintTexture className="absolute inset-0 w-full h-full" />
              <span className="relative z-10">{initials}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Notificación Flotante */}
      {globalToast && (
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-8 pt-4">
          <div
            className={`px-4 py-3 rounded-2xl text-xs sm:text-sm font-semibold border flex items-center justify-between ${
              globalToast.type === 'ok'
                ? isDarkSim
                  ? 'bg-[#162B16] border-[#386638] text-[#B8F58E]'
                  : 'bg-[#EEF9E6] border-[#B6E694] text-[#184418]'
                : 'bg-rose-950/90 border-rose-700 text-rose-100'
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

      {/* Vistas Principales */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-8">
        {activeNav === 'home' && (
          <HomeDashboardView
            user={user}
            gamification={gamification}
            onOpenLesson={openLessonFromHome}
            onNavigate={setActiveNav}
            onOpenDrawer={(tab) => {
              setDrawerTab(tab);
              setDrawerOpen(true);
            }}
          />
        )}

        {activeNav === 'learn' && (
          <LearnExperienceView
            initialLessonId={selectedLessonId}
            onClearInitialLesson={handleClearInitialLesson}
            onXpUpdated={() => refreshGamificationAndUser(token)}
            notify={notify}
          />
        )}

        {activeNav === 'budgets' && <BudgetExperienceView notify={notify} />}

        {activeNav === 'simulator' && (
          <SimulatorDarkView
            onRewardsEarned={() => refreshGamificationAndUser(token)}
            notify={notify}
          />
        )}
      </main>

      {/* Panel Deslizable del Avatar (Insignias HU 2.7, Perfil HU 2.1/2.2, Admin RBAC HU 1.3/5.1) */}
      {drawerOpen && (
        <AccountDrawer
          user={user}
          gamification={gamification}
          activeTab={drawerTab}
          setActiveTab={setDrawerTab}
          isAdmin={isAdmin}
          onClose={() => setDrawerOpen(false)}
          onProfileUpdated={(updated) => setUser(updated)}
          onLogout={handleLogout}
          notify={notify}
        />
      )}
    </div>
  );
}

// ============================================================================
// 1. PORTAL DE AUTENTICACIÓN (MOCKUPS 01-login Y 02-register)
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

  const handleSubmit = async (e: FormEvent) => {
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
        setInfoMsg('Cuenta creada con éxito. Ya puedes iniciar sesión.');
        setMode('login');
      } else {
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
            'Si el correo está registrado, generamos un token de recuperación. Ingrésalo abajo con tu nueva clave.'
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
          setInfoMsg('Contraseña actualizada. Inicia sesión ahora.');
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
    <div className="min-h-screen bg-[#F6F7F2] text-[#122612] flex flex-col">
      {/* Cabecera Superior Igual a Mockups 01 y 02 */}
      <header className="bg-white border-b border-[#E6E8DF]">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 py-4 flex items-center justify-between">
          <FinLearnLogo />
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setInfoMsg(null);
              setMode(mode === 'register' ? 'login' : 'register');
            }}
            className="text-xs sm:text-sm font-semibold text-[#122612] underline underline-offset-4 cursor-pointer"
          >
            {mode === 'register' ? 'Ya tengo cuenta' : 'Crear cuenta'}
          </button>
        </div>
      </header>

      {/* Contenedor Centrado de 2 Tarjetas (Mockups 01 y 02) */}
      <div className="flex-1 flex items-center justify-center px-4 sm:px-8 py-10">
        <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">
          {/* Tarjeta Izquierda con Textura Amarillo-Verde y Mascota */}
          <div className="relative rounded-[28px] overflow-hidden p-6 sm:p-7 flex flex-col justify-between min-h-[520px] shadow-xs">
            <LimePaintTexture className="absolute inset-0 w-full h-full" />

            {/* Caja Blanca Superior */}
            <div className="relative z-10 bg-white rounded-3xl p-6 sm:p-7 shadow-xs">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#5A655A] mb-2">
                APRENDE. PRACTICA. AVANZA.
              </p>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-[#122612] leading-[1.1] tracking-tight">
                Tu dinero.
                <br />
                Tu próxima aventura.
              </h2>
              <p className="text-xs sm:text-sm text-[#4B584B] mt-3 leading-relaxed">
                Entiende tus finanzas con lecciones cortas y crea un presupuesto para tu vida
                cotidiana en pesos colombianos.
              </p>
            </div>

            {/* Mascota Central */}
            <div className="relative z-10 my-4 flex justify-center">
              <ParrotMascot
                className="w-40 h-44 sm:w-44 sm:h-48"
                pose={mode === 'register' ? 'flying' : 'standing'}
              />
            </div>

            {/* Caja Blanca Inferior con Pasos 01, 02, 03 */}
            <div className="relative z-10 bg-white rounded-3xl p-5 sm:p-6 shadow-xs space-y-2.5 text-xs sm:text-sm font-semibold text-[#122612]">
              <p>
                <span className="text-[#6F7C6F] font-bold mr-2">01 ·</span>
                Aprende a tu ritmo
              </p>
              <p>
                <span className="text-[#6F7C6F] font-bold mr-2">02 ·</span>
                Practica con ejemplos
              </p>
              <p>
                <span className="text-[#6F7C6F] font-bold mr-2">03 ·</span>
                Guarda tu progreso
              </p>
            </div>
          </div>

          {/* Tarjeta Derecha Blanca con Formulario */}
          <div className="bg-white border border-[#E6E8DF] rounded-[28px] p-7 sm:p-10 flex flex-col justify-center">
            <h1 className="text-3xl sm:text-4xl font-extrabold text-[#122612] tracking-tight">
              {mode === 'login' && 'Qué bueno verte.'}
              {mode === 'register' && 'Crea tu cuenta.'}
              {mode === 'reset' && 'Recupera tu acceso.'}
            </h1>
            <p className="text-sm text-[#5A655A] mt-2 mb-7">
              {mode === 'login' && 'Continúa tu aprendizaje donde lo dejaste.'}
              {mode === 'register' && 'Un solo perfil para tus lecciones y tus planes.'}
              {mode === 'reset' && 'Solicita o confirma tu token de restablecimiento.'}
            </p>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-bold text-[#122612] mb-1.5">
                    Nombre visible
                  </label>
                  <input
                    type="text"
                    required
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="Tu nombre"
                    className="w-full px-4 py-3 rounded-2xl border border-[#DCE0D5] bg-white text-sm focus:outline-none focus:border-[#65A30D]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#122612] mb-1.5">
                  Correo electrónico
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  className="w-full px-4 py-3 rounded-2xl border border-[#DCE0D5] bg-white text-sm focus:outline-none focus:border-[#65A30D]"
                />
              </div>

              {mode !== 'reset' && (
                <div>
                  <label className="block text-xs font-bold text-[#122612] mb-1.5">
                    Contraseña
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Al menos 8 caracteres"
                    className="w-full px-4 py-3 rounded-2xl border border-[#DCE0D5] bg-white text-sm focus:outline-none focus:border-[#65A30D]"
                  />
                </div>
              )}

              {mode === 'reset' && (
                <>
                  <div>
                    <label className="block text-xs font-bold text-[#122612] mb-1.5">
                      Token recibido (déjalo vacío para solicitarlo)
                    </label>
                    <input
                      type="text"
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      placeholder="Pega aquí el token"
                      className="w-full px-4 py-3 rounded-2xl border border-[#DCE0D5] text-sm"
                    />
                  </div>
                  {resetToken.trim() && (
                    <div>
                      <label className="block text-xs font-bold text-[#122612] mb-1.5">
                        Nueva contraseña
                      </label>
                      <input
                        type="password"
                        required
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="w-full px-4 py-3 rounded-2xl border border-[#DCE0D5] text-sm"
                      />
                    </div>
                  )}
                </>
              )}

              {mode === 'login' && (
                <div>
                  <button
                    type="button"
                    onClick={() => setMode('reset')}
                    className="text-xs font-semibold text-[#122612] underline underline-offset-4 cursor-pointer"
                  >
                    ¿Olvidaste tu contraseña?
                  </button>
                </div>
              )}

              {errorMsg && (
                <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                  {errorMsg}
                </div>
              )}

              {infoMsg && (
                <div className="p-3 rounded-2xl bg-[#EEF9E6] border border-[#B6E694] text-[#184418] text-xs font-semibold">
                  {infoMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 rounded-full bg-[#98E665] hover:bg-[#89dc52] text-[#122612] font-extrabold text-sm transition cursor-pointer disabled:opacity-60"
              >
                {loading
                  ? 'Conectando...'
                  : mode === 'login'
                  ? 'Iniciar sesión →'
                  : mode === 'register'
                  ? 'Crear mi cuenta →'
                  : resetToken.trim()
                  ? 'Confirmar nueva clave →'
                  : 'Solicitar recuperación →'}
              </button>
            </form>

            <div className="mt-6 space-y-3">
              {mode === 'login' ? (
                <button
                  type="button"
                  onClick={() => setMode('register')}
                  className="text-xs sm:text-sm font-semibold text-[#122612] underline underline-offset-4 cursor-pointer"
                >
                  ¿Primera vez aquí? Crea tu cuenta
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="text-xs sm:text-sm font-semibold text-[#122612] underline underline-offset-4 cursor-pointer"
                >
                  ¿Ya tienes cuenta? Inicia sesión
                </button>
              )}
              <p className="text-[11px] text-[#7A857A]">
                Conectado a FinLearn API (/api/v1) · Educación financiera en pesos colombianos.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 2. VISTA INICIO / DASHBOARD (MOCKUP 03-home-escritorio)
// ============================================================================

function HomeDashboardView({
  user,
  gamification,
  onOpenLesson,
  onNavigate,
  onOpenDrawer,
}: {
  user: UserProfile;
  gamification: GamificationSummary;
  onOpenLesson: (lessonId?: string) => void;
  onNavigate: (tab: MainNavKey) => void;
  onOpenDrawer: (tab: DrawerTabKey) => void;
}) {
  const [paths, setPaths] = useState<LearningPath[]>([]);
  const [budgetsCount, setBudgetsCount] = useState<number>(0);

  useEffect(() => {
    apiRequest<LearningPath[] | { items: LearningPath[] }>('/learning-paths')
      .then((res) => setPaths(Array.isArray(res) ? res : res.items || []))
      .catch(() => {});

    apiRequest<BudgetRecord[] | { items: BudgetRecord[] }>('/budgets')
      .then((res) => {
        const list = Array.isArray(res) ? res : res.items || [];
        setBudgetsCount(list.length);
      })
      .catch(() => {});
  }, []);

  const allLessons = useMemo(() => {
    const out: LessonSummary[] = [];
    for (const p of paths) {
      if (p.lessons) out.push(...p.lessons);
      if (p.modules) {
        for (const m of p.modules) {
          if (m.lessons) out.push(...m.lessons);
        }
      }
    }
    return out;
  }, [paths]);

  const completedCount = allLessons.filter((l) => l.completed).length;
  const totalCount = allLessons.length || 1;
  const progressPct = Math.round((completedCount / totalCount) * 100);
  const nextLesson = allLessons.find((l) => !l.completed) || allLessons[0];
  const displayName = user.nickname || user.email.split('@')[0];

  return (
    <div className="space-y-7">
      {/* Cabecera de Página (Mockup 03) */}
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#5A655A] mb-2">
          MI INICIO
        </p>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-[#122612] tracking-tight">
          Hola, {displayName}. Vamos a avanzar.
        </h1>
        <p className="text-sm text-[#4B584B] mt-2">
          Aprende algo nuevo y aplícalo a tu próximo presupuesto.
        </p>
      </div>

      {/* Grilla Asimétrica 8 / 4 Columnas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Columna Izquierda (8 cols) */}
        <div className="lg:col-span-8 space-y-5">
          {/* Tarjeta Principal: TU SIGUIENTE PASO */}
          <div className="bg-white border border-[#E6E8DF] rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-6">
            <div className="flex-1 w-full">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#5A655A] mb-2">
                TU SIGUIENTE PASO
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#122612] leading-tight">
                {nextLesson ? nextLesson.title : 'Un presupuesto que sí va contigo.'}
              </h2>
              <p className="text-xs text-[#5A655A] mt-2 mb-4">
                {paths[0]?.title || 'Módulo 1'} · Lección {Math.min(completedCount + 1, totalCount)} de{' '}
                {totalCount} · {nextLesson?.duration_minutes || 2} minutos
              </p>

              <PainterlyProgressBar percent={Math.max(25, progressPct)} variant="ocean" />

              <button
                type="button"
                onClick={() => onOpenLesson(nextLesson?.id)}
                className="mt-6 px-6 py-3 rounded-full bg-[#98E665] hover:bg-[#89dc52] text-[#122612] font-extrabold text-xs sm:text-sm transition cursor-pointer"
              >
                Continuar lección →
              </button>
            </div>

            <div className="shrink-0">
              <ParrotMascot className="w-32 h-36 sm:w-36 sm:h-40" pose="flying" />
            </div>
          </div>

          {/* 2 Tarjetas Medianas: APRENDER y PLANIFICAR */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <button
              type="button"
              onClick={() => onNavigate('learn')}
              className="bg-white border border-[#E6E8DF] hover:border-[#98E665] rounded-3xl p-6 text-left transition cursor-pointer"
            >
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#5A655A] mb-1.5">
                APRENDER
              </p>
              <h3 className="text-lg font-extrabold text-[#122612]">Explora tus rutas →</h3>
              <p className="text-xs text-[#5A655A] mt-1">Ahorro, deuda y presupuesto.</p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('budgets')}
              className="bg-white border border-[#E6E8DF] hover:border-[#98E665] rounded-3xl p-6 text-left transition cursor-pointer"
            >
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#5A655A] mb-1.5">
                PLANIFICAR
              </p>
              <h3 className="text-lg font-extrabold text-[#122612]">Organiza tus ingresos →</h3>
              <p className="text-xs text-[#5A655A] mt-1">Crea tu primer plan mensual.</p>
            </button>
          </div>

          {/* Tarjeta Inferior: Tu semana de aprendizaje */}
          <div className="bg-white border border-[#E6E8DF] rounded-3xl p-6 sm:p-7">
            <h3 className="text-lg font-extrabold text-[#122612]">Tu semana de aprendizaje</h3>
            <p className="text-xs text-[#5A655A] mt-1 mb-4">
              Pequeños pasos que puedes completar hoy.
            </p>

            <div className="space-y-3">
              {allLessons.slice(0, 3).map((lesson) => (
                <button
                  key={lesson.id}
                  type="button"
                  onClick={() => onOpenLesson(lesson.id)}
                  className="w-full text-left p-4 rounded-2xl border border-[#ECEEE6] hover:border-[#98E665] bg-[#FAFBF8] flex items-center justify-between transition cursor-pointer"
                >
                  <div>
                    <p className="text-sm font-extrabold text-[#122612]">{lesson.title} →</p>
                    <p className="text-xs text-[#5A655A] mt-0.5">
                      {lesson.duration_minutes || 2} minutos ·{' '}
                      {lesson.completed ? 'Ya aprendida' : 'Disponible ahora'}
                    </p>
                  </div>
                  <span className="text-xs font-bold text-[#2F6B1E]">
                    +{lesson.xp_reward ?? 50} XP
                  </span>
                </button>
              ))}

              <button
                type="button"
                onClick={() => onNavigate('budgets')}
                className="w-full text-left p-4 rounded-2xl border border-[#ECEEE6] hover:border-[#98E665] bg-[#FAFBF8] flex items-center justify-between transition cursor-pointer"
              >
                <div>
                  <p className="text-sm font-extrabold text-[#122612]">Dale un plan a tu ingreso →</p>
                  <p className="text-xs text-[#5A655A] mt-0.5">
                    3 minutos · Crea tu presupuesto mensual en COP
                  </p>
                </div>
              </button>
            </div>
          </div>
        </div>

        {/* Columna Derecha (4 cols): Tarjeta Pictórica "Tu recorrido" */}
        <div className="lg:col-span-4 relative rounded-[28px] overflow-hidden p-5 shadow-xs">
          <LimePaintTexture className="absolute inset-0 w-full h-full" />

          <div className="relative z-10 bg-white rounded-3xl p-6 space-y-5">
            <h3 className="text-xl font-extrabold text-[#122612]">Tu recorrido</h3>

            <div className="space-y-3 text-xs sm:text-sm">
              <div className="flex items-center justify-between">
                <span className="text-[#5A655A]">Lecciones completadas</span>
                <strong className="text-[#122612]">{completedCount}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#5A655A]">Nivel y experiencia</span>
                <strong className="text-[#122612]">
                  Nivel {gamification.level} · {gamification.xp} XP
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#5A655A]">Planes guardados</span>
                <strong className="text-[#122612]">{budgetsCount}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#5A655A]">Racha activa</span>
                <strong className="text-[#122612]">{gamification.streak_days ?? 0} días</strong>
              </div>
            </div>

            <p className="text-xs text-[#5A655A] leading-relaxed">
              Cada paso cuenta. Sigue aprendiendo a tu ritmo.
            </p>

            <div className="pt-2 border-t border-[#ECEEE6] space-y-2">
              <p className="text-xs font-bold text-[#122612]">Avance de la ruta</p>
              <p className="text-[11px] text-[#5A655A]">
                {completedCount} de {totalCount} lecciones completadas · {progressPct}%
              </p>
              <PainterlyProgressBar percent={progressPct} variant="lime" />
            </div>

            <button
              type="button"
              onClick={() => onOpenDrawer('badges')}
              className="w-full py-2.5 rounded-full border border-[#DCE0D5] hover:border-[#122612] text-xs font-extrabold text-[#122612] transition cursor-pointer"
            >
              Ver mis insignias y logros →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 3. EXPERIENCIA APRENDER: RUTAS -> LECCIÓN -> QUIZ (MOCKUPS 04, 05, 06)
// ============================================================================

function LearnExperienceView({
  initialLessonId,
  onClearInitialLesson,
  onXpUpdated,
  notify,
}: {
  initialLessonId: string | null;
  onClearInitialLesson: () => void;
  onXpUpdated: () => void;
  notify: (type: 'ok' | 'err', text: string) => void;
}) {
  const [step, setStep] = useState<'routes' | 'lesson' | 'quiz'>('routes');
  const [paths, setPaths] = useState<LearningPath[]>([]);
  const [selectedPathTitle, setSelectedPathTitle] = useState<string>('Presupuesto personal');
  const [lessonIndex, setLessonIndex] = useState<number>(1);
  const [lesson, setLesson] = useState<LessonDetail | null>(null);
  const [quiz, setQuiz] = useState<QuizDetail | null>(null);
  const [currentQIndex, setCurrentQIndex] = useState<number>(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [quizResult, setQuizResult] = useState<QuizAttemptResult | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    apiRequest<LearningPath[] | { items: LearningPath[] }>('/learning-paths')
      .then((res) => {
        if (!cancelled) {
          setPaths(Array.isArray(res) ? res : res.items || []);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          notify('err', err instanceof Error ? err.message : 'Error cargando rutas.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [notify]);

  const openLesson = async (lessonId: string, pathTitle?: string, idx?: number) => {
    setSubmitting(true);
    setQuiz(null);
    setQuizResult(null);
    setAnswers({});
    setCurrentQIndex(0);
    try {
      const detail = await apiRequest<LessonDetail>(`/lessons/${lessonId}`);
      setLesson(detail);
      if (pathTitle) setSelectedPathTitle(pathTitle);
      if (idx) setLessonIndex(idx);
      const qId = detail.quiz_id || detail.quiz?.id;
      if (qId) {
        try {
          const qDetail = await apiRequest<QuizDetail>(`/quizzes/${qId}`);
          setQuiz(qDetail);
        } catch {
          setQuiz(null);
        }
      }
      setStep('lesson');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'No se pudo cargar la microlección.');
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (!initialLessonId) return;
    let cancelled = false;
    apiRequest<LessonDetail>(`/lessons/${initialLessonId}`)
      .then(async (detail) => {
        if (cancelled) return;
        setLesson(detail);
        setQuiz(null);
        setQuizResult(null);
        setAnswers({});
        setCurrentQIndex(0);
        const qId = detail.quiz_id || detail.quiz?.id;
        if (qId) {
          try {
            const qDetail = await apiRequest<QuizDetail>(`/quizzes/${qId}`);
            if (!cancelled) setQuiz(qDetail);
          } catch {
            if (!cancelled) setQuiz(null);
          }
        }
        if (!cancelled) setStep('lesson');
      })
      .catch((err) => {
        if (!cancelled) {
          notify('err', err instanceof Error ? err.message : 'No se pudo cargar la microlección.');
        }
      })
      .finally(() => {
        if (!cancelled) onClearInitialLesson();
      });
    return () => {
      cancelled = true;
    };
  }, [initialLessonId, notify, onClearInitialLesson]);

  const handleCompleteAndContinue = async () => {
    if (!lesson) return;
    setSubmitting(true);
    try {
      const res = await apiRequest<{ xp_earned?: number; already_completed?: boolean }>(
        `/lessons/${lesson.id}/complete`,
        { method: 'POST' }
      );
      setLesson({ ...lesson, completed: true });
      onXpUpdated();
      apiRequest<LearningPath[] | { items: LearningPath[] }>('/learning-paths')
        .then((pathsRes) => setPaths(Array.isArray(pathsRes) ? pathsRes : pathsRes.items || []))
        .catch(() => {});
      if (!res.already_completed) {
        notify('ok', `¡Lección completada! +${res.xp_earned ?? 50} XP acreditados.`);
      }
      if (quiz && quiz.questions && quiz.questions.length > 0) {
        setStep('quiz');
      } else {
        setStep('routes');
      }
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error al registrar avance.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckQuiz = async () => {
    if (!quiz) return;
    if (currentQIndex < quiz.questions.length - 1) {
      setCurrentQIndex((prev) => prev + 1);
      return;
    }
    setSubmitting(true);
    try {
      const formatted = Object.keys(answers).map((question_id) => ({
        question_id,
        option_id: answers[question_id],
      }));
      const result = await apiRequest<QuizAttemptResult>(`/quizzes/${quiz.id}/attempts`, {
        method: 'POST',
        body: JSON.stringify({ answers: formatted }),
      });
      setQuizResult(result);
      onXpUpdated();
      notify(
        result.passed ? 'ok' : 'err',
        result.passed
          ? `¡Excelente! Aprobaste con ${result.score}% (+${result.xp_earned ?? 0} XP).`
          : `Obtuviste ${result.score}%. Revisa la explicación para mejorar.`
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error calificando el quiz.');
    } finally {
      setSubmitting(false);
    }
  };

  // --- SUBVISTA C: QUIZ (MOCKUP 06-quiz-escritorio) ---
  if (step === 'quiz' && quiz && lesson) {
    const question = quiz.questions[currentQIndex] || quiz.questions[0];
    const progressPercent = Math.round(((currentQIndex + 1) / quiz.questions.length) * 100);
    const fb = quizResult?.feedback?.find((item) => item.question_id === question.id);

    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setStep('lesson')}
          className="text-xs font-bold text-[#122612] underline underline-offset-4 cursor-pointer"
        >
          ← Volver a la lección
        </button>

        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#5A655A] mb-2">
            PONLO EN PRÁCTICA
          </p>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#122612] tracking-tight">
            Ahora te toca a ti.
          </h1>
          <p className="text-sm text-[#4B584B] mt-1.5">
            Pregunta {currentQIndex + 1} de {quiz.questions.length} · {selectedPathTitle}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Tarjeta Izquierda: Pregunta y Opciones (Mockup 06) */}
          <div className="lg:col-span-8 bg-white border border-[#E6E8DF] rounded-3xl p-6 sm:p-8 space-y-6">
            <PainterlyProgressBar percent={progressPercent} variant="ocean" heightClass="h-2" />

            <h2 className="text-xl sm:text-2xl font-extrabold text-[#122612] leading-snug">
              {question.prompt || question.question_text}
            </h2>

            <div className="space-y-3">
              {question.options.map((opt) => {
                const selected = answers[question.id] === opt.id;
                return (
                  <label
                    key={opt.id}
                    className={`flex items-center gap-3.5 p-4 rounded-2xl border transition cursor-pointer ${
                      selected
                        ? 'bg-[#EEF9E6] border-[#7ED348]'
                        : 'bg-[#F6F7F2]/70 border-[#E6E8DF] hover:border-[#B6C2B6]'
                    }`}
                  >
                    <input
                      type="radio"
                      name={question.id}
                      checked={selected}
                      onChange={() => setAnswers((prev) => ({ ...prev, [question.id]: opt.id }))}
                      className="w-4 h-4 accent-[#4D7C0F]"
                    />
                    <span className="text-sm font-bold text-[#122612]">{opt.text}</span>
                  </label>
                );
              })}
            </div>

            {fb && (
              <div
                className={`p-4 rounded-2xl text-xs sm:text-sm font-semibold border ${
                  fb.is_correct
                    ? 'bg-[#EEF9E6] border-[#B6E694] text-[#184418]'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {fb.is_correct ? '✓ ¡Correcto! ' : '✕ Revisa este concepto: '}
                {fb.explanation}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                disabled={!answers[question.id] || submitting}
                onClick={handleCheckQuiz}
                className={`px-6 py-3 rounded-full text-xs sm:text-sm font-extrabold transition cursor-pointer ${
                  answers[question.id]
                    ? 'bg-[#98E665] hover:bg-[#89dc52] text-[#122612]'
                    : 'bg-[#DCE2D5] text-[#6B766B] cursor-not-allowed'
                }`}
              >
                {submitting
                  ? 'Calificando...'
                  : currentQIndex < quiz.questions.length - 1
                  ? 'Siguiente pregunta →'
                  : 'Comprobar respuesta'}
              </button>

              {quizResult && (
                <button
                  type="button"
                  onClick={() => setStep('routes')}
                  className="px-5 py-3 rounded-full border border-[#DCE0D5] text-xs font-extrabold text-[#122612] cursor-pointer"
                >
                  Volver a mis rutas →
                </button>
              )}
            </div>
          </div>

          {/* Tarjeta Derecha Azul Oceánica: Aprende con cada intento (Mockup 06) */}
          <div className="lg:col-span-4 relative rounded-[28px] overflow-hidden p-6 flex flex-col justify-between min-h-[380px]">
            <OceanPaintTexture className="absolute inset-0 w-full h-full" />
            <div className="relative z-10 bg-white rounded-3xl p-6 shadow-xs">
              <h3 className="text-xl font-extrabold text-[#122612]">Aprende con cada intento</h3>
              <p className="text-xs sm:text-sm text-[#4B584B] mt-2 leading-relaxed">
                Una respuesta es una oportunidad para entender mejor el concepto.
              </p>
            </div>
            <div className="relative z-10 flex justify-center mt-4">
              <ParrotMascot className="w-36 h-40" pose="flying" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- SUBVISTA B: LECTURA DE MICROLECCIÓN (MOCKUP 05-lesson-escritorio) ---
  if (step === 'lesson' && lesson) {
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setStep('routes')}
          className="text-xs font-bold text-[#122612] underline underline-offset-4 cursor-pointer"
        >
          ← Volver a las rutas
        </button>

        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#5A655A] mb-2">
            {selectedPathTitle.toUpperCase()} · LECCIÓN {lessonIndex}
          </p>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#122612] tracking-tight">
            {lesson.title}
          </h1>
          <p className="text-sm text-[#4B584B] mt-1.5">
            {lesson.summary || `Lectura de ${lesson.duration_minutes || 2} minutos`}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Tarjeta Izquierda: Contenido de la Microlección (Mockup 05) */}
          <article className="lg:col-span-8 bg-white border border-[#E6E8DF] rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="text-sm sm:text-base text-[#273427] leading-relaxed whitespace-pre-line">
              {lesson.content}
            </div>

            {/* Tarjetas Visuales 50% / 30% / 20% como en el Mockup 05 */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="relative rounded-2xl overflow-hidden p-3.5 min-h-[168px] flex items-end">
                <LimePaintTexture className="absolute inset-0 w-full h-full" />
                <div className="relative z-10 bg-white rounded-2xl p-4 w-full">
                  <p className="text-2xl font-extrabold text-[#122612]">50%</p>
                  <p className="text-xs font-extrabold text-[#122612] mt-1">Necesidades</p>
                  <p className="text-[11px] text-[#5A655A] mt-1 leading-snug">
                    Vivienda, alimentación y transporte.
                  </p>
                </div>
              </div>

              <div className="relative rounded-2xl overflow-hidden p-3.5 min-h-[168px] flex items-end">
                <OceanPaintTexture className="absolute inset-0 w-full h-full" />
                <div className="relative z-10 bg-white rounded-2xl p-4 w-full">
                  <p className="text-2xl font-extrabold text-[#122612]">30%</p>
                  <p className="text-xs font-extrabold text-[#122612] mt-1">Deseos</p>
                  <p className="text-[11px] text-[#5A655A] mt-1 leading-snug">
                    Planes, gustos y entretenimiento.
                  </p>
                </div>
              </div>

              <div className="relative rounded-2xl overflow-hidden p-3.5 min-h-[168px] flex items-end">
                <LimePaintTexture className="absolute inset-0 w-full h-full" />
                <div className="relative z-10 bg-white rounded-2xl p-4 w-full">
                  <p className="text-2xl font-extrabold text-[#122612]">20%</p>
                  <p className="text-xs font-extrabold text-[#122612] mt-1">Ahorro</p>
                  <p className="text-[11px] text-[#5A655A] mt-1 leading-snug">
                    Metas y tranquilidad para el futuro.
                  </p>
                </div>
              </div>
            </div>

            <PainterlyProgressBar percent={100} variant="ocean" heightClass="h-2" />

            <button
              type="button"
              disabled={submitting}
              onClick={handleCompleteAndContinue}
              className="px-6 py-3.5 rounded-full bg-[#98E665] hover:bg-[#89dc52] text-[#122612] font-extrabold text-xs sm:text-sm transition cursor-pointer"
            >
              {submitting
                ? 'Guardando avance...'
                : quiz
                ? 'Comprobar lo aprendido →'
                : 'Completar microlección ✓'}
            </button>
          </article>

          {/* Tarjeta Derecha Verde Lima: Un consejo a bordo (Mockup 05) */}
          <div className="lg:col-span-4 relative rounded-[28px] overflow-hidden p-6 flex flex-col justify-between min-h-[380px]">
            <LimePaintTexture className="absolute inset-0 w-full h-full" />
            <div className="relative z-10 bg-white rounded-3xl p-6 shadow-xs">
              <h3 className="text-xl font-extrabold text-[#122612]">Un consejo a bordo</h3>
              <p className="text-xs sm:text-sm text-[#4B584B] mt-2 leading-relaxed">
                Tus gastos fijos ya forman parte de las necesidades. No los restes dos veces al
                calcular tu mes en COP.
              </p>
            </div>
            <div className="relative z-10 flex justify-center mt-4">
              <ParrotMascot className="w-36 h-40" pose="standing" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- SUBVISTA A: CATÁLOGO DE RUTAS (MOCKUP 04-routes-escritorio) ---
  return (
    <div className="space-y-7">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#5A655A] mb-2">
          APRENDER
        </p>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-[#122612] tracking-tight">
          Una ruta para cada paso.
        </h1>
        <p className="text-sm text-[#4B584B] mt-2">
          Elige un tema y descubre sus microlecciones.
        </p>
      </div>

      {loading ? (
        <p className="text-sm text-[#5A655A]">Cargando rutas de aprendizaje...</p>
      ) : (
        <div className="space-y-6">
          {paths.map((path, pathIdx) => {
            const moduleLessons = (path.modules || []).reduce<LessonSummary[]>(
              (acc, m) => acc.concat(m.lessons || []),
              []
            );
            const allLessons = [...(path.lessons || []), ...moduleLessons];
            const done = allLessons.filter((l) => l.completed).length;
            const total = allLessons.length || 1;
            const pct = Math.round((done / total) * 100);
            const pathNum = pathIdx + 1 < 10 ? `0${pathIdx + 1}` : `${pathIdx + 1}`;

            return (
              <section
                key={path.id}
                className="bg-white border border-[#E6E8DF] rounded-3xl p-6 sm:p-8 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-xl sm:text-2xl font-extrabold text-[#122612]">
                    {pathNum} · {path.title}
                  </h2>

                  <span className="relative overflow-hidden px-4 py-1.5 rounded-full text-xs font-extrabold text-[#122612]">
                    {pct >= 100 ? (
                      <LimePaintTexture className="absolute inset-0 w-full h-full" />
                    ) : (
                      <OceanPaintTexture className="absolute inset-0 w-full h-full" />
                    )}
                    <span className="relative z-10 bg-white/80 px-2 py-0.5 rounded-full">
                      {pct >= 100 ? '✓ Completada' : '→ En progreso'}
                    </span>
                  </span>
                </div>

                <PainterlyProgressBar percent={Math.max(12, pct)} variant="ocean" heightClass="h-2.5" />

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                  {allLessons.map((item, idx) => (
                    <div
                      key={item.id}
                      className="border border-[#ECEEE6] rounded-2xl p-5 flex flex-col justify-between bg-[#FAFBF8]/70 hover:border-[#98E665] transition"
                    >
                      <div>
                        <span className="relative inline-block overflow-hidden rounded-full px-3 py-1 text-[11px] font-extrabold text-[#122612] mb-3">
                          {item.completed ? (
                            <LimePaintTexture className="absolute inset-0 w-full h-full" />
                          ) : (
                            <OceanPaintTexture className="absolute inset-0 w-full h-full" />
                          )}
                          <span className="relative z-10 bg-white/85 px-2 py-0.5 rounded-full">
                            {item.completed ? '✓ Completada' : '○ Pendiente'}
                          </span>
                        </span>

                        <h3 className="text-base font-extrabold text-[#122612]">{item.title}</h3>
                        <p className="text-xs text-[#5A655A] mt-1">
                          {item.duration_minutes || 2} minutos ·{' '}
                          {item.completed ? 'Completada' : `+${item.xp_reward ?? 50} XP`}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => openLesson(item.id, path.title, idx + 1)}
                        className="mt-5 text-left text-xs font-extrabold text-[#122612] underline underline-offset-4 cursor-pointer"
                      >
                        Abrir microlección →
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 4. MI PRESUPUESTO EN COP + ANÁLISIS IA (MOCKUPS 07-budget Y 08-result)
// ============================================================================

function BudgetExperienceView({
  notify,
}: {
  notify: (type: 'ok' | 'err', text: string) => void;
}) {
  const now = new Date();
  const [viewStep, setViewStep] = useState<'form' | 'result'>('form');
  const [rules, setRules] = useState<DistributionRule[]>([]);
  const [budgets, setBudgets] = useState<BudgetRecord[]>([]);

  // Campos inspirados directamente en Mockup 07-budget-escritorio
  const [incomeCop, setIncomeCop] = useState<number>(2000000);
  const [rentCop, setRentCop] = useState<number>(500000);
  const [transportCop, setTransportCop] = useState<number>(150000);
  const [utilitiesCop, setUtilitiesCop] = useState<number>(100000);
  const [wantsCop, setWantsCop] = useState<number>(0);
  const [savingsGoalCop, setSavingsGoalCop] = useState<number>(400000);
  const [ruleId, setRuleId] = useState<string>('');

  const [savedBudget, setSavedBudget] = useState<BudgetRecord | null>(null);
  const [aiExplanation, setAiExplanation] = useState<AiExplanation | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [aiLoading, setAiLoading] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiRequest<DistributionRule[] | { items: DistributionRule[] }>('/distribution-rules'),
      apiRequest<BudgetRecord[] | { items: BudgetRecord[] }>('/budgets'),
    ])
      .then(([rulesRes, budgetsRes]) => {
        if (cancelled) return;
        const rList = Array.isArray(rulesRes) ? rulesRes : rulesRes.items || [];
        const bList = Array.isArray(budgetsRes) ? budgetsRes : budgetsRes.items || [];
        setRules(rList);
        if (rList.length > 0) {
          setRuleId((prev) => prev || rList[0].id);
        }
        setBudgets(bList);
      })
      .catch((err) => {
        if (!cancelled) {
          notify('err', err instanceof Error ? err.message : 'Error cargando presupuestos.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [notify]);

  const activeRule = useMemo<DistributionRule>(() => {
    return (
      rules.find((r) => r.id === ruleId) || {
        id: ruleId || 'default',
        name: '50 / 30 / 20',
        needs_pct: 50,
        wants_pct: 30,
        savings_pct: 20,
      }
    );
  }, [rules, ruleId]);

  const fixedNeedsTotal = (Number(rentCop) || 0) + (Number(transportCop) || 0) + (Number(utilitiesCop) || 0);
  const needsTarget = Math.round((incomeCop * activeRule.needs_pct) / 100);
  const wantsTarget = Math.round((incomeCop * activeRule.wants_pct) / 100);
  const savingsTarget = Math.round((incomeCop * activeRule.savings_pct) / 100);

  const handleSavePlan = async () => {
    setSaving(true);
    try {
      const safeIncome = Math.max(1, Math.round(Number(incomeCop) || 0));
      const safeRent = Math.max(0, Math.round(Number(rentCop) || 0));
      const safeTransport = Math.max(0, Math.round(Number(transportCop) || 0));
      const safeUtilities = Math.max(0, Math.round(Number(utilitiesCop) || 0));
      const safeWants = Math.max(0, Math.round(Number(wantsCop) || 0));
      const safeSavings = Math.max(0, Math.round(Number(savingsGoalCop) || 0));

      const items: BudgetDraftItem[] = [
        { name: 'Arriendo', bucket: 'NEEDS', amount_cop: safeRent },
        { name: 'Transporte', bucket: 'NEEDS', amount_cop: safeTransport },
        { name: 'Servicios', bucket: 'NEEDS', amount_cop: safeUtilities },
      ];
      if (safeWants > 0) {
        items.push({ name: 'Deseos y entretenimiento', bucket: 'WANTS', amount_cop: safeWants });
      }
      if (safeSavings > 0) {
        items.push({ name: 'Meta de ahorro', bucket: 'SAVINGS', amount_cop: safeSavings });
      }

      const created = await apiRequest<BudgetRecord>('/budgets', {
        method: 'POST',
        body: JSON.stringify({
          month: now.getMonth() + 1,
          year: now.getFullYear(),
          monthly_income_cop: safeIncome,
          ...(activeRule.id !== 'default' ? { rule_id: activeRule.id } : {}),
          items,
        }),
      });
      setSavedBudget(created);
      notify('ok', '¡Plan de presupuesto guardado en PostgreSQL!');
      apiRequest<BudgetRecord[] | { items: BudgetRecord[] }>('/budgets')
        .then((res) => setBudgets(Array.isArray(res) ? res : res.items || []))
        .catch(() => {});
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const existing = budgets.find(
          (b) => b.month === now.getMonth() + 1 && b.year === now.getFullYear()
        );
        if (existing) {
          setSavedBudget(existing);
        }
        notify('err', 'Ya tienes un presupuesto guardado para este mes. Puedes analizarlo con IA.');
      } else {
        notify(
          'err',
          err instanceof Error ? err.message : 'No se pudo guardar el plan de presupuesto.'
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAnalyzeWithAi = async () => {
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();
    let targetBudget =
      savedBudget ||
      budgets.find((b) => b.month === currentMonth && b.year === currentYear) ||
      budgets[0] ||
      null;
    setAiLoading(true);
    try {
      if (!targetBudget) {
        const created = await apiRequest<BudgetRecord>('/budgets', {
          method: 'POST',
          body: JSON.stringify({
            month: currentMonth,
            year: currentYear,
            monthly_income_cop: Math.round(incomeCop),
            ...(activeRule.id !== 'default' ? { rule_id: activeRule.id } : {}),
            items: [
              { name: 'Arriendo', bucket: 'NEEDS', amount_cop: Math.round(rentCop) },
              { name: 'Transporte', bucket: 'NEEDS', amount_cop: Math.round(transportCop) },
              { name: 'Servicios', bucket: 'NEEDS', amount_cop: Math.round(utilitiesCop) },
              { name: 'Meta de ahorro', bucket: 'SAVINGS', amount_cop: Math.round(savingsGoalCop) },
            ],
          }),
        });
        targetBudget = created;
        setSavedBudget(created);
      }

      const aiRes = await apiRequest<AiExplanation>(
        `/budgets/${targetBudget.id}/ai-explanation`,
        { method: 'POST' }
      );
      setAiExplanation(aiRes);
      notify('ok', `Análisis IA generado (${aiRes.source}).`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'No se pudo generar el análisis con IA.');
    } finally {
      setAiLoading(false);
    }
  };

  // --- PANTALLA RESULTADO (MOCKUP 08-result-escritorio) ---
  if (viewStep === 'result') {
    const needsFillPct = needsTarget > 0 ? Math.min(100, Math.round((fixedNeedsTotal / needsTarget) * 100)) : 0;
    const wantsFillPct = wantsTarget > 0 ? Math.min(100, Math.round((wantsCop / wantsTarget) * 100)) : 0;
    const savingsFillPct = savingsTarget > 0 ? Math.min(100, Math.round((savingsGoalCop / savingsTarget) * 100)) : 0;
    const coversFixed = fixedNeedsTotal <= needsTarget;

    return (
      <div className="space-y-7">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#5A655A] mb-2">
            MI PRESUPUESTO
          </p>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#122612] tracking-tight">
            Así se distribuye tu mes.
          </h1>
          <p className="text-sm text-[#4B584B] mt-2">
            Ingreso mensual: {formatCOP(incomeCop)} · Regla {activeRule.needs_pct} /{' '}
            {activeRule.wants_pct} / {activeRule.savings_pct}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Tarjeta Izquierda: Dona 100% + Desglose (Mockup 08) */}
          <div className="lg:col-span-5 bg-white border border-[#E6E8DF] rounded-3xl p-7 space-y-6">
            {/* Gráfico de Dona con Segmentos Pictóricos */}
            <div className="relative w-52 h-52 mx-auto flex items-center justify-center">
              <div
                className="w-full h-full rounded-full"
                style={{
                  background: `conic-gradient(#15803D 0% ${activeRule.needs_pct}%, #0284C7 ${activeRule.needs_pct}% ${
                    activeRule.needs_pct + activeRule.wants_pct
                  }%, #A3E635 ${activeRule.needs_pct + activeRule.wants_pct}% 100%)`,
                }}
              />
              <div className="w-32 h-32 rounded-full bg-white flex flex-col items-center justify-center shadow-inner">
                <span className="text-3xl font-extrabold text-[#122612]">100%</span>
                <span className="text-[11px] text-[#5A655A]">de tu ingreso</span>
              </div>
              <span className="absolute top-3 left-6 bg-white px-2.5 py-0.5 rounded-full text-[11px] font-extrabold shadow-xs">
                {activeRule.wants_pct}%
              </span>
              <span className="absolute top-5 right-3 bg-white px-2.5 py-0.5 rounded-full text-[11px] font-extrabold shadow-xs">
                {activeRule.savings_pct}%
              </span>
              <span className="absolute bottom-2 bg-white px-2.5 py-0.5 rounded-full text-[11px] font-extrabold shadow-xs">
                {activeRule.needs_pct}%
              </span>
            </div>

            <div>
              <h2 className="text-xl font-extrabold text-[#122612] leading-tight">
                Tu dinero,
                <br />
                con un propósito.
              </h2>

              <div className="mt-4 space-y-2 text-xs font-bold">
                <div className="flex items-center gap-3">
                  <span className="px-2.5 py-1 rounded-full bg-[#EEF9E6] text-[#184418]">
                    {activeRule.needs_pct}%
                  </span>
                  <span>Necesidades</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="px-2.5 py-1 rounded-full bg-[#E0F2FE] text-[#075985]">
                    {activeRule.wants_pct}%
                  </span>
                  <span>Deseos</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="px-2.5 py-1 rounded-full bg-[#FEF9C3] text-[#854D0E]">
                    {activeRule.savings_pct}%
                  </span>
                  <span>Ahorro</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <ParrotMascot className="w-20 h-20 shrink-0" pose="flying" />
              <p className="text-xs text-[#5A655A] font-medium">Tu plan ya tiene un rumbo.</p>
            </div>
          </div>

          {/* Tarjeta Derecha: Un vistazo a cada categoría (Mockup 08) */}
          <div className="lg:col-span-7 bg-white border border-[#E6E8DF] rounded-3xl p-7 space-y-6">
            <h2 className="text-xl font-extrabold text-[#122612]">Un vistazo a cada categoría</h2>

            {/* Categoría 1: Necesidades */}
            <div className="space-y-2 pb-4 border-b border-[#ECEEE6]">
              <div className="flex items-center justify-between">
                <span className="text-sm font-extrabold text-[#122612]">
                  Necesidades · {activeRule.needs_pct}%
                </span>
                <span className="text-lg font-extrabold text-[#122612]">
                  {formatCOP(needsTarget)}
                </span>
              </div>
              <PainterlyProgressBar percent={needsFillPct} variant="lime" heightClass="h-2.5" />
              <p className="text-xs text-[#5A655A]">
                Gastos fijos {formatCOP(fixedNeedsTotal)} · Disponible{' '}
                {formatCOP(Math.max(0, needsTarget - fixedNeedsTotal))}
              </p>
            </div>

            {/* Categoría 2: Deseos */}
            <div className="space-y-2 pb-4 border-b border-[#ECEEE6]">
              <div className="flex items-center justify-between">
                <span className="text-sm font-extrabold text-[#122612]">
                  Deseos · {activeRule.wants_pct}%
                </span>
                <span className="text-lg font-extrabold text-[#122612]">
                  {formatCOP(wantsTarget)}
                </span>
              </div>
              <PainterlyProgressBar percent={wantsFillPct} variant="ocean" heightClass="h-2.5" />
              <p className="text-xs text-[#5A655A]">
                Gastos registrados {formatCOP(wantsCop)} · Disponible{' '}
                {formatCOP(Math.max(0, wantsTarget - wantsCop))}
              </p>
            </div>

            {/* Categoría 3: Ahorro */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-extrabold text-[#122612]">
                  Ahorro · {activeRule.savings_pct}%
                </span>
                <span className="text-lg font-extrabold text-[#122612]">
                  {formatCOP(savingsTarget)}
                </span>
              </div>
              <PainterlyProgressBar percent={savingsFillPct} variant="lime" heightClass="h-2.5" />
              <p className="text-xs text-[#5A655A]">
                Meta {formatCOP(savingsGoalCop)} ·{' '}
                {savingsGoalCop >= savingsTarget ? 'Meta alcanzada' : 'Por debajo de la meta sugerida'}
              </p>
            </div>

            {/* Banner Pictórico de Validación (Mockup 08) */}
            <div className="relative rounded-2xl overflow-hidden p-3">
              <LimePaintTexture className="absolute inset-0 w-full h-full" />
              <div className="relative z-10 bg-white rounded-xl px-4 py-3 text-xs sm:text-sm font-semibold text-[#122612]">
                {coversFixed
                  ? '✓ Tu plan cubre los gastos fijos registrados.'
                  : `⚠ Tus gastos fijos superan el tope de Necesidades por ${formatCOP(
                      fixedNeedsTotal - needsTarget
                    )}.`}
              </div>
            </div>

            {/* Botones de Acción + Análisis IA (HU 5.2) */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={saving}
                onClick={handleSavePlan}
                className="px-6 py-3 rounded-full bg-[#98E665] hover:bg-[#89dc52] text-[#122612] font-extrabold text-xs sm:text-sm transition cursor-pointer"
              >
                {saving ? 'Guardando...' : 'Guardar mi plan'}
              </button>

              <button
                type="button"
                onClick={() => setViewStep('form')}
                className="px-6 py-3 rounded-full border border-[#DCE0D5] hover:border-[#122612] text-xs sm:text-sm font-extrabold text-[#122612] transition cursor-pointer"
              >
                Modificar datos
              </button>

              <button
                type="button"
                disabled={aiLoading}
                onClick={handleAnalyzeWithAi}
                className="px-5 py-3 rounded-full bg-[#122612] hover:bg-[#1e3d1e] text-white text-xs sm:text-sm font-extrabold transition cursor-pointer"
              >
                {aiLoading ? 'Analizando con IA...' : 'Explicar con IA ✨'}
              </button>
            </div>

            {/* Resultado de Explicación IA (HU 5.2) */}
            {aiExplanation && (
              <div className="p-5 rounded-2xl bg-[#122612] text-[#F3F6F1] space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold uppercase tracking-wider text-[#98E665]">
                    Análisis Financiero IA ({aiExplanation.source})
                  </span>
                </div>
                <p className="leading-relaxed text-slate-200">{aiExplanation.summary}</p>
                {aiExplanation.recommendations?.length > 0 && (
                  <ul className="space-y-1.5 text-slate-300">
                    {aiExplanation.recommendations.map((rec, i) => (
                      <li key={i}>• {rec}</li>
                    ))}
                  </ul>
                )}
                <p className="text-[10px] text-slate-400 pt-2 border-t border-white/10">
                  Contenido exclusivamente educativo. No constituye asesoría financiera regulada.
                </p>
              </div>
            )}

            <p className="text-[11px] text-[#7A857A]">
              Simulación educativa. Los montos no representan movimientos reales de dinero.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // --- PANTALLA FORMULARIO (MOCKUP 07-budget-escritorio) ---
  return (
    <div className="space-y-7">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#5A655A] mb-2">
          MI PRESUPUESTO
        </p>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-[#122612] tracking-tight">
          Tu ingreso, con un plan.
        </h1>
        <p className="text-sm text-[#4B584B] mt-2">
          Ingresa tus datos y elige cómo distribuirlos. Todos los valores están en pesos
          colombianos.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Tarjeta Izquierda: Formulario COP (Mockup 07) */}
        <div className="lg:col-span-8 bg-white border border-[#E6E8DF] rounded-3xl p-6 sm:p-8 space-y-5">
          <div>
            <label className="block text-xs font-bold text-[#122612] mb-1.5">
              Ingreso neto mensual
            </label>
            <input
              type="number"
              min={1}
              step={10000}
              value={incomeCop}
              onChange={(e) => setIncomeCop(Number(e.target.value))}
              className="w-full px-4 py-3 rounded-2xl border border-[#DCE0D5] text-sm font-semibold focus:outline-none focus:border-[#65A30D]"
            />
          </div>

          <h2 className="text-lg font-extrabold text-[#122612] pt-1">Gastos fijos mensuales</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#122612] mb-1.5">
                Arriendo · Necesidades
              </label>
              <input
                type="number"
                min={0}
                step={10000}
                value={rentCop}
                onChange={(e) => setRentCop(Number(e.target.value))}
                className="w-full px-4 py-3 rounded-2xl border border-[#DCE0D5] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#122612] mb-1.5">
                Transporte · Necesidades
              </label>
              <input
                type="number"
                min={0}
                step={10000}
                value={transportCop}
                onChange={(e) => setTransportCop(Number(e.target.value))}
                className="w-full px-4 py-3 rounded-2xl border border-[#DCE0D5] text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#122612] mb-1.5">
                Servicios · Necesidades
              </label>
              <input
                type="number"
                min={0}
                step={10000}
                value={utilitiesCop}
                onChange={(e) => setUtilitiesCop(Number(e.target.value))}
                className="w-full px-4 py-3 rounded-2xl border border-[#DCE0D5] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#122612] mb-1.5">
                Deseos / Entretenimiento (opcional)
              </label>
              <input
                type="number"
                min={0}
                step={10000}
                value={wantsCop}
                onChange={(e) => setWantsCop(Number(e.target.value))}
                className="w-full px-4 py-3 rounded-2xl border border-[#DCE0D5] text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#122612] mb-1.5">
              Meta de ahorro (opcional)
            </label>
            <input
              type="number"
              min={0}
              step={10000}
              value={savingsGoalCop}
              onChange={(e) => setSavingsGoalCop(Number(e.target.value))}
              className="w-full px-4 py-3 rounded-2xl border border-[#DCE0D5] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#122612] mb-1.5">
              Regla de distribución
            </label>
            <select
              value={ruleId}
              onChange={(e) => setRuleId(e.target.value)}
              className="w-full px-4 py-3 rounded-2xl border border-[#DCE0D5] bg-white text-sm font-semibold"
            >
              {rules.length === 0 && (
                <option value="default">50 / 30 / 20</option>
              )}
              {rules.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.needs_pct} / {r.wants_pct} / {r.savings_pct} — {r.name}
                </option>
              ))}
            </select>
          </div>

          {/* Banner Pictórico Amarillo-Verde (Mockup 07) */}
          <div className="relative rounded-2xl overflow-hidden p-4">
            <LimePaintTexture className="absolute inset-0 w-full h-full" />
            <div className="relative z-10">
              <p className="text-xs sm:text-sm font-extrabold text-[#122612]">
                Necesidades {activeRule.needs_pct}% · Deseos {activeRule.wants_pct}% · Ahorro{' '}
                {activeRule.savings_pct}%
              </p>
              <p className="text-[11px] text-[#273427] mt-0.5">
                Tus gastos fijos se incluyen dentro de su categoría.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setViewStep('result')}
            className="px-6 py-3.5 rounded-full bg-[#98E665] hover:bg-[#89dc52] text-[#122612] font-extrabold text-xs sm:text-sm transition cursor-pointer"
          >
            Calcular mi presupuesto →
          </button>
        </div>

        {/* Tarjeta Derecha Azul Oceánica: Tu mapa financiero (Mockup 07) */}
        <div className="lg:col-span-4 space-y-5">
          <div className="relative rounded-[28px] overflow-hidden p-6 flex flex-col justify-between min-h-[380px]">
            <OceanPaintTexture className="absolute inset-0 w-full h-full" />
            <div className="relative z-10 bg-white rounded-3xl p-6 shadow-xs">
              <h3 className="text-xl font-extrabold text-[#122612]">Tu mapa financiero</h3>
              <p className="text-xs sm:text-sm text-[#4B584B] mt-2 leading-relaxed">
                Crear un presupuesto es decidir qué quieres que haga tu dinero.
              </p>
            </div>
            <div className="relative z-10 flex justify-center mt-4">
              <ParrotMascot className="w-36 h-40" pose="flying" />
            </div>
          </div>

          {/* Historial de planes guardados (HU 2.3) */}
          {budgets.length > 0 && (
            <div className="bg-white border border-[#E6E8DF] rounded-3xl p-5 space-y-2.5">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#5A655A]">
                Planes guardados ({budgets.length})
              </h4>
              {budgets.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setIncomeCop(b.monthly_income_cop);
                    setSavedBudget(b);
                    setViewStep('result');
                  }}
                  className="w-full text-left p-3 rounded-2xl border border-[#ECEEE6] hover:border-[#98E665] text-xs flex items-center justify-between cursor-pointer"
                >
                  <span className="font-bold">
                    Mes {b.month < 10 ? `0${b.month}` : b.month}/{b.year}
                  </span>
                  <span className="font-extrabold text-[#2F6B1E]">
                    {formatCOP(b.monthly_income_cop)} →
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 5. SIMULACIÓN FINANCIERA EN MODO OSCURO (MOCKUP 09-simulation-escritorio)
// ============================================================================

function SimulatorDarkView({
  onRewardsEarned,
  notify,
}: {
  onRewardsEarned: () => void;
  notify: (type: 'ok' | 'err', text: string) => void;
}) {
  const [scenarios, setScenarios] = useState<SimulationScenario[]>([]);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>('');
  const [simulation, setSimulation] = useState<SimulationState | null>(null);
  const [summary, setSummary] = useState<SimulationSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const startScenario = async (scId: string) => {
    setLoading(true);
    setSummary(null);
    try {
      const created = await apiRequest<SimulationState>('/simulations', {
        method: 'POST',
        body: JSON.stringify({ scenario_id: scId }),
      });
      setSimulation(created);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'No se pudo iniciar la simulación.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    apiRequest<SimulationScenario[] | { items: SimulationScenario[] }>('/simulations/scenarios')
      .then((res) => {
        if (cancelled) return null;
        const list = Array.isArray(res) ? res : res.items || [];
        setScenarios(list);
        if (list.length === 0) return null;
        const firstId = list[0].id;
        setSelectedScenarioId(firstId);
        return apiRequest<SimulationState>('/simulations', {
          method: 'POST',
          body: JSON.stringify({ scenario_id: firstId }),
        });
      })
      .then((created) => {
        if (!cancelled && created) {
          setSimulation(created);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          notify('err', err instanceof Error ? err.message : 'Error cargando escenarios.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [notify]);

  const handleDecision = async (choiceCode: string) => {
    if (!simulation) return;
    setLoading(true);
    try {
      const updated = await apiRequest<SimulationState>(
        `/simulations/${simulation.id}/decisions`,
        {
          method: 'POST',
          body: JSON.stringify({
            day: simulation.current_day,
            choice: choiceCode,
          }),
        }
      );
      setSimulation(updated);

      if (
        updated.current_day > 30 ||
        updated.status === 'COMPLETED' ||
        updated.status === 'FAILED'
      ) {
        const finalSummary = await apiRequest<SimulationSummary>(
          `/simulations/${updated.id}/summary`
        );
        setSummary(finalSummary);
        onRewardsEarned();
      }
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error registrando decisión.');
    } finally {
      setLoading(false);
    }
  };

  const activeScenario = scenarios.find((s) => s.id === selectedScenarioId);
  const baseIncome = activeScenario?.initial_balance_cop || 2000000;
  const currentBalance = simulation?.balance_cop ?? baseIncome;
  const currentSavings = simulation?.savings_cop ?? 800000;
  const currentDebt = simulation?.debt_cop ?? 0;
  const wellbeing = simulation?.wellbeing_score ?? 70;
  const estimatedExpenses = Math.max(0, baseIncome - currentBalance);
  const expenseRatio = baseIncome > 0 ? Math.min(100, Math.round((estimatedExpenses / baseIncome) * 100)) : 0;

  const fallbackOptions: SimulationChoiceOption[] = [
    {
      choice: 'SAVE',
      label: 'Sacarlo de tu ingreso / priorizar liquidez',
      description: 'Ajustas tu flujo mensual inmediato para no tocar el ahorro.',
      impacts: ['Liquidez controlada', 'Ahorro protegido'],
    },
    {
      choice: 'BALANCED',
      label: 'Pagarlo recortando gastos variables',
      description: 'Reacomodas el mes y recortas salidas: el gasto se mantiene bajo control.',
      impacts: ['Gasto equilibrado', 'Bienestar -5'],
    },
    {
      choice: 'SPEND',
      label: 'Asumirlo con ahorro o crédito',
      description: 'Cubres el imprevisto de inmediato pero reduces tus reservas.',
      impacts: ['Reserva -COP', 'Deuda / Riesgo'],
    },
  ];

  const options =
    simulation?.daily_event?.options && simulation.daily_event.options.length > 0
      ? simulation.daily_event.options
      : fallbackOptions;

  return (
    <div className="space-y-6">
      {/* Cabecera Oscura (Mockup 09-simulation-escritorio) */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight">
            {activeScenario?.title || 'Un mes, tres imprevistos.'}
          </h1>
          <p className="text-sm text-[#A5B6A5] mt-2">
            Decide de dónde sale el dinero y mira cómo cambia tu mes. Montos en pesos colombianos.
          </p>
        </div>

        {scenarios.length > 1 && (
          <select
            value={selectedScenarioId}
            onChange={(e) => {
              setSelectedScenarioId(e.target.value);
              startScenario(e.target.value);
            }}
            className="px-4 py-2 rounded-full bg-[#152415] border border-[#2A3F2A] text-xs font-bold text-white"
          >
            {scenarios.map((sc) => (
              <option key={sc.id} value={sc.id}>
                Escenario: {sc.title}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Grilla 4 / 8 Columnas (Mockup 09) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Panel Izquierdo Oscuro: "Tu mes" (5 indicadores) */}
        <div className="lg:col-span-4 bg-[#132113] border border-[#243824] rounded-3xl p-5 flex flex-col justify-between space-y-3.5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-extrabold text-white">Tu mes</h2>
              <p className="text-xs text-[#8FA18F]">Así vas en este momento.</p>
            </div>
            <span className="px-3 py-1 rounded-full bg-[#1E311E] border border-[#2F492F] text-[11px] font-bold text-[#D6E5D6]">
              Día {Math.min(simulation?.current_day || 1, 30)} · de 30
            </span>
          </div>

          {/* 1. Ingresos / Liquidez */}
          <div className="p-3.5 rounded-2xl bg-[#101C10] border border-[#223522] flex items-center justify-between">
            <div>
              <p className="text-sm font-extrabold text-white">Liquidez</p>
              <p className="text-[11px] text-[#8FA18F]">Lo que tienes disponible</p>
            </div>
            <span className="px-3 py-1 rounded-full bg-[#1B3A1E] text-[#86EFAC] text-xs font-extrabold">
              +{formatCOP(currentBalance)}
            </span>
          </div>

          {/* 2. Gastos */}
          <div className="p-3.5 rounded-2xl bg-[#101C10] border border-[#223522] space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-extrabold text-white">Gastos</p>
                <p className="text-[11px] text-[#8FA18F]">Lo que has usado este mes</p>
              </div>
              <span className="px-3 py-1 rounded-full bg-[#162C46] text-[#93C5FD] text-xs font-extrabold">
                -{formatCOP(estimatedExpenses)}
              </span>
            </div>
            <PainterlyProgressBar percent={expenseRatio} variant="ocean" heightClass="h-2" darkTrack />
            <div className="flex justify-between text-[10px] text-[#8FA18F]">
              <span>{expenseRatio}%</span>
              <span>de tu base inicial</span>
            </div>
          </div>

          {/* 3. Ahorros */}
          <div className="p-3.5 rounded-2xl bg-[#101C10] border border-[#223522] flex items-center justify-between">
            <div>
              <p className="text-sm font-extrabold text-white">Ahorros</p>
              <p className="text-[11px] text-[#8FA18F]">Tu fondo guardado</p>
            </div>
            <span className="px-3 py-1 rounded-full bg-[#1E2E1E] text-white text-xs font-extrabold">
              {formatCOP(currentSavings)}
            </span>
          </div>

          {/* 4. Deuda / Inversión */}
          <div className="p-3.5 rounded-2xl bg-[#101C10] border border-[#223522] flex items-center justify-between">
            <div>
              <p className="text-sm font-extrabold text-white">Deuda vigente</p>
              <p className="text-[11px] text-[#8FA18F]">Compromisos acumulados</p>
            </div>
            <span className="px-3 py-1 rounded-full bg-[#98E665] text-[#122612] text-xs font-extrabold">
              {formatCOP(currentDebt)}
            </span>
          </div>

          {/* 5. Diversión / Bienestar */}
          <div className="p-3.5 rounded-2xl bg-[#101C10] border border-[#223522] space-y-2">
            <div>
              <p className="text-sm font-extrabold text-white">Bienestar</p>
              <p className="text-[11px] text-[#8FA18F]">Qué tan bien la estás pasando</p>
            </div>
            <PainterlyProgressBar percent={wellbeing} variant="lime" heightClass="h-2" darkTrack />
            <div className="flex justify-between text-[10px] text-[#8FA18F]">
              <span>Bajo</span>
              <span>{wellbeing}%</span>
            </div>
          </div>

          <div className="pt-1 flex items-center justify-between text-xs font-extrabold">
            <span className="text-[#A5B6A5]">Te queda del mes</span>
            <span className="text-white">+{formatCOP(currentBalance)}</span>
          </div>
        </div>

        {/* Panel Derecho: Marco con Textura Azul Oceánica + Evento + Opciones A, B, C (Mockup 09) */}
        <div className="lg:col-span-8 relative rounded-3xl overflow-hidden p-5 sm:p-6 flex flex-col justify-between">
          <OceanPaintTexture className="absolute inset-0 w-full h-full" />

          {summary ? (
            <div className="relative z-10 bg-[#101C10]/95 border border-[#284228] rounded-3xl p-7 my-auto space-y-4">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#98E665]">
                Resumen Final de los 30 Días (HU 4.3)
              </p>
              <h3 className="text-3xl font-extrabold text-white">
                Puntaje Financiero: {summary.score} / 100
              </h3>
              <p className="text-sm text-[#D6E5D6] leading-relaxed">{summary.diagnosis}</p>
              {summary.xp_earned !== undefined && (
                <p className="text-sm font-extrabold text-[#FDE047]">
                  Recompensa ganada: +{summary.xp_earned} XP
                </p>
              )}
              <button
                type="button"
                onClick={() => selectedScenarioId && startScenario(selectedScenarioId)}
                className="px-6 py-3 rounded-full bg-[#98E665] text-[#122612] text-xs font-extrabold cursor-pointer"
              >
                Jugar de nuevo →
              </button>
            </div>
          ) : (
            <div className="relative z-10 space-y-4 flex-1 flex flex-col justify-between">
              {/* Fila Superior: Loro + Tarjeta Oscura del Evento */}
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <ParrotMascot className="w-28 h-32 shrink-0" pose="flying" />

                <div className="flex-1 bg-[#122012]/95 border border-[#284228] rounded-3xl p-5 sm:p-6">
                  <h3 className="text-xl sm:text-2xl font-extrabold text-white">
                    {simulation?.daily_event?.title ||
                      `Situación financiera — Día ${simulation?.current_day || 1}`}
                  </h3>
                  <p className="text-xs sm:text-sm text-[#C7D6C7] mt-1.5 leading-relaxed">
                    {simulation?.daily_event?.description ||
                      'Se presenta un gasto inesperado en tu mes. Evalúa el impacto en tu liquidez y ahorro antes de decidir.'}
                  </p>
                  <div className="mt-3 px-4 py-2 rounded-xl bg-[#192B19] text-xs font-semibold text-[#D6E5D6]">
                    {simulation?.daily_event?.prompt || '¿De dónde sacas la plata? Elige una opción.'}
                  </div>
                </div>
              </div>

              {/* Caja Oscura con Opciones A, B, C */}
              <div className="bg-[#122012]/95 border border-[#284228] rounded-3xl p-4 sm:p-5 space-y-3">
                {options.map((opt, idx) => {
                  const letter = ['A', 'B', 'C', 'D'][idx] || 'A';
                  const choiceCode = opt.choice || opt.code || opt.id || `OPTION_${idx + 1}`;
                  return (
                    <button
                      key={choiceCode}
                      type="button"
                      disabled={loading || !simulation}
                      onClick={() => handleDecision(choiceCode)}
                      className="w-full text-left p-4 rounded-2xl bg-[#101C10] hover:bg-[#192D19] border border-[#253B25] hover:border-[#98E665] transition flex items-start gap-4 cursor-pointer disabled:opacity-50"
                    >
                      <span className="w-8 h-8 rounded-full bg-[#98E665] text-[#122612] font-extrabold text-xs flex items-center justify-center shrink-0 mt-0.5">
                        {letter}
                      </span>
                      <div className="flex-1">
                        <p className="text-sm font-extrabold text-white">{opt.label}</p>
                        {opt.description && (
                          <p className="text-xs text-[#9FB09F] mt-0.5">{opt.description}</p>
                        )}
                        {opt.impacts && opt.impacts.length > 0 && (
                          <div className="flex flex-wrap gap-2 mt-2">
                            {opt.impacts.map((imp, i) => (
                              <span
                                key={i}
                                className="px-2.5 py-0.5 rounded-full bg-[#172B44] text-[#93C5FD] text-[10px] font-bold"
                              >
                                {imp}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Pie de Tarjeta: Indicadores y Botón Reiniciar */}
              <div className="flex items-center justify-between pt-1">
                <div className="flex items-center gap-2">
                  {[1, 2, 3].map((stepDot) => (
                    <span
                      key={stepDot}
                      className={`h-1.5 w-7 rounded-full ${
                        (simulation?.current_day || 1) >= stepDot * 10
                          ? 'bg-[#122612]'
                          : 'bg-white/70'
                      }`}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  disabled={loading || !selectedScenarioId}
                  onClick={() => selectedScenarioId && startScenario(selectedScenarioId)}
                  className="px-6 py-2.5 rounded-full bg-[#122012] hover:bg-[#1c331c] text-white text-xs font-extrabold transition cursor-pointer"
                >
                  Reiniciar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <p className="text-[11px] text-[#7F917F]">
        Simulación educativa. Los montos no representan movimientos reales de dinero.
      </p>
    </div>
  );
}

// ============================================================================
// 6. PANEL DEL AVATAR: INSIGNIAS (HU 2.7), PERFIL (HU 2.1/2.2) Y ADMIN (RBAC)
// ============================================================================

function AccountDrawer({
  user,
  gamification,
  activeTab,
  setActiveTab,
  isAdmin,
  onClose,
  onProfileUpdated,
  onLogout,
  notify,
}: {
  user: UserProfile;
  gamification: GamificationSummary;
  activeTab: DrawerTabKey;
  setActiveTab: (t: DrawerTabKey) => void;
  isAdmin: boolean;
  onClose: () => void;
  onProfileUpdated: (u: UserProfile) => void;
  onLogout: () => void;
  notify: (type: 'ok' | 'err', text: string) => void;
}) {
  const [badges, setBadges] = useState<BadgeItem[]>([]);
  const [nickname, setNickname] = useState(user.nickname || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [adminUsers, setAdminUsers] = useState<UserProfile[]>([]);

  useEffect(() => {
    apiRequest<BadgeItem[] | { items: BadgeItem[] }>('/users/me/badges')
      .then((res) => setBadges(Array.isArray(res) ? res : res.items || []))
      .catch(() => {});

    if (isAdmin) {
      apiRequest<UserProfile[] | { items: UserProfile[] }>('/admin/users')
        .then((res) => setAdminUsers(Array.isArray(res) ? res : res.items || []))
        .catch(() => {});
    }
  }, [isAdmin]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const updated = await apiRequest<UserProfile>('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ nickname: nickname.trim() }),
      });
      onProfileUpdated({ ...user, ...updated, nickname: nickname.trim() });
      notify('ok', 'Nombre visible actualizado.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error actualizando perfil.');
    }
  };

  const handleSavePassword = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/users/me/password', {
        method: 'PATCH',
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      notify('ok', 'Contraseña actualizada.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'No se pudo cambiar la contraseña.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-end">
      <div className="w-full max-w-lg bg-[#F6F7F2] text-[#122612] h-full overflow-y-auto p-6 sm:p-8 flex flex-col justify-between shadow-2xl">
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#5A655A]">
                CUENTA Y PROGRESO
              </p>
              <h2 className="text-2xl font-extrabold">{user.nickname || user.email}</h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full bg-white border border-[#DCE0D5] text-xs font-extrabold cursor-pointer"
            >
              Cerrar ✕
            </button>
          </div>

          {/* Pestañas Internas */}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('badges')}
              className={`px-4 py-2 rounded-full text-xs font-extrabold cursor-pointer ${
                activeTab === 'badges'
                  ? 'bg-[#98E665] text-[#122612]'
                  : 'bg-white border border-[#DCE0D5]'
              }`}
            >
              Logros e Insignias
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`px-4 py-2 rounded-full text-xs font-extrabold cursor-pointer ${
                activeTab === 'profile'
                  ? 'bg-[#98E665] text-[#122612]'
                  : 'bg-white border border-[#DCE0D5]'
              }`}
            >
              Mi Perfil
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className={`px-4 py-2 rounded-full text-xs font-extrabold cursor-pointer ${
                  activeTab === 'admin'
                    ? 'bg-[#98E665] text-[#122612]'
                    : 'bg-white border border-[#DCE0D5]'
                }`}
              >
                Admin RBAC
              </button>
            )}
          </div>

          {/* Contenido Tab Insignias */}
          {activeTab === 'badges' && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-white border border-[#E6E8DF] rounded-2xl p-4">
                  <p className="text-[11px] text-[#5A655A]">Nivel</p>
                  <p className="text-xl font-extrabold">{gamification.level}</p>
                </div>
                <div className="bg-white border border-[#E6E8DF] rounded-2xl p-4">
                  <p className="text-[11px] text-[#5A655A]">Experiencia</p>
                  <p className="text-xl font-extrabold">{gamification.xp} XP</p>
                </div>
                <div className="bg-white border border-[#E6E8DF] rounded-2xl p-4">
                  <p className="text-[11px] text-[#5A655A]">Racha</p>
                  <p className="text-xl font-extrabold">{gamification.streak_days ?? 0}d</p>
                </div>
              </div>

              <div className="space-y-2.5">
                {badges.map((b) => {
                  const unlocked = Boolean(b.unlocked || b.earned || b.unlocked_at);
                  return (
                    <div
                      key={b.id}
                      className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
                        unlocked
                          ? 'bg-white border-[#98E665]'
                          : 'bg-white/60 border-[#E6E8DF] opacity-65'
                      }`}
                    >
                      <div>
                        <p className="text-sm font-extrabold">{b.name}</p>
                        <p className="text-xs text-[#5A655A] mt-0.5">{b.description}</p>
                      </div>
                      <span
                        className={`px-3 py-1 rounded-full text-[10px] font-extrabold shrink-0 ${
                          unlocked
                            ? 'bg-[#98E665] text-[#122612]'
                            : 'bg-[#E6E8DF] text-[#5A655A]'
                        }`}
                      >
                        {unlocked ? 'Desbloqueada' : 'Bloqueada'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Contenido Tab Perfil */}
          {activeTab === 'profile' && (
            <div className="space-y-5">
              <form
                onSubmit={handleSaveProfile}
                className="bg-white border border-[#E6E8DF] rounded-3xl p-5 space-y-3"
              >
                <h3 className="text-sm font-extrabold">Identidad (HU 2.1)</h3>
                <input
                  type="text"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-2xl border border-[#DCE0D5] text-sm"
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-full bg-[#98E665] text-xs font-extrabold cursor-pointer"
                >
                  Guardar apodo
                </button>
              </form>

              <form
                onSubmit={handleSavePassword}
                className="bg-white border border-[#E6E8DF] rounded-3xl p-5 space-y-3"
              >
                <h3 className="text-sm font-extrabold">Cambiar contraseña (HU 2.2)</h3>
                <input
                  type="password"
                  required
                  placeholder="Contraseña actual"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-2xl border border-[#DCE0D5] text-sm"
                />
                <input
                  type="password"
                  required
                  placeholder="Nueva contraseña"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-2xl border border-[#DCE0D5] text-sm"
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-full bg-[#122612] text-white text-xs font-extrabold cursor-pointer"
                >
                  Actualizar clave
                </button>
              </form>
            </div>
          )}

          {/* Contenido Tab Admin RBAC */}
          {activeTab === 'admin' && isAdmin && (
            <div className="bg-white border border-[#E6E8DF] rounded-3xl p-5 space-y-3">
              <h3 className="text-sm font-extrabold">Usuarios registrados ({adminUsers.length})</h3>
              {adminUsers.map((u) => (
                <div
                  key={u.id}
                  className="p-3 rounded-2xl border border-[#ECEEE6] flex items-center justify-between text-xs"
                >
                  <div>
                    <p className="font-bold">{u.email}</p>
                    <p className="text-[#5A655A]">Rol: {u.role}</p>
                  </div>
                  <span className="font-bold text-[#2F6B1E]">
                    {u.is_active === false ? 'Inactivo' : 'Activo'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="mt-8 w-full py-3 rounded-full border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-extrabold cursor-pointer"
        >
          Cerrar sesión
        </button>
      </div>
    </div>
  );
}

export const FinLearnApp = App;
export default App;
