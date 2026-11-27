import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { ThemeProvider } from "./context/ThemeContext";

// Auth & Common
import Login from "./pages/auth/Login";
import Register from "./pages/auth/Register";
import LandingPage from "./pages/LandingPage";
import Profile from "./pages/common/Profile";
import Invite from "./pages/Invite";
import ResetAdminPassword from "./pages/ResetAdminPassword";
import InstitutionDirectory from "./pages/InstitutionDirectory";

// Layouts
import FarmerLayout from "./components/layouts/FarmerLayout";
import ExpertLayout from "./components/layouts/ExpertLayout";
import AdminLayout from "./components/layouts/AdminLayout";
import StudentLayout from "./components/layouts/StudentLayout";

// Migrated Farmer Pages
import FarmerHome from "./pages/farmer/FarmerHome";
import MarketPlace from "./pages/farmer/MarketPlace";
import ProductDetail from "./pages/farmer/ProductDetail";
import Cart from "./pages/farmer/Cart";
import FarmerAppointments from "./pages/farmer/Appointments";
import ExpertDirectory from "./pages/farmer/ExpertDirectory";
import FarmerChat from "./pages/farmer/Chat";
import Forum from "./pages/farmer/Forum";
import ForumPost from "./pages/farmer/ForumPost";
import Schemes from "./pages/farmer/Schemes";
import OrderHistory from "./pages/farmer/OrderHistory";
import AIDiagnosis from "./pages/farmer/AIDiagnosis";
import FarmerProfile from "./pages/farmer/FarmerProfile";
import FarmLifecycle from "./pages/farmer/FarmLifecycle";
import CropIntelligence from "./pages/farmer/CropIntelligence";
import AICopilot from "./pages/farmer/AICopilot";
import ExpenseTracker from "./pages/farmer/ExpenseTracker";
import FarmAnalytics from "./pages/farmer/FarmAnalytics";
import SustainabilityScore from "./pages/farmer/SustainabilityScore";
import EquipmentRental from "./pages/farmer/EquipmentRental";
import VeterinaryCare from "./pages/farmer/VeterinaryCare";
import TripartiteCases from "./pages/farmer/TripartiteCases";
import MarketIntelligence from "./pages/farmer/MarketIntelligence";
import LiveMonitoring from "./pages/farmer/LiveMonitoring";

// Migrated Expert Pages
import ExpertHome from "./pages/expert/ExpertHome";
import AppointmentManager from "./pages/expert/AppointmentManager";
import ExpertChat from "./pages/expert/ExpertChat";
import ConsultationHistory from "./pages/expert/ConsultationHistory";
const VideoCall = React.lazy(() => import("./pages/expert/VideoCall"));

// Migrated Student Pages
import StudentDashboard from "./pages/student/StudentDashboard";
import Courses from "./pages/student/Courses";
import QuizArena from "./pages/student/QuizArena";
import CaseStudyAnalysis from "./pages/student/CaseStudyAnalysis";

// Migrated Admin Pages
import AdminHome from "./pages/admin/AdminHome";
import ManageUsers from "./pages/admin/ManageUsers";
import ManageProducts from "./pages/admin/ManageProducts";
import ManageSchemes from "./pages/admin/ManageSchemes";
import ManageAppointments from "./pages/admin/ManageAppointments";
import ForumModeration from "./pages/admin/ForumModeration";
import ManageInstitutions from "./pages/admin/ManageInstitutions";

const normalizeRole = (role?: string) => {
  const r = (role || "").toLowerCase();
  if (r === "builder_admin" || r === "client_admin" || r === "admin") return "admin";
  if (r === "professor" || r === "scientist" || r === "expert") return "expert";
  if (r === "student") return "student";
  return "farmer";
};

