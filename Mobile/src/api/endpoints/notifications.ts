import { apiFetch } from "@/api/client";
import type { NotificationInbox, UnreadCountResponse } from "@/types/notifications";

export async function getNotifications(take = 30): Promise<NotificationInbox> {
  return apiFetch<NotificationInbox>(`/api/notifications?take=${take}`);
}

export async function getUnreadCount(): Promise<UnreadCountResponse> {
  return apiFetch<UnreadCountResponse>("/api/notifications/unread-count");
}

export async function markNotificationRead(id: string): Promise<void> {
  await apiFetch<void>(`/api/notifications/${id}/read`, { method: "POST" });
}

export async function registerPushToken(body: {
  token: string;
  platform: string;
  deviceName?: string | null;
}): Promise<void> {
  await apiFetch<void>("/api/notifications/push-token", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function unregisterPushToken(token: string): Promise<void> {
  await apiFetch<void>("/api/notifications/push-token/unregister", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
}
