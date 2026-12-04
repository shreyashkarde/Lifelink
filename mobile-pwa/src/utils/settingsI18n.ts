import type { SupportedLanguage } from './localization';

export interface NotificationPreferences {
  emergencyAlerts: boolean;
  appointmentNotifications: boolean;
  ambulanceStatusUpdates: boolean;
  systemNotifications: boolean;
}

export type TimeFormatPreference = '12h' | '24h';

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  emergencyAlerts: true,
  appointmentNotifications: true,
  ambulanceStatusUpdates: true,
  systemNotifications: true,
};

export interface FirstAidProtocol {
  id: 'cardiac' | 'bleeding' | 'respiratory';
  title: string;
  summary: string;
  steps: string[];
}

export interface SettingsCopy {
  nav: {
    home: string;
    sos: string;
    directory: string;
    appointments: string;
    beds: string;
    profile: string;
    history: string;
    nani: string;
    notifications: string;
    healthRecords: string;
    settings: string;
    viewProfile: string;
    hospitalsShort: string;
    doctorsShort: string;
    profileShort: string;
    searchPlaceholder: string;
    signOut: string;
  };
  header: {
    title: string;
    subtitle: string;
    activeSynced: string;
  };
  categories: {
    generalTitle: string;
    generalSubtitle: string;
    notificationsTitle: string;
    notificationsSubtitle: string;
    privacyTitle: string;
    privacySubtitle: string;
    emergencyTitle: string;
    emergencySubtitle: string;
    diagnosticsTitle: string;
    diagnosticsSubtitle: string;
    firstAidTitle: string;
    firstAidSubtitle: string;
  };
  general: {
    appearanceLabel: string;
    appearanceDesc: string;
    light: string;
    dark: string;
    system: string;
    followingOs: string;
    languageLabel: string;
    languageDesc: string;
    regionalLabel: string;
    regionalDesc: string;
    timezoneLabel: string;
    clockFormatLabel: string;
    clock12: string;
    clock24: string;
    regionalStandardLabel: string;
    regionalStandardValue: string;
    liveClockLabel: string;
  };
  notifications: {
    emergencyAlerts: string;
    emergencyAlertsDesc: string;
    appointments: string;
    appointmentsDesc: string;
    ambulanceUpdates: string;
    ambulanceUpdatesDesc: string;
    systemUpdates: string;
    systemUpdatesDesc: string;
    unreadBadge: string;
    markAllRead: string;
    markingRead: string;
    markedReadDone: string;
    openCenter: string;
    savedLocally: string;
  };
  privacy: {
    accountSecurity: string;
    emailVerified: string;
    emailRegistered: string;
    phoneVerified: string;
    phoneUnverified: string;
    changePassword: string;
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
    passwordHint: string;
    updatePasswordBtn: string;
    updatingPassword: string;
    activeSessions: string;
    loadingSessions: string;
    currentSessionBadge: string;
    activeSessionLabel: string;
    expiresLabel: string;
    signOutOthers: string;
    signingOutOthers: string;
    noOtherSessions: string;
    emergencyConsent: string;
    emergencyConsentDesc: string;
    viewAccessHistory: string;
    eraseProfile: string;
    erasingProfile: string;
  };
  emergency: {
    preferredHospital: string;
    preferredHospitalDesc: string;
    searchHospitalPlaceholder: string;
    clearHospital: string;
    noHospitalSelected: string;
    noHospitalsFound: string;
    hospitalSaved: string;
    savingHospital: string;
    contactsSummary: string;
    contactsSavedOf3: string;
    phoneVerifiedCount: string;
    manageContactsBtn: string;
    medicalIdStatus: string;
    sharingActive: string;
    sharingPaused: string;
    idNotGenerated: string;
    openMedicalId: string;
  };
  diagnostics: {
    runTest: string;
    runningTest: string;
    neverTested: string;
    lastChecked: string;
    connectionStatus: string;
    browserOnline: string;
    browserOffline: string;
    websocketConnected: string;
    websocketDisconnected: string;
    apiConnectivity: string;
    databaseConnectivity: string;
    appVersion: string;
    uptimeLabel: string;
    statusHealthy: string;
    statusDegraded: string;
    statusFailed: string;
    notCheckedYet: string;
  };
  firstAid: {
    disclaimerTitle: string;
    disclaimerBody: string;
    call112: string;
    openSos: string;
    showSteps: string;
    hideSteps: string;
    protocols: FirstAidProtocol[];
  };
}

