import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { getUser, homeRouteFor, isSuperAdminUser, isRegularAdminUser } from './session';
import { Colors } from './colors';

// Wraps a screen so it only renders for the given roles (and optional super-admin
// / regular-admin restrictions matching web frontend/src/App.js).
export default function withRoleGate(Component, allowedRoles, options = {}) {
  const { superAdminOnly = false, allowRegularAdmin = true } = options;

  return function RoleGated(props) {
    // Guest / browse mode: a customer-facing screen opened with `{ guest: true }`
    // renders with no session so an App Store reviewer can see the menu before
    // signing up. The screen itself blocks every action that needs an account.
    const isGuest = props.route?.params?.guest === true && allowedRoles.includes('customer');
    const [status, setStatus] = useState(isGuest ? 'ok' : 'checking'); // checking | ok | denied

    useEffect(() => {
      if (isGuest) return;
      let mounted = true;
      getUser().then((user) => {
        if (!mounted) return;
        const hasRole = allowedRoles.includes(user?.role);
        const passesSuperAdmin = !superAdminOnly || isSuperAdminUser(user);
        const passesRegularAdmin = allowRegularAdmin || !isRegularAdminUser(user);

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
