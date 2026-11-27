import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { getCompanyAttendanceForDate } from "@/api/endpoints/attendance";
import { getActiveEmployeeCount } from "@/api/endpoints/employees";
import { colors } from "@/theme/colors";
import { LOGIN_THEME } from "@/theme/loginTheme";
import { dashboardCardStyle } from "./dashboardStyles";
import { AdminAttendanceRow } from "./AdminAttendanceRow";
import {
  computeAdminAttendanceMetrics,
  enrichAttendanceRecord,
  filterAdminAttendanceRecords,
  formatAdminDateLabel,
  getLocalIsoDate,
  shiftIsoDate,
  type AdminAttendanceFilter,
} from "./adminAttendanceUtils";

interface AdminAttendanceDashboardProps {
  canReadPeopleCount?: boolean;
}

interface KpiTileProps {
  label: string;
  value: number;
  sublabel?: string;
  icon: keyof typeof Ionicons.glyphMap;
  accentColor: string;
  accentBg: string;
  active: boolean;
  onPress: () => void;
}

const DEFAULT_VISIBLE_LIMIT = 10;

function KpiTile({
  label,
  value,
  sublabel,
  icon,
  accentColor,
  accentBg,
  active,
  onPress,
}: KpiTileProps) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ flex: 1 }}>
      {({ pressed }) => (
        <View
          style={{
            borderRadius: 14,
            borderWidth: active ? 1.5 : 1,
            borderColor: active ? accentColor : "#E5EEF6",
            backgroundColor: active ? accentBg : "#F8FBFD",
            paddingHorizontal: 10,
            paddingVertical: 10,
            opacity: pressed ? 0.85 : 1,
          }}
        >
          <View className="flex-row items-center justify-between">
            <View
              style={{
                borderRadius: 8,
                backgroundColor: active ? "#FFFFFF" : accentBg,
                padding: 5,
              }}
            >
              <Ionicons name={icon} size={14} color={accentColor} />
            </View>
            <Text style={{ fontSize: 19, fontWeight: "800", color: colors.navy }}>{value}</Text>
          </View>
          <Text
            style={{ marginTop: 6, fontSize: 11, fontWeight: "700", color: colors.navy }}
            numberOfLines={1}
          >
            {label}
          </Text>
          {sublabel ? (
            <Text style={{ fontSize: 10, color: colors.muted }} numberOfLines={1}>
              {sublabel}
            </Text>
          ) : null}
        </View>
      )}
    </Pressable>
  );
}

interface FilterChipProps {
  label: string;
  count: number;
  active: boolean;
  onPress: () => void;
}

function FilterChip({ label, count, active, onPress }: FilterChipProps) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button">
      {({ pressed }) => (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            borderRadius: 9999,
            borderWidth: 1,
            borderColor: active ? LOGIN_THEME.navy : LOGIN_THEME.border,
            backgroundColor: active ? LOGIN_THEME.navy : colors.surface,
            paddingHorizontal: 12,
            paddingVertical: 7,
            opacity: pressed ? 0.85 : 1,
          }}
        >
          <Text
            style={{
              fontSize: 12,
              fontWeight: "700",
              color: active ? "#FFFFFF" : colors.navy,
            }}
          >
            {label}
          </Text>
          <View
            style={{
              borderRadius: 9999,
              backgroundColor: active ? "rgba(255,255,255,0.22)" : colors.soft,
              paddingHorizontal: 6,
              paddingVertical: 1,
            }}
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: "700",
                color: active ? "#FFFFFF" : colors.muted,
              }}
            >
              {count}
            </Text>
          </View>
        </View>
      )}
    </Pressable>
  );
}

