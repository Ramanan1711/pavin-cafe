import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import {
  getUser,
  homeRouteFor,
  isSuperAdminUser,
  isRegularAdminUser,
  canAccessAdminPage,
} from './session';
import { Colors } from './colors';

// Wraps a screen so it only renders for the given roles, super-admin check,
// and per-page RBAC permissions (matching web frontend/src/App.js).
export default function withRoleGate(Component, allowedRoles, options = {}) {
  const { superAdminOnly = false, allowRegularAdmin = true, requiredPage = null } = options;

  return function RoleGated(props) {
    const isGuest = props.route?.params?.guest === true && allowedRoles.includes('customer');
    const [status, setStatus] = useState(isGuest ? 'ok' : 'checking'); // checking | ok | denied

    useEffect(() => {
      if (isGuest) return;
      let mounted = true;
      getUser().then((user) => {
        if (!mounted) return;
        const hasRole = allowedRoles.includes(user?.role);
        const passesSuperAdmin = !superAdminOnly || isSuperAdminUser(user);

        let passesRegularAdmin = true;
        if (isRegularAdminUser(user)) {
          if (requiredPage) {
            passesRegularAdmin = canAccessAdminPage(user, requiredPage);
          } else if (!allowRegularAdmin) {
            passesRegularAdmin = false;
          }
        }

        if (hasRole && passesSuperAdmin && passesRegularAdmin) {
          setStatus('ok');
        } else {
          setStatus('denied');
          props.navigation.replace(user?.role ? homeRouteFor(user) : 'Login');
        }
      });
      return () => {
        mounted = false;
      };
    }, [isGuest]);

    if (status !== 'ok') {
      return <View style={{ flex: 1, backgroundColor: Colors.dark }} />;
    }
    return <Component {...props} />;
  };
}
