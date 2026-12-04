import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeUserRole,
  getDefaultDashboardForRole,
  getAllowedRolesForPath,
  isRoleAllowedForRoute,
  resolvePostLoginRedirect,
  getLoginPathForAllowedRoles,
  getSwitchAccountLoginPath,
  executeSwitchAccountNavigation,
} from '../src/utils/roleRouting.ts';

test('normalizes legacy and lowercase role labels without elevating unknown roles', () => {
  assert.equal(normalizeUserRole('AMBULANCE_DRIVER'), 'DRIVER');
  assert.equal(normalizeUserRole(' driver '), 'DRIVER');
  assert.equal(normalizeUserRole('HOSPITAL_ADMIN'), 'ADMIN_HOSPITAL');
  assert.equal(normalizeUserRole('PRIVATE_OPERATOR_ADMIN'), 'OPERATOR_ADMIN');
  assert.equal(normalizeUserRole('ADMIN_OPERATOR'), 'OPERATOR_ADMIN');
  assert.equal(normalizeUserRole('doctor'), 'DOCTOR');
  assert.equal(normalizeUserRole(''), '');
  assert.equal(normalizeUserRole(null), '');
  assert.equal(normalizeUserRole('CUSTOM_UNKNOWN'), 'CUSTOM_UNKNOWN');
});

test('maps every portal role to its dedicated default dashboard', () => {
  assert.equal(getDefaultDashboardForRole('PATIENT'), '/patient');
  assert.equal(getDefaultDashboardForRole('DRIVER'), '/driver');
  assert.equal(getDefaultDashboardForRole('AMBULANCE_DRIVER'), '/driver');
  assert.equal(getDefaultDashboardForRole('ADMIN_HOSPITAL'), '/hospital');
  assert.equal(getDefaultDashboardForRole('HOSPITAL_ADMIN'), '/hospital');
  assert.equal(getDefaultDashboardForRole('OPERATOR_ADMIN'), '/operator');
  assert.equal(getDefaultDashboardForRole('PRIVATE_OPERATOR_ADMIN'), '/operator');
  assert.equal(getDefaultDashboardForRole('DOCTOR'), '/doctor/dashboard');
  assert.equal(getDefaultDashboardForRole('SUPER_ADMIN'), '/super-admin');
  assert.equal(getDefaultDashboardForRole('GUEST'), '/');
});

test('cross-portal state.from redirects to the signed-in user own portal instead of triggering /unauthorized 403', () => {
  // Typical failure mode: user clicks Emergency SOS (/patient?sos=open) while logged out, then signs in as DRIVER
  assert.equal(resolvePostLoginRedirect('DRIVER', '/patient?sos=open'), '/driver');
  assert.equal(resolvePostLoginRedirect('AMBULANCE_DRIVER', '/patient?sos=open'), '/driver');

  // Opposite flow: user opens /driver while logged out, then signs in as PATIENT
  assert.equal(resolvePostLoginRedirect('PATIENT', '/driver'), '/patient');

  // Admin / Operator / Doctor cross-portal destinations fall back to the user's authorized portal
  assert.equal(resolvePostLoginRedirect('DOCTOR', '/admin/dashboard'), '/doctor/dashboard');
  assert.equal(resolvePostLoginRedirect('OPERATOR_ADMIN', '/hospital'), '/operator');
  assert.equal(resolvePostLoginRedirect('ADMIN_HOSPITAL', '/operator/dashboard'), '/hospital');
  assert.equal(resolvePostLoginRedirect('PATIENT', '/super-admin'), '/patient');
});

test('preserves valid matching-role destinations and skips auth/error redirect targets', () => {
  assert.equal(resolvePostLoginRedirect('PATIENT', '/patient?sos=open'), '/patient?sos=open');
  assert.equal(resolvePostLoginRedirect('AMBULANCE_DRIVER', '/driver'), '/driver');
  assert.equal(resolvePostLoginRedirect('ADMIN_HOSPITAL', '/admin/dashboard'), '/admin/dashboard');
  assert.equal(resolvePostLoginRedirect('DOCTOR', '/doctor/dashboard?tab=queue'), '/doctor/dashboard?tab=queue');

  assert.equal(resolvePostLoginRedirect('DRIVER', '/login'), '/driver');
  assert.equal(resolvePostLoginRedirect('PATIENT', '/unauthorized'), '/patient');
  assert.equal(resolvePostLoginRedirect('ADMIN_HOSPITAL', '/admin/login'), '/hospital');
  assert.equal(resolvePostLoginRedirect('DOCTOR', '/doctor/login'), '/doctor/dashboard');
  assert.equal(resolvePostLoginRedirect('SUPER_ADMIN', '/super-admin/login'), '/super-admin');
});

test('keeps patient and driver portals strictly separated', () => {
  assert.equal(isRoleAllowedForRoute('PATIENT', ['DRIVER']), false);
  assert.equal(isRoleAllowedForRoute('DRIVER', ['PATIENT']), false);
  assert.equal(isRoleAllowedForRoute('SUPER_ADMIN', ['PATIENT']), false);
  assert.equal(isRoleAllowedForRoute('SUPER_ADMIN', ['DRIVER']), false);
  assert.equal(isRoleAllowedForRoute('', ['PATIENT']), false);
  assert.equal(isRoleAllowedForRoute('UNKNOWN_ROLE', ['PATIENT']), false);

  assert.equal(isRoleAllowedForRoute('AMBULANCE_DRIVER', ['DRIVER']), true);
  assert.equal(isRoleAllowedForRoute('HOSPITAL_ADMIN', ['ADMIN_HOSPITAL', 'SUPER_ADMIN']), true);
  assert.equal(isRoleAllowedForRoute('PRIVATE_OPERATOR_ADMIN', ['OPERATOR_ADMIN', 'SUPER_ADMIN']), true);
  assert.equal(isRoleAllowedForRoute('SUPER_ADMIN', ['ADMIN_HOSPITAL', 'SUPER_ADMIN']), true);
  assert.equal(isRoleAllowedForRoute('SUPER_ADMIN', ['DOCTOR']), true);

  assert.deepEqual(getAllowedRolesForPath('/patient?sos=open'), ['PATIENT']);
  assert.deepEqual(getAllowedRolesForPath('/driver'), ['DRIVER']);
  assert.deepEqual(getAllowedRolesForPath('/operator'), ['OPERATOR_ADMIN', 'SUPER_ADMIN']);
  assert.equal(getAllowedRolesForPath('/'), null);
});

