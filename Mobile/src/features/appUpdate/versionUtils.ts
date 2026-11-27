import { Linking, Platform } from "react-native";
import Constants from "expo-constants";

export const ANDROID_PACKAGE_ID = "com.opensky.hrm";
export const IOS_BUNDLE_ID = "com.cipherlabz.openskyhrm";

export const DEFAULT_PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE_ID}`;
export const DEFAULT_PLAY_STORE_MARKET_URL = `market://details?id=${ANDROID_PACKAGE_ID}`;
export const DEFAULT_APP_STORE_SEARCH_URL = "https://apps.apple.com/search?term=OpenSky%20HRM";

export function getInstalledAppVersion(): string {
  const fromConfig = Constants.expoConfig?.version;
  if (typeof fromConfig === "string" && fromConfig.trim()) {
    return fromConfig.trim();
  }
  return "1.0.2";
}

function parseVersionParts(version: string): number[] {
  return version
    .trim()
    .replace(/^v/i, "")
    .split(/[-+]/)[0]
    .split(".")
    .filter(Boolean)
    .map((segment) => {
      const n = parseInt(segment, 10);
      return Number.isFinite(n) ? n : 0;
    });
}

/**
 * Returns > 0 if `a > b`, < 0 if `a < b`, 0 if equal.
 */
export function compareSemver(
  a: string | null | undefined,
  b: string | null | undefined
): number {
  if (!a || !b) return 0;
  const pa = parseVersionParts(a);
  const pb = parseVersionParts(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return va - vb;
  }
  return 0;
}

export async function openStoreForUpdate(storeUrl?: string | null): Promise<void> {
  const trimmed = storeUrl?.trim() || null;

  if (Platform.OS === "android") {
    const isDefaultPlay = !trimmed || trimmed.includes("play.google.com");
    if (isDefaultPlay) {
      const canOpenMarket = await Linking.canOpenURL(DEFAULT_PLAY_STORE_MARKET_URL).catch(
        () => false
      );
      if (canOpenMarket) {
        await Linking.openURL(DEFAULT_PLAY_STORE_MARKET_URL);
        return;
      }
      await Linking.openURL(trimmed ?? DEFAULT_PLAY_STORE_URL);
      return;
    }
    await Linking.openURL(trimmed);
    return;
  }

  if (Platform.OS === "ios") {
    const target = trimmed ?? DEFAULT_APP_STORE_SEARCH_URL;
    await Linking.openURL(target);
  }
}
