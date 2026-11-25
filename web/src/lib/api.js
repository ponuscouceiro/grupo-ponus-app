const BASE = `${process.env.REACT_APP_BACKEND_URL}/api`;

let token = localStorage.getItem("ponus_token");

export const getToken = () => token;
export const setToken = (t) => {
  token = t;
  if (t) localStorage.setItem("ponus_token", t);
  else localStorage.removeItem("ponus_token");
};

async function parse(res) {
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    if (res.status === 401) setToken(null);
    const d = data?.detail;
    throw new Error(typeof d === "string" ? d : Array.isArray(d) ? "Revisa los datos introducidos" : "Error de conexión");
  }
  return data;
}

export async function api(path, opts = {}) {
  const res = await fetch(BASE + path, {
    method: opts.method ?? "GET",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  return parse(res);
}

export async function uploadFile(path, file, fields) {
  const fd = new FormData();
  fd.append("file", file);
  if (fields) Object.entries(fields).forEach(([k, v]) => fd.append(k, v));
  const res = await fetch(BASE + path, {
    method: "POST",
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: fd,
  });
  return parse(res);
}

export const fileUrl = (id) => `${BASE}/files/${id}?token=${token}`;
export const authUrl = (path) => `${BASE}${path}${path.includes("?") ? "&" : "?"}token=${token}`;
