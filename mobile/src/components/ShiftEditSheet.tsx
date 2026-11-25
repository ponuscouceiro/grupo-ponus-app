import React, { useEffect, useState } from "react";
import { Text } from "react-native";
import { api } from "@/src/api";
import { Btn, Sheet, useToast } from "@/src/components/ui";
import { ShiftFields, emptyShiftForm, shiftFormBody, shiftFormFrom } from "@/src/components/ShiftFields";
import { fmtDate } from "@/src/constants";
import { makeStyles } from "@/src/theme";

/** Correct a closed shift (driver: own shifts, admin: any). The truck odometer follows the change. */
export function ShiftEditSheet({ shift, onClose, onSaved }: { shift: any | null; onClose: () => void; onSaved: () => void }) {
  const s = useStyles();
  const toast = useToast();
  const [f, setF] = useState(emptyShiftForm);
  const [orig, setOrig] = useState(emptyShiftForm);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (shift) {
      const v = shiftFormFrom(shift);
      setF(v);
      setOrig(v);
    }
  }, [shift]);

  const save = async () => {
    const body = shiftFormBody(f, false, false, orig);
    if (typeof body === "string") return toast(body, "error");
    setBusy(true);
    try {
      await api(`/shifts/${shift.id}`, { method: "PUT", body });
      toast("Jornada modificada");
      onSaved();
      onClose();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={!!shift} onClose={onClose} title="Modificar jornada" testID="shift-edit-sheet">
      <Text style={s.sub}>
        {shift?.plate} · {fmtDate(shift?.date)}
      </Text>
      <ShiftFields value={f} onChange={setF} />
      <Btn testID="shift-edit-save" title="Guardar cambios" icon="content-save" onPress={save} loading={busy} />
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  sub: { color: c.muted, fontSize: 14, marginBottom: 12 },
}));