export function AdminAttendanceDashboard({
  canReadPeopleCount = false,
}: AdminAttendanceDashboardProps) {
  const todayIso = getLocalIsoDate();
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [filter, setFilter] = useState<AdminAttendanceFilter>("all");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(false);

  const attendanceQuery = useQuery({
    queryKey: ["admin", "attendance", selectedDate],
    queryFn: () => getCompanyAttendanceForDate(selectedDate),
    staleTime: 30_000,
    refetchOnMount: "always",
    retry: 2,
  });

  const activeEmployeesQuery = useQuery({
    queryKey: ["admin", "employees", "active-count"],
    queryFn: getActiveEmployeeCount,
    enabled: canReadPeopleCount,
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const enriched = useMemo(
    () => (attendanceQuery.data ?? []).map(enrichAttendanceRecord),
    [attendanceQuery.data]
  );

  const metrics = useMemo(
    () => computeAdminAttendanceMetrics(enriched, activeEmployeesQuery.data ?? null),
    [enriched, activeEmployeesQuery.data]
  );

  const filteredRecords = useMemo(
    () => filterAdminAttendanceRecords(enriched, filter, search),
    [enriched, filter, search]
  );

  const visibleRecords = expanded
    ? filteredRecords
    : filteredRecords.slice(0, DEFAULT_VISIBLE_LIMIT);
  const hasMore = filteredRecords.length > DEFAULT_VISIBLE_LIMIT;
  const isToday = selectedDate === todayIso;

  const toggleFilter = (next: AdminAttendanceFilter) => {
    setFilter((current) => (current === next ? "all" : next));
    setExpanded(false);
  };

  const handleDateChange = (nextIso: string) => {
    setSelectedDate(nextIso);
    setExpanded(false);
  };

  const filterChips: Array<{ key: AdminAttendanceFilter; label: string; count: number }> = [
    { key: "all", label: "All", count: metrics.totalRecords },
    { key: "late", label: "Late", count: metrics.late },
    { key: "earlyArrival", label: "Early in", count: metrics.earlyArrival },
    { key: "earlyDeparture", label: "Early out", count: metrics.earlyDeparture },
    { key: "stillIn", label: "Still in", count: metrics.stillIn },
    { key: "onLeave", label: "Leave / Absent", count: metrics.onLeave + metrics.absent },
    ...(metrics.shortHours > 0
      ? [{ key: "shortHours" as const, label: "Short hrs", count: metrics.shortHours }]
      : []),
  ];

  return (
    <View className="overflow-hidden rounded-2xl border bg-surface" style={dashboardCardStyle}>
      {/* Header banner */}
      <View
        style={{
          backgroundColor: LOGIN_THEME.navy,
          paddingHorizontal: 16,
          paddingTop: 14,
          paddingBottom: 14,
        }}
      >
        <View className="flex-row items-center justify-between gap-2">
          <View className="min-w-0 flex-1 flex-row items-center gap-2.5">
            <View
              style={{
                borderRadius: 12,
                backgroundColor: "rgba(40, 169, 224, 0.22)",
                padding: 8,
              }}
            >
              <Ionicons name="shield-checkmark-outline" size={20} color="#7DD3FC" />
            </View>
            <View className="min-w-0 flex-1">
              <View className="flex-row items-center gap-2">
                <Text style={{ fontSize: 16, fontWeight: "800", color: "#FFFFFF" }}>
                  Admin Attendance
                </Text>
                <View
                  style={{
                    borderRadius: 9999,
                    backgroundColor: LOGIN_THEME.green,
                    paddingHorizontal: 7,
                    paddingVertical: 2,
                  }}
                >
                  <Text style={{ fontSize: 9, fontWeight: "800", color: "#FFFFFF" }}>ADMIN</Text>
                </View>
              </View>
              <Text style={{ marginTop: 2, fontSize: 11, color: "rgba(255,255,255,0.75)" }}>
                All punch-ins, punch-outs, late & early tracking
              </Text>
            </View>
          </View>

          <Pressable
            onPress={() => void attendanceQuery.refetch()}
            accessibilityRole="button"
            hitSlop={8}
          >
            {({ pressed }) => (
              <View
                style={{
                  borderRadius: 10,
                  backgroundColor: "rgba(255,255,255,0.12)",
                  padding: 8,
                  opacity: pressed ? 0.75 : 1,
                }}
              >
                <Ionicons name="refresh-outline" size={16} color="#FFFFFF" />
              </View>
            )}
          </Pressable>
        </View>

        {/* Date switcher */}
        <View
          style={{
            marginTop: 12,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            borderRadius: 12,
            backgroundColor: "rgba(255,255,255,0.1)",
            paddingHorizontal: 6,
            paddingVertical: 5,
          }}
        >
          <Pressable
            onPress={() => handleDateChange(shiftIsoDate(selectedDate, -1))}
            accessibilityRole="button"
            hitSlop={6}
          >
            {({ pressed }) => (
              <View
                style={{
                  borderRadius: 8,
                  backgroundColor: "rgba(255,255,255,0.12)",
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  opacity: pressed ? 0.7 : 1,
                }}
              >
                <Ionicons name="chevron-back" size={16} color="#FFFFFF" />
              </View>
            )}
          </Pressable>

          <Pressable
            onPress={() => {
              if (!isToday) handleDateChange(todayIso);
            }}
            accessibilityRole="button"
          >
            {({ pressed }) => (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  opacity: pressed ? 0.75 : 1,
                }}
              >
                <Ionicons name="calendar-outline" size={14} color="#7DD3FC" />
                <Text style={{ fontSize: 13, fontWeight: "700", color: "#FFFFFF" }}>
                  {formatAdminDateLabel(selectedDate, todayIso)}
                </Text>
                {!isToday ? (
                  <View
                    style={{
                      borderRadius: 6,
                      backgroundColor: "rgba(125,211,252,0.22)",
                      paddingHorizontal: 6,
                      paddingVertical: 1,
                    }}
                  >
                    <Text style={{ fontSize: 10, fontWeight: "700", color: "#7DD3FC" }}>Today</Text>
                  </View>
                ) : null}
              </View>
            )}
          </Pressable>

          <Pressable
            onPress={() => {
              if (!isToday) handleDateChange(shiftIsoDate(selectedDate, 1));
            }}
            disabled={isToday}
            accessibilityRole="button"
            hitSlop={6}
          >
            {({ pressed }) => (
              <View
                style={{
                  borderRadius: 8,
                  backgroundColor: "rgba(255,255,255,0.12)",
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  opacity: isToday ? 0.35 : pressed ? 0.7 : 1,
                }}
              >
                <Ionicons name="chevron-forward" size={16} color="#FFFFFF" />
              </View>
            )}
          </Pressable>
        </View>
      </View>

      {/* KPI Grid */}
      <View style={{ paddingHorizontal: 14, paddingTop: 14, paddingBottom: 10 }}>
        <View className="flex-row gap-2">
          <KpiTile
            label="Punched in"
            value={metrics.punchedIn}
            sublabel={
              metrics.totalActiveEmployees != null
                ? `of ${metrics.totalActiveEmployees} staff`
                : `${metrics.onTime} on time`
            }
            icon="checkmark-circle-outline"
            accentColor={colors.accent}
            accentBg={colors.accentSoft}
            active={filter === "punchedIn"}
            onPress={() => toggleFilter("punchedIn")}
          />
          <KpiTile
            label="Late arrivals"
            value={metrics.late}
            sublabel="After grace"
            icon="alert-circle-outline"
            accentColor={colors.warning}
            accentBg={colors.warningSoft}
            active={filter === "late"}
            onPress={() => toggleFilter("late")}
          />
          <KpiTile
            label="Early arrivals"
            value={metrics.earlyArrival}
            sublabel="Before shift"
            icon="sunny-outline"
            accentColor={LOGIN_THEME.skyBlue}
            accentBg={colors.primaryLight}
            active={filter === "earlyArrival"}
            onPress={() => toggleFilter("earlyArrival")}
          />
        </View>

        <View className="mt-2 flex-row gap-2">
          <KpiTile
            label="Early out"
            value={metrics.earlyDeparture}
            sublabel="Left early"
            icon="exit-outline"
            accentColor={colors.danger}
            accentBg={colors.dangerSoft}
            active={filter === "earlyDeparture"}
            onPress={() => toggleFilter("earlyDeparture")}
          />
          <KpiTile
            label="Still in"
            value={metrics.stillIn}
            sublabel="No punch out"
            icon="time-outline"
            accentColor={colors.navyMid}
            accentBg={colors.soft}
            active={filter === "stillIn"}
            onPress={() => toggleFilter("stillIn")}
          />
          <KpiTile
            label="Leave / Abs"
            value={metrics.onLeave + metrics.absent}
            sublabel={
              metrics.notPunchedIn != null ? `${metrics.notPunchedIn} no punch` : `${metrics.onLeave} leave`
            }
            icon="airplane-outline"
            accentColor="#6366F1"
            accentBg="#EEF2FF"
            active={filter === "onLeave"}
            onPress={() => toggleFilter("onLeave")}
          />
        </View>

        {/* Secondary summary bar */}
        <View
          style={{
            marginTop: 10,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            borderRadius: 10,
            backgroundColor: colors.soft,
            paddingHorizontal: 12,
            paddingVertical: 8,
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: "600", color: colors.muted }}>
            On time: <Text style={{ fontWeight: "800", color: colors.accent }}>{metrics.onTime}</Text>
            {metrics.notPunchedIn != null ? (
              <>
                {"  ·  "}Not punched:{" "}
                <Text style={{ fontWeight: "800", color: colors.navy }}>
                  {metrics.notPunchedIn}
                </Text>
              </>
            ) : null}
          </Text>
          <Text style={{ fontSize: 11, fontWeight: "700", color: colors.navy }}>
            Avg {metrics.avgWorkedHours != null ? `${metrics.avgWorkedHours.toFixed(1)}h` : "—"}
          </Text>
        </View>
      </View>

      {/* Filter pills */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 10, gap: 8 }}
      >
        {filterChips.map((chip) => (
          <FilterChip
            key={chip.key}
            label={chip.label}
            count={chip.count}
            active={filter === chip.key}
            onPress={() => {
              setFilter(chip.key);
              setExpanded(false);
            }}
          />
        ))}
      </ScrollView>

      {/* Search bar */}
      <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: LOGIN_THEME.border,
            backgroundColor: colors.fieldBg,
            paddingHorizontal: 12,
            paddingVertical: 8,
          }}
        >
          <Ionicons name="search-outline" size={16} color={colors.muted} />
          <TextInput
            value={search}
            onChangeText={(value) => {
              setSearch(value);
              setExpanded(false);
            }}
            placeholder="Search employee name, code, or shift..."
            placeholderTextColor={colors.muted}
            style={{ flex: 1, fontSize: 13, color: colors.navy, paddingVertical: 0 }}
            returnKeyType="search"
          />
          {search.length > 0 ? (
            <Pressable onPress={() => setSearch("")} hitSlop={8}>
              <Ionicons name="close-circle" size={17} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Attendance list */}
      <View style={{ borderTopWidth: 1, borderTopColor: LOGIN_THEME.border }}>
        {attendanceQuery.isLoading ? (
          <View style={{ alignItems: "center", justifyContent: "center", paddingVertical: 32 }}>
            <ActivityIndicator color={LOGIN_THEME.skyBlue} />
            <Text style={{ marginTop: 8, fontSize: 12, color: colors.muted }}>
              Loading all attendance records...
            </Text>
          </View>
        ) : attendanceQuery.isError ? (
          <View style={{ alignItems: "center", paddingHorizontal: 20, paddingVertical: 28 }}>
            <Ionicons name="cloud-offline-outline" size={26} color={colors.danger} />
            <Text style={{ marginTop: 8, fontSize: 13, fontWeight: "700", color: colors.navy }}>
              Could not load attendance
            </Text>
            <Text
              style={{ marginTop: 4, textAlign: "center", fontSize: 12, color: colors.muted }}
            >
              {attendanceQuery.error instanceof Error
                ? attendanceQuery.error.message
                : "Pull down or tap refresh to try again."}
            </Text>
          </View>
        ) : visibleRecords.length > 0 ? (
          <>
            {visibleRecords.map((record, index) => (
              <AdminAttendanceRow
                key={`${record.employeeId}-${record.date}-${record.id}-${index}`}
                record={record}
                isLast={index === visibleRecords.length - 1 && !hasMore}
              />
            ))}

            {hasMore ? (
              <Pressable
                onPress={() => setExpanded((v) => !v)}
                accessibilityRole="button"
                style={{ borderTopWidth: 1, borderTopColor: LOGIN_THEME.border }}
              >
                {({ pressed }) => (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      backgroundColor: pressed ? colors.soft : "#F8FBFD",
                      paddingVertical: 12,
                    }}
                  >
                    <Text
                      style={{ fontSize: 13, fontWeight: "700", color: LOGIN_THEME.skyBlue }}
                    >
                      {expanded
                        ? "Show fewer employees"
                        : `Show all ${filteredRecords.length} employees`}
                    </Text>
                    <Ionicons
                      name={expanded ? "chevron-up" : "chevron-down"}
                      size={16}
                      color={LOGIN_THEME.skyBlue}
                    />
                  </View>
                )}
              </Pressable>
            ) : null}
          </>
        ) : (
          <View style={{ alignItems: "center", paddingHorizontal: 20, paddingVertical: 28 }}>
            <View
              style={{
                borderRadius: 16,
                backgroundColor: colors.primaryLight,
                padding: 12,
              }}
            >
              <Ionicons name="people-outline" size={22} color={LOGIN_THEME.skyBlue} />
            </View>
            <Text style={{ marginTop: 10, fontSize: 13, fontWeight: "700", color: colors.navy }}>
              No matching records
            </Text>
            <Text
              style={{ marginTop: 4, textAlign: "center", fontSize: 12, color: colors.muted }}
            >
              {filter !== "all" || search.trim()
                ? "Try clearing the filter or search query."
                : "No attendance punches recorded for this date yet."}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}
