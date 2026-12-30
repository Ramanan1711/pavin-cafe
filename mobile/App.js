import React, { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { getToken, getUser, homeRouteFor } from './src/session';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import LoginScreen from './src/screens/LoginScreen';
import SignupScreen from './src/screens/SignupScreen';
import ForgotPasswordScreen from './src/screens/ForgotPasswordScreen';
import MenuScreen from './src/screens/MenuScreen';
import OrdersScreen from './src/screens/OrdersScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import KitchenScreen from './src/screens/KitchenScreen';
import MealPlanKitchenScreen from './src/screens/MealPlanKitchenScreen';
import AdminScreen from './src/screens/AdminScreen';
import AdminOrdersScreen from './src/screens/AdminOrdersScreen';
import MealPlansAdminScreen from './src/screens/MealPlansAdminScreen';
import BillingScreen from './src/screens/BillingScreen';
import SlotManagementScreen from './src/screens/SlotManagementScreen';
import ReportsScreen from './src/screens/ReportsScreen';
import PreorderScreen from './src/screens/PreorderScreen';
import CustomersScreen from './src/screens/CustomersScreen';
import PreorderAdminScreen from './src/screens/PreorderAdminScreen';
import QuantityControlScreen from './src/screens/QuantityControlScreen';
import TVDisplayScreen from './src/screens/TVDisplayScreen';
import SupportTicketsScreen from './src/screens/SupportTicketsScreen';
import AdminTicketsScreen from './src/screens/AdminTicketsScreen';
import RoleManagementScreen from './src/screens/RoleManagementScreen';
import InventoryScreen from './src/screens/InventoryScreen';
import PayrollScreen from './src/screens/PayrollScreen';
import PrivacyPolicyScreen from './src/screens/PrivacyPolicyScreen';
import { Colors } from './src/colors';
import withRoleGate from './src/roleGate';
import MealPlanScreen from './src/screens/MealPlanScreen';
import CustomerHomeScreen from './src/screens/CustomerHomeScreen';
import Toast from 'react-native-toast-message';

const SuperAdminOnly = (Screen) => withRoleGate(Screen, ['admin'], { superAdminOnly: true });
const AdminPage = (Screen, requiredPage) => withRoleGate(Screen, ['admin'], { requiredPage });
const StaffOnly = (Screen, requiredPage = null) => withRoleGate(Screen, ['admin', 'kitchen'], { allowRegularAdmin: false, requiredPage });
const TvOnly = (Screen) => withRoleGate(Screen, ['admin', 'tv', 'kitchen'], { allowRegularAdmin: false, requiredPage: '/tv' });
const CustomerOnly = (Screen) => withRoleGate(Screen, ['customer'], { allowRegularAdmin: false });

const Stack = createNativeStackNavigator();

// Catches any render-time error below it so the app shows a friendly recovery
// screen instead of a blank white screen or a native crash.
class ErrorBoundary extends React.Component {
  state = { hasError: false, resetKey: 0 };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('Unhandled render error:', error, info?.componentStack);
  }

  handleRetry = () => {
    this.setState((s) => ({ hasError: false, resetKey: s.resetKey + 1 }));
  };

  render() {
    if (this.state.hasError) {
      return (
        <SafeAreaView style={styles.errorContainer}>
          <View style={styles.errorCard}>
            <Ionicons name="alert-circle-outline" size={48} color={Colors.error} style={{ marginBottom: 12 }} />
            <Text style={styles.errorTitle}>Something went wrong</Text>
            <Text style={styles.errorMessage}>
              The app ran into an unexpected problem. Please try again, or restart the app.
            </Text>
            <TouchableOpacity style={styles.errorButton} onPress={this.handleRetry}>
              <Text style={styles.errorButtonText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      );
    }
    // Bumping the key remounts the tree so a transient failure can recover.
    return <React.Fragment key={this.state.resetKey}>{this.props.children}</React.Fragment>;
  }
}

export default function App() {
  const [initialRoute, setInitialRoute] = useState(null);
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });

  useEffect(() => {
    if (!fontsLoaded) return;
    // Apply Plus Jakarta Sans as default font family without overriding explicit font styles.
    if (Text.defaultProps == null) Text.defaultProps = {};
    if (!Text.defaultProps.style) {
      Text.defaultProps.style = { fontFamily: 'PlusJakartaSans_400Regular' };
    }
    if (TextInput.defaultProps == null) TextInput.defaultProps = {};
    if (!TextInput.defaultProps.style) {
      TextInput.defaultProps.style = { fontFamily: 'PlusJakartaSans_400Regular' };
    }
  }, [fontsLoaded]);

  useEffect(() => {
    checkLogin();
  }, []);

  const checkLogin = async () => {
    try {
      const token = await getToken();
      const user = await getUser();
      if (token) setInitialRoute(homeRouteFor(user));
      else setInitialRoute('Login');
    } catch {
      setInitialRoute('Login');
    }
  };

  if (!initialRoute || !fontsLoaded) {
    return (
      <SafeAreaProvider>
        <View style={{ flex: 1, backgroundColor: Colors.dark }} />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <NavigationContainer>
          <Stack.Navigator initialRouteName={initialRoute} screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Login" component={LoginScreen} />
            <Stack.Screen name="Signup" component={SignupScreen} />
            <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
            <Stack.Screen name="CustomerHome" component={CustomerOnly(CustomerHomeScreen)} />
            <Stack.Screen name="Menu" component={CustomerOnly(MenuScreen)} />
            <Stack.Screen name="Orders" component={CustomerOnly(OrdersScreen)} />
            <Stack.Screen name="Profile" component={CustomerOnly(ProfileScreen)} />
            <Stack.Screen name="Kitchen" component={StaffOnly(KitchenScreen, '/kitchen')} />
            <Stack.Screen name="MealPlanKitchen" component={StaffOnly(MealPlanKitchenScreen, '/meal-plan-kitchen')} />
            <Stack.Screen name="Admin" component={AdminPage(AdminScreen, '/admin')} />
            <Stack.Screen name="AdminOrders" component={AdminPage(AdminOrdersScreen, '/admin-orders')} />
            <Stack.Screen name="MealPlansAdmin" component={AdminPage(MealPlansAdminScreen, '/meal-plans')} />
            <Stack.Screen name="Billing" component={AdminPage(BillingScreen, '/billing')} />
            <Stack.Screen name="SlotManagement" component={AdminPage(SlotManagementScreen, '/slots')} />
            <Stack.Screen name="Reports" component={AdminPage(ReportsScreen, '/admin:reports')} />
            <Stack.Screen name="Preorder" component={CustomerOnly(PreorderScreen)} />
            <Stack.Screen name="Customers" component={AdminPage(CustomersScreen, '/customers')} />
            <Stack.Screen name="PreorderAdmin" component={AdminPage(PreorderAdminScreen, '/preorder-groups')} />
            <Stack.Screen name="QuantityControl" component={AdminPage(QuantityControlScreen, '/quantity-control')} />
            <Stack.Screen name="TVDisplay" component={TvOnly(TVDisplayScreen)} />
            <Stack.Screen name="MealPlan" component={CustomerOnly(MealPlanScreen)} />
            <Stack.Screen name="SupportTickets" component={CustomerOnly(SupportTicketsScreen)} />
            <Stack.Screen name="AdminTickets" component={AdminPage(AdminTicketsScreen, '/admin-tickets')} />
            <Stack.Screen name="RoleManagement" component={SuperAdminOnly(RoleManagementScreen)} />
            <Stack.Screen name="Inventory" component={AdminPage(InventoryScreen, '/inventory')} />
            <Stack.Screen name="Payroll" component={AdminPage(PayrollScreen, '/payroll')} />
            <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} />
          </Stack.Navigator>
        </NavigationContainer>
        <Toast />
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  errorContainer: {
    flex: 1,
    backgroundColor: Colors.dark,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  errorCard: {
    backgroundColor: Colors.white,
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    width: '100%',
    maxWidth: 400,
  },
  errorIcon: { fontSize: 48, marginBottom: 12 },
  errorTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: Colors.dark,
    marginBottom: 8,
    textAlign: 'center',
  },
  errorMessage: {
    fontSize: 14,
    color: Colors.subtext,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  errorButton: {
    backgroundColor: Colors.primary,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 32,
  },
  errorButtonText: {
    color: Colors.white,
    fontSize: 16,
    fontWeight: 'bold',
    letterSpacing: 0.5,
  },
});
