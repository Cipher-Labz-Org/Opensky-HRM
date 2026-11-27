import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import type { Href } from "expo-router";
import { STORAGE_KEYS } from "@/config/constants";
import { registerPushToken, unregisterPushToken } from "@/api/endpoints/notifications";
import type { NotificationItem } from "@/types/notifications";
import { deleteSecureItem, getSecureItem, setSecureItem } from "@/utils/storage";
import { formatNotificationBody } from "./notificationsUtils";

export const DEFAULT_NOTIFICATION_CHANNEL_ID = "opensky-default";

let handlerConfigured = false;

export function configureForegroundNotifications(): void {
  if (handlerConfigured || Platform.OS === "web") return;
  handlerConfigured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

export async function ensureNotificationChannelAsync(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(DEFAULT_NOTIFICATION_CHANNEL_ID, {
    name: "OpenSky HRM Alerts",
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 200, 250],
    lightColor: "#76B82A",
    sound: "default",
    showBadge: true,
  });
}

export async function ensureNotificationPermissionAsync(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  await ensureNotificationChannelAsync();

  const current = await Notifications.getPermissionsAsync();
  if (current.status === "granted") return true;

  const requested = await Notifications.requestPermissionsAsync();
  return requested.status === "granted";
}

function resolveEasProjectId(): string | null {
  const fromExpoConfig = Constants.expoConfig?.extra?.eas?.projectId;
  if (typeof fromExpoConfig === "string" && fromExpoConfig.trim()) {
    return fromExpoConfig.trim();
  }
  const fromEasConfig = Constants.easConfig?.projectId;
  if (typeof fromEasConfig === "string" && fromEasConfig.trim()) {
    return fromEasConfig.trim();
  }
  return null;
}

/**
 * Requests OS notification permissions and registers the device's Expo push token
 * with the backend so remote pushes work even when the app is closed.
 */
export async function registerDeviceForPushNotificationsAsync(): Promise<string | null> {
  if (Platform.OS === "web") return null;

  try {
    const granted = await ensureNotificationPermissionAsync();
    if (!granted) return null;

    if (!Device.isDevice) {
      // Simulators / emulators still support local notifications while foregrounded.
      return null;
    }

    const projectId = resolveEasProjectId();
    const tokenResponse = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );
    const expoToken = tokenResponse.data?.trim();
    if (!expoToken) return null;

    await setSecureItem(STORAGE_KEYS.PUSH_TOKEN, expoToken);
    await registerPushToken({
      token: expoToken,
      platform: Platform.OS,
      deviceName: Device.deviceName ?? Device.modelName ?? null,
    });

    return expoToken;
  } catch {
    // Non-fatal: e.g. missing FCM/APNs credentials in local dev; local notifications still work.
    return null;
  }
}

export async function unregisterDevicePushTokenAsync(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const storedToken = await getSecureItem(STORAGE_KEYS.PUSH_TOKEN);
    if (storedToken) {
      try {
        await unregisterPushToken(storedToken);
      } catch {
        // Ignore network errors during logout.
      }
      await deleteSecureItem(STORAGE_KEYS.PUSH_TOKEN);
    }
    await Notifications.setBadgeCountAsync(0).catch(() => {});
  } catch {
    // Never block sign-out.
  }
}

export async function presentLocalNotificationAsync(item: NotificationItem): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const granted = await ensureNotificationPermissionAsync();
    if (!granted) return;

    await Notifications.scheduleNotificationAsync({
      content: {
        title: item.title,
        body: formatNotificationBody(item),
        sound: "default",
        data: {
          notificationId: item.id,
          category: item.category,
        },
        ...(Platform.OS === "android"
          ? { channelId: DEFAULT_NOTIFICATION_CHANNEL_ID }
          : {}),
      },
      trigger: null,
    });
  } catch {
    // Non-fatal.
  }
}

export async function updateAppBadgeCountAsync(count: number): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    await Notifications.setBadgeCountAsync(Math.max(0, count));
  } catch {
    // Non-fatal.
  }
}

export function routeForNotificationCategory(category?: string | null): Href {
  const key = (category ?? "").trim().toLowerCase();
  if (key === "leaveapprovalrequest" || key === "leavecancellationrequest") {
    return "/(tabs)/approvals";
  }
  if (
    key === "leaveapproved" ||
    key === "leaverejected" ||
    key === "leavesubmitted" ||
    key === "leavecovering"
  ) {
    return "/(tabs)/leave";
  }
  return "/(tabs)/notifications";
}
