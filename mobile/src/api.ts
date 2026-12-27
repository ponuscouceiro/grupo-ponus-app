import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { uploadForm, LocalFile } from "@/src/utils/upload";

export const BASE = `${process.env.EXPO_PUBLIC_BACKEND_URL}/api`;
let token: string | null = null;
export const setToken = (t: string | null) => {
  token = t;
};
export const getToken = () => token;

async function parse(res: Response) {
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const d = data?.detail;
    throw new Error(typeof d === "string" ? d : Array.isArray(d) ? "Revisa los datos introducidos" : "Error de conexión");
  }
  return data;
}

export async function api<T = any>(path: string, opts: { method?: string; body?: any } = {}): Promise<T> {
  const res = await fetch(BASE + path, {
    method: opts.method ?? "GET",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  return parse(res);
}

export async function uploadFile(path: string, file: LocalFile, fields?: Record<string, string>) {
  const res = await uploadForm(BASE + path, { files: { file }, fields, headers: { Authorization: `Bearer ${token}` } });
  return parse(res as unknown as Response);
}

export const fileUrl = (id: string) => `${BASE}/files/${id}?token=${token}`;
export const authUrl = (path: string) => `${BASE}${path.startsWith("/") ? path : "/files/" + path}?token=${token}`;

export function useApi<T = any>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      setData(await api<T>(path));
      setError("");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [path]);
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );
  return { data, loading, error, reload, setData };
}