const getSafeUser = (authUser: any) => {
  if (authUser) return authUser;
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem("ff_user") : null;
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const ProtectedRoleRoute = ({ children, roles }: { children: React.ReactNode; roles?: string[] }) => {
  const auth = useSelector((s: any) => s.auth);
  const isAuthenticated = auth?.isAuthenticated || (typeof window !== "undefined" && !!localStorage.getItem("ff_token"));
  const storedUser = getSafeUser(auth?.user);

  if (!isAuthenticated) return <Navigate to="/login" replace />;

  if (roles && roles.length > 0) {
    const userRole = normalizeRole(storedUser?.role);
    const allowed = roles.map((r) => normalizeRole(r));
    if (!allowed.includes(userRole)) return <Navigate to="/" replace />;
  }

  return <>{children}</>;
};

export default function App() {
  const auth = useSelector((s: any) => s.auth);
  const isAuthenticated = auth?.isAuthenticated || (typeof window !== "undefined" && !!localStorage.getItem("ff_token"));
  const storedUser = getSafeUser(auth?.user);

  const defaultRedirect = () => {
    if (!isAuthenticated) return "/";
    const role = normalizeRole(storedUser?.role);
    if (role === "admin") return "/admin";
    if (role === "expert") return "/expert";
    if (role === "student") return "/student";
    return "/farmer";
  };

  return (
    <ThemeProvider>
      <Routes>
        {/* Public Routes */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={isAuthenticated ? <Navigate to={defaultRedirect()} replace /> : <Login />} />
        <Route path="/register" element={isAuthenticated ? <Navigate to={defaultRedirect()} replace /> : <Register />} />
        <Route path="/invite" element={<Invite />} />
        <Route path="/reset-password" element={<ResetAdminPassword />} />
        <Route path="/institutions" element={<InstitutionDirectory standalone />} />

        {/* Destination Direct Standalone Shortcuts */}
        <Route path="/dashboard" element={<Navigate to={defaultRedirect()} replace />} />
        <Route path="/livestock" element={<Navigate to="/farmer/veterinary" replace />} />
        <Route path="/equipment" element={<Navigate to="/farmer/equipment" replace />} />
        <Route path="/consultations" element={<Navigate to="/farmer/appointments" replace />} />
        <Route path="/education" element={<Navigate to="/student/courses" replace />} />
        <Route path="/forum" element={<Navigate to="/farmer/forum" replace />} />
        <Route path="/marketplace" element={<Navigate to="/farmer/marketplace" replace />} />

        {/* Farmer Portal */}
        <Route
          path="/farmer"
          element={
            <ProtectedRoleRoute roles={["farmer"]}>
              <FarmerLayout />
            </ProtectedRoleRoute>
          }
        >
          <Route index element={<FarmerHome />} />
          <Route path="monitoring" element={<LiveMonitoring />} />
          <Route path="copilot" element={<AICopilot />} />
          <Route path="profile" element={<FarmerProfile />} />
          <Route path="lifecycle" element={<FarmLifecycle />} />
          <Route path="crops" element={<CropIntelligence />} />
          <Route path="diagnosis" element={<AIDiagnosis />} />
          <Route path="schemes" element={<Schemes />} />
          <Route path="expenses" element={<ExpenseTracker />} />
          <Route path="analytics" element={<FarmAnalytics />} />
          <Route path="sustainability" element={<SustainabilityScore />} />
          <Route path="equipment" element={<EquipmentRental />} />
          <Route path="market-intelligence" element={<MarketIntelligence />} />
          <Route path="veterinary" element={<VeterinaryCare />} />
          <Route path="cases" element={<TripartiteCases />} />
          <Route path="marketplace" element={<MarketPlace />} />
          <Route path="marketplace/:id" element={<ProductDetail />} />
          <Route path="cart" element={<Cart />} />
          <Route path="appointments" element={<FarmerAppointments />} />
          <Route path="experts" element={<ExpertDirectory />} />
          <Route path="chat" element={<FarmerChat />} />
          <Route path="chat/:conversationId" element={<FarmerChat />} />
          <Route path="video/:appointmentId" element={<React.Suspense fallback={<div className="p-8 text-center text-gray-500">Connecting to secure consultation room...</div>}><VideoCall /></React.Suspense>} />
          <Route path="forum" element={<Forum />} />
          <Route path="forum/:id" element={<ForumPost />} />
          <Route path="institutions" element={<InstitutionDirectory />} />
          <Route path="orders" element={<OrderHistory />} />
        </Route>

        {/* Student Mode Portal */}
        <Route
          path="/student"
          element={
            <ProtectedRoleRoute roles={["student"]}>
              <StudentLayout />
            </ProtectedRoleRoute>
          }
        >
          <Route index element={<StudentDashboard />} />
          <Route path="courses" element={<Courses />} />
          <Route path="quizzes" element={<QuizArena />} />
          <Route path="cases" element={<CaseStudyAnalysis />} />
          <Route path="institutions" element={<InstitutionDirectory />} />
          <Route path="profile" element={<Profile />} />
        </Route>

        {/* Expert & Specialist Portal */}
        <Route
          path="/expert"
          element={
            <ProtectedRoleRoute roles={["expert", "professor", "scientist"]}>
              <ExpertLayout />
            </ProtectedRoleRoute>
          }
        >
          <Route index element={<ExpertHome />} />
          <Route path="appointments" element={<AppointmentManager />} />
          <Route path="chat" element={<ExpertChat />} />
          <Route path="chat/:conversationId" element={<ExpertChat />} />
          <Route path="history" element={<ConsultationHistory />} />
          <Route path="video/:appointmentId" element={<React.Suspense fallback={<div className="p-8 text-center text-gray-500">Connecting to secure consultation room...</div>}><VideoCall /></React.Suspense>} />
          <Route path="institutions" element={<InstitutionDirectory />} />
          <Route path="profile" element={<Profile />} />
        </Route>

        {/* Admin Portal */}
        <Route
          path="/admin"
          element={
            <ProtectedRoleRoute roles={["admin", "builder_admin", "client_admin"]}>
              <AdminLayout />
            </ProtectedRoleRoute>
          }
        >
          <Route index element={<AdminHome />} />
          <Route path="users" element={<ManageUsers />} />
          <Route path="institutions" element={<ManageInstitutions />} />
          <Route path="products" element={<ManageProducts />} />
          <Route path="schemes" element={<ManageSchemes />} />
          <Route path="appointments" element={<ManageAppointments />} />
          <Route path="forum" element={<ForumModeration />} />
          <Route path="profile" element={<Profile />} />
        </Route>

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ThemeProvider>
  );
}
