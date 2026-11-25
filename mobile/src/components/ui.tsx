import React, { createContext, useCallback, useContext, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
  StyleProp,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import MaterialDesignIcons from "@react-native-vector-icons/material-design-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { router } from "expo-router";
import { makeStyles, useTheme } from "@/src/theme";

export const Icon = MaterialDesignIcons;
type IconName = React.ComponentProps<typeof MaterialDesignIcons>["name"];

export function Gradient({ children, testID }: { children: React.ReactNode; testID?: string }) {
  const { colors } = useTheme();
  return (
    <LinearGradient testID={testID} colors={[colors.gradientTop, colors.gradientMid, colors.gradientBottom]} style={{ flex: 1 }}>
      {children}
    </LinearGradient>
  );
}

export function Brand({ size = 28 }: { size?: number }) {
  const s = useStyles();
  return (
    <Text testID="brand-title" numberOfLines={1} adjustsFontSizeToFit style={[s.brand, { fontSize: size, letterSpacing: size / 7 }]}>
      GRUPO PONUS
    </Text>
  );
}

/** Top header for tab screens: big brand + subtitle + actions. */
export function TabHeader({ subtitle, right }: { subtitle: string; right?: React.ReactNode }) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.tabHeader, { paddingTop: insets.top + 12 }]}>
      <View style={{ flex: 1 }}>
        <Brand />
        <Text style={s.subtitle}>{subtitle}</Text>
      </View>
      <View style={s.row}>{right}</View>
    </View>
  );
}

/** Header for stack screens with back button. */
export function Header({ title, right }: { title: string; right?: React.ReactNode }) {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.stackHeader, { paddingTop: insets.top + 8 }]}>
      <IconBtn testID="header-back-button" icon="chevron-left" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
      <View style={{ flex: 1, marginHorizontal: 12 }}>
        <Text style={[s.brand, { fontSize: 16, letterSpacing: 3 }]}>GRUPO PONUS</Text>
        <Text style={[s.h1, { color: colors.onSurface }]} numberOfLines={1}>
          {title}
        </Text>
      </View>
      {right}
    </View>
  );
}

export function IconBtn({ icon, onPress, testID, badge, color }: { icon: IconName; onPress: () => void; testID: string; badge?: number; color?: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.7, transform: [{ scale: 0.95 }] }]}>
      <Icon name={icon} size={22} color={color ?? colors.onSurface} />
      {!!badge && (
        <View style={s.badge}>
          <Text style={s.badgeText}>{badge > 99 ? "99+" : badge}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function Card({ children, style, testID, onPress }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string; onPress?: () => void }) {
  const s = useStyles();
  if (onPress)
    return (
      <Pressable testID={testID} onPress={onPress} style={({ pressed }) => [s.card, style, pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}>
        {children}
      </Pressable>
    );
  return (
    <View testID={testID} style={[s.card, style]}>
      {children}
    </View>
  );
}

type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "success";
export function Btn({
  title,
  onPress,
  variant = "primary",
  icon,
  loading,
  disabled,
  testID,
  style,
  big,
}: {
  title: string;
  onPress: () => void;
  variant?: BtnVariant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  testID: string;
  style?: StyleProp<ViewStyle>;
  big?: boolean;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const map = {
    primary: [colors.brandPrimary, colors.onBrandPrimary],
    secondary: [colors.brandSecondary, colors.onBrandSecondary],
    ghost: [colors.surfaceTertiary, colors.onSurface],
    danger: [colors.error, colors.onError],
    success: [colors.success, colors.onSuccess],
  }[variant];
  return (
    <Pressable
      testID={testID}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [s.btn, big && s.btnBig, { backgroundColor: map[0], opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }, pressed && { transform: [{ scale: 0.98 }] }, style]}
    >
      {loading ? (
        <ActivityIndicator color={map[1]} />
      ) : (
        <>
          {icon && <Icon name={icon} size={big ? 26 : 20} color={map[1]} />}
          <Text style={[s.btnText, big && { fontSize: 18 }, { color: map[1] }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.muted} {...props} style={[s.input, props.multiline && { minHeight: 90, textAlignVertical: "top" }]} />
    </View>
  );
}

export function Chip({ label, selected, onPress, color, testID }: { label: string; selected?: boolean; onPress: () => void; color?: string; testID: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      style={[s.chip, { borderColor: selected ? colors.brandPrimary : colors.border, backgroundColor: selected ? colors.brandTertiary : colors.surfaceSecondary }]}
    >
      {color && <View style={[s.dot, { backgroundColor: color }]} />}
      <Text style={[s.chipText, { color: selected ? colors.onSurface : colors.onSurfaceTertiary }]}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ height: 56, flexGrow: 0 }} contentContainerStyle={{ gap: 8, alignItems: "center", paddingHorizontal: 2 }}>
      {children}
    </ScrollView>
  );
}

export function Pill({ label, color, fg, testID }: { label: string; color: string; fg?: string; testID?: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View testID={testID} style={[s.pill, { backgroundColor: color }]}>
      <Text style={[s.pillText, { color: fg ?? colors.onBrand }]}>{label}</Text>
    </View>
  );
}

export function Sheet({ visible, onClose, title, children, testID }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode; testID?: string }) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <Pressable style={s.backdrop} onPress={onClose} testID={testID ? `${testID}-backdrop` : undefined} />
        <View testID={testID} style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={s.grabber} />
          <View style={[s.row, { marginBottom: 12 }]}>
            <Text style={[s.h1, { flex: 1 }]}>{title}</Text>
            <IconBtn testID="sheet-close-button" icon="close" onPress={onClose} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
      {visible && <ToastHost />}
    </Modal>
  );
}

