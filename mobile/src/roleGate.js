import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { getUser, homeRouteFor } from './session';
import { Colors } from './colors';

// Wraps a screen so it only renders for the given roles. The backend is the
// real enforcement (every admin/kitchen API route checks the role on its
// own), but this keeps a mis-navigated or stale-cached screen from ever
// flashing on device for a role that shouldn't see it - e.g. a kitchen
// account should never be able to land on AdminScreen.
export default function withRoleGate(Component, allowedRoles) {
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
        if (allowedRoles.includes(user.role)) {
          setStatus('ok');
        } else {
          setStatus('denied');
          props.navigation.replace(user.role ? homeRouteFor(user.role) : 'Login');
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
