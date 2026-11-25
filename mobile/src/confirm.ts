import { Alert, Platform } from "react-native";

/** Ask for confirmation before a destructive action (works on web and native). */
export function confirmAction(title: string, message: string, okLabel = "Borrar"): Promise<boolean> {
  if (Platform.OS === "web") return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  return new Promise((res) =>
    Alert.alert(title, message, [
      { text: "Cancelar", style: "cancel", onPress: () => res(false) },
      { text: okLabel, style: "destructive", onPress: () => res(true) },
    ]),
  );
}
