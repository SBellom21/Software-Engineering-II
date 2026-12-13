import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { PublicRegisterRole } from '@arriendos/api-types';
import { useAuth } from '../context/AuthContext';

export default function IndexScreen() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#18272D" />
      </View>
    );
  }

  if (!user) {
    return <Redirect href="/(auth)/role-select" />;
  }

  if (user.role === PublicRegisterRole.TENANT) {
    return user.profileScore === null ? (
      <Redirect href="/(tenant)/onboarding" />
    ) : (
      <Redirect href="/(tenant)/search" />
    );
  }

  return <Redirect href="/(landlord)/properties" />;
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F4EFE6' },
});
