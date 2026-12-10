import { Ionicons } from "@expo/vector-icons";
import { Pressable, Text, View } from "react-native";
import { colors } from "@/theme/colors";
import type { ReactNode, ComponentProps } from "react";
import type { LeaveType } from "@/types/leave";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

function iconForType(type: LeaveType): IoniconName {
  const key = `${type.name} ${type.code}`.toLowerCase();
  if (key.includes("sick") || key.includes("medical")) return "medkit-outline";
  if (key.includes("annual") || key.includes("vacation")) return "sunny-outline";
  if (key.includes("casual")) return "cafe-outline";
  return "calendar-outline";
}

interface LeaveTypeOptionProps {
  type: LeaveType;
  selected: boolean;
  onSelect: (id: string) => void;
}

export function LeaveTypeOption({ type, selected, onSelect }: LeaveTypeOptionProps) {
  return (
    <Pressable
      onPress={() => onSelect(type.id)}
      accessibilityRole="button"
      accessibilityLabel={type.name}
      className="mb-2"
    >
      {({ pressed }) => (
        <View
          className="flex-row items-center gap-3 rounded-2xl border px-4 py-3"
          style={{
            opacity: pressed ? 0.92 : 1,
            borderColor: selected ? colors.accent : colors.border,
            borderWidth: selected ? 1.5 : 1,
            backgroundColor: selected ? colors.primaryLight : colors.surface,
          }}
        >
      <View
        className="rounded-xl p-2.5"
        style={{ backgroundColor: selected ? colors.navyMid : colors.soft }}
      >
        <Ionicons
          name={iconForType(type)}
          size={20}
          color={selected ? "#ffffff" : colors.navyMid}
        />
      </View>
      <View className="min-w-0 flex-1">
        <Text
          className="font-semibold"
          style={{ color: selected ? colors.navyMid : colors.text }}
        >
          {type.name}
        </Text>
        {type.description ? (
          <Text className="mt-0.5 text-xs text-muted" numberOfLines={1}>
            {type.description}
          </Text>
        ) : null}
        {type.allowHalfDay && !type.allowShortLeave ? (
          <Text className="mt-0.5 text-xs font-medium" style={{ color: colors.accent }}>
            Half day available
          </Text>
        ) : null}
      </View>
      {selected ? (
        <Ionicons name="checkmark-circle" size={22} color={colors.accent} />
      ) : (
        <View className="h-5 w-5 rounded-full border-2 border-border" />
      )}
        </View>
      )}
    </Pressable>
  );
}

interface FormSectionProps {
  title: string;
  icon: IoniconName;
  children: ReactNode;
}

export function FormSection({ title, icon, children }: FormSectionProps) {
  return (
    <View className="mb-5">
      <View className="mb-3 flex-row items-center gap-2">
        <View className="rounded-lg p-1.5" style={{ backgroundColor: colors.accentSoft }}>
          <Ionicons name={icon} size={16} color={colors.accent} />
        </View>
        <Text className="text-sm font-bold uppercase tracking-wide" style={{ color: colors.navy }}>
          {title}
        </Text>
      </View>
      {children}
    </View>
  );
}

interface DurationChoiceProps {
  label: string;
  selected: boolean;
  onPress: () => void;
}

export function DurationChoice({ label, selected, onPress }: DurationChoiceProps) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} className="mb-2 flex-1">
      {({ pressed }) => (
        <View
          className="flex-row items-center justify-center gap-2 rounded-2xl border px-3 py-3"
          style={{
            opacity: pressed ? 0.92 : 1,
            borderColor: selected ? colors.accent : colors.border,
            borderWidth: selected ? 1.5 : 1,
            backgroundColor: selected ? colors.primaryLight : colors.surface,
          }}
        >
          <Ionicons
            name={selected ? "checkmark-circle" : "ellipse-outline"}
            size={18}
            color={selected ? colors.accent : colors.muted}
          />
          <Text className="font-semibold" style={{ color: selected ? colors.navyMid : colors.text }}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

function formatRequestedDays(days: number): string {
  if (Number.isInteger(days)) return String(days);
  return String(Math.round(days * 100) / 100);
}

interface DaysSummaryBannerProps {
  days: number;
  startDate: string;
  endDate: string;
  detail?: string;
}

export function DaysSummaryBanner({ days, startDate, endDate, detail }: DaysSummaryBannerProps) {
  const dayLabel = days === 1 || days === 0.5 ? "day" : "days";
  const range = startDate === endDate ? startDate : `${startDate} → ${endDate}`;
  return (
    <View
      className="mb-4 mt-3 flex-row items-center gap-3 rounded-2xl border px-4 py-3"
      style={{ borderColor: colors.accentSoft, backgroundColor: colors.accentSoft }}
    >
      <View className="rounded-full px-3 py-2" style={{ backgroundColor: colors.accent }}>
        <Text className="text-lg font-bold text-white">{formatRequestedDays(days)}</Text>
      </View>
      <View className="min-w-0 flex-1">
        <Text className="text-sm font-semibold" style={{ color: colors.navy }}>
          {formatRequestedDays(days)} {dayLabel} requested
        </Text>
        <Text className="mt-0.5 text-xs text-muted">
          {detail ? `${detail} · ${range}` : range}
        </Text>
      </View>
    </View>
  );
}
