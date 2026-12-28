import { Alert, Linking, Platform } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import type { LocalFile } from "@/src/utils/upload";
import { authUrl } from "@/src/api";
import { getImageQuality } from "@/src/company";

const confirm = (title: string, msg: string, ok: string) =>
  new Promise<boolean>((res) =>
    Alert.alert(title, msg, [
      { text: "Cancelar", style: "cancel", onPress: () => res(false) },
      { text: ok, onPress: () => res(true) },
    ]),
  );

async function ensureCamera(): Promise<boolean> {
  if (Platform.OS === "web") return true;
  const p = await ImagePicker.getCameraPermissionsAsync();
  if (p.granted) return true;
  if (p.canAskAgain) {
    const go = await confirm("Usar la cámara", "Permite el acceso a la cámara para fotografiar daños o documentos del camión.", "Continuar");
    if (!go) return false;
    const r = await ImagePicker.requestCameraPermissionsAsync();
    if (r.granted) return true;
    if (r.canAskAgain) return false;
  }
  const go = await confirm("Cámara desactivada", "Activa el permiso de cámara en los ajustes del teléfono. Mientras tanto puedes adjuntar fotos de la galería.", "Abrir ajustes");
  if (go) Linking.openSettings();
  return false;
}

export async function pickFile(source: "camera" | "photo" | "document"): Promise<LocalFile | null> {
  const q = getImageQuality();
  if (source === "camera") {
    if (!(await ensureCamera())) return null;
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: q });
    if (r.canceled) return null;
    const a = r.assets[0];
    return { uri: a.uri, name: a.fileName ?? `foto_${Date.now()}.jpg`, mimeType: a.mimeType ?? "image/jpeg" };
  }
  if (source === "photo") {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: q });
    if (r.canceled) return null;
    const a = r.assets[0];
    return { uri: a.uri, name: a.fileName ?? "foto.jpg", mimeType: a.mimeType ?? "image/jpeg" };
  }
  const r = await DocumentPicker.getDocumentAsync({ type: ["image/*", "application/pdf"], copyToCacheDirectory: true });
  if (r.canceled) return null;
  const a = r.assets[0];
  return { uri: a.uri, name: a.name, mimeType: a.mimeType ?? "application/pdf" };
}

export const openFile = (id: string) => Linking.openURL(authUrl(id));
