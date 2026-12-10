import React, { createContext, useContext, useState, useEffect } from 'react';
import { clearOfflineCache, recordLastSyncTimestamp } from '../utils/offlineStorage';
import { supabase, isSupabaseConfigured } from '../utils/supabaseClient';
import { getApiBaseUrl } from '../config/apiConfig';
import { normalizeUserRole } from '../utils/roleRouting';

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'PATIENT' | 'DRIVER' | 'ADMIN_HOSPITAL' | 'SUPER_ADMIN' | 'OPERATOR_ADMIN' | 'DOCTOR';
  phone?: string;
  isEmailVerified?: boolean;
  isPhoneVerified?: boolean;
  verificationMethod?: string;
  isDemoSession?: boolean;
  isGuestSession?: boolean;
  updatedAt?: string;
  doctorProfile?: {
    id: string;
    userId?: string;
    hospitalId: string;
    name: string;
    specialization: string;
    qualifications?: string;
    registrationNumber: string;
    registrationAuthority?: string;
    experienceYears: number;
    consultationFee: number;
    languagesSpoken?: string[];
    clinicAddress?: string;
    bio?: string;
    verificationStatus: string;
    bookingEnabled: boolean;
    isActive: boolean;
    isAvailable?: boolean;
    defaultSlotDuration: number;
    hospital?: {
      id: string;
      name: string;
      address: string;
      contactNumber?: string;
    };
  } | null;
  patientProfile?: {
    bloodGroup?: string;
    bloodGroupProvenance?: string;
    allergies?: string;
    allergiesProvenance?: string;
    medicalConditions?: string;
    medicalConditionsProvenance?: string;
    currentMedications?: string;
    medicationsProvenance?: string;
    organDonorStatus?: string;
    preferredHospital?: string;
    consentEmergencySharing?: boolean;
    emergencyAccessToken?: string;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    medicalNotes?: string;
    updatedAt?: string;
  } | null;
  driverProfile?: {
    id: string;
    licenseNumber: string;
    licenseExpiry?: string;
    verificationState: string;
    membershipStatus: string;
    isDispatchEligible: boolean;
    hospitalId?: string;
    operatorId?: string;
  };
  managedOperator?: {
    id: string;
    name: string;
    city: string;
    state: string;
    verificationState: string;
  };
  ambulance?: {
    id: string;
    vehicleNumber: string;
    ambulanceType: 'BASIC_LIFE_SUPPORT' | 'ADVANCED_LIFE_SUPPORT' | 'OXYGEN_SUPPORT';
    isAvailable: boolean;
    currentLat: number;
    currentLng: number;
    licenseNumber?: string;
    licenseDoc?: string;
    registrationDoc?: string;
    verificationStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
    verificationState?: string;
  };
  hospital?: {
    id: string;
    name: string;
    address: string;
    contactNumber: string;
    lat: number;
    lng: number;
    availableBeds: number;
    verificationState?: string;
  };
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (token: string, user: User) => void;
  logout: () => Promise<void>;
  updateUser: (updatedUser: Partial<User>) => void;
  refreshUser: () => Promise<User | null>;
  apiFetch: (
    endpoint: string,
    options?: RequestInit & { timeoutMs?: number; skipRetry?: boolean }
  ) => Promise<any>;
  syncSupabaseSession: (supabaseAccessToken: string, metadata?: any) => Promise<User>;
  demoModeEnabled: boolean;
  loginAsDemo: (role: 'PATIENT' | 'DRIVER') => Promise<User>;
  loginAsGuest: (role?: 'PATIENT' | 'ADMIN_HOSPITAL' | 'DOCTOR') => Promise<User>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Deduplicate concurrent refresh & /auth/me requests across React StrictMode double-mounts
