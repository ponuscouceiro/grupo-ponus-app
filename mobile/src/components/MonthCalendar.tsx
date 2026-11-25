import React, { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { makeStyles, useTheme } from "@/src/theme";
import { todayISO } from "@/src/constants";

/** Explicit system font on Android: avoids OEM fonts whose bold glyphs are mis-measured (numbers shown as "...") */
export const ANDROID_FONT = Platform.OS === "android" ? { fontFamily: "sans-serif" } : {};

type Mark = { bg: string; fg: string };
const WEEK = ["L", "M", "X", "J", "V", "S", "D"];
const pad = (n: number) => String(n).padStart(2, "0");

export function MonthCalendar({
  month,
  marks,
  holidays,
  onDayPress,
  range,
  testIDPrefix = "cal",
}: {
  month: string;
  marks: Record<string, Mark>;
  holidays: Record<string, string>;
  onDayPress?: (d: string) => void;
  range?: { start?: string; end?: string };
  testIDPrefix?: string;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const [y, m] = month.split("-").map(Number);
  const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const days = new Date(y, m, 0).getDate();
  const today = todayISO();
  const cells: (string | null)[] = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${pad(i + 1)}`)];
  while (cells.length % 7) cells.push(null);

  const [w, setW] = useState(0);
  const size = w ? Math.floor(w / 7) : 0;
  const rows: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));

  return (
    <View testID={`${testIDPrefix}-grid`} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <View style={s.row}>
        {WEEK.map((wd, i) => (
          <Text key={wd} allowFontScaling={false} style={[s.week, i >= 5 && { color: colors.brandPrimary }]}>
            {wd}
          </Text>
        ))}
      </View>
      {size > 0 &&
        rows.map((row, ri) => (
          <View key={`r${ri}`} style={s.row}>
            {row.map((d, i) => {
              if (!d) return <View key={`e${ri}-${i}`} style={[s.cell, { height: size }]} />;
              const mark = marks[d];
              const hol = holidays[d];
              const wd = new Date(`${d}T12:00:00`).getDay();
              const ring = !!hol || wd === 0 || wd === 6; // holidays and weekends get the same outline
              const inRange = range?.start && (d === range.start || (range.end && d >= range.start && d <= range.end));
              const bg = mark?.bg ?? (inRange ? colors.brandSecondary : colors.surfaceSecondary);
              const fg = mark?.fg ?? colors.onSurface;
              return (
                <View key={d} style={[s.cell, { height: size }]}>
                  <Pressable
                    testID={`${testIDPrefix}-day-${d}`}
                    onPress={() => onDayPress?.(d)}
                    style={({ pressed }) => [
                      s.day,
                      { backgroundColor: bg, borderColor: d === today ? colors.onSurface : ring ? colors.holiday : "transparent" },
                      pressed && { transform: [{ scale: 0.92 }] },
                    ]}
                  >
                    <Text allowFontScaling={false} textBreakStrategy="simple" style={[s.num, { color: fg }]}>
                      {String(Number(d.slice(8)))}
                    </Text>
                    {hol && <View style={[s.holDot, { backgroundColor: colors.holiday }]} />}
                  </Pressable>
                </View>
              );
            })}
          </View>
        ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row" },
  week: { flex: 1, textAlign: "center", color: c.muted, fontWeight: "800", fontSize: 13, marginBottom: 6, ...ANDROID_FONT },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: { flex: 1, padding: 3 },
  day: { flex: 1, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 2 },
  // minWidth: some Android skins (custom system fonts) mis-measure bold text and show "..." instead of the number
  num: { fontSize: 15, fontWeight: "800", includeFontPadding: false, textAlign: "center", minWidth: 24, ...ANDROID_FONT },
  holDot: { position: "absolute", bottom: 2, width: 5, height: 5, borderRadius: 3 },
}));