test('selects the matching portal login path when switching accounts after HTTP 403', () => {
  assert.equal(getSwitchAccountLoginPath('/patient'), '/login');
  assert.equal(getSwitchAccountLoginPath('/patient?sos=open'), '/login');
  assert.equal(getSwitchAccountLoginPath('/driver'), '/login');
  assert.equal(getSwitchAccountLoginPath('/operator'), '/login');
  assert.equal(getSwitchAccountLoginPath('/hospital'), '/admin/login');
  assert.equal(getSwitchAccountLoginPath('/admin/dashboard'), '/admin/login');
  assert.equal(getSwitchAccountLoginPath('/doctor'), '/doctor/login');
  assert.equal(getSwitchAccountLoginPath('/doctor/dashboard'), '/doctor/login');
  assert.equal(getSwitchAccountLoginPath('/super-admin'), '/super-admin/login');
  assert.equal(getSwitchAccountLoginPath('/super-admin/dashboard'), '/super-admin/login');
  assert.equal(getSwitchAccountLoginPath(undefined), '/login');
});

test('handles portal cards while logged out, role mismatch, and post-switch fresh login accurately', () => {
  // 1. Logged-in PATIENT opening Driver Portal fails route guard (restricted), switches account -> /login (preserving /driver), signs in as DRIVER -> /driver
  const patientAllowedOnDriver = isRoleAllowedForRoute('PATIENT', getAllowedRolesForPath('/driver')!);
  assert.equal(patientAllowedOnDriver, false);
  assert.equal(getSwitchAccountLoginPath('/driver'), '/login');
  assert.equal(resolvePostLoginRedirect('DRIVER', '/driver'), '/driver');

  // 2. Logged-in DRIVER opening Patient Portal fails route guard (restricted), switches account -> /login (preserving /patient), signs in as PATIENT -> /patient
  const driverAllowedOnPatient = isRoleAllowedForRoute('DRIVER', getAllowedRolesForPath('/patient')!);
  assert.equal(driverAllowedOnPatient, false);
  assert.equal(getSwitchAccountLoginPath('/patient'), '/login');
  assert.equal(resolvePostLoginRedirect('PATIENT', '/patient'), '/patient');

  // 3. OPERATOR_ADMIN signing in through /admin/login with from=/hospital goes to /operator rather than hitting 403 on /hospital
  assert.equal(resolvePostLoginRedirect('OPERATOR_ADMIN', '/hospital'), '/operator');
});

test('routes logged-out users from all 5 portal routes to their matching login flows', () => {
  assert.equal(getLoginPathForAllowedRoles(['PATIENT']), '/login');
  assert.equal(getLoginPathForAllowedRoles(['DRIVER']), '/login');
  assert.equal(getLoginPathForAllowedRoles(['ADMIN_HOSPITAL', 'SUPER_ADMIN']), '/admin/login');
  assert.equal(getLoginPathForAllowedRoles(['DOCTOR', 'SUPER_ADMIN']), '/doctor/login');
  assert.equal(getLoginPathForAllowedRoles(['SUPER_ADMIN']), '/super-admin/login');
  assert.equal(getLoginPathForAllowedRoles(['OPERATOR_ADMIN', 'SUPER_ADMIN']), '/login');
});

test('Switch Account awaits full session sign-out before opening login so stale user state cannot bounce back', async () => {
  const events: string[] = [];
  let activeSession: string | null = 'PATIENT_SESSION';
  let navTarget = '';
  let navOpts: { state?: unknown; replace?: boolean } | undefined;

  const target = await executeSwitchAccountNavigation({
    attemptedPath: '/driver',
    fromLocation: { pathname: '/driver' },
    logout: async () => {
      events.push('logout:start');
      await new Promise((resolve) => setTimeout(resolve, 10));
      activeSession = null;
      events.push('logout:cleared');
    },
    navigate: (to, opts) => {
      navTarget = to;
      navOpts = opts;
      events.push(`navigate:${to}:session=${String(activeSession)}`);
    },
  });

  assert.equal(target, '/login');
  assert.equal(navTarget, '/login');
  assert.deepEqual(navOpts, { state: { from: { pathname: '/driver' } }, replace: true });
  assert.deepEqual(events, ['logout:start', 'logout:cleared', 'navigate:/login:session=null']);

  // Also verify role-specific login routes are chosen cleanly when switching to Hospital, Doctor, or Super Admin
  for (const [attempted, expectedLogin] of [
    ['/hospital', '/admin/login'],
    ['/doctor/dashboard', '/doctor/login'],
    ['/super-admin', '/super-admin/login'],
  ] as const) {
    let seenLogin = '';
    await executeSwitchAccountNavigation({
      attemptedPath: attempted,
      fromLocation: { pathname: attempted },
      logout: async () => {},
      navigate: (to) => {
        seenLogin = to;
      },
    });
    assert.equal(seenLogin, expectedLogin);
  }
});