export function Empty({ icon, text, testID }: { icon: IconName; text: string; testID?: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View testID={testID} style={s.empty}>
      <Icon name={icon} size={40} color={colors.muted} />
      <Text style={s.muted}>{text}</Text>
    </View>
  );
}

export function Loader() {
  const { colors } = useTheme();
  return <ActivityIndicator testID="loading-indicator" color={colors.onSurface} style={{ marginVertical: 32 }} />;
}

export function SectionTitle({ children, right }: { children: string; right?: React.ReactNode }) {
  const s = useStyles();
  return (
    <View style={[s.row, { marginTop: 24, marginBottom: 8 }]}>
      <Text style={[s.section, { flex: 1 }]}>{children}</Text>
      {right}
    </View>
  );
}

// ---------- Toast ----------
type ToastCtx = (msg: string, type?: "ok" | "error") => void;
type ToastMsg = { text: string; type: "ok" | "error" } | null;
const ToastContext = createContext<ToastCtx>(() => {});
const ToastMsgContext = createContext<{ msg: ToastMsg; anim: Animated.Value } | null>(null);
export const useToast = () => useContext(ToastContext);

/** Renders the current toast. Mounted at the root and inside every Sheet so it is never hidden behind a modal. */
export function ToastHost() {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const ctx = useContext(ToastMsgContext);
  if (!ctx?.msg) return null;
  const { msg, anim } = ctx;
  return (
    <Animated.View
      pointerEvents="none"
      testID="toast-message"
      style={[
        s.toast,
        { top: insets.top + 12, backgroundColor: msg.type === "ok" ? colors.success : colors.error, opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [-20, 0] }) }] },
      ]}
    >
      <Icon name={msg.type === "ok" ? "check-circle" : "alert-circle"} size={20} color={colors.onSuccess} />
      <Text style={s.toastText}>{msg.text}</Text>
    </Animated.View>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [msg, setMsg] = useState<ToastMsg>(null);
  const anim = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback<ToastCtx>(
    (text, type = "ok") => {
      setMsg({ text, type });
      if (timer.current) clearTimeout(timer.current);
      Animated.spring(anim, { toValue: 1, useNativeDriver: true }).start();
      timer.current = setTimeout(() => Animated.timing(anim, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setMsg(null)), 2800);
    },
    [anim],
  );
  return (
    <ToastContext.Provider value={show}>
      <ToastMsgContext.Provider value={{ msg, anim }}>
        {children}
        <ToastHost />
      </ToastMsgContext.Provider>
    </ToastContext.Provider>
  );
}

export const useStyles = makeStyles((c) => ({
  brand: { color: c.onSurface, fontWeight: "900" },
  subtitle: { color: c.muted, fontSize: 15, marginTop: 2, fontWeight: "600" },
  tabHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingBottom: 12 },
  stackHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingBottom: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  h1: { color: c.onSurface, fontSize: 22, fontWeight: "800" },
  section: { color: c.onSurface, fontSize: 18, fontWeight: "800" },
  iconBtn: { width: 44, height: 44, borderRadius: 14, backgroundColor: c.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: c.error, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  badgeText: { color: c.onError, fontSize: 11, fontWeight: "800" },
  card: { backgroundColor: c.surfaceSecondary, borderRadius: 20, padding: 16, borderWidth: 1, borderColor: c.border },
  btn: { minHeight: 50, borderRadius: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 16 },
  btnBig: { minHeight: 64, borderRadius: 20 },
  btnText: { fontSize: 16, fontWeight: "800" },
  label: { color: c.onSurfaceTertiary, fontSize: 13, fontWeight: "700", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.5 },
  input: { backgroundColor: c.surfaceTertiary, borderRadius: 14, borderWidth: 1, borderColor: c.border, color: c.onSurface, fontSize: 17, paddingHorizontal: 14, paddingVertical: 12, minHeight: 50 },
  chip: { height: 36, flexShrink: 0, borderRadius: 18, borderWidth: 1.5, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 6 },
  chipText: { fontSize: 14, fontWeight: "700" },
  dot: { width: 10, height: 10, borderRadius: 5 },
  pill: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, alignSelf: "flex-start" },
  pillText: { fontSize: 12, fontWeight: "800" },
  backdrop: { flex: 1, backgroundColor: c.backdrop },
  sheet: { backgroundColor: c.sheet, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 8, maxHeight: "88%" },
  grabber: { width: 44, height: 5, borderRadius: 3, backgroundColor: c.borderStrong, alignSelf: "center", marginBottom: 12 },
  empty: { alignItems: "center", gap: 8, paddingVertical: 32 },
  muted: { color: c.muted, fontSize: 15, textAlign: "center" },
  toast: { position: "absolute", left: 16, right: 16, borderRadius: 16, padding: 14, flexDirection: "row", alignItems: "center", gap: 10 },
  toastText: { color: c.onSuccess, fontSize: 15, fontWeight: "700", flex: 1 },
}));
