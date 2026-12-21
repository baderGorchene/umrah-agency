import { useState, useEffect } from "react";
import {
  Routes,
  Route,
  Navigate,
  useNavigate,
  useLocation,
} from "react-router-dom";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { LoginView } from "./components/LoginView";
import { Suspense, lazy } from "react";
import i18n from "./i18n";

const DashboardView = lazy(() =>
  import("./components/DashboardView").then((module) => ({
    default: module.DashboardView,
  })),
);
const PilgrimsView = lazy(() =>
  import("./components/PilgrimsView").then((module) => ({
    default: module.PilgrimsView,
  })),
);
const PassportsView = lazy(() =>
  import("./components/PassportsView").then((module) => ({
    default: module.PassportsView,
  })),
);
const StaffView = lazy(() =>
  import("./components/StaffView").then((module) => ({
    default: module.StaffView,
  })),
);
const TripsView = lazy(() =>
  import("./components/TripsView").then((module) => ({
    default: module.TripsView,
  })),
);
const QrCenterView = lazy(() =>
  import("./components/QrCenterView").then((module) => ({
    default: module.QrCenterView,
  })),
);
const BadgePage = lazy(() =>
  import("./components/BadgePage").then((module) => ({
    default: module.BadgePage,
  })),
);
const DocumentsView = lazy(() =>
  import("./components/DocumentsView").then((module) => ({
    default: module.DocumentsView,
  })),
);
const SettingsView = lazy(() =>
  import("./components/SettingsView").then((module) => ({
    default: module.SettingsView,
  })),
);
const UsersView = lazy(() =>
  import("./components/UsersView").then((module) => ({
    default: module.UsersView,
  })),
);
import { SecurityModal } from "./components/SecurityModal";
import { NotificationDrawer } from "./components/NotificationDrawer";

import {
  initialAgencySettings,
  initialPilgrims,
  initialStaff,
  initialTrips,
  initialPosts,
  initialNotifications,
} from "./mockData";

import {
  getAgencySettings,
  updateAgencySettings,
} from "./services/agencyService";
import {
  getTrips,
  createTrip,
  updateTrip,
  deleteTrip,
} from "./services/tripsService";
import {
  getPilgrims,
  createPilgrim,
  updatePilgrim,
  deletePilgrim,
} from "./services/pilgrimsService";
import {
  getStaff,
  createStaff,
  updateStaff,
  deleteStaff,
} from "./services/staffService";
import { getPosts, createPost, deletePost } from "./services/postsService";
import {
  getNotifications,
  createNotification,
  markAllNotificationsAsRead,
  clearAllNotifications,
} from "./services/notificationsService";
import { logoutUser, fetchUserProfile } from "./services/authService";
import { supabase, isSupabaseConfigured } from "./lib/supabase";
import { saveDocumentRecord } from "./services/documentsService";

import {
  Language,
  Pilgrim,
  Staff,
  Trip,
  Post,
  AgencySettings,
  AppNotification,
  UserProfile,
  UserRole,
  PassportEntry,
} from "./types";

