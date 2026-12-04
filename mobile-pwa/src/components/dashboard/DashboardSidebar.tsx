import React from 'react';
import { type SupportedLanguage } from '../../utils/localization';

export type DashboardTab =
  | 'HOME'
  | 'SOS'
  | 'DIRECTORY'
  | 'APPOINTMENTS'
  | 'HOSPITAL_BEDS'
  | 'PROFILE'
  | 'HISTORY'
  | 'NANI'
  | 'NOTIFICATIONS'
  | 'HEALTH_METRICS'
  | 'SETTINGS';

interface DashboardSidebarProps {
  activeTab: DashboardTab;
  onSelectTab: (tab: DashboardTab) => void;
  userName: string;
  userRole?: string;
  unreadNotifications?: number;
  lang?: SupportedLanguage;
}

export const DashboardSidebar: React.FC<DashboardSidebarProps> = () => {
  // Desktop sidebar is intentionally omitted in mobile-pwa; all 11 Patient tabs live in MobileBottomNav + More sheet.
  return null;
};
