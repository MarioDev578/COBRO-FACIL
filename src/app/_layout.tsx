import { SplashScreen, Stack } from 'expo-router';
import { SessionProvider, useSession } from '@/ctx';
import { useWidgetDeudaActualizacion } from '@/widgets/useWidgetDeuda';

SplashScreen.preventAutoHideAsync();

function SplashScreenController() {
  const { isLoading } = useSession();

  if (!isLoading) {
    SplashScreen.hide();
  }

  return null;
}

function RootNavigator() {
  const { session, isLoading } = useSession();

  // Actualiza el widget de deuda solo cuando hay sesión (los datos requieren login).
  useWidgetDeudaActualizacion(!!session);

  // Mantiene el splash hasta resolver la sesión; evita parpadeo login/home.
  if (isLoading) {
    return null;
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>

      <Stack.Protected guard={!session}>
        <Stack.Screen name="auth" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SessionProvider>
      <SplashScreenController />
      <RootNavigator />
    </SessionProvider>
  );
}
