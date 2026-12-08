import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import Login from './pages/Login';
import Signup from './pages/Signup';
import Menu from './pages/Menu';
import Orders from './pages/Orders';
import Kitchen from './pages/Kitchen';
import Admin from './pages/Admin';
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
import './index.css';

const getStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem('user') || '{}');
  } catch {
    return {};
  }
};

const PrivateRoute = ({ children }) => {
  const token = localStorage.getItem('token');
  return token ? children : <Navigate to="/login" />;
};

const StaffRoute = ({ children }) => {
  const token = localStorage.getItem('token');
  if (!token) return <Navigate to="/login" />;
  const user = getStoredUser();
  return user.role === 'kitchen' || user.role === 'admin' ? children : <Navigate to="/menu" />;
};

const AdminRoute = ({ children }) => {
  const token = localStorage.getItem('token');
  if (!token) return <Navigate to="/login" />;
  const user = getStoredUser();
  return user.role === 'admin' ? children : <Navigate to="/menu" />;
};

function App() {
  return (
    <BrowserRouter>
      <Toaster position="top-center" />
      <Routes>
        <Route path="/" element={<Navigate to="/login" />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/menu" element={<PrivateRoute><Menu /></PrivateRoute>} />
        <Route path="/orders" element={<PrivateRoute><Orders /></PrivateRoute>} />
        <Route path="/kitchen" element={<PrivateRoute><Kitchen /></PrivateRoute>} />
        <Route path="/admin" element={<AdminRoute><Admin /></AdminRoute>} />
        <Route path="/billing" element={<AdminRoute><Billing /></AdminRoute>} />
        <Route path="/preorder-admin" element={<AdminRoute><PreorderAdmin /></AdminRoute>} />
        <Route path="/customers" element={<AdminRoute><Customers /></AdminRoute>} />
        <Route path="/preorder-groups" element={<AdminRoute><PreorderGroups /></AdminRoute>} />
        <Route path="/quantity-control" element={<AdminRoute><QuantityControl /></AdminRoute>} />
        <Route path="/preorder" element={<PrivateRoute><Preorder /></PrivateRoute>} />
        <Route path="/slots" element={<AdminRoute><SlotManagement /></AdminRoute>} />
        <Route path="/meal-plan-subscribe" element={<PrivateRoute><MealPlanSubscribe /></PrivateRoute>} />
        <Route path="/meal-plans" element={<AdminRoute><MealPlans /></AdminRoute>} />
        <Route path="/meal-plan-kitchen" element={<StaffRoute><MealPlanKitchen /></StaffRoute>} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/profile" element={<PrivateRoute><Profile /></PrivateRoute>} />
        <Route path="/tv-display" element={<TVDisplay />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;