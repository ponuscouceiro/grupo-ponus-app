import React, { useMemo, useRef, useState } from "react";
import { PanResponder, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { makeStyles, useTheme } from "@/src/theme";

export type Strokes = number[][][]; // trazos con puntos [x, y] normalizados 0..1

/** Finger signature box. Reports normalized strokes so the server can redraw them at any size. */
export function SignaturePad({ strokes, onChange, onActive }: { strokes: Strokes; onChange: (s: Strokes) => void; onActive?: (drawing: boolean) => void }) {
  const s = useStyles();
  const { colors } = useTheme();
  const [size, setSize] = useState({ w: 1, h: 1 });
  const ref = useRef({ strokes, size, onChange, onActive });
  ref.current = { strokes, size, onChange, onActive };

  const pan = useMemo(() => {
    const pt = (e: any) => {
      const { w, h } = ref.current.size;
      return [Math.min(Math.max(e.nativeEvent.locationX / w, 0), 1), Math.min(Math.max(e.nativeEvent.locationY / h, 0), 1)];
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        ref.current.onActive?.(true);
        ref.current.onChange([...ref.current.strokes, [pt(e)]]);
      },
      onPanResponderMove: (e) => {
        const all = ref.current.strokes;
        if (!all.length) return;
        ref.current.onChange([...all.slice(0, -1), [...all[all.length - 1], pt(e)]]);
      },
      onPanResponderRelease: () => ref.current.onActive?.(false),
      onPanResponderTerminate: () => ref.current.onActive?.(false),
    });
  }, []);

  const d = strokes
    .map((st) => st.map((p, i) => `${i ? "L" : "M"}${(p[0] * size.w).toFixed(1)} ${(p[1] * size.h).toFixed(1)}`).join(" ") + (st.length === 1 ? " l0.1 0" : ""))
    .join(" ");

  return (
    <View testID="signature-pad" style={s.box} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} {...pan.panHandlers}>
      <Svg width="100%" height="100%" pointerEvents="none">
        <Path d={d} stroke={colors.signatureInk} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

export const padRatio = 3;

const useStyles = makeStyles((c) => ({
  box: { width: "100%", aspectRatio: padRatio, backgroundColor: c.signaturePaper, borderRadius: 12, borderWidth: 2, borderColor: c.brandPrimary, overflow: "hidden" },
}));
