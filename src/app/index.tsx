import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useSession } from '@/ctx';

export default function Index() {
  const { session, isLoading } = useSession();

  if (isLoading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  // El guard de _layout.tsx ya protege (app) y auth,
  // aquí solo decidimos el destino inicial sin loops.
  return <Redirect href={session ? '/(app)' : '/auth/login'} />;
}