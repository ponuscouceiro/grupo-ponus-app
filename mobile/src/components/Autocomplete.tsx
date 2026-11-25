import React from "react";
import { Keyboard, Pressable, Text, View } from "react-native";
import { Field } from "@/src/components/ui";
import { makeStyles } from "@/src/theme";

export type Option = { id: string; label: string; sub?: string };

const norm = (t: string) => t.toUpperCase().replace(/[\s-]/g, "");

/** Text field that suggests matching plates as you type (e.g. type "12" → 1234 ABC). */
export function Autocomplete({ label, value, onChangeText, options, onPick, testID, placeholder }: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  options: Option[];
  onPick: (o: Option) => void;
  testID: string;
  placeholder?: string;
}) {
  const s = useStyles();
  const q = norm(value);
  const exact = options.some((o) => norm(o.label) === q);
  const matches = q && !exact ? options.filter((o) => norm(o.label).includes(q)).slice(0, 6) : [];
  return (
    <View>
      <Field
        label={label}
        testID={testID}
        value={value}
        onChangeText={onChangeText}
        autoCapitalize="characters"
        autoCorrect={false}
        placeholder={placeholder}
      />
      {matches.length > 0 && (
        <View style={s.menu} testID={`${testID}-suggestions`}>
          {matches.map((o) => (
            <Pressable
              key={o.id}
              testID={`${testID}-option-${o.label}`}
              // onPressIn fires before the keyboard closes, so one tap is enough
              onPressIn={() => {
                onPick(o);
                Keyboard.dismiss();
              }}
              // web: react-native-web delays onPressIn 50ms and skips it on quick taps unless onPress is set
              onPress={() => onPick(o)}
              style={s.item}
            >
              <Text style={s.label}>{o.label}</Text>
              {!!o.sub && <Text style={s.sub}>{o.sub}</Text>}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  menu: { marginTop: -8, marginBottom: 12, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary, overflow: "hidden" },
  item: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, minHeight: 48 },
  label: { color: c.onSurface, fontSize: 17, fontWeight: "800", letterSpacing: 1 },
  sub: { color: c.muted, fontSize: 13 },
}));
