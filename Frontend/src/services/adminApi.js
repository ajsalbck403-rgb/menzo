const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

export async function adminApi(path, { method = "GET", body } = {}) {
  const res = await fetch(`${API_URL}/api/admin${path}`, {
    method,
    credentials: "include",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    // response had no JSON body
  }

  if (!res.ok) {
    const err = new Error(data?.error?.message || "Something went wrong.");
    err.status = res.status;
    throw err;
  }

  return data;
}
