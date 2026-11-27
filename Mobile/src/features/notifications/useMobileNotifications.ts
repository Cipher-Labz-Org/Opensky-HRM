import { useEffect, useRef } from "react";
import { AppState, Platform, type AppStateStatus } from "react-native";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { getNotifications } from "@/api/endpoints/notifications";
import { useAuthStore } from "@/store/authStore";
import {
  configureForegroundNotifications,
  presentLocalNotificationAsync,
  registerDeviceForPushNotificationsAsync,
  routeForNotificationCategory,
  updateAppBadgeCountAsync,
} from "./mobilePush";

const INBOX_POLL_INTERVAL_MS = 30_000;

configureForegroundNotifications();

/**
 * Keeps the device registered for remote Expo push notifications, presents native
 * banners for newly arriving inbox alerts while active, syncs badge count, and
 * navigates to the relevant screen when a notification is tapped.
 */
export function useMobileNotifications(): void {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const token = useAuthStore((s) => s.token);
  const queryClient = useQueryClient();

  const seenIdsRef = useRef<Set<string>>(new Set());
  const deliveredPushIdsRef = useRef<Set<string>>(new Set());
  const initializedForUserRef = useRef<string | null>(null);
  const handledResponseIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (Platform.OS === "web" || !userId || !token) {
      seenIdsRef.current.clear();
      deliveredPushIdsRef.current.clear();
      initializedForUserRef.current = null;
      return;
    }

    let cancelled = false;

    const invalidateRelatedQueries = () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      void queryClient.invalidateQueries({ queryKey: ["leave"] });
      void queryClient.invalidateQueries({ queryKey: ["approvals"] });
    };

    const syncInboxAndNotify = async () => {
      if (cancelled) return;
      try {
        const inbox = await getNotifications(25);
        if (cancelled) return;

        void updateAppBadgeCountAsync(inbox.unreadCount);

        // First poll after sign-in establishes the baseline without spamming existing items.
        if (initializedForUserRef.current !== userId) {
          seenIdsRef.current = new Set(inbox.items.map((item) => item.id));
          initializedForUserRef.current = userId;
          return;
        }

        const freshUnread = inbox.items.filter(
          (item) =>
            !item.readAt &&
            !seenIdsRef.current.has(item.id) &&
            !deliveredPushIdsRef.current.has(item.id)
        );

        for (const item of inbox.items) {
          seenIdsRef.current.add(item.id);
        }

        if (freshUnread.length > 0) {
          invalidateRelatedQueries();
          // Cap simultaneous banners if several notifications arrived together.
          for (const item of freshUnread.slice(0, 3)) {
            await presentLocalNotificationAsync(item);
          }
        }
      } catch {
        // Ignore transient network errors during background inbox sync.
      }
    };

    void registerDeviceForPushNotificationsAsync();
    void syncInboxAndNotify();

    const interval = setInterval(() => {
      if (AppState.currentState === "active") {
        void syncInboxAndNotify();
      }
    }, INBOX_POLL_INTERVAL_MS);

    const appStateSub = AppState.addEventListener("change", (nextState: AppStateStatus) => {
      if (nextState === "active") {
        void registerDeviceForPushNotificationsAsync();
        void syncInboxAndNotify();
      }
    });

    const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data as Record<string, unknown> | undefined;
      const notificationId = typeof data?.notificationId === "string" ? data.notificationId : null;
      if (notificationId) {
        deliveredPushIdsRef.current.add(notificationId);
        seenIdsRef.current.add(notificationId);
      }
      invalidateRelatedQueries();
    });

    const handleNotificationTap = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const responseId = response.notification.request.identifier;
      if (handledResponseIdRef.current === responseId) return;
      handledResponseIdRef.current = responseId;

      const data = response.notification.request.content.data as
        | Record<string, unknown>
        | undefined;
      const category = typeof data?.category === "string" ? data.category : null;
      invalidateRelatedQueries();
      router.push(routeForNotificationCategory(category));
    };

    const responseSub =
      Notifications.addNotificationResponseReceivedListener(handleNotificationTap);

    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (!cancelled) {
        handleNotificationTap(response);
      }
    });

    return () => {
      cancelled = true;
      clearInterval(interval);
      appStateSub.remove();
      receivedSub.remove();
      responseSub.remove();
    };
  }, [userId, token, queryClient]);
}
