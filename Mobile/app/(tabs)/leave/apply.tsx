import { useMemo, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Button, DateField, Field, LoadingState } from "@/components/ui";
import { DashboardCtaButton } from "@/features/dashboard";
import {
  DaysSummaryBanner,
  DurationChoice,
  FormSection,
  LeavePageHeader,
  LeaveTypeOption,
} from "@/features/leave";
import {
  createLeaveRequest,
  createLeaveRequestWithDocument,
  getLeaveTypes,
} from "@/api/endpoints/leave";
import { useAuthStore } from "@/store/authStore";
import { getEmployeeId } from "@/utils/permissions";
import { daysBetweenInclusive } from "@/utils/format";
import { colors } from "@/theme/colors";

export default function ApplyLeaveScreen() {
  const employeeId = getEmployeeId(useAuthStore((s) => s.user));
  const queryClient = useQueryClient();

  const [leaveTypeId, setLeaveTypeId] = useState("");
  const [durationKind, setDurationKind] = useState<"FullDay" | "HalfDay">("FullDay");
  const [halfDayPeriod, setHalfDayPeriod] = useState<"Morning" | "Afternoon">("Morning");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");
  const [coveragePerson, setCoveragePerson] = useState("");
  const [medicalFile, setMedicalFile] = useState<{ uri: string; name: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const typesQuery = useQuery({
    queryKey: ["leave", "types"],
    queryFn: getLeaveTypes,
    enabled: !!employeeId,
  });

  const selectedType = useMemo(
    () => typesQuery.data?.find((type) => type.id === leaveTypeId),
    [leaveTypeId, typesQuery.data]
  );

  const isShortLeave =
    selectedType?.code?.toUpperCase() === "LT-SHL" || Boolean(selectedType?.allowShortLeave);
  const allowHalfDay = Boolean(selectedType?.allowHalfDay) && !isShortLeave;
  const isHalfDay = allowHalfDay && durationKind === "HalfDay";
  const effectiveEndDate = isHalfDay ? startDate : endDate;

  const totalDays = useMemo(() => {
    if (isHalfDay) return startDate ? 0.5 : 0;
    if (!startDate || !endDate) return 0;
    try {
      return daysBetweenInclusive(startDate, endDate);
    } catch {
      return 0;
    }
  }, [endDate, isHalfDay, startDate]);

  const requiresMedical = selectedType?.code?.toLowerCase().includes("sick") && totalDays > 2;

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/leave");
  };

  const pickMedicalCertificate = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: "application/pdf",
      copyToCacheDirectory: true,
    });
    if (!result.canceled && result.assets[0]) {
      setMedicalFile({ uri: result.assets[0].uri, name: result.assets[0].name });
    }
  };

  const onSubmit = async () => {
    if (!employeeId || !leaveTypeId || !startDate || !effectiveEndDate) {
      Alert.alert("Missing fields", isHalfDay ? "Select a leave type and date." : "Select leave type and date range.");
      return;
    }
    if (!reason.trim()) {
      Alert.alert("Missing fields", "Comments are required.");
      return;
    }
    if (totalDays <= 0) {
      Alert.alert("Invalid dates", "End date must be on or after start date.");
      return;
    }
    if (requiresMedical && !medicalFile) {
      Alert.alert("Medical certificate required", "Upload a PDF for sick leave over 2 days.");
      return;
    }

    setLoading(true);
    try {
      const payload = {
        employeeId,
        leaveTypeId,
        startDate,
        endDate: effectiveEndDate,
        totalDays,
        durationKind: isHalfDay ? ("HalfDay" as const) : ("FullDay" as const),
        halfDayPeriod: isHalfDay ? halfDayPeriod : null,
        reason: reason.trim() || undefined,
        coveragePerson: coveragePerson.trim() || undefined,
      };

      if (requiresMedical && medicalFile) {
        await createLeaveRequestWithDocument({
          ...payload,
          medicalCertificateUri: medicalFile.uri,
          medicalCertificateName: medicalFile.name,
        });
      } else {
        await createLeaveRequest(payload);
      }

      await queryClient.invalidateQueries({ queryKey: ["leave"] });
      Alert.alert("Submitted", "Your leave request has been submitted.");
      router.back();
    } catch (error) {
      Alert.alert("Submission failed", error instanceof Error ? error.message : "Could not submit leave.");
    } finally {
      setLoading(false);
    }
  };

  if (typesQuery.isLoading) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        <LeavePageHeader title="Apply for leave" subtitle="Submit a new request" onBack={goBack} />
        <LoadingState />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top", "left", "right"]}>
      <ScrollView
        className="flex-1"
        contentContainerClassName="pb-8"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <LeavePageHeader
          title="Apply for leave"
          subtitle="Fill in the details below and submit for approval"
          onBack={goBack}
        />

        <View className="px-4 pt-4">
          <FormSection title="Leave type" icon="list-outline">
            {typesQuery.data?.map((type) => (
              <LeaveTypeOption
                key={type.id}
                type={type}
                selected={leaveTypeId === type.id}
                onSelect={(id) => {
                  setLeaveTypeId(id);
                  const next = typesQuery.data?.find((type) => type.id === id);
                  const nextIsShort =
                    next?.code?.toUpperCase() === "LT-SHL" || Boolean(next?.allowShortLeave);
                  if (!next?.allowHalfDay || nextIsShort) setDurationKind("FullDay");
                }}
              />
            ))}
          </FormSection>

          {allowHalfDay ? (
            <FormSection title="Duration" icon="time-outline">
              <View className="flex-row gap-2">
                <DurationChoice
                  label="Full day"
                  selected={!isHalfDay}
                  onPress={() => setDurationKind("FullDay")}
                />
                <DurationChoice
                  label="Half day"
                  selected={isHalfDay}
                  onPress={() => {
                    setDurationKind("HalfDay");
                    if (startDate) setEndDate(startDate);
                  }}
                />
              </View>
              {isHalfDay ? (
                <View className="mt-1 flex-row gap-2">
                  <DurationChoice
                    label="Morning"
                    selected={halfDayPeriod === "Morning"}
                    onPress={() => setHalfDayPeriod("Morning")}
                  />
                  <DurationChoice
                    label="Afternoon"
                    selected={halfDayPeriod === "Afternoon"}
                    onPress={() => setHalfDayPeriod("Afternoon")}
                  />
                </View>
              ) : null}
            </FormSection>
          ) : null}

          <FormSection title="Dates" icon="calendar-outline">
            <DateField
              label={isHalfDay ? "Date" : "Start date"}
              placeholder={isHalfDay ? "Select date" : "Select start date"}
              value={startDate}
              onChange={(value) => {
                setStartDate(value);
                if (isHalfDay || !endDate || endDate < value) setEndDate(value);
              }}
            />
            {isHalfDay ? null : (
              <View className="mt-3">
                <DateField
                  label="End date"
                  placeholder="Select end date"
                  value={endDate}
                  onChange={setEndDate}
                  minimumDate={startDate ? new Date(`${startDate}T00:00:00`) : undefined}
                />
              </View>
            )}
            {totalDays > 0 ? (
              <DaysSummaryBanner
                days={totalDays}
                startDate={startDate}
                endDate={effectiveEndDate}
                detail={isHalfDay ? (halfDayPeriod === "Afternoon" ? "Afternoon" : "Morning") : undefined}
              />
            ) : null}
          </FormSection>

          <FormSection title="Details" icon="document-text-outline">
            <Field label="Comments *" value={reason} onChangeText={setReason} multiline />
            <View className="mt-3">
              <Field
                label="Coverage person"
                value={coveragePerson}
                onChangeText={setCoveragePerson}
                placeholder="Who covers your work?"
              />
            </View>
          </FormSection>

          {requiresMedical ? (
            <FormSection title="Medical certificate" icon="medkit-outline">
              <View className="rounded-2xl border border-warning/30 bg-warningSoft px-4 py-3">
                <Text className="text-sm text-warning">
                  Sick leave over 2 days requires a medical certificate (PDF).
                </Text>
              </View>
              <Button
                title={medicalFile ? medicalFile.name : "Upload PDF certificate"}
                variant="secondary"
                onPress={() => void pickMedicalCertificate()}
                className="mt-3"
              />
            </FormSection>
          ) : null}

          <View
            className="mt-2 flex-row items-center gap-2 rounded-2xl px-3 py-2.5"
            style={{ backgroundColor: colors.primaryLight }}
          >
            <Ionicons name="information-circle-outline" size={18} color={colors.navyMid} />
            <Text className="flex-1 text-xs text-muted">
              Your manager will be notified once submitted.
            </Text>
          </View>

          <View className="mt-5">
            <DashboardCtaButton
              title="Submit leave request"
              icon="paper-plane-outline"
              loading={loading}
              onPress={() => void onSubmit()}
            />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
