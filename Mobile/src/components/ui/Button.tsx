import { ActivityIndicator, Pressable, Text, View, type PressableProps } from "react-native";
import { colors } from "@/theme/colors";

type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

interface ButtonProps extends PressableProps {
  title: string;
  loading?: boolean;
  variant?: ButtonVariant;
}

const variantStyles: Record<
  ButtonVariant,
  { backgroundColor: string; borderColor: string; borderWidth: number; textColor: string }
> = {
  primary: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
    borderWidth: 0,
    textColor: "#ffffff",
  },
  secondary: {
    backgroundColor: colors.soft,
    borderColor: colors.border,
    borderWidth: 0,
    textColor: colors.text,
  },
  danger: {
    backgroundColor: colors.danger,
    borderColor: colors.danger,
    borderWidth: 0,
    textColor: "#ffffff",
  },
  ghost: {
    backgroundColor: "transparent",
    borderColor: colors.border,
    borderWidth: 1,
    textColor: colors.text,
  },
};

export function Button({
  title,
  loading = false,
  variant = "primary",
  disabled,
  className,
  ...props
}: ButtonProps & { className?: string }) {
  const isDisabled = disabled || loading;
  const style = variantStyles[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={isDisabled}
      {...props}
    >
      {({ pressed }) => (
        <View
          className={`items-center justify-center rounded-xl px-4 py-3 ${className ?? ""}`}
          style={{
            backgroundColor: style.backgroundColor,
            borderColor: style.borderColor,
            borderWidth: style.borderWidth,
            opacity: isDisabled ? 0.5 : pressed ? 0.9 : 1,
            minHeight: 48,
          }}
        >
          {loading ? (
            <ActivityIndicator color={variant === "secondary" || variant === "ghost" ? colors.text : "#ffffff"} />
          ) : (
            <Text className="text-sm font-semibold" style={{ color: style.textColor }}>
              {title}
            </Text>
          )}
        </View>
      )}
    </Pressable>
  );
}