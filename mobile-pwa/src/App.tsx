import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { SocketProvider } from './context/SocketContext';
import { HeartbeatLoader } from './components/ui/HeartbeatLoader';
import { NaniChat } from './components/NaniChat';
import {
  getLoginPathForAllowedRoles,
  isRoleAllowedForRoute,
  normalizeUserRole,
} from './utils/roleRouting';

import HomeEntry from './pages/HomeEntry';
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import DriverLogin from './pages/DriverLogin';
import DriverRegister from './pages/DriverRegister';
import DemoEntry from './pages/DemoEntry';
import GuestSos from './pages/GuestSos';
import PatientDashboard from './pages/PatientDashboard';
import DriverDashboard from './pages/DriverDashboard';
import PublicEmergencyMedicalId from './pages/PublicEmergencyMedicalId';
import PublicTripShare from './pages/PublicTripShare';
import Unauthorized from './pages/Unauthorized';

const ProtectedRoute: React.FC<{ children: React.ReactNode; allowedRoles: string[] }> = ({
  children,
  allowedRoles,
}) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-dvh bg-slate-50 dark:bg-slate-900 flex items-center justify-center text-gray-900 dark:text-slate-100 transition-colors">
        <div className="flex flex-col items-center gap-5">
          <HeartbeatLoader size="large" />
          <span className="text-sm font-semibold tracking-wide text-slate-500 dark:text-slate-400">
            Loading session...
          </span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <Navigate
        to={getLoginPathForAllowedRoles(allowedRoles)}
        state={{ from: location }}
        replace
      />
    );
  }

  if (!isRoleAllowedForRoute(normalizeUserRole(user.role), allowedRoles)) {
    return <Navigate to="/unauthorized" state={{ from: location }} replace />;
  }

  return <>{children}</>;
};

function AppRoutes() {
  const { loading, demoModeEnabled } = useAuth();

  if (loading) {
    return (
      <div className="min-h-dvh bg-slate-50 dark:bg-slate-900 flex items-center justify-center text-gray-900 dark:text-slate-100 transition-colors">
        <div className="flex flex-col items-center gap-5">
          <HeartbeatLoader size="large" />
          <span className="text-sm font-semibold tracking-wide text-slate-500 dark:text-slate-400">
            Loading LifeLink Mobile...
          </span>
        </div>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<HomeEntry />} />
      <Route path="/demo" element={demoModeEnabled ? <DemoEntry /> : <HomeEntry />} />
      <Route path="/login" element={<Login />} />
      <Route path="/driver/login" element={<DriverLogin />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/register-driver" element={<DriverRegister />} />
      <Route path="/unauthorized" element={<Unauthorized />} />
      <Route path="/medical-id" element={<PublicEmergencyMedicalId />} />
      <Route path="/track-trip" element={<PublicTripShare />} />
      <Route path="/trip-share" element={<PublicTripShare />} />
      <Route path="/sos/guest" element={<GuestSos />} />

      <Route
        path="/patient"
        element={
          <ProtectedRoute allowedRoles={['PATIENT']}>
            <PatientDashboard />
          </ProtectedRoute>
        }
      />

      <Route
        path="/driver"
        element={
          <ProtectedRoute allowedRoles={['DRIVER']}>
            <DriverDashboard />
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

const NaniRouteScoped: React.FC = () => {
  const location = useLocation();
  const { user } = useAuth();
  const pathname = location.pathname;

  if (
    pathname.startsWith('/driver') ||
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/register-driver'
  ) {
    return null;
  }

  const isHome = pathname === '/';
  const isPatientPanel = pathname.startsWith('/patient') || user?.role === 'PATIENT';

  if (isHome || isPatientPanel) {
    return <NaniChat />;
  }

  return null;
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <AuthProvider>
        <SocketProvider>
          <BrowserRouter>
            <div className="min-h-dvh w-full bg-slate-200/80 dark:bg-slate-950 flex justify-center">
              <div className="mobile-pwa-shell w-full max-w-[430px] min-h-dvh bg-slate-50 dark:bg-slate-900 relative overflow-x-hidden shadow-2xl sm:border-x sm:border-slate-300/70 dark:sm:border-slate-800">
                <AppRoutes />
                <NaniRouteScoped />
              </div>
            </div>
          </BrowserRouter>
        </SocketProvider>
      </AuthProvider>
    </ThemeProvider>
  );
};

export default App;
