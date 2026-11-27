import { Modal, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "@/theme/colors";
import { LOGIN_THEME } from "@/theme/loginTheme";
import { openStoreForUpdate } from "./versionUtils";
import { useAppUpdateCheck, type AppUpdateInfo } from "./useAppUpdateCheck";

interface AppUpdateModalProps {
  updateInfo: AppUpdateInfo | null;
  onDismiss: () => void;
}

export function AppUpdateModal({ updateInfo, onDismiss }: AppUpdateModalProps) {
  if (!updateInfo) return null;

  const storeName = Platform.OS === "ios" ? "App Store" : "Google Play";

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (!updateInfo.isForced) onDismiss();
      }}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: "rgba(10, 37, 64, 0.56)",
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 24,
        }}
      >
        <View
          style={{
            width: "100%",
            maxWidth: 360,
            borderRadius: 24,
            backgroundColor: colors.surface,
            overflow: "hidden",
            borderWidth: 1,
            borderColor: LOGIN_THEME.border,
            shadowColor: colors.navy,
            shadowOffset: { width: 0, height: 14 },
            shadowOpacity: 0.2,
            shadowRadius: 24,
            elevation: 10,
          }}
        >
          <View
            style={{
              backgroundColor: LOGIN_THEME.navy,
              paddingHorizontal: 20,
              paddingTop: 22,
              paddingBottom: 18,
              alignItems: "center",
            }}
          >
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: 18,
                backgroundColor: "rgba(118, 184, 42, 0.22)",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 12,
              }}
            >
              <Ionicons name="cloud-download-outline" size={30} color="#A3E635" />
            </View>

            <Text style={{ fontSize: 19, fontWeight: "800", color: "#FFFFFF" }}>
              {updateInfo.isForced ? "Update Required" : "New Version Available"}
            </Text>

            <View
              style={{
                marginTop: 10,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                borderRadius: 9999,
                backgroundColor: "rgba(255, 255, 255, 0.14)",
                paddingHorizontal: 12,
                paddingVertical: 5,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", color: "rgba(255,255,255,0.8)" }}>
                v{updateInfo.currentVersion}
              </Text>
              <Ionicons name="arrow-forward" size={13} color="#7DD3FC" />
              <Text style={{ fontSize: 12, fontWeight: "800", color: "#A3E635" }}>
                v{updateInfo.latestVersion}
              </Text>
            </View>
          </View>

          <View style={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 20 }}>
            <Text
              style={{
                fontSize: 13.5,
                lineHeight: 20,
                color: colors.muted,
                textAlign: "center",
              }}
            >
              {updateInfo.isForced
                ? `A newer version of OpenSky HRM is required to continue. Please update from ${storeName}.`
                : `A new version of OpenSky HRM is available on ${storeName} with the latest features and fixes.`}
            </Text>

            {updateInfo.releaseNotes ? (
              <ScrollView
                style={{
                  marginTop: 12,
                  maxHeight: 110,
                  borderRadius: 12,
                  backgroundColor: colors.soft,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "700",
                    color: colors.navy,
                    marginBottom: 4,
                    textTransform: "uppercase",
                  }}
                >
                  What&apos;s new
                </Text>
                <Text style={{ fontSize: 12, lineHeight: 18, color: colors.muted }}>
                  {updateInfo.releaseNotes}
                </Text>
              </ScrollView>
            ) : null}

            <View style={{ marginTop: 18, gap: 10 }}>
              <Pressable
                onPress={() => void openStoreForUpdate(updateInfo.storeUrl)}
                accessibilityRole="button"
              >
                {({ pressed }) => (
                  <View
                    style={{
                      minHeight: 48,
                      borderRadius: 14,
                      backgroundColor: colors.accent,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                      paddingHorizontal: 16,
                      opacity: pressed ? 0.85 : 1,
                    }}
                  >
                    <Ionicons
                      name={Platform.OS === "ios" ? "logo-apple" : "logo-google-playstore"}
                      size={18}
                      color="#FFFFFF"
                    />
                    <Text style={{ fontSize: 15, fontWeight: "700", color: "#FFFFFF" }}>
                      Update Now
                    </Text>
                  </View>
                )}
              </Pressable>

              {!updateInfo.isForced ? (
                <Pressable onPress={onDismiss} accessibilityRole="button">
                  {({ pressed }) => (
                    <View
                      style={{
                        minHeight: 44,
                        borderRadius: 14,
                        borderWidth: 1,
                        borderColor: LOGIN_THEME.border,
                        backgroundColor: pressed ? colors.soft : colors.surface,
                        alignItems: "center",
                        justifyContent: "center",
                        paddingHorizontal: 16,
                      }}
                    >
                      <Text style={{ fontSize: 14, fontWeight: "600", color: colors.muted }}>
                        Later
                      </Text>
                    </View>
                  )}
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function AppUpdateGate() {
  const { updateInfo, dismissUpdate } = useAppUpdateCheck();
  return <AppUpdateModal updateInfo={updateInfo} onDismiss={dismissUpdate} />;
}