let inFlightRefreshPromise: Promise<{ token: string; user: User } | null> | null = null;
let inFlightMePromise: Promise<User | null> | null = null;
// Monotonic epoch prevents in-flight refresh/restore calls from resurrecting state cleared by logout()
let currentAuthEpoch = 0;

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('lifelink_token'));
  const [user, setUser] = useState<User | null>(() => {
    try {
      const saved = localStorage.getItem('lifelink_user');
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      return parsed && typeof parsed === 'object'
        ? { ...parsed, role: normalizeUserRole(parsed.role) as User['role'] }
        : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);
  const [demoModeEnabled, setDemoModeEnabled] = useState(false);
  const suppressSupabaseSignOutUntilRef = React.useRef<number>(0);

  const API_URL = getApiBaseUrl();

  const isBrowserFetchNetworkError = (err: unknown): boolean => {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    return (
      msg.includes('failed to fetch') ||
      msg.includes('networkerror') ||
      msg.includes('load failed') ||
      msg.includes('network request failed')
    );
  };

  const syncSupabaseSession = async (supabaseAccessToken: string, metadata?: any): Promise<User> => {
    const syncInit: RequestInit = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${supabaseAccessToken}`,
      },
      body: JSON.stringify(metadata || {}),
      credentials: 'include',
    };

    const primaryUrl = `${API_URL}/auth/supabase/sync`;
    let res: Response;
    try {
      res = await fetch(primaryUrl, syncInit);
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      console.error(`[syncSupabaseSession] Network error reaching ${primaryUrl}:`, err);
      if (isBrowserFetchNetworkError(err) && API_URL !== '/api') {
        const fallbackUrl = '/api/auth/supabase/sync';
        try {
          res = await fetch(fallbackUrl, syncInit);
        } catch (fallbackErr: unknown) {
          const fbMsg = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
          console.error(`[syncSupabaseSession] Fallback network error reaching ${fallbackUrl}:`, fallbackErr);
          const networkError: any = new Error(
            `${fbMsg} (${primaryUrl} and ${fallbackUrl} unreachable — verify the backend server is running and CORS/VITE_API_URL are configured).`,
          );
          networkError.isNetworkError = true;
          networkError.cause = fallbackErr;
          throw networkError;
        }
      } else if (isBrowserFetchNetworkError(err)) {
        const networkError: any = new Error(
          `${rawMsg} (${primaryUrl} unreachable — verify the backend server is running and CORS/VITE_API_URL are configured).`,
        );
        networkError.isNetworkError = true;
        networkError.cause = err;
        throw networkError;
      } else {
        throw err;
      }
    }

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.message || 'Failed to synchronize user session with LifeLink.');
    }

    const data = await res.json();
    persistSessionState(data.token, data.user);
    return {
      ...data.user,
      role: normalizeUserRole(data.user?.role) as User['role'],
    };
  };

  const persistSessionState = (nextToken: string, nextUser: User) => {
    const normalizedUser = {
      ...nextUser,
      role: normalizeUserRole(nextUser?.role) as User['role'],
    };
    localStorage.setItem('lifelink_token', nextToken);
    localStorage.setItem('lifelink_user', JSON.stringify(normalizedUser));
    setToken(nextToken);
    setUser(normalizedUser);
  };

  const clearSessionState = () => {
    currentAuthEpoch += 1;
    inFlightRefreshPromise = null;
    inFlightMePromise = null;
    clearOfflineCache();
    localStorage.removeItem('lifelink_token');
    localStorage.removeItem('lifelink_user');
    try {
      sessionStorage.removeItem('nani_session_id');
    } catch {
      // Ignore storage access restrictions
    }
    setToken(null);
    setUser(null);
  };

  // Validate active token and fetch full up-to-date user/profile from backend
  const refreshUser = async (overrideToken?: string): Promise<User | null> => {
    const activeToken = overrideToken || token || localStorage.getItem('lifelink_token');
    if (!activeToken) return null;
    const startedEpoch = currentAuthEpoch;

    if (!inFlightMePromise) {
      inFlightMePromise = (async () => {
        try {
          const res = await fetch(`${API_URL}/auth/me`, {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${activeToken}`,
              'Content-Type': 'application/json',
            },
            credentials: 'include',
          });
          if (currentAuthEpoch !== startedEpoch) {
            return null;
          }
          if (res.ok) {
            const data = await res.json();
            if (data?.user && currentAuthEpoch === startedEpoch) {
              persistSessionState(activeToken, data.user);
              return data.user as User;
            }
          } else if (res.status === 401 || res.status === 403) {
            return null;
          }
          return null;
        } catch {
          return null;
        } finally {
          inFlightMePromise = null;
        }
      })();
    }

    return inFlightMePromise;
  };

  // Silent deduplicated refresh session restore
  const refreshSession = async (): Promise<string | null> => {
    const startedEpoch = currentAuthEpoch;
    if (!inFlightRefreshPromise) {
      inFlightRefreshPromise = (async () => {
        try {
          const response = await fetch(`${API_URL}/auth/refresh`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
          });
          if (response.ok) {
            const data = await response.json();
            if (data?.token && data?.user) {
              return { token: data.token as string, user: data.user as User };
            }
          }
          return null;
        } catch (err) {
          console.error('Silent refresh failed:', err);
          return null;
        } finally {
          inFlightRefreshPromise = null;
        }
      })();
    }

    const rotated = await inFlightRefreshPromise;
    if (currentAuthEpoch !== startedEpoch) {
      return null;
    }
    if (rotated) {
      persistSessionState(rotated.token, rotated.user);
      return rotated.token;
    }

    // Fallback: verify whether an existing localStorage token is still valid via /auth/me
    const existingToken = localStorage.getItem('lifelink_token');
    if (existingToken) {
      const freshUser = await refreshUser(existingToken);
      if (freshUser && currentAuthEpoch === startedEpoch) {
        return existingToken;
      }
      if (currentAuthEpoch === startedEpoch) {
        clearSessionState();
      }
    } else if (currentAuthEpoch === startedEpoch) {
      setToken(null);
      setUser(null);
      localStorage.removeItem('lifelink_user');
    }
    return null;
  };

  useEffect(() => {
    let mounted = true;
    const fetchDemoStatus = async () => {
      try {
        const res = await fetch(`${API_URL}/auth/demo/status`, { credentials: 'include' });
        const data = res.ok ? await res.json() : null;
        if (mounted) {
          setDemoModeEnabled(data?.enabled === true);
        }
      } catch {
        if (mounted) setDemoModeEnabled(false);
      }
    };

    const initializeAuth = async () => {
      const startedEpoch = currentAuthEpoch;
      // 1. Check Supabase active session first if configured
      if (isSupabaseConfigured() && supabase) {
        try {
          const { data } = await supabase.auth.getSession();
          if (currentAuthEpoch !== startedEpoch) {
            return;
          }
          if (data?.session?.access_token) {
            await syncSupabaseSession(data.session.access_token);
            return;
          }
        } catch (err) {
          console.warn('[Supabase Session] Startup restore notice:', err);
        }
      }

      if (currentAuthEpoch !== startedEpoch) {
        return;
      }

      // 2. Fall back to deduplicated cookie refresh + /auth/me verification
      await refreshSession();
    };

    Promise.all([initializeAuth(), fetchDemoStatus()]).finally(() => {
      if (mounted) setLoading(false);
    });

    // Listen to Supabase auth state changes
    let authSubscription: any = null;
    if (isSupabaseConfigured() && supabase) {
      const { data } = supabase.auth.onAuthStateChange(async (event, session) => {
        if (event === 'SIGNED_OUT') {
          if (Date.now() < suppressSupabaseSignOutUntilRef.current) {
            return;
          }
          clearSessionState();
        } else if (event === 'TOKEN_REFRESHED' && session?.access_token) {
          const startedEpoch = currentAuthEpoch;
          try {
            const res = await fetch(`${API_URL}/auth/supabase/sync`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${session.access_token}`,
              },
              body: JSON.stringify({}),
              credentials: 'include',
            });
            if (currentAuthEpoch !== startedEpoch) return;
            if (res.ok) {
              const syncData = await res.json();
              if (currentAuthEpoch === startedEpoch && syncData?.token && syncData?.user) {
                persistSessionState(syncData.token, syncData.user);
              }
              return;
            }
          } catch {
            // Fall through cleanly only if epoch did not change
          }
          if (currentAuthEpoch === startedEpoch) {
            setToken(session.access_token);
            localStorage.setItem('lifelink_token', session.access_token);
          }
        }
      });
      authSubscription = data.subscription;
    }

    // Refresh token every 14 minutes silently
    const interval = setInterval(async () => {
      await refreshSession();
    }, 14 * 60 * 1000);

    return () => {
      mounted = false;
      clearInterval(interval);
      if (authSubscription) {
        authSubscription.unsubscribe();
      }
    };
  }, []);

  const login = (newToken: string, newUser: User) => {
    currentAuthEpoch += 1;
    inFlightRefreshPromise = null;
    inFlightMePromise = null;
    persistSessionState(newToken, newUser);
    // Clear any stale local Supabase client session so reload cannot overwrite the active user
    if (isSupabaseConfigured() && supabase) {
      suppressSupabaseSignOutUntilRef.current = Date.now() + 3000;
      supabase.auth.signOut({ scope: 'local' }).catch(() => { });
    }
  };

  const logout = async () => {
    // Clear client session synchronously first and bump auth epoch so in-flight requests cannot resurrect state
    clearSessionState();
    try {
      if (isSupabaseConfigured() && supabase) {
        suppressSupabaseSignOutUntilRef.current = Date.now() + 3000;
        await supabase.auth.signOut().catch(() => { });
      }
      await fetch(`${API_URL}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch (err) {
      console.error('Logout request failed:', err);
    }
  };

  const updateUser = (updatedUser: Partial<User>) => {
    if (!user) return;
    const merged = {
      ...user,
      ...updatedUser,
      role: normalizeUserRole(updatedUser.role ?? user.role) as User['role'],
    } as User;
    localStorage.setItem('lifelink_user', JSON.stringify(merged));
    setUser(merged);
  };

  const apiFetch = async (
    endpoint: string,
    options: RequestInit & { timeoutMs?: number; skipRetry?: boolean } = {}
  ) => {
    const { timeoutMs = 25000, skipRetry = false, ...fetchOptions } = options;
    const method = (fetchOptions.method || 'GET').toUpperCase();
    const isIdempotentMethod = method === 'GET' || method === 'HEAD';
    const maxRetries = isIdempotentMethod && !skipRetry ? 2 : 0;

    let attempt = 0;
    let lastError: any = null;
    let refreshedOnce = false;
    let overrideAccessToken: string | null = null;

    const isPublicAuthEndpoint =
      endpoint.includes('/auth/login') ||
      endpoint.includes('/auth/register') ||
      endpoint.includes('/auth/admin-login') ||
      endpoint.includes('/auth/super-admin-login') ||
      endpoint.includes('/auth/refresh') ||
      endpoint.includes('/auth/otp/');

    while (attempt <= maxRetries) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      let targetUrl = endpoint;

      try {
        const headers = new Headers(fetchOptions.headers || {});
        const activeToken = overrideAccessToken || token || localStorage.getItem('lifelink_token');
        if (activeToken && !isPublicAuthEndpoint) {
          headers.set('Authorization', `Bearer ${activeToken}`);
        }
        if (!(fetchOptions.body instanceof FormData) && !headers.has('Content-Type')) {
          headers.set('Content-Type', 'application/json');
        }

        const baseHost = API_URL.replace(/\/api(\/v1)?\/?$/, '');
        if (endpoint.startsWith('http://') || endpoint.startsWith('https://')) {
          targetUrl = endpoint;
        } else if (endpoint.startsWith('/api/')) {
          targetUrl = `${baseHost}${endpoint}`;
        } else {
          targetUrl = `${API_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
        }

        const response = await fetch(targetUrl, {
          credentials: 'include',
          ...fetchOptions,
          headers,
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (response.status === 401 && !isPublicAuthEndpoint && !refreshedOnce) {
          refreshedOnce = true;
          const renewed = await refreshSession();
          if (renewed) {
            overrideAccessToken = renewed;
            continue;
          }
          clearSessionState();
        } else if (response.status === 401 && !isPublicAuthEndpoint) {
          clearSessionState();
        }

        // Safe retry for transient server errors (502, 503, 504) on idempotent queries
        if (isIdempotentMethod && [502, 503, 504].includes(response.status) && attempt < maxRetries) {
          attempt++;
          await new Promise((res) => setTimeout(res, 500 * Math.pow(2, attempt - 1)));
          continue;
        }

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          const error: any = new Error(errorData.message || 'Request failed');
          error.status = response.status;
          error.code = errorData.code;
          error.data = errorData;
          throw error;
        }

        recordLastSyncTimestamp('apiFetch');
        const parsed = await response.json().catch(() => null);
        if (parsed && typeof parsed === 'object') {
          try {
            Object.defineProperty(parsed, 'ok', { value: true, enumerable: false, writable: true });
            Object.defineProperty(parsed, 'status', { value: response.status, enumerable: false, writable: true });
            Object.defineProperty(parsed, 'json', { value: async () => parsed, enumerable: false, writable: true });
          } catch {
            // Ignore if sealed
          }
        }
        return parsed;

      } catch (err: any) {
        clearTimeout(timeoutId);
        lastError = err;

        if (err.name === 'AbortError') {
          lastError = new Error(`Network request timed out after ${timeoutMs / 1000}s (${targetUrl}). Please check your connection.`);
          (lastError as any).code = 'NETWORK_TIMEOUT';
        } else if (isBrowserFetchNetworkError(err)) {
          console.error(`[apiFetch] Network error reaching ${targetUrl}:`, err);
          lastError = new Error(
            `${err.message} (${targetUrl} unreachable — verify the backend server is running and CORS/VITE_API_URL are configured).`,
          );
          (lastError as any).isNetworkError = true;
          (lastError as any).code = 'NETWORK_UNREACHABLE';
        }

        // Only retry safe idempotent queries on network errors
        if (isIdempotentMethod && attempt < maxRetries) {
          attempt++;
          await new Promise((res) => setTimeout(res, 500 * Math.pow(2, attempt - 1)));
          continue;
        }

        break;
      }
    }

    throw lastError;
  };

  const loginAsDemo = async (role: 'PATIENT' | 'DRIVER'): Promise<User> => {
    const data = await apiFetch('/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
    const demoUser: User = {
      ...data.user,
      role: normalizeUserRole(data.user?.role) as User['role'],
      isDemoSession: true,
    };
    login(data.token, demoUser);
    return demoUser;
  };

  const loginAsGuest = async (role: 'PATIENT' | 'ADMIN_HOSPITAL' | 'DOCTOR' = 'PATIENT'): Promise<User> => {
    const data = await apiFetch('/auth/guest-login', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
    const guestUser: User = {
      ...data.user,
      role: normalizeUserRole(data.user?.role) as User['role'],
      isGuestSession: true,
    };
    login(data.token, guestUser);
    return guestUser;
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, logout, updateUser, refreshUser, apiFetch, syncSupabaseSession, demoModeEnabled, loginAsDemo, loginAsGuest }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};
