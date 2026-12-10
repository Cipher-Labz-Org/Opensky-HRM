import { create } from "zustand";
import { router } from "expo-router";
import { STORAGE_KEYS } from "@/config/constants";
import type { AuthResponse, UserProfile } from "@/types/auth";
import { getSecureItem, setSecureItem, deleteSecureItem } from "@/utils/storage";
import { isTokenExpired } from "@/utils/jwt";
import { currentSignInPeriod } from "@/utils/signInPeriod";
import * as authApi from "@/api/endpoints/auth";
import { unregisterDevicePushTokenAsync } from "@/features/notifications/mobilePush";
import { useConfigStore } from "@/store/configStore";

interface AuthState {
  token: string | null;
  expiresAt: string | null;
  user: UserProfile | null;
  hydrated: boolean;
  isAuthenticating: boolean;
  /** Company policy: stay signed in until the next calendar month. */
  keepSignedIn: boolean;
  /** Set when a saved sign-in belongs to a previous month and must be renewed. */
  signInPrompt: "monthly" | null;
  savedUsername: string;
  signInPeriod: string | null;
  hydrate: () => Promise<void>;
  login: (username: string, password: string) => Promise<AuthResponse>;
  refreshProfile: () => Promise<UserProfile>;
  logout: (redirect?: boolean) => Promise<void>;
  setSession: (response: AuthResponse) => Promise<void>;
  handleUnauthorized: () => Promise<void>;
  /** If the calendar month has changed, clear the saved sign-in and open the monthly page. */
  enforceMonthlySignIn: () => Promise<void>;
}

async function readKeepSignedInPolicy(): Promise<boolean> {
  const cached = await getSecureItem(STORAGE_KEYS.KEEP_SIGNED_IN);
  const apiBaseUrl = useConfigStore.getState().apiBaseUrl;
  if (!apiBaseUrl) {
    return cached !== "false";
  }
  try {
    const info = await authApi.getMobileConnectionInfo();
    const keep = info.keepSignedIn !== false;
    await setSecureItem(STORAGE_KEYS.KEEP_SIGNED_IN, keep ? "true" : "false");
    return keep;
  } catch {
    return cached !== "false";
  }
}

async function clearSavedSession(): Promise<void> {
  await deleteSecureItem(STORAGE_KEYS.AUTH_TOKEN);
  await deleteSecureItem(STORAGE_KEYS.AUTH_EXPIRES_AT);
}

export const useAuthStore = create<AuthState>((set, get) => ({
  token: null,
  expiresAt: null,
  user: null,
  hydrated: false,
  isAuthenticating: false,
  keepSignedIn: true,
  signInPrompt: null,
  savedUsername: "",
  signInPeriod: null,

  hydrate: async () => {
    const keepSignedIn = await readKeepSignedInPolicy();
    const [token, expiresAt, lastPeriod, savedUsername] = await Promise.all([
      getSecureItem(STORAGE_KEYS.AUTH_TOKEN),
      getSecureItem(STORAGE_KEYS.AUTH_EXPIRES_AT),
      getSecureItem(STORAGE_KEYS.LAST_SIGN_IN_PERIOD),
      getSecureItem(STORAGE_KEYS.SAVED_USERNAME),
    ]);

    if (!keepSignedIn) {
      await clearSavedSession();
      set({
        token: null,
        expiresAt: null,
        user: null,
        hydrated: true,
        keepSignedIn: false,
        signInPrompt: null,
        savedUsername: savedUsername ?? "",
        signInPeriod: null,
      });
      return;
    }

    const period = currentSignInPeriod();
    const monthChanged = Boolean(lastPeriod) && lastPeriod !== period;
    if (monthChanged || isTokenExpired(token, expiresAt)) {
      await clearSavedSession();
      set({
        token: null,
        expiresAt: null,
        user: null,
        hydrated: true,
        keepSignedIn: true,
        signInPrompt: monthChanged ? "monthly" : null,
        savedUsername: savedUsername ?? "",
        signInPeriod: lastPeriod,
      });
      return;
    }

    const periodToKeep = lastPeriod || period;
    if (!lastPeriod) {
      await setSecureItem(STORAGE_KEYS.LAST_SIGN_IN_PERIOD, period);
    }
    set({
      token,
      expiresAt,
      hydrated: true,
      keepSignedIn: true,
      signInPrompt: null,
      savedUsername: savedUsername ?? "",
      signInPeriod: periodToKeep,
    });

    try {
      const user = await authApi.getMe();
      set({ user });
    } catch {
      await get().logout(false);
    }
  },

  setSession: async (response) => {
    await setSecureItem(STORAGE_KEYS.AUTH_TOKEN, response.token);
    await setSecureItem(STORAGE_KEYS.AUTH_EXPIRES_AT, response.expiresAt);
    set({
      token: response.token,
      expiresAt: response.expiresAt,
      user: response.user,
    });
  },

  login: async (username, password) => {
    set({ isAuthenticating: true });
    try {
      const keepSignedIn = get().keepSignedIn;
      const response = await authApi.login({ username, password, keepSignedIn });
      if (!response?.token || !response?.user) {
        throw new Error("Sign-in response was incomplete. Please try again.");
      }
      await get().setSession(response);
      if (keepSignedIn) {
        const period = currentSignInPeriod();
        await setSecureItem(STORAGE_KEYS.LAST_SIGN_IN_PERIOD, period);
        await setSecureItem(STORAGE_KEYS.SAVED_USERNAME, username);
        set({ signInPrompt: null, savedUsername: username, signInPeriod: period });
      } else {
        await deleteSecureItem(STORAGE_KEYS.LAST_SIGN_IN_PERIOD);
        set({ signInPrompt: null, savedUsername: username, signInPeriod: null });
      }
      return response;
    } finally {
      set({ isAuthenticating: false });
    }
  },

  refreshProfile: async () => {
    const user = await authApi.getMe();
    set({ user });
    return user;
  },

  logout: async (redirect = true) => {
    if (get().token) {
      await unregisterDevicePushTokenAsync();
    }
    await clearSavedSession();
    await deleteSecureItem(STORAGE_KEYS.LAST_SIGN_IN_PERIOD);
    await deleteSecureItem(STORAGE_KEYS.SAVED_USERNAME);
    set({
      token: null,
      expiresAt: null,
      user: null,
      signInPrompt: null,
      savedUsername: "",
      signInPeriod: null,
    });
    if (redirect) {
      router.replace("/(auth)/login");
    }
  },

  handleUnauthorized: async () => {
    await get().logout(true);
  },

  enforceMonthlySignIn: async () => {
    const { hydrated, token, keepSignedIn, signInPeriod } = get();
    if (!hydrated || !token || !keepSignedIn || !signInPeriod) return;
    if (signInPeriod === currentSignInPeriod()) return;

    if (token) {
      await unregisterDevicePushTokenAsync();
    }
    await clearSavedSession();
    const savedUsername = (await getSecureItem(STORAGE_KEYS.SAVED_USERNAME)) ?? get().savedUsername;
    set({
      token: null,
      expiresAt: null,
      user: null,
      signInPrompt: "monthly",
      savedUsername,
    });
    router.replace("/(auth)/login");
  },
}));
