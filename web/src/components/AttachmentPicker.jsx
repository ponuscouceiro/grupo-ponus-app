import React, { useRef, useState } from "react";
import { Paperclip, X, Loader2, FileText } from "lucide-react";
import { uploadFile } from "@/lib/api";
import { toast } from "sonner";

/** Uploads files to /files and returns [{id, name}] via onChange. */
export function AttachmentPicker({ value, onChange, scope = "private", testID }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);

  const pick = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setBusy(true);
    try {
      const uploaded = [];
      for (const f of files) {
        const r = await uploadFile("/files", f, { scope });
        uploaded.push({ id: r.id, name: r.name || f.name });
      }
      onChange([...(value || []), ...uploaded]);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  };

  const remove = (id) => onChange((value || []).filter((a) => a.id !== id));

  return (
    <div>
      <input ref={ref} type="file" multiple onChange={pick} className="hidden" id={`${testID}-input`} data-testid={`${testID}-input`} />
      <label htmlFor={`${testID}-input`} className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-ponus-navy2/30 py-3 text-sm font-semibold text-ponus-navy2 hover:bg-slate-50">
        {busy ? <Loader2 className="animate-spin" size={18} /> : <Paperclip size={18} />} Adjuntar archivos
      </label>
      {!!value?.length && (
        <div className="mt-2 space-y-1.5">
          {value.map((a) => (
            <div key={a.id} className="flex items-center gap-2 rounded-lg border bg-white p-2 text-sm">
              <FileText size={15} className="text-ponus-navy2" />
              <span className="flex-1 truncate">{a.name}</span>
              <button onClick={() => remove(a.id)} className="text-slate-400 hover:text-red-500"><X size={16} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
