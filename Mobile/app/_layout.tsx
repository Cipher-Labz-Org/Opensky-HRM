import "../global.css";

import { useEffect } from "react";
import { AppState } from "react-native";
import { Stack } from "expo-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as SplashScreen from "expo-splash-screen";
import { useAuthStore } from "@/store/authStore";
import { useConfigStore } from "@/store/configStore";
import { useMobileNotifications } from "@/features/notifications";
import { AppUpdateGate } from "@/features/appUpdate";

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
    },
  },
});

function Bootstrap() {
  const hydrateAuth = useAuthStore((s) => s.hydrate);
  const hydrateConfig = useConfigStore((s) => s.hydrate);
  const authHydrated = useAuthStore((s) => s.hydrated);
  const configHydrated = useConfigStore((s) => s.hydrated);

  useMobileNotifications();

  useEffect(() => {
    void (async () => {
      await hydrateConfig();
      await hydrateAuth();
      await SplashScreen.hideAsync();
    })();
  }, [hydrateAuth, hydrateConfig]);

  useEffect(() => {
    if (!authHydrated) return;
    const timer = setInterval(() => {
      void useAuthStore.getState().enforceMonthlySignIn();
    }, 60_000);
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        void useAuthStore.getState().enforceMonthlySignIn();
      }
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [authHydrated]);

  if (!authHydrated || !configHydrated) {
    return null;
  }

  return (
    <>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
      </Stack>
      <AppUpdateGate />
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <Bootstrap />
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
