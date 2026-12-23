import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import Login from './pages/Login';
import Signup from './pages/Signup';
import Menu from './pages/Menu';
import Orders from './pages/Orders';
import Kitchen from './pages/Kitchen';
import Admin from './pages/Admin';
import AdminOrders from './pages/AdminOrders';
import Billing from './pages/Billing';
import PreorderAdmin from './pages/PreorderAdmin';
import Customers from './pages/Customers';
import PreorderGroups from './pages/PreorderGroups';
import QuantityControl from './pages/QuantityControl';
import Preorder from './pages/Preorder';
import SlotManagement from './pages/SlotManagement';
import MealPlanSubscribe from './pages/MealPlanSubscribe';
import MealPlans from './pages/MealPlans';
import MealPlanKitchen from './pages/MealPlanKitchen';
import ForgotPassword from './pages/ForgotPassword';
import PrivacyPolicy from './pages/PrivacyPolicy';
import Profile from './pages/Profile';
import TVDisplay from './pages/TVDisplay';
import RoleManagement from './pages/RoleManagement';
import SupportTickets from './pages/SupportTickets';
import AdminTickets from './pages/AdminTickets';
import ComingSoon from './pages/ComingSoon';
import './index.css';

function isTokenExpired(token) {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    return typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now();
  } catch {
    return false;
  }
}

function getStoredAuth() {
  const token = localStorage.getItem('token');
  if (!token || isTokenExpired(token)) {
    if (token) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
    }
    return { token: null, user: {} };
  }
  try {
    return { token, user: JSON.parse(localStorage.getItem('user') || '{}') };
  } catch {
    return { token, user: {} };
  }
}

const isSuperAdminUser = (user) => Boolean(
  user?.role === 'admin' && (
    user?.is_super_admin === true ||
    Number(user?.id) === 24 ||
    String(user?.email || '').toLowerCase() === 'admin@pavincafeteria.com'
  )
);

const isRegularAdminUser = (user) => user?.role === 'admin' && !isSuperAdminUser(user);

function roleHomePath(user) {
  if (user?.role === 'admin') return isSuperAdminUser(user) ? '/admin' : '/admin-orders';
  if (user?.role === 'kitchen') return '/kitchen';
  if (user?.role === 'tv') return '/tv';
  return '/menu';
}

const RootRedirect = () => {
  const { token, user } = getStoredAuth();
  return <Navigate to={token ? roleHomePath(user) : '/login'} replace />;
};

const LoginRoute = () => {
  const { token, user } = getStoredAuth();
  return token ? <Navigate to={roleHomePath(user)} replace /> : <Login />;
};

const PrivateRoute = ({ children }) => {
  const { token, user } = getStoredAuth();
  if (!token) return <Navigate to="/login" replace />;
  if (isRegularAdminUser(user)) return <Navigate to="/admin-orders" replace />;
  return children;
};

const MenuRoute = ({ children }) => {
  const { token, user } = getStoredAuth();
  const isGuest = !token && localStorage.getItem('guestMode') === 'true';
  if (!token && !isGuest) return <Navigate to="/login" replace />;
  if (token && isRegularAdminUser(user)) return <Navigate to="/admin-orders" replace />;
  return children;
};

const AdminOrderRoute = ({ children }) => {
  const { token, user } = getStoredAuth();
  if (!token) return <Navigate to="/login" replace />;
  return user.role === 'admin' ? children : <Navigate to="/menu" replace />;
};

const AdminRoute = ({ children }) => {
  const { token, user } = getStoredAuth();
  if (!token) return <Navigate to="/login" replace />;
  if (user.role !== 'admin') return <Navigate to="/menu" replace />;
  return isSuperAdminUser(user) ? children : <Navigate to="/admin-orders" replace />;
};

const SuperAdminRoute = ({ children }) => {
  const { token, user } = getStoredAuth();
  if (!token) return <Navigate to="/login" replace />;
  if (user.role !== 'admin') return <Navigate to="/menu" replace />;
  return isSuperAdminUser(user) ? children : <Navigate to="/admin-orders" replace />;
};

const TvRoute = ({ children }) => {
  const { token, user } = getStoredAuth();
  if (!token) return <Navigate to="/login" replace />;
  if (isRegularAdminUser(user)) return <Navigate to="/admin-orders" replace />;
  return ['tv', 'kitchen', 'admin'].includes(user.role) ? children : <Navigate to="/menu" replace />;
};

function App() {
  return (
    <BrowserRouter>
      <Toaster position="top-center" />
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/login" element={<LoginRoute />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/menu" element={<MenuRoute><Menu /></MenuRoute>} />
        <Route path="/orders" element={<PrivateRoute><Orders /></PrivateRoute>} />
        <Route path="/kitchen" element={<PrivateRoute><Kitchen /></PrivateRoute>} />
        <Route path="/admin" element={<AdminRoute><Admin /></AdminRoute>} />
        <Route path="/admin-orders" element={<AdminOrderRoute><AdminOrders /></AdminOrderRoute>} />
        <Route path="/billing" element={<AdminRoute><Billing /></AdminRoute>} />
        <Route path="/preorder-admin" element={<AdminRoute><PreorderAdmin /></AdminRoute>} />
        <Route path="/customers" element={<AdminRoute><Customers /></AdminRoute>} />
        <Route path="/preorder-groups" element={<AdminRoute><PreorderGroups /></AdminRoute>} />
        <Route path="/quantity-control" element={<AdminRoute><QuantityControl /></AdminRoute>} />
        <Route path="/preorder" element={<PrivateRoute><Preorder /></PrivateRoute>} />
        <Route path="/slots" element={<AdminRoute><SlotManagement /></AdminRoute>} />
        <Route path="/meal-plan-subscribe" element={<PrivateRoute><MealPlanSubscribe /></PrivateRoute>} />
        <Route path="/meal-plans" element={<AdminRoute><MealPlans /></AdminRoute>} />
        <Route path="/meal-plan-kitchen" element={<PrivateRoute><MealPlanKitchen /></PrivateRoute>} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/profile" element={<PrivateRoute><Profile /></PrivateRoute>} />
        <Route path="/tv" element={<TvRoute><TVDisplay /></TvRoute>} />
        <Route path="/tv-display" element={<TvRoute><TVDisplay /></TvRoute>} />
        <Route path="/roles" element={<SuperAdminRoute><RoleManagement /></SuperAdminRoute>} />
        <Route path="/support" element={<PrivateRoute><SupportTickets /></PrivateRoute>} />
        <Route path="/admin-tickets" element={<AdminRoute><AdminTickets /></AdminRoute>} />
        <Route
          path="/inventory"
          element={
            <AdminRoute>
              <ComingSoon
                title="Inventory Management"
                subtitle="Stock tracking, weekly purchase expenses, and kitchen prep usage are currently in development."
                icon="clipboard"
                features={['Weekly Purchases', 'Meat / Grocery Expenses', 'Food Preparing Logs', 'Quantity Remaining']}
              />
            </AdminRoute>
          }
        />
        <Route
          path="/payroll"
          element={
            <AdminRoute>
              <ComingSoon
                title="Payroll Management"
                subtitle="Staff attendance, salary processing, advances, and payslip generation will be available here soon."
                icon="clipboard"
                features={['Staff Attendance', 'Salary Calculation', 'Advances & Deductions', 'Monthly Payslips']}
              />
            </AdminRoute>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
