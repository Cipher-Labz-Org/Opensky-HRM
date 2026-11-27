import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform, type AppStateStatus } from "react-native";
import { useConfigStore } from "@/store/configStore";
import {
  DEFAULT_PLAY_STORE_URL,
  IOS_BUNDLE_ID,
  compareSemver,
  getInstalledAppVersion,
} from "./versionUtils";

export interface AppUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  storeUrl: string | null;
  releaseNotes: string | null;
  isForced: boolean;
}

interface BackendPlatformVersionInfo {
  latestVersion?: string | null;
  minSupportedVersion?: string | null;
  storeUrl?: string | null;
}

interface BackendAppVersionResponse {
  android?: BackendPlatformVersionInfo | null;
  ios?: BackendPlatformVersionInfo | null;
  releaseNotes?: string | null;
}

const CHECK_THROTTLE_MS = 30 * 60 * 1000;

async function fetchBackendVersionInfo(
  apiBaseUrl: string
): Promise<BackendAppVersionResponse | null> {
  try {
    const base = apiBaseUrl.replace(/\/+$/, "");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const res = await fetch(`${base}/api/mobile/app-version`, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
      if (!res.ok) return null;
      return (await res.json()) as BackendAppVersionResponse;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

async function fetchDirectIosAppStoreInfo(): Promise<{
  latestVersion: string | null;
  storeUrl: string | null;
  releaseNotes: string | null;
} | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const res = await fetch(
        `https://itunes.apple.com/lookup?bundleId=${encodeURIComponent(IOS_BUNDLE_ID)}`,
        {
          headers: { Accept: "application/json" },
          signal: controller.signal,
        }
      );
      if (!res.ok) return null;
      const data = (await res.json()) as {
        results?: Array<{
          version?: string;
          trackViewUrl?: string;
          releaseNotes?: string;
        }>;
      };
      const first = data.results?.[0];
      if (!first?.version) return null;
      return {
        latestVersion: first.version.trim(),
        storeUrl: first.trackViewUrl?.trim() ?? null,
        releaseNotes: first.releaseNotes?.trim() ?? null,
      };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

function pickHigher(a: string | null | undefined, b: string | null | undefined): string | null {
  const ca = a?.trim() || null;
  const cb = b?.trim() || null;
  if (!ca) return cb;
  if (!cb) return ca;
  return compareSemver(ca, cb) >= 0 ? ca : cb;
}

export function useAppUpdateCheck() {
  const apiBaseUrl = useConfigStore((s) => s.apiBaseUrl);
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null);
  const dismissedVersionRef = useRef<string | null>(null);
  const lastCheckedAtRef = useRef<number>(0);

  const checkForUpdate = useCallback(
    async (forceCheck = false) => {
      if (Platform.OS !== "android" && Platform.OS !== "ios") return;

      const now = Date.now();
      if (!forceCheck && now - lastCheckedAtRef.current < CHECK_THROTTLE_MS) {
        return;
      }
      lastCheckedAtRef.current = now;

      const currentVersion = getInstalledAppVersion();
      const backend = apiBaseUrl ? await fetchBackendVersionInfo(apiBaseUrl) : null;
      const platformInfo = Platform.OS === "ios" ? backend?.ios : backend?.android;

      let latestVersion = platformInfo?.latestVersion?.trim() || null;
      const minSupportedVersion = platformInfo?.minSupportedVersion?.trim() || null;
      let storeUrl =
        platformInfo?.storeUrl?.trim() ||
        (Platform.OS === "android" ? DEFAULT_PLAY_STORE_URL : null);
      let releaseNotes = backend?.releaseNotes?.trim() || null;

      // On iOS, also fall back to Apple's public iTunes lookup if backend hasn't returned a version yet.
      if (Platform.OS === "ios" && !latestVersion) {
        const directIos = await fetchDirectIosAppStoreInfo();
        if (directIos) {
          latestVersion = pickHigher(latestVersion, directIos.latestVersion);
          storeUrl = storeUrl ?? directIos.storeUrl;
          releaseNotes = releaseNotes ?? directIos.releaseNotes;
        }
      }

      const isForced = Boolean(
        minSupportedVersion && compareSemver(minSupportedVersion, currentVersion) > 0
      );
      const effectiveLatest = pickHigher(latestVersion, minSupportedVersion);
      const hasUpdate = Boolean(
        effectiveLatest && compareSemver(effectiveLatest, currentVersion) > 0
      );

      if (!hasUpdate || !effectiveLatest) {
        setUpdateInfo(null);
        return;
      }

      if (!isForced && dismissedVersionRef.current === effectiveLatest) {
        return;
      }

      setUpdateInfo({
        currentVersion,
        latestVersion: effectiveLatest,
        storeUrl,
        releaseNotes,
        isForced,
      });
    },
    [apiBaseUrl]
  );

  useEffect(() => {
    void checkForUpdate(true);

    const sub = AppState.addEventListener("change", (nextState: AppStateStatus) => {
      if (nextState === "active") {
        void checkForUpdate(false);
      }
    });

    return () => {
      sub.remove();
    };
  }, [checkForUpdate]);

  const dismissUpdate = useCallback(() => {
    if (!updateInfo || updateInfo.isForced) return;
    dismissedVersionRef.current = updateInfo.latestVersion;
    setUpdateInfo(null);
  }, [updateInfo]);

  return { updateInfo, dismissUpdate };
}
