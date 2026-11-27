import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "@/theme/colors";
import { LOGIN_THEME } from "@/theme/loginTheme";
import { formatTime } from "@/utils/format";
import {
  employeeInitials,
  formatDurationMins,
  formatShiftWindow,
  type EnrichedAttendanceRecord,
} from "./adminAttendanceUtils";

interface AdminAttendanceRowProps {
  record: EnrichedAttendanceRecord;
  isLast?: boolean;
}

interface PillBadgeProps {
  label: string;
  bg: string;
  color: string;
  icon?: keyof typeof Ionicons.glyphMap;
}

function TimingPill({ label, bg, color, icon }: PillBadgeProps) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        borderRadius: 9999,
        backgroundColor: bg,
        paddingHorizontal: 8,
        paddingVertical: 3,
      }}
    >
      {icon ? <Ionicons name={icon} size={11} color={color} /> : null}
      <Text style={{ fontSize: 11, fontWeight: "700", color }}>{label}</Text>
    </View>
  );
}

export function AdminAttendanceRow({ record, isLast }: AdminAttendanceRowProps) {
  const shiftWindow = formatShiftWindow(record.expectedStart, record.expectedEnd);
  const punchInLabel = record.punchIn ? formatTime(record.punchIn) : "—";
  const punchOutLabel = record.punchOut
    ? formatTime(record.punchOut)
    : record.isStillIn
      ? "Still in"
      : "—";

  const avatarBg = record.normalizedLate
    ? colors.warningSoft
    : record.normalizedEarlyDeparture
      ? colors.dangerSoft
      : record.isEarlyArrival
        ? colors.primaryLight
        : record.normalizedOnLeave
          ? colors.soft
          : colors.accentSoft;

  const avatarTextColor = record.normalizedLate
    ? colors.warning
    : record.normalizedEarlyDeparture
      ? colors.danger
      : record.isEarlyArrival
        ? LOGIN_THEME.skyBlue
        : record.normalizedOnLeave
          ? colors.muted
          : colors.accent;

  const hasTimingFlags =
    record.normalizedLate ||
    record.isEarlyArrival ||
    record.normalizedEarlyDeparture ||
    (!record.normalizedOnLeave && record.isShortHours) ||
    record.normalizedOnLeave ||
    record.isAbsent;

  return (
    <View
      style={{
        paddingHorizontal: 16,
        paddingVertical: 13,
        borderBottomWidth: isLast ? 0 : 1,
        borderBottomColor: LOGIN_THEME.border,
        backgroundColor: colors.surface,
      }}
    >
      {/* Top line: employee identity + worked hours */}
      <View className="flex-row items-center gap-3">
        <View
          style={{
            height: 38,
            width: 38,
            borderRadius: 12,
            backgroundColor: avatarBg,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: "700", color: avatarTextColor }}>
            {employeeInitials(record.employeeName)}
          </Text>
        </View>

        <View className="min-w-0 flex-1">
          <View className="flex-row items-center gap-1.5">
            <Text
              className="flex-1 text-sm font-bold"
              style={{ color: colors.navy }}
              numberOfLines={1}
            >
              {record.employeeName}
            </Text>
            {record.workedHours != null && record.workedHours > 0 ? (
              <View
                style={{
                  borderRadius: 8,
                  backgroundColor: colors.soft,
                  paddingHorizontal: 7,
                  paddingVertical: 2,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: "700", color: colors.navy }}>
                  {record.workedHours.toFixed(1)}h
                </Text>
              </View>
            ) : null}
          </View>

          <Text className="mt-0.5 text-[11px]" style={{ color: colors.muted }} numberOfLines={1}>
            {[
              record.employeeCode ? `#${record.employeeCode}` : null,
              record.shiftName,
              shiftWindow,
            ]
              .filter(Boolean)
              .join(" · ") || record.status}
          </Text>
        </View>
      </View>

      {/* Punch in / Punch out time pair */}
      {!record.normalizedOnLeave ? (
        <View className="mt-2.5 flex-row gap-2">
          <View
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              borderRadius: 10,
              backgroundColor: "#F6FAFD",
              borderWidth: 1,
              borderColor: "#E5EEF6",
              paddingHorizontal: 10,
              paddingVertical: 7,
            }}
          >
            <View className="flex-row items-center gap-1.5">
              <Ionicons
                name="log-in-outline"
                size={14}
                color={
                  record.normalizedLate
                    ? colors.warning
                    : record.isEarlyArrival
                      ? LOGIN_THEME.skyBlue
                      : colors.accent
                }
              />
              <Text style={{ fontSize: 11, fontWeight: "600", color: colors.muted }}>In</Text>
            </View>
            <Text
              style={{
                fontSize: 12,
                fontWeight: "700",
                color: record.punchIn
                  ? record.normalizedLate
                    ? colors.warning
                    : colors.navy
                  : colors.muted,
              }}
            >
              {punchInLabel}
            </Text>
          </View>

          <View
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              borderRadius: 10,
              backgroundColor: "#F6FAFD",
              borderWidth: 1,
              borderColor: "#E5EEF6",
              paddingHorizontal: 10,
              paddingVertical: 7,
            }}
          >
            <View className="flex-row items-center gap-1.5">
              <Ionicons
                name="log-out-outline"
                size={14}
                color={
                  record.normalizedEarlyDeparture
                    ? colors.danger
                    : record.isStillIn
                      ? LOGIN_THEME.skyBlue
                      : colors.navyMid
                }
              />
              <Text style={{ fontSize: 11, fontWeight: "600", color: colors.muted }}>Out</Text>
            </View>
            <Text
              style={{
                fontSize: 12,
                fontWeight: "700",
                color: record.normalizedEarlyDeparture
                  ? colors.danger
                  : record.isStillIn
                    ? LOGIN_THEME.skyBlue
                    : record.punchOut
                      ? colors.navy
                      : colors.muted,
              }}
            >
              {punchOutLabel}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Key admin status / exception badges */}
      <View className="mt-2 flex-row flex-wrap items-center gap-1.5">
        {record.normalizedLate ? (
          <TimingPill
            icon="alert-circle-outline"
            label={
              record.normalizedLateMins > 0
                ? `Late · ${formatDurationMins(record.normalizedLateMins)}`
                : "Late arrival"
            }
            bg={colors.warningSoft}
            color={colors.warning}
          />
        ) : null}

        {record.isEarlyArrival ? (
          <TimingPill
            icon="sunny-outline"
            label={`Early arrival · ${formatDurationMins(record.earlyArrivalMins)}`}
            bg={colors.primaryLight}
            color={LOGIN_THEME.skyBlue}
          />
        ) : null}

        {record.normalizedEarlyDeparture ? (
          <TimingPill
            icon="exit-outline"
            label={
              record.normalizedEarlyDepartureMins > 0
                ? `Early departure · ${formatDurationMins(record.normalizedEarlyDepartureMins)}`
                : "Early departure"
            }
            bg={colors.dangerSoft}
            color={colors.danger}
          />
        ) : null}

        {!record.normalizedOnLeave && record.isShortHours ? (
          <TimingPill
            icon="hourglass-outline"
            label="Short hours"
            bg="#F3E8FF"
            color="#7E22CE"
          />
        ) : null}

        {record.normalizedOnLeave ? (
          <TimingPill
            icon="airplane-outline"
            label="On leave"
            bg={colors.primaryLight}
            color={LOGIN_THEME.skyBlue}
          />
        ) : null}

        {record.isAbsent ? (
          <TimingPill
            icon="close-circle-outline"
            label="Absent"
            bg={colors.dangerSoft}
            color={colors.danger}
          />
        ) : null}

        {!hasTimingFlags && record.isPunchedIn ? (
          <TimingPill
            icon="checkmark-circle-outline"
            label="On time"
            bg={colors.accentSoft}
            color={colors.accent}
          />
        ) : null}

        {record.source && !record.normalizedOnLeave ? (
          <View
            style={{
              marginLeft: "auto",
              borderRadius: 6,
              backgroundColor: colors.soft,
              paddingHorizontal: 6,
              paddingVertical: 2,
            }}
          >
            <Text style={{ fontSize: 10, fontWeight: "600", color: colors.muted }}>
              {record.source}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}