export default function App() {
  const navigate = useNavigate();
  const location = useLocation();

  // Auth State
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [, setJwtToken] = useState<string | null>(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const [lang, setLang] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem("umrah_app_language");
      if (saved === "FR" || saved === "AR") {
        return saved;
      }
    } catch {
      // ignore
    }
    return "AR";
  });

  // Core Dynamic Data States
  const [agencySettings, setAgencySettings] = useState<AgencySettings>(
    initialAgencySettings,
  );
  const [pilgrims, setPilgrims] = useState<Pilgrim[]>(() => {
    try {
      const saved = localStorage.getItem("umrah_pilgrims_registry");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (e) {
      console.warn("Failed to load saved pilgrims registry:", e);
    }
    return initialPilgrims;
  });
  const [passports, setPassports] = useState<PassportEntry[]>(() => {
    try {
      const saved = localStorage.getItem("umrah_passports_registry");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter((p: any) => !p.id?.startsWith("pass-"));
        }
      }
    } catch (e) {
      console.warn("Failed to load saved passports registry:", e);
    }
    return [];
  });
  const [staff, setStaff] = useState<Staff[]>(initialStaff);
  const [trips, setTrips] = useState<Trip[]>(initialTrips);
  const [posts, setPosts] = useState<Post[]>(initialPosts);
  const [notifications, setNotifications] =
    useState<AppNotification[]>(initialNotifications);

  // Sync passports & pilgrims to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(
        "umrah_passports_registry",
        JSON.stringify(passports),
      );
    } catch (e) {
      console.warn("Failed to persist passports registry:", e);
    }
  }, [passports]);

  useEffect(() => {
    try {
      if (pilgrims.length > 0) {
        localStorage.setItem(
          "umrah_pilgrims_registry",
          JSON.stringify(pilgrims),
        );
      }
    } catch (e) {
      console.warn("Failed to persist pilgrims registry:", e);
    }
  }, [pilgrims]);

  // Modals & Drawers
  const [isSecurityModalOpen, setIsSecurityModalOpen] = useState(false);
  const [isNotificationDrawerOpen, setIsNotificationDrawerOpen] =
    useState(false);
  const [isAddPilgrimModalOpen, setIsAddPilgrimModalOpen] = useState(false);
  const [isAddStaffModalOpen, setIsAddStaffModalOpen] = useState(false);
  const [isAddTripModalOpen, setIsAddTripModalOpen] = useState(false);
  const [selectedTripForQr, setSelectedTripForQr] = useState<
    string | undefined
  >(undefined);

  // Supabase Auth State Listener & Session Restoration
  useEffect(() => {
    // 1. Restore local session cache fallback if Supabase is offline / not configured
    try {
      const savedSession = localStorage.getItem("umrah_user_session");
      if (savedSession) {
        const { user, token, timestamp } = JSON.parse(savedSession);
        const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
        if (
          Date.now() - timestamp < ONE_WEEK_MS &&
          (user?.role === "admin" || user?.isConfirmed === true)
        ) {
          setCurrentUser(user);
          setJwtToken(token);
          setIsLoggedIn(true);
        } else {
          localStorage.removeItem("umrah_user_session");
        }
      }
    } catch (e) {
      console.warn("Failed to load saved session from local storage:", e);
    }

    if (!isSupabaseConfigured()) return;

    // 2. Check existing Supabase session
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (session?.user) {
        const profile = await fetchUserProfile(
          session.user.id,
          session.user.email || "",
        );
        if (profile) {
          if (profile.role !== "admin" && profile.isConfirmed !== true) {
            await logoutUser();
            setIsLoggedIn(false);
            setCurrentUser(null);
            setJwtToken(null);
            localStorage.removeItem("umrah_user_session");
            return;
          }
          setCurrentUser(profile);
          setJwtToken(session.access_token);
          setIsLoggedIn(true);
        }
      }
    });

    // 3. Listen to Supabase authentication state changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (session?.user) {
        const profile = await fetchUserProfile(
          session.user.id,
          session.user.email || "",
        );
        if (profile) {
          if (profile.role !== "admin" && profile.isConfirmed !== true) {
            await logoutUser();
            setIsLoggedIn(false);
            setCurrentUser(null);
            setJwtToken(null);
            localStorage.removeItem("umrah_user_session");
            return;
          }
          setCurrentUser(profile);
          setJwtToken(session.access_token);
          setIsLoggedIn(true);
        }
      } else if (_event === "SIGNED_OUT") {
        setIsLoggedIn(false);
        setCurrentUser(null);
        setJwtToken(null);
        try {
          localStorage.removeItem("umrah_user_session");
        } catch {
          // ignore
        }
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // On-demand route-based network fetching to optimize data transfer and prevent loading unused tables.
  useEffect(() => {
    if (!isLoggedIn) return;

    const path = location.pathname;

    async function loadRouteData() {
      try {
        // 1. Settings (Fetch when settings, users, or documents page is loaded)
        if (
          path === "/settings" ||
          path.startsWith("/settings") ||
          path === "/users" ||
          path === "/documents"
        ) {
          const fetchedSettings = await getAgencySettings();
          setAgencySettings(fetchedSettings);
        }

        // 2. Core dynamic data: always fetch fresh trips, pilgrims, and staff from Supabase/API
        if (
          path === "/" ||
          path === "/pilgrims" ||
          path === "/passports" ||
          path === "/staff" ||
          path === "/trips" ||
          path === "/qr-center" ||
          path === "/documents"
        ) {
          const fetchedTrips = await getTrips();
          const currentTrips = fetchedTrips.length > 0 ? fetchedTrips : trips;

          const [fetchedPilgrims, fetchedStaff] = await Promise.all([
            getPilgrims(currentTrips),
            getStaff(currentTrips),
          ]);

          // Compute exact pilgrim and guide counts per trip from actual rows
          const pilgrimCounts: Record<string, number> = {};
          fetchedPilgrims.forEach((p) => {
            if (p.tripId) {
              pilgrimCounts[p.tripId] = (pilgrimCounts[p.tripId] || 0) + 1;
            }
          });

          const staffCounts: Record<string, number> = {};
          fetchedStaff.forEach((s) => {
            if (s.tripId) {
              staffCounts[s.tripId] = (staffCounts[s.tripId] || 0) + 1;
            }
          });

          const syncedTrips = currentTrips.map((t) => ({
            ...t,
            pilgrimCount: pilgrimCounts[t.id] ?? t.pilgrimCount ?? 0,
            guideCount: staffCounts[t.id] ?? t.guideCount ?? 0,
          }));

          setTrips(syncedTrips);
          setPilgrims(fetchedPilgrims);
          setStaff(fetchedStaff);
        }

        // 3. Posts (Only load on news view)
        if (path === "/news") {
          const fetchedPosts = await getPosts(trips);
          setPosts(fetchedPosts);
        }
      } catch (err) {
        console.error("Error loading route-specific data:", err);
      }
    }

    loadRouteData();
  }, [location.pathname, isLoggedIn]);

  // Fetch notifications only when the notification drawer is actively opened
  useEffect(() => {
    if (isNotificationDrawerOpen && isLoggedIn) {
      getNotifications().then((fetchedNotifs) => {
        setNotifications(fetchedNotifs);
      });
    }
  }, [isNotificationDrawerOpen, isLoggedIn]);

  // Sync document direction (RTL/LTR) with selected language and update i18next language
  useEffect(() => {
    document.documentElement.setAttribute("dir", lang === "AR" ? "rtl" : "ltr");
    document.documentElement.setAttribute("lang", lang.toLowerCase());

    try {
      localStorage.setItem("umrah_app_language", lang);
    } catch {
      // ignore
    }

    // sync i18next
    try {
      i18n.changeLanguage(lang === "FR" ? "fr" : "ar");
    } catch (err) {
      // ignore if i18n not available
    }
  }, [lang]);

  const isRtl = lang === "AR";
  const userRole: UserRole = currentUser?.role || "admin";

  // Unread notifications count
  const unreadNotifsCount = notifications.filter((n) => !n.read).length;

  // Handlers for Auth
  const handleLoginSuccess = (user: UserProfile, token: string | null) => {
    setCurrentUser(user);
    setJwtToken(token);
    setIsLoggedIn(true);
    try {
      localStorage.setItem(
        "umrah_user_session",
        JSON.stringify({ user, token, timestamp: Date.now() }),
      );
    } catch (e) {
      console.warn("Failed to persist user session:", e);
    }
  };

  const handleLogout = async () => {
    await logoutUser();
    setIsLoggedIn(false);
    setCurrentUser(null);
    setJwtToken(null);
    try {
      localStorage.removeItem("umrah_user_session");
    } catch (e) {
      console.warn("Failed to clear saved session:", e);
    }
  };

  // Handlers for Agency Settings
  const handleUpdateSettings = async (newSettings: AgencySettings) => {
    setAgencySettings(newSettings);
    await updateAgencySettings(newSettings);
  };

  // Handlers for Pilgrims
  const handleAddPilgrim = async (
    newPilgrimData: Omit<Pilgrim, "id">,
    pendingDocument?: {
      filePath: string;
      fileUrl?: string;
      mimeType?: string;
      fileName?: string;
    },
  ) => {
    const created = await createPilgrim(newPilgrimData, trips);
    if (created) {
      setPilgrims((prev) => [created, ...prev]);

      // If a document was provided (passport scan), save it linked to the created pilgrim
      if (pendingDocument) {
        try {
          await saveDocumentRecord({
            pilgrimId: created.id,
            fileName:
              pendingDocument.fileName ||
              pendingDocument.filePath.split("/").pop() ||
              "passport",
            filePath: pendingDocument.filePath,
            fileUrl: pendingDocument.fileUrl,
            mimeType: pendingDocument.mimeType,
          });
        } catch (err) {
          console.warn("Failed to save pending document for pilgrim", err);
        }
      }

      // Update trip pilgrim count locally
      setTrips((prev) =>
        prev.map((t) =>
          t.id === created.tripId
            ? { ...t, pilgrimCount: (t.pilgrimCount || 0) + 1 }
            : t,
        ),
      );

      // Add Notification
      const notifData = {
        title: lang === "FR" ? "Nouveau Pèlerin" : "معتمر جديد",
        message:
          lang === "FR"
            ? `Le pèlerin ${created.nameLatin || created.nameArabic || "pèlerin"} a été ajouté`
            : `تمت إضافة المعتمر ${created.nameArabic || created.nameLatin || "المعتمر"}`,
        read: false,
        type: "trip" as const,
      };
      const createdNotif = await createNotification(notifData);
      if (createdNotif) {
        setNotifications((prev) => [createdNotif, ...prev]);
      }
    }
  };

  const handleEditPilgrim = async (updated: Pilgrim) => {
    const oldPilgrim = pilgrims.find((p) => p.id === updated.id);
    setPilgrims((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));

    if (oldPilgrim && oldPilgrim.tripId !== updated.tripId) {
      setTrips((prev) =>
        prev.map((t) => {
          if (t.id === oldPilgrim.tripId) {
            return {
              ...t,
              pilgrimCount: Math.max(0, (t.pilgrimCount || 1) - 1),
            };
          }
          if (t.id === updated.tripId) {
            return { ...t, pilgrimCount: (t.pilgrimCount || 0) + 1 };
          }
          return t;
        }),
      );
    }

    await updatePilgrim(updated);
  };

  const handleDeletePilgrim = async (id: string) => {
    const pilgrimToDelete = pilgrims.find((p) => p.id === id);
    setPilgrims((prev) => prev.filter((p) => p.id !== id));

    if (pilgrimToDelete?.tripId) {
      setTrips((prev) =>
        prev.map((t) =>
          t.id === pilgrimToDelete.tripId
            ? { ...t, pilgrimCount: Math.max(0, (t.pilgrimCount || 1) - 1) }
            : t,
        ),
      );
    }

    await deletePilgrim(id);
  };

  // Handlers for Passports
  const handleAddPassport = (
    entryData: Omit<PassportEntry, "id" | "scannedAt">,
  ): { success: boolean; duplicate?: boolean; existing?: PassportEntry } => {
    const normalizedIncoming = entryData.passportNumber.trim().toUpperCase();
    const existing = passports.find(
      (p) => p.passportNumber.trim().toUpperCase() === normalizedIncoming,
    );

    if (existing) {
      return { success: false, duplicate: true, existing };
    }

    const newEntry: PassportEntry = {
      ...entryData,
      id: `pass_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      passportNumber: normalizedIncoming,
      scannedAt: new Date().toISOString(),
    };

    setPassports((prev) => [newEntry, ...prev]);
    return { success: true };
  };

  const handleEditPassport = (updated: PassportEntry) => {
    setPassports((prev) =>
      prev.map((p) => (p.id === updated.id ? updated : p)),
    );
  };

  const handleDeletePassport = (id: string) => {
    setPassports((prev) => prev.filter((p) => p.id !== id));
  };

  // Handlers for Staff
  const handleAddStaff = async (newStaffData: Omit<Staff, "id">) => {
    const created = await createStaff(newStaffData, trips);
    if (created) {
      setStaff((prev) => [created, ...prev]);
      if (created.tripId) {
        setTrips((prev) =>
          prev.map((t) =>
            t.id === created.tripId
              ? { ...t, guideCount: (t.guideCount || 0) + 1 }
              : t,
          ),
        );
      }
    }
  };

  const handleEditStaff = async (updated: Staff) => {
    const oldStaff = staff.find((s) => s.id === updated.id);
    setStaff((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));

    if (oldStaff && oldStaff.tripId !== updated.tripId) {
      setTrips((prev) =>
        prev.map((t) => {
          if (t.id === oldStaff.tripId) {
            return { ...t, guideCount: Math.max(0, (t.guideCount || 1) - 1) };
          }
          if (t.id === updated.tripId) {
            return { ...t, guideCount: (t.guideCount || 0) + 1 };
          }
          return t;
        }),
      );
    }

    await updateStaff(updated);
  };

  const handleDeleteStaff = async (id: string) => {
    const staffToDelete = staff.find((s) => s.id === id);
    setStaff((prev) => prev.filter((s) => s.id !== id));

    if (staffToDelete?.tripId) {
      setTrips((prev) =>
        prev.map((t) =>
          t.id === staffToDelete.tripId
            ? { ...t, guideCount: Math.max(0, (t.guideCount || 1) - 1) }
            : t,
        ),
      );
    }

    await deleteStaff(id);
  };

  // Handlers for Trips
  const handleAddTrip = async (newTripData: Omit<Trip, "id">) => {
    const created = await createTrip(newTripData);
    if (created) {
      setTrips((prev) => [created, ...prev]);
    }
  };

  const handleEditTrip = async (updated: Trip) => {
    setTrips((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    await updateTrip(updated);
  };

  const handleDeleteTrip = async (id: string) => {
    // Optimistic UI update: remove immediately from state
    setTrips((prev) => prev.filter((t) => t.id !== id));

    // Call backend API / Firebase / database service
    try {
      await deleteTrip(id); // Ensure deleteTrip is imported/defined in your services
    } catch (error) {
      console.error("Failed to delete trip:", error);
      // Optional: re-fetch or restore previous state on error
    }
  };
  // Handlers for Posts
  const handleAddPost = async (newPostData: Omit<Post, "id" | "createdAt">) => {
    const created = await createPost(newPostData, trips);
    if (created) {
      setPosts((prev) => [created, ...prev]);

      if (created.notifyPush) {
        const notif = await createNotification({
          title:
            lang === "FR"
              ? "Nouvelle publication de l'agence"
              : "منشور جديد من الوكالة",
          message: created.title,
          read: false,
          type: "info",
        });
        if (notif) {
          setNotifications((prev) => [notif, ...prev]);
        }
      }
    }
  };

  const handleDeletePost = async (id: string) => {
    setPosts((prev) => prev.filter((p) => p.id !== id));
    await deletePost(id);
  };

  // Search result jump
  const handleSelectSearchResult = (type: "pilgrim" | "staff" | "trip") => {
    if (type === "pilgrim") navigate("/pilgrims");
    else if (type === "staff") navigate("/staff");
    else if (type === "trip") navigate("/trips");
  };

  const isBadgeRoute = location.pathname.startsWith("/badge");

  // Render the badge page as a standalone responsive page without the app shell
  if (isBadgeRoute) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col items-center justify-center font-bold">
            <div className="w-10 h-10 border-4 border-emerald-500/20 border-t-emerald-600 rounded-full animate-spin mb-3" />
            <p className="text-sm text-slate-600">
              جاري تحميل بطاقة المعتمر...
            </p>
          </div>
        }
      >
        <BadgePage />
      </Suspense>
    );
  }

  if (!isLoggedIn) {
    return (
      <LoginView
        onLoginSuccess={handleLoginSuccess}
        lang={lang}
        onLanguageToggle={() =>
          setLang((prev) => (prev === "FR" ? "AR" : "FR"))
        }
      />
    );
  }

  return (
    <div
      dir={isRtl ? "rtl" : "ltr"}
      className="min-h-screen bg-slate-50 text-slate-900 flex font-sans antialiased selection:bg-black selection:text-white"
    >
      {/* App Shell Sidebar */}
      <Sidebar
        onLogout={handleLogout}
        lang={lang}
        currentUser={currentUser}
        agencySettings={agencySettings}
        mobileOpen={isMobileMenuOpen}
        onMobileClose={() => setIsMobileMenuOpen(false)}
      />

      {/* Main Container */}
      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          lang={lang}
          onLanguageToggle={() =>
            setLang((prev) => (prev === "FR" ? "AR" : "FR"))
          }
          onOpenSecurityModal={() => setIsSecurityModalOpen(true)}
          onOpenNotifications={() => setIsNotificationDrawerOpen(true)}
          unreadNotifsCount={unreadNotifsCount}
          pilgrims={pilgrims}
          staff={staff}
          trips={trips}
          onSelectSearchResult={handleSelectSearchResult}
          currentUser={currentUser}
          onOpenMenu={() => setIsMobileMenuOpen(true)}
        />

        {/* Dynamic Router Page Views */}
        <main className="p-3 sm:p-6 md:p-8 max-w-7xl w-full mx-auto flex-1">
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-24">
                <div className="w-8 h-8 border-4 border-slate-300 border-t-black rounded-full animate-spin"></div>
              </div>
            }
          >
            <Routes>
              <Route
                path="/"
                element={
                  <DashboardView
                    lang={lang}
                    pilgrims={pilgrims}
                    staff={staff}
                    trips={trips}
                    onOpenAddPilgrimModal={() => {
                      navigate("/pilgrims");
                      setIsAddPilgrimModalOpen(true);
                    }}
                    onOpenAddStaffModal={() => {
                      navigate("/staff");
                      setIsAddStaffModalOpen(true);
                    }}
                    onOpenAddTripModal={() => {
                      navigate("/trips");
                      setIsAddTripModalOpen(true);
                    }}
                  />
                }
              />

              {/* Pilgrims View: Admin & Agent */}
              <Route
                path="/pilgrims"
                element={
                  ["admin", "agent"].includes(userRole) ? (
                    <PilgrimsView
                      lang={lang}
                      pilgrims={pilgrims}
                      trips={trips}
                      onAddPilgrim={handleAddPilgrim}
                      onEditPilgrim={handleEditPilgrim}
                      onDeletePilgrim={handleDeletePilgrim}
                      isAddModalOpen={isAddPilgrimModalOpen}
                      setIsAddModalOpen={setIsAddPilgrimModalOpen}
                      onAddPassport={handleAddPassport}
                    />
                  ) : (
                    <Navigate to="/" replace />
                  )
                }
              />

              {/* Passports Extraction & Registry View: Admin & Agent */}
              <Route
                path="/passports"
                element={
                  ["admin", "agent"].includes(userRole) ? (
                    <PassportsView
                      lang={lang}
                      passports={passports}
                      pilgrims={pilgrims}
                      onAddPassport={handleAddPassport}
                      onEditPassport={handleEditPassport}
                      onDeletePassport={handleDeletePassport}
                      trips={trips}
                      onAddPilgrim={handleAddPilgrim}
                    />
                  ) : (
                    <Navigate to="/" replace />
                  )
                }
              />

              {/* Staff View: Admin & Agent */}
              <Route
                path="/staff"
                element={
                  ["admin", "agent"].includes(userRole) ? (
                    <StaffView
                      lang={lang}
                      staffList={staff}
                      trips={trips}
                      onAddStaff={handleAddStaff}
                      onEditStaff={handleEditStaff}
                      onDeleteStaff={handleDeleteStaff}
                      isAddModalOpen={isAddStaffModalOpen}
                      setIsAddModalOpen={setIsAddStaffModalOpen}
                    />
                  ) : (
                    <Navigate to="/" replace />
                  )
                }
              />

              {/* Trips View: Admin & Agent */}
              <Route
                path="/trips"
                element={
                  ["admin", "agent"].includes(userRole) ? (
                    <TripsView
                      lang={lang}
                      trips={trips}
                      onAddTrip={handleAddTrip}
                      onEditTrip={handleEditTrip}
                      onNavigateToQrCenter={(tripId) => {
                        setSelectedTripForQr(tripId);
                        navigate(`/qr-center?tripId=${tripId}`);
                      }}
                      isAddModalOpen={isAddTripModalOpen}
                      setIsAddModalOpen={setIsAddTripModalOpen}
                      onDeleteTrip={handleDeleteTrip}
                    />
                  ) : (
                    <Navigate to="/" replace />
                  )
                }
              />

              {/* QR Center: All Roles */}
              <Route
                path="/qr-center"
                element={
                  <QrCenterView
                    lang={lang}
                    trips={trips}
                    pilgrims={pilgrims}
                    staff={staff}
                    selectedTripId={selectedTripForQr}
                  />
                }
              />

              <Route path="/badge/:code" element={<BadgePage />} />

              {/* Documents View: Admin & Agent */}
              <Route
                path="/documents"
                element={
                  ["admin", "agent"].includes(userRole) ? (
                    <DocumentsView
                      lang={lang}
                      trips={trips}
                      pilgrims={pilgrims}
                      agencySettings={agencySettings}
                      onAddPilgrim={handleAddPilgrim}
                      onEditPilgrim={handleEditPilgrim}
                      onAddPassport={handleAddPassport}
                    />
                  ) : (
                    <Navigate to="/" replace />
                  )
                }
              />

              {/* Agency Profile / Settings: Admin only */}
              <Route
                path="/settings"
                element={
                  userRole === "admin" ? (
                    <SettingsView
                      lang={lang}
                      settings={agencySettings}
                      onUpdateSettings={handleUpdateSettings}
                    />
                  ) : (
                    <Navigate to="/" replace />
                  )
                }
              />
              <Route
                path="/settings/agency"
                element={<Navigate to="/settings" replace />}
              />

              {/* Users Management: Admin only */}
              <Route
                path="/users"
                element={
                  userRole === "admin" ? (
                    <UsersView lang={lang} />
                  ) : (
                    <Navigate to="/" replace />
                  )
                }
              />
              <Route
                path="/settings/users"
                element={<Navigate to="/users" replace />}
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </main>
      </div>

      {/* Global Modals & Drawers */}
      <SecurityModal
        lang={lang}
        isOpen={isSecurityModalOpen}
        onClose={() => setIsSecurityModalOpen(false)}
      />

      <NotificationDrawer
        lang={lang}
        isOpen={isNotificationDrawerOpen}
        onClose={() => setIsNotificationDrawerOpen(false)}
        notifications={notifications}
        onMarkAllAsRead={async () => {
          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
          await markAllNotificationsAsRead();
        }}
        onClearAll={async () => {
          setNotifications([]);
          await clearAllNotifications();
        }}
      />
    </div>
  );
}