const COPY: Record<SupportedLanguage, SettingsCopy> = {
  en: {
    nav: {
      home: 'Home',
      sos: 'Emergency SOS',
      directory: 'Find Hospitals',
      appointments: 'Book Doctor',
      beds: 'Available Beds',
      profile: 'Medical Profile',
      history: 'Ride & Ambulance',
      nani: 'NANI Assistant',
      notifications: 'Notifications',
      healthRecords: 'Health Records',
      settings: 'Settings',
      viewProfile: 'View Profile',
      hospitalsShort: 'Hospitals',
      doctorsShort: 'Doctors',
      profileShort: 'Profile',
      searchPlaceholder: 'Search hospitals, doctors, specialties, symptoms...',
      signOut: 'Sign Out',
    },
    header: {
      title: 'Settings',
      subtitle: 'Manage your LifeLink experience, security and emergency preferences.',
      activeSynced: 'Synced with top bar',
    },
    categories: {
      generalTitle: 'General',
      generalSubtitle: 'Appearance, active interface language, and India regional display preferences.',
      notificationsTitle: 'Notifications',
      notificationsSubtitle: 'Control sound alerts, dispatch updates, and unread alert status.',
      privacyTitle: 'Privacy & Security',
      privacySubtitle: 'Password credentials, active refresh sessions, responder consent, and DPDP data controls.',
      emergencyTitle: 'Emergency Preferences',
      emergencySubtitle: 'Preferred receiving hospital, trusted contact readiness, and Medical ID status.',
      diagnosticsTitle: 'Diagnostics',
      diagnosticsSubtitle: 'Live checks against LifeLink API health, database readiness, WebSocket transport, and build version.',
      firstAidTitle: 'First-Aid Emergency Guidelines',
      firstAidSubtitle: 'Concise reference procedures while waiting for professional emergency response.',
    },
    general: {
      appearanceLabel: 'Appearance & Theme',
      appearanceDesc: 'Synchronized with header navigation. System automatically follows your device theme.',
      light: 'Light',
      dark: 'Dark',
      system: 'System',
      followingOs: 'Following OS preference',
      languageLabel: 'Interface Language',
      languageDesc: 'Applies across navigation, settings, and emergency guidance immediately.',
      regionalLabel: 'Regional Preferences',
      regionalDesc: 'Configured for India medical standards with selectable clock formatting.',
      timezoneLabel: 'Time Zone',
      clockFormatLabel: 'Time Display Format',
      clock12: '12-hour (AM/PM)',
      clock24: '24-hour',
      regionalStandardLabel: 'Regional Standard',
      regionalStandardValue: 'India · +91 · INR (₹) · 112 / 108',
      liveClockLabel: 'Current IST Time',
    },
    notifications: {
      emergencyAlerts: 'Emergency Alerts',
      emergencyAlertsDesc: 'Audible siren and priority dispatch alerts when an ambulance is assigned or arrives.',
      appointments: 'Appointment Notifications',
      appointmentsDesc: 'Confirmations, schedule updates, and pre-visit reminders for OPD bookings.',
      ambulanceUpdates: 'Ambulance Status Updates',
      ambulanceUpdatesDesc: 'Real-time milestone notifications as ambulance routing transitions through dispatch states.',
      systemUpdates: 'System Notifications',
      systemUpdatesDesc: 'Security notices, Medical ID token refreshes, and service connectivity advisories.',
      unreadBadge: 'unread alerts',
      markAllRead: 'Mark all read',
      markingRead: 'Updating...',
      markedReadDone: 'All notifications marked as read.',
      openCenter: 'Open Alerts',
      savedLocally: 'Preferences saved automatically on this device.',
    },
    privacy: {
      accountSecurity: 'Account Security',
      emailVerified: 'Email Verified',
      emailRegistered: 'Email Registered',
      phoneVerified: 'Phone Verified',
      phoneUnverified: 'Phone Unverified',
      changePassword: 'Change Password',
      currentPassword: 'Current Password',
      newPassword: 'New Password (min. 12 characters)',
      confirmPassword: 'Confirm New Password',
      passwordHint: 'Updating your password revokes all existing sessions for security.',
      updatePasswordBtn: 'Update Password',
      updatingPassword: 'Updating...',
      activeSessions: 'Active Sessions',
      loadingSessions: 'Loading active sessions...',
      currentSessionBadge: 'Current',
      activeSessionLabel: 'Authenticated Session',
      expiresLabel: 'Expires',
      signOutOthers: 'Sign out other sessions',
      signingOutOthers: 'Signing out...',
      noOtherSessions: 'Only your current session is active.',
      emergencyConsent: 'Emergency Responder Sharing Consent',
      emergencyConsentDesc: 'Allow assigned paramedics and ER doctors to access your Medical Profile during SOS dispatch (DPDP Sec. 7).',
      viewAccessHistory: 'Access History',
      eraseProfile: 'Erase Medical Profile (DPDP Sec. 12)',
      erasingProfile: 'Erasing...',
    },
    emergency: {
      preferredHospital: 'Preferred Receiving Hospital',
      preferredHospitalDesc: 'Select a real registered LifeLink hospital prioritized for ambulance routing when reachable.',
      searchHospitalPlaceholder: 'Search registered hospital by name or city...',
      clearHospital: 'Clear',
      noHospitalSelected: 'No preferred hospital selected',
      noHospitalsFound: 'No matching hospitals found in directory',
      hospitalSaved: 'Preferred hospital updated.',
      savingHospital: 'Saving...',
      contactsSummary: 'Emergency Contacts Network',
      contactsSavedOf3: 'saved contacts (max 3)',
      phoneVerifiedCount: 'phone-verified',
      manageContactsBtn: 'Manage Contacts',
      medicalIdStatus: 'Medical ID Sharing Status',
      sharingActive: 'Active for SOS',
      sharingPaused: 'Consent Paused',
      idNotGenerated: 'Not Created Yet',
      openMedicalId: 'Open Medical ID',
    },
    diagnostics: {
      runTest: 'Run Diagnostics',
      runningTest: 'Running live checks...',
      neverTested: 'Not run in this session yet',
      lastChecked: 'Last checked',
      connectionStatus: 'Network & WebSocket',
      browserOnline: 'Browser Online',
      browserOffline: 'Browser Offline',
      websocketConnected: 'Live Socket Connected',
      websocketDisconnected: 'Socket Disconnected',
      apiConnectivity: 'Backend API',
      databaseConnectivity: 'Database Pool',
      appVersion: 'Application Build',
      uptimeLabel: 'Server Uptime',
      statusHealthy: 'Operational',
      statusDegraded: 'Degraded',
      statusFailed: 'Unreachable',
      notCheckedYet: 'Pending test',
    },
    firstAid: {
      disclaimerTitle: 'Emergency Medical Disclaimer',
      disclaimerBody:
        'First-aid steps below are general emergency reference guidelines only and do not replace professional medical care. Always call emergency services immediately in a life-threatening emergency.',
      call112: 'Dial 112',
      openSos: 'Open SOS',
      showSteps: 'View steps',
      hideSteps: 'Hide steps',
      protocols: [
        {
          id: 'cardiac',
          title: 'Cardiac Emergency / CPR',
          summary: 'Unresponsive person not breathing normally: trigger SOS / dial 112 and begin chest compressions.',
          steps: [
            'Check responsiveness and normal breathing; immediately call 112 / trigger LifeLink Emergency SOS.',
            'Place the heel of one hand on the center of the chest with your other hand interlocked on top.',
            'Push hard and fast at 100–120 compressions per minute, allowing full chest recoil between compressions.',
            'Continue without unnecessary interruptions until paramedics or an AED arrive.',
          ],
        },
        {
          id: 'bleeding',
          title: 'Severe Trauma / Bleeding',
          summary: 'Apply firm, continuous direct pressure with a clean cloth and avoid removing blood-soaked layers.',
          steps: [
            'Apply direct, firm, continuous pressure directly over the bleeding wound using clean gauze or cloth.',
            'If blood soaks through, place additional clean layers on top without lifting the original dressing.',
            'If no fracture or spinal injury is suspected, keep the injured limb supported and elevated above heart level.',
            'Keep the person still and warm while waiting for ambulance responders.',
          ],
        },
        {
          id: 'respiratory',
          title: 'Respiratory Distress',
          summary: 'Position upright, loosen tight clothing, and assist with prescribed rescue medication if available.',
          steps: [
            'Help the person sit upright in a comfortable position leaning slightly forward to ease breathing.',
            'Loosen any tight collar, scarf, or belt around the neck and chest.',
            'Assist with the patient’s own prescribed rescue inhaler if immediately accessible.',
            'Call 112 / LifeLink SOS urgently if breathing worsens, speech fails, or lips appear bluish.',
          ],
        },
      ],
    },
  },
  hi: {
    nav: {
      home: 'होम',
      sos: 'आपातकालीन एसओएस',
      directory: 'अस्पताल खोजें',
      appointments: 'डॉक्टर अपॉइंटमेंट',
      beds: 'उपलब्ध बेड',
      profile: 'मेडिकल प्रोफ़ाइल',
      history: 'एम्बुलेंस इतिहास',
      nani: 'NANI सहायक',
      notifications: 'सूचनाएं',
      healthRecords: 'स्वास्थ्य रिकॉर्ड',
      settings: 'सेटिंग्स',
      viewProfile: 'प्रोफ़ाइल देखें',
      hospitalsShort: 'अस्पताल',
      doctorsShort: 'डॉक्टर',
      profileShort: 'प्रोफ़ाइल',
      searchPlaceholder: 'अस्पताल, डॉक्टर, विशेषज्ञता या लक्षण खोजें...',
      signOut: 'लॉग आउट',
    },
    header: {
      title: 'सेटिंग्स',
      subtitle: 'अपना LifeLink अनुभव, सुरक्षा और आपातकालीन प्राथमिकताएं प्रबंधित करें।',
      activeSynced: 'शीर्ष बार के साथ सिंक',
    },
    categories: {
      generalTitle: 'सामान्य',
      generalSubtitle: 'थीम मोड, सक्रिय भाषा और भारतीय क्षेत्रीय समय प्रारूप।',
      notificationsTitle: 'सूचनाएं',
      notificationsSubtitle: 'अलर्ट ध्वनि, एम्बुलेंस अपडेट और अपठित सूचनाएं नियंत्रित करें।',
      privacyTitle: 'गोपनीयता और सुरक्षा',
      privacySubtitle: 'पासवर्ड सुरक्षा, सक्रिय सत्र, डेटा साझाकरण सहमति और DPDP नियंत्रण।',
      emergencyTitle: 'आपातकालीन प्राथमिकताएं',
      emergencySubtitle: 'पसंदीदा अस्पताल, विश्वसनीय संपर्क स्थिति और मेडिकल आईडी।',
      diagnosticsTitle: 'सिस्टम डायग्नोस्टिक्स',
      diagnosticsSubtitle: 'LifeLink API, डेटाबेस कनेक्टिविटी, WebSocket और ऐप बिल्ड की वास्तविक जांच।',
      firstAidTitle: 'प्राथमिक चिकित्सा आपातकालीन दिशानिर्देश',
      firstAidSubtitle: 'एम्बुलेंस पहुंचने तक के संक्षिप्त जीवनरक्षक दिशानिर्देश।',
    },
    general: {
      appearanceLabel: 'थीम और दिखावट',
      appearanceDesc: 'शीर्ष नेविगेशन से सिंक। सिस्टम मोड डिवाइस की थीम के अनुसार स्वतः बदलता है।',
      light: 'लाइट',
      dark: 'डार्क',
      system: 'सिस्टम',
      followingOs: 'डिवाइस थीम के अनुसार',
      languageLabel: 'इंटरफ़ेस भाषा',
      languageDesc: 'नेविगेशन, सेटिंग्स और आपातकालीन दिशानिर्देश तुरंत चयनित भाषा में दिखते हैं।',
      regionalLabel: 'क्षेत्रीय प्राथमिकताएं',
      regionalDesc: 'भारतीय समय क्षेत्र और चुने हुए घड़ी प्रारूप के साथ।',
      timezoneLabel: 'समय क्षेत्र',
      clockFormatLabel: 'समय प्रारूप',
      clock12: '12-घंटे (AM/PM)',
      clock24: '24-घंटे',
      regionalStandardLabel: 'क्षेत्रीय मानक',
      regionalStandardValue: 'भारत · +91 · INR (₹) · 112 / 108',
      liveClockLabel: 'वर्तमान IST समय',
    },
    notifications: {
      emergencyAlerts: 'आपातकालीन अलर्ट',
      emergencyAlertsDesc: 'एम्बुलेंस असाइन होने या पहुंचने पर ध्वनि और प्राथमिकता अलर्ट।',
      appointments: 'अपॉइंटमेंट सूचनाएं',
      appointmentsDesc: 'OPD बुकिंग की पुष्टि, समय बदलाव और रिमाइंडर।',
      ambulanceUpdates: 'एम्बुलेंस स्थिति अपडेट',
      ambulanceUpdatesDesc: 'डिस्पैच से आगमन तक एम्बुलेंस स्थिति के लाइव अपडेट।',
      systemUpdates: 'सिस्टम सूचनाएं',
      systemUpdatesDesc: 'सुरक्षा सूचनाएं, मेडिकल आईडी टोकन अपडेट और नेटवर्क चेतावनी।',
      unreadBadge: 'अपठित सूचनाएं',
      markAllRead: 'सभी को पढ़ा हुआ चिह्नित करें',
      markingRead: 'अपडेट हो रहा है...',
      markedReadDone: 'सभी सूचनाएं पढ़ी हुई चिह्नित की गईं।',
      openCenter: 'सूचनाएं देखें',
      savedLocally: 'प्राथमिकताएं इस डिवाइस पर स्वतः सहेजी जाती हैं।',
    },
    privacy: {
      accountSecurity: 'खाता सुरक्षा',
      emailVerified: 'ईमेल सत्यापित',
      emailRegistered: 'ईमेल पंजीकृत',
      phoneVerified: 'फ़ोन सत्यापित',
      phoneUnverified: 'फ़ोन असत्यापित',
      changePassword: 'पासवर्ड बदलें',
      currentPassword: 'वर्तमान पासवर्ड',
      newPassword: 'नया पासवर्ड (कम से कम 12 अक्षर)',
      confirmPassword: 'नए पासवर्ड की पुष्टि करें',
      passwordHint: 'सुरक्षा के लिए पासवर्ड बदलने पर सभी सक्रिय सत्र समाप्त हो जाते हैं।',
      updatePasswordBtn: 'पासवर्ड अपडेट करें',
      updatingPassword: 'अपडेट हो रहा है...',
      activeSessions: 'सक्रिय सत्र',
      loadingSessions: 'सक्रिय सत्र लोड हो रहे हैं...',
      currentSessionBadge: 'वर्तमान',
      activeSessionLabel: 'प्रमाणित सत्र',
      expiresLabel: 'समाप्ति',
      signOutOthers: 'अन्य सत्र लॉग आउट करें',
      signingOutOthers: 'लॉग आउट हो रहा है...',
      noOtherSessions: 'केवल आपका वर्तमान सत्र सक्रिय है।',
      emergencyConsent: 'आपातकालीन डेटा साझाकरण सहमति',
      emergencyConsentDesc: 'SOS डिस्पैच के दौरान पैरामेडिक्स और ER डॉक्टरों को मेडिकल प्रोफ़ाइल देखने की अनुमति दें (DPDP धारा 7)।',
      viewAccessHistory: 'एक्सेस इतिहास',
      eraseProfile: 'मेडिकल प्रोफ़ाइल मिटाएं (DPDP धारा 12)',
      erasingProfile: 'मिटाया जा रहा है...',
    },
    emergency: {
      preferredHospital: 'पसंदीदा आपातकालीन अस्पताल',
      preferredHospitalDesc: 'LifeLink नेटवर्क में पंजीकृत अस्पताल चुनें जिसे उपलब्ध होने पर प्राथमिकता दी जाएगी।',
      searchHospitalPlaceholder: 'अस्पताल या शहर के नाम से खोजें...',
      clearHospital: 'हटाएं',
      noHospitalSelected: 'कोई पसंदीदा अस्पताल चयनित नहीं है',
      noHospitalsFound: 'निर्देशिका में कोई मेल खाता अस्पताल नहीं मिला',
      hospitalSaved: 'पसंदीदा अस्पताल सहेजा गया।',
      savingHospital: 'सहेजा जा रहा है...',
      contactsSummary: 'आपातकालीन संपर्क नेटवर्क',
      contactsSavedOf3: 'सहेजे गए संपर्क (अधिकतम 3)',
      phoneVerifiedCount: 'फ़ोन-सत्यापित',
      manageContactsBtn: 'संपर्क प्रबंधित करें',
      medicalIdStatus: 'मेडिकल आईडी साझाकरण स्थिति',
      sharingActive: 'SOS के लिए सक्रिय',
      sharingPaused: 'सहमति रोकी गई',
      idNotGenerated: 'अभी नहीं बनी',
      openMedicalId: 'मेडिकल आईडी खोलें',
    },
    diagnostics: {
      runTest: 'डायग्नोस्टिक्स चलाएं',
      runningTest: 'लाइव जांच जारी है...',
      neverTested: 'इस सत्र में अभी जांच नहीं हुई',
      lastChecked: 'अंतिम जांच',
      connectionStatus: 'नेटवर्क और WebSocket',
      browserOnline: 'ब्राउज़र ऑनलाइन',
      browserOffline: 'ब्राउज़र ऑफ़लाइन',
      websocketConnected: 'लाइव सॉकेट कनेक्टेड',
      websocketDisconnected: 'सॉकेट डिस्कनेक्टेड',
      apiConnectivity: 'बैकएंड API',
      databaseConnectivity: 'डेटाबेस पूल',
      appVersion: 'एप्लिकेशन बिल्ड',
      uptimeLabel: 'सर्वर अपटाइम',
      statusHealthy: 'सामान्य',
      statusDegraded: 'आंशिक',
      statusFailed: 'अप्राप्य',
      notCheckedYet: 'जांच बाकी',
    },
    firstAid: {
      disclaimerTitle: 'आपातकालीन चिकित्सा अस्वीकरण',
      disclaimerBody:
        'ये प्राथमिक चिकित्सा चरण केवल प्रारंभिक मार्गदर्शन के लिए हैं और पेशेवर चिकित्सा सेवा का विकल्प नहीं हैं। गंभीर आपात स्थिति में तुरंत 112 या Emergency SOS पर संपर्क करें।',
      call112: '112 डायल करें',
      openSos: 'SOS खोलें',
      showSteps: 'चरण देखें',
      hideSteps: 'चरण छिपाएं',
      protocols: [
        {
          id: 'cardiac',
          title: 'हृदय आपातकाल / CPR',
          summary: 'व्यक्ति बेहोश हो और सामान्य सांस न ले रहा हो तो तुरंत 112 / SOS कॉल करें और चेस्ट कम्प्रेशन शुरू करें।',
          steps: [
            'प्रतिक्रिया और सामान्य सांस की जांच करें; तुरंत 112 पर कॉल करें या LifeLink SOS सक्रिय करें।',
            'छाती के ठीक बीच में एक हाथ की एड़ी रखें और दूसरे हाथ से ऊपर से लॉक करें।',
            '100–120 दबाव प्रति मिनट की गति से मजबूती और तेजी से दबाएं, और हर दबाव के बाद छाती को पूरा ऊपर आने दें।',
            'एम्बुलेंस टीम या AED आने तक बिना अनावश्यक रुकावट के जारी रखें।',
          ],
        },
        {
          id: 'bleeding',
          title: 'गंभीर चोट / रक्तस्राव',
          summary: 'साफ कपड़े से घाव पर लगातार सीधा दबाव बनाए रखें और भीगी हुई पट्टी को न हटाएं।',
          steps: [
            'साफ कपड़े या गॉज से रक्तस्राव वाले स्थान पर लगातार और मजबूत दबाव डालें।',
            'यदि कपड़ा खून से भीग जाए, तो नीचे का कपड़ा हटाए बिना ऊपर से और साफ परतें रखें।',
            'यदि हड्डी टूटने या रीढ़ की चोट का संदेह न हो, तो प्रभावित अंग को हृदय स्तर से थोड़ा ऊपर रखें।',
            'चिकित्सा सहायता आने तक घायल व्यक्ति को शांत और गर्म रखें।',
          ],
        },
        {
          id: 'respiratory',
          title: 'सांस लेने में कठिनाई',
          summary: 'व्यक्ति को सीधा बैठाएं, तंग कपड़े ढीले करें और उपलब्ध होने पर निर्धारित इनहेलर में मदद करें।',
          steps: [
            'व्यक्ति को आराम से सीधा बैठाने और हल्का आगे झुकने में मदद करें ताकि सांस लेना आसान हो।',
            'गले या छाती के पास के कसे हुए कपड़े, कॉलर या बेल्ट ढीले करें।',
            'यदि डॉक्टर द्वारा निर्धारित रेस्क्यू इनहेलर पास हो, तो उसके उपयोग में सहायता करें।',
            'सांस और बिगड़ने, बोल न पाने या होंठ नीले पड़ने पर तुरंत 112 / SOS पर संपर्क करें।',
          ],
        },
      ],
    },
  },
  mr: {
    nav: {
      home: 'मुख्यपृष्ठ',
      sos: 'तात्काळ एसओएस',
      directory: 'रुग्णालये शोधा',
      appointments: 'डॉक्टर अपॉइंटमेंट',
      beds: 'उपलब्ध खाटा',
      profile: 'वैद्यकीय प्रोफाइल',
      history: 'रुग्णवाहिका इतिहास',
      nani: 'NANI सहाय्यक',
      notifications: 'सूचना',
      healthRecords: 'आरोग्य नोंदी',
      settings: 'सेटिंग्ज',
      viewProfile: 'प्रोफाइल पहा',
      hospitalsShort: 'रुग्णालये',
      doctorsShort: 'डॉक्टर',
      profileShort: 'प्रोफाइल',
      searchPlaceholder: 'रुग्णालये, डॉक्टर, विशेषज्ञ किंवा लक्षणे शोधा...',
      signOut: 'लॉग आउट',
    },
    header: {
      title: 'सेटिंग्ज',
      subtitle: 'तुमचा LifeLink अनुभव, सुरक्षा आणि आपत्कालीन प्राधान्ये व्यवस्थापित करा.',
      activeSynced: 'शीर्ष बारशी समक्रमित',
    },
    categories: {
      generalTitle: 'सामान्य',
      generalSubtitle: 'थीम मोड, सक्रिय भाषा आणि भारतीय प्रादेशिक वेळ स्वरूप.',
      notificationsTitle: 'सूचना',
      notificationsSubtitle: 'अलर्ट ध्वनी, रुग्णवाहिका अद्यतने आणि न वाचलेल्या सूचना नियंत्रित करा.',
      privacyTitle: 'गोपनीयता आणि सुरक्षा',
      privacySubtitle: 'पासवर्ड सुरक्षा, सक्रिय सत्रे, डेटा सामायिकरण संमती आणि DPDP नियंत्रणे.',
      emergencyTitle: 'आपत्कालीन प्राधान्ये',
      emergencySubtitle: 'पसंतीचे रुग्णालय, विश्वासू संपर्क स्थिती आणि वैद्यकीय ओळखपत्र.',
      diagnosticsTitle: 'सिस्टम निदान',
      diagnosticsSubtitle: 'LifeLink API, डेटाबेस जोडणी, WebSocket आणि बिल्ड आवृत्तीची थेट तपासणी.',
      firstAidTitle: 'प्रथमोपचार आपत्कालीन मार्गदर्शक',
      firstAidSubtitle: 'वैद्यकीय पथक येईपर्यंतचे अचूक जीवनरक्षक संदर्भ नियम.',
    },
    general: {
      appearanceLabel: 'थीम आणि स्वरूप',
      appearanceDesc: 'शीर्ष बारशी समक्रमित. सिस्टम मोड डिव्हाइस थीमचे आपोआप अनुसरण करतो.',
      light: 'लाइट',
      dark: 'डार्क',
      system: 'सिस्टम',
      followingOs: 'डिव्हाइस थीमनुसार',
      languageLabel: 'इंटरफेस भाषा',
      languageDesc: 'नेव्हिगेशन, सेटिंग्ज आणि आपत्कालीन सूचना तात्काळ बदलतात.',
      regionalLabel: 'प्रादेशिक प्राधान्ये',
      regionalDesc: 'भारतीय वेळेनुसार आणि निवडलेल्या घड्याळ स्वरूपानुसार.',
      timezoneLabel: 'वेळ क्षेत्र',
      clockFormatLabel: 'वेळ दाखवण्याची पद्धत',
      clock12: '12-तास (AM/PM)',
      clock24: '24-तास',
      regionalStandardLabel: 'प्रादेशिक मानक',
      regionalStandardValue: 'भारत · +91 · INR (₹) · 112 / 108',
      liveClockLabel: 'सध्याची IST वेळ',
    },
    notifications: {
      emergencyAlerts: 'आपत्कालीन अलर्ट',
      emergencyAlertsDesc: 'रुग्णवाहिका नेमल्यास किंवा पोहोचल्यावर ध्वनी व प्राधान्य अलर्ट.',
      appointments: 'अपॉइंटमेंट सूचना',
      appointmentsDesc: 'OPD नोंदणी निश्चिती, वेळेतील बदल आणि आठवणी.',
      ambulanceUpdates: 'रुग्णवाहिका स्थिती अद्यतने',
      ambulanceUpdatesDesc: 'डिस्पॅचपासून आगमनापर्यंत थेट टप्प्यांचे अद्यतन.',
      systemUpdates: 'सिस्टम सूचना',
      systemUpdatesDesc: 'सुरक्षा सूचना, वैद्यकीय आयडी टोकन अद्यतने आणि कनेक्शन संदेश.',
      unreadBadge: 'न वाचलेल्या सूचना',
      markAllRead: 'सर्व वाचलेले म्हणून चिन्हांकित करा',
      markingRead: 'अद्यतनित होत आहे...',
      markedReadDone: 'सर्व सूचना वाचलेल्या म्हणून चिन्हांकित केल्या.',
      openCenter: 'सूचना पहा',
      savedLocally: 'प्राधान्ये या डिव्हाइसवर आपोआप जतन केली जातात.',
    },
    privacy: {
      accountSecurity: 'खाते सुरक्षा',
      emailVerified: 'ईमेल सत्यापित',
      emailRegistered: 'ईमेल नोंदणीकृत',
      phoneVerified: 'फोन सत्यापित',
      phoneUnverified: 'फोन असत्यापित',
      changePassword: 'पासवर्ड बदला',
      currentPassword: 'सध्याचा पासवर्ड',
      newPassword: 'नवीन पासवर्ड (किमान 12 अक्षरे)',
      confirmPassword: 'नवीन पासवर्ड निश्चित करा',
      passwordHint: 'सुरक्षेसाठी पासवर्ड बदलल्यास इतर सर्व सक्रिय सत्रे बंद होतात.',
      updatePasswordBtn: 'पासवर्ड अद्यतनित करा',
      updatingPassword: 'अद्यतनित होत आहे...',
      activeSessions: 'सक्रिय सत्रे',
      loadingSessions: 'सक्रिय सत्रे लोड होत आहेत...',
      currentSessionBadge: 'सध्याचे',
      activeSessionLabel: 'प्रमाणीकृत सत्र',
      expiresLabel: 'कालबाह्य',
      signOutOthers: 'इतर सत्रे लॉग आउट करा',
      signingOutOthers: 'बंद होत आहे...',
      noOtherSessions: 'सध्या फक्त हेच सत्र सक्रिय आहे.',
      emergencyConsent: 'आपत्कालीन डेटा सामायिकरण संमती',
      emergencyConsentDesc: 'SOS दरम्यान पॅरामेडिक्स आणि ER डॉक्टरांना वैद्यकीय प्रोफाइल पाहण्याची परवानगी द्या (DPDP कलम 7).',
      viewAccessHistory: 'प्रवेश इतिहास',
      eraseProfile: 'वैद्यकीय प्रोफाइल पुसा (DPDP कलम 12)',
      erasingProfile: 'पुसले जात आहे...',
    },
    emergency: {
      preferredHospital: 'पसंतीचे आपत्कालीन रुग्णालय',
      preferredHospitalDesc: 'LifeLink मधील नोंदणीकृत रुग्णालय निवडा; उपलब्ध असल्यास रुग्णवाहिका तिथे पाठवण्यास प्राधान्य दिले जाईल.',
      searchHospitalPlaceholder: 'रुग्णालय किंवा शहराच्या नावाने शोधा...',
      clearHospital: 'काढा',
      noHospitalSelected: 'पसंतीचे रुग्णालय निवडलेले नाही',
      noHospitalsFound: 'संचिकेमध्ये जुळणारे रुग्णालय सापडले नाही',
      hospitalSaved: 'पसंतीचे रुग्णालय जतन केले.',
      savingHospital: 'जतन होत आहे...',
      contactsSummary: 'आपत्कालीन संपर्क नेटवर्क',
      contactsSavedOf3: 'जतन केलेले संपर्क (कमाल 3)',
      phoneVerifiedCount: 'फोन-सत्यापित',
      manageContactsBtn: 'संपर्क व्यवस्थापित करा',
      medicalIdStatus: 'वैद्यकीय आयडी सामायिकरण स्थिती',
      sharingActive: 'SOS साठी सक्रिय',
      sharingPaused: 'संमती थांबवली आहे',
      idNotGenerated: 'अद्याप तयार नाही',
      openMedicalId: 'वैद्यकीय आयडी उघडा',
    },
    diagnostics: {
      runTest: 'निदान चाचणी चालवा',
      runningTest: 'थेट तपासणी सुरू आहे...',
      neverTested: 'या सत्रात अद्याप तपासणी नाही',
      lastChecked: 'शेवटची तपासणी',
      connectionStatus: 'नेटवर्क आणि WebSocket',
      browserOnline: 'ब्राउझर ऑनलाइन',
      browserOffline: 'ब्राउझर ऑफलाइन',
      websocketConnected: 'थेट सॉकेट जोडलेले',
      websocketDisconnected: 'सॉकेट खंडित',
      apiConnectivity: 'बॅकएंड API',
      databaseConnectivity: 'डेटाबेस पूल',
      appVersion: 'अॅप बिल्ड',
      uptimeLabel: 'सर्व्हर अपटाइम',
      statusHealthy: 'सक्रिय',
      statusDegraded: 'अंशत: कार्यरत',
      statusFailed: 'उपलब्ध नाही',
      notCheckedYet: 'प्रलंबित',
    },
    firstAid: {
      disclaimerTitle: 'आपत्कालीन वैद्यकीय अस्वीकरण',
      disclaimerBody:
        'खालील प्रथमोपचार सूचना केवळ तात्कालिक संदर्भासाठी आहेत आणि व्यावसायिक वैद्यकीय उपचारांना पर्याय नाहीत. जीवघेण्या आपत्कालीन स्थितीत ताबडतोब 112 वर कॉल करा किंवा Emergency SOS वापरा.',
      call112: '112 डायल करा',
      openSos: 'SOS उघडा',
      showSteps: 'टप्पे पहा',
      hideSteps: 'टप्पे लपवा',
      protocols: [
        {
          id: 'cardiac',
          title: 'हृदयविकार आपत्कालीन / CPR',
          summary: 'व्यक्ती बेशुद्ध असल्यास व सामान्य श्वास घेत नसल्यास ताबडतोब 112 / SOS वर कळवा आणि छातीवर दाब द्या.',
          steps: [
            'प्रतिसाद व श्वसन तपासा; ताबडतोब 112 डायल करा किंवा LifeLink SOS सक्रिय करा.',
            'छातीच्या मध्यभागी एका हाताचा तळवा ठेवा आणि दुसऱ्या हाताने बोटे गुंफून आधार द्या.',
            'मिनिटाला 100–120 वेगाने जोरदार आणि वेगाने दाब द्या; प्रत्येक दाबानंतर छाती पूर्ण वर येऊ द्या.',
            'रुग्णवाहिका पथक किंवा AED येईपर्यंत न थांबता प्रक्रिया सुरू ठेवा.',
          ],
        },
        {
          id: 'bleeding',
          title: 'गंभीर जखम / रक्तस्त्राव',
          summary: 'स्वच्छ कापडाने जखमेवर सलग दाब द्या आणि रक्ताने भिजलेला थर काढू नका.',
          steps: [
            'स्वच्छ गॉझ किंवा कापडाने रक्तस्त्रावाच्या जागी थेट, घट्ट आणि सलग दाब द्या.',
            'कापड भिजल्यास खालचा थर न काढता त्यावर आणखी स्वच्छ थर ठेवा.',
            'हाड मोडले नसल्याची किंवा मणक्याची दुखापत नसल्याची खात्री असल्यास जखमी अवयव हृदयापेक्षा थोडा वर ठेवा.',
            'वैद्यकीय मदत येईपर्यंत रुग्णाला स्थिर आणि उबदार ठेवा.',
          ],
        },
        {
          id: 'respiratory',
          title: 'श्वसनाचा त्रास',
          summary: 'व्यक्तीला सरळ बसवा, घट्ट कपडे सैल करा आणि उपलब्ध असल्यास निर्धारित इनहेलरसाठी मदत करा.',
          steps: [
            'श्वास घेणे सोपे व्हावे यासाठी व्यक्तीला आरामात सरळ व किंचित पुढे झुकून बसण्यास मदत करा.',
            'गळ्याभोवती किंवा छातीवरील घट्ट कॉलर, स्कार्फ किंवा बेल्ट सैल करा.',
            'रुग्णाचा स्वतःचा निर्धारित रेस्क्यू इनहेलर जवळ असल्यास तो वापरण्यास मदत करा.',
            'श्वास अधिक बिघडल्यास, बोलता न आल्यास किंवा ओठ निळे पडल्यास ताबडतोब 112 / SOS वर संपर्क साधा.',
          ],
        },
      ],
    },
  },
};

export function getSettingsCopy(lang: SupportedLanguage = 'en'): SettingsCopy {
  return COPY[lang] || COPY.en;
}

export function formatClockWithPreference(
  dateInput: Date | string | number,
  timeFormat: TimeFormatPreference = '12h'
): string {
  const date = typeof dateInput === 'string' || typeof dateInput === 'number' ? new Date(dateInput) : dateInput;
  if (isNaN(date.getTime())) return '—';
  const dateStr = date.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timeStr = date.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: timeFormat === '12h',
  });
  return `${dateStr}, ${timeStr} IST`;
}

