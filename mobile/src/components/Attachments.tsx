import React, { useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { Btn, Icon, useToast } from "@/src/components/ui";
import { makeStyles, useTheme } from "@/src/theme";
import { pickFile, openFile } from "@/src/files";
import { fileUrl, uploadFile } from "@/src/api";

export type Att = { id: string; name: string; mime?: string };

/** Upload list used for justificantes and incident photos. */
export function AttachmentPicker({ value, onChange, scope = "private", testID }: { value: Att[]; onChange: (v: Att[]) => void; scope?: string; testID: string }) {
  const s = useStyles();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const add = async (src: "camera" | "photo" | "document") => {
    const f = await pickFile(src);
    if (!f) return;
    setBusy(true);
    try {
      const r = await uploadFile("/files", f, { scope });
      onChange([...value, r]);
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <View testID={testID}>
      <AttachmentList items={value} onRemove={(id) => onChange(value.filter((a) => a.id !== id))} />
      <View style={s.row}>
        <Btn testID={`${testID}-camera-button`} title="Cámara" icon="camera-outline" variant="ghost" onPress={() => add("camera")} loading={busy} style={{ flex: 1 }} />
        <Btn testID={`${testID}-photo-button`} title="Galería" icon="image-plus" variant="ghost" onPress={() => add("photo")} loading={busy} style={{ flex: 1 }} />
        <Btn testID={`${testID}-doc-button`} title="Archivo" icon="file-upload-outline" variant="ghost" onPress={() => add("document")} loading={busy} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

export function AttachmentList({ items, onRemove }: { items: Att[]; onRemove?: (id: string) => void }) {
  const s = useStyles();
  const { colors } = useTheme();
  if (!items?.length) return null;
  return (
    <View style={{ gap: 8, marginBottom: 12 }}>
      {items.map((a) => (
        <Pressable key={a.id} testID={`attachment-${a.id}`} onPress={() => openFile(a.id)} style={s.item}>
          {a.mime?.startsWith("image/") ? (
            // photo preview right in the list (tap to open it full size)
            <Image source={{ uri: fileUrl(a.id) }} style={s.thumb} resizeMode="cover" testID={`attachment-thumb-${a.id}`} />
          ) : (
            <Icon name="file-pdf-box" size={22} color={colors.brandPrimary} />
          )}
          <Text style={s.name} numberOfLines={1}>
            {a.name}
          </Text>
          {onRemove ? (
            <Pressable testID={`attachment-remove-${a.id}`} onPress={() => onRemove(a.id)} hitSlop={10}>
              <Icon name="close-circle" size={22} color={colors.muted} />
            </Pressable>
          ) : (
            <Icon name="open-in-new" size={18} color={colors.muted} />
          )}
        </Pressable>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", gap: 8 },
  item: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: c.surfaceTertiary, borderRadius: 14, padding: 12, minHeight: 48 },
  name: { color: c.onSurface, flex: 1, fontSize: 15, fontWeight: "600" },
  thumb: { width: 72, height: 72, borderRadius: 10, backgroundColor: c.surfaceSecondary },
}));
