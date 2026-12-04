export type CanonicalRole =
  | 'PATIENT'
  | 'DRIVER'
  | 'ADMIN_HOSPITAL'
  | 'OPERATOR_ADMIN'
  | 'DOCTOR'
  | 'SUPER_ADMIN';

/**
 * Normalizes role aliases consistently with the backend auth middleware
 * without expanding or elevating permissions for unknown roles.
 */
export function normalizeUserRole(role?: string | null): string {
  const cleaned = String(role || '').trim().toUpperCase();
  if (!cleaned) return '';
  if (cleaned === 'AMBULANCE_DRIVER' || cleaned === 'DRIVER') return 'DRIVER';
  if (cleaned === 'HOSPITAL_ADMIN' || cleaned === 'ADMIN_HOSPITAL') return 'ADMIN_HOSPITAL';
  if (
    cleaned === 'PRIVATE_OPERATOR_ADMIN' ||
    cleaned === 'OPERATOR_ADMIN' ||
    cleaned === 'ADMIN_OPERATOR'
  ) {
    return 'OPERATOR_ADMIN';
  }
  return cleaned;
}

export function getDefaultDashboardForRole(role?: string | null): string {
  const normalized = normalizeUserRole(role);
  if (normalized === 'PATIENT') return '/patient';
  if (normalized === 'DRIVER') return '/driver';
  if (normalized === 'ADMIN_HOSPITAL') return '/hospital';
  if (normalized === 'OPERATOR_ADMIN') return '/operator';
  if (normalized === 'DOCTOR') return '/doctor/dashboard';
  if (normalized === 'SUPER_ADMIN') return '/super-admin';
  return '/';
}

const PROTECTED_ROUTE_ROLES: Array<{ prefix: string; allowedRoles: string[] }> = [
  { prefix: '/patient', allowedRoles: ['PATIENT'] },
  { prefix: '/driver', allowedRoles: ['DRIVER'] },
  { prefix: '/hospital', allowedRoles: ['ADMIN_HOSPITAL', 'SUPER_ADMIN'] },
  { prefix: '/admin/dashboard', allowedRoles: ['ADMIN_HOSPITAL', 'SUPER_ADMIN'] },
  { prefix: '/admin', allowedRoles: ['ADMIN_HOSPITAL', 'SUPER_ADMIN'] },
  { prefix: '/super-admin/dashboard', allowedRoles: ['SUPER_ADMIN'] },
  { prefix: '/super-admin', allowedRoles: ['SUPER_ADMIN'] },
  { prefix: '/operator/dashboard', allowedRoles: ['OPERATOR_ADMIN', 'SUPER_ADMIN'] },
  { prefix: '/operator', allowedRoles: ['OPERATOR_ADMIN', 'SUPER_ADMIN'] },
  { prefix: '/doctor/dashboard', allowedRoles: ['DOCTOR', 'SUPER_ADMIN'] },
  { prefix: '/doctor', allowedRoles: ['DOCTOR', 'SUPER_ADMIN'] },
];

export function getAllowedRolesForPath(pathname: string): string[] | null {
  const cleanPath = pathname.split(/[?#]/)[0];
  for (const entry of PROTECTED_ROUTE_ROLES) {
    if (cleanPath === entry.prefix || cleanPath.startsWith(`${entry.prefix}/`)) {
      return entry.allowedRoles;
    }
  }
  return null;
}

export function isRoleAllowedForRoute(
  role: string | undefined | null,
  allowedRoles: string[]
): boolean {
  const normalized = normalizeUserRole(role);
  if (!normalized) return false;
  if (allowedRoles.includes(normalized)) {
    return true;
  }
  // Preserve existing SUPER_ADMIN inspection access for Hospital Admin and Doctor views only
  if (
    normalized === 'SUPER_ADMIN' &&
    (allowedRoles.includes('ADMIN_HOSPITAL') || allowedRoles.includes('DOCTOR'))
  ) {
    return true;
  }
  return false;
}

/**
 * Resolves post-login navigation safely: keeps intended destination only when it is
 * not an auth/error screen and the authenticated role is authorized for that path;
 * otherwise navigates directly to the user's own role portal.
 */
export function resolvePostLoginRedirect(
  role: string | undefined | null,
  destination?: string | null
): string {
  const fallback = getDefaultDashboardForRole(role);
  if (!destination) return fallback;

  const cleanPath = destination.split(/[?#]/)[0];
  if (
    !cleanPath ||
    cleanPath === '/login' ||
    cleanPath === '/driver/login' ||
    cleanPath === '/admin/login' ||
    cleanPath === '/doctor/login' ||
    cleanPath === '/super-admin/login' ||
    cleanPath === '/super-admin-login' ||
    cleanPath === '/unauthorized'
  ) {
    return fallback;
  }

  const requiredRoles = getAllowedRolesForPath(cleanPath);
  if (requiredRoles && !isRoleAllowedForRoute(role, requiredRoles)) {
    return fallback;
  }

  return destination;
}

/**
 * Resolves which login route an unauthenticated visitor should see for a protected route.
 */
export function getLoginPathForAllowedRoles(allowedRoles: string[]): string {
  if (allowedRoles.includes('DRIVER')) {
    return '/driver/login';
  }
  if (allowedRoles.includes('DOCTOR')) {
    return '/doctor/login';
  }
  if (allowedRoles.includes('ADMIN_HOSPITAL')) {
    return '/admin/login';
  }
  if (allowedRoles.includes('OPERATOR_ADMIN')) {
    return '/login';
  }
  if (allowedRoles.includes('SUPER_ADMIN')) {
    return '/super-admin/login';
  }
  return '/login';
}

/**
 * Selects the appropriate sign-in route when switching accounts after an
 * HTTP 403 portal mismatch, preserving portal isolation.
 */
export function getSwitchAccountLoginPath(attemptedPath?: string | null): string {
  const cleanPath = String(attemptedPath || '').split(/[?#]/)[0];
  if (cleanPath === '/super-admin' || cleanPath.startsWith('/super-admin/')) {
    return '/super-admin/login';
  }
  if (cleanPath === '/driver' || cleanPath.startsWith('/driver/')) {
    return '/driver/login';
  }
  if (cleanPath === '/doctor' || cleanPath.startsWith('/doctor/')) {
    return '/doctor/login';
  }
  if (
    cleanPath === '/hospital' ||
    cleanPath.startsWith('/hospital/') ||
    cleanPath === '/admin' ||
    cleanPath.startsWith('/admin/')
  ) {
    return '/admin/login';
  }
  return '/login';
}

/**
 * Signs out active LifeLink & Supabase sessions before navigating to the appropriate login route
 * so Login never sees stale user/session state and redirects back to the old dashboard.
 */
export async function executeSwitchAccountNavigation(options: {
  attemptedPath?: string | null;
  fromLocation?: unknown;
  logout: () => Promise<void>;
  navigate: (to: string, navOptions?: { state?: unknown; replace?: boolean }) => void;
}): Promise<string> {
  await options.logout();
  const targetPath = getSwitchAccountLoginPath(options.attemptedPath);
  options.navigate(targetPath, {
    state: options.fromLocation ? { from: options.fromLocation } : undefined,
    replace: true,
  });
  return targetPath;
}
