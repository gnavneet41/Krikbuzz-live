export const API_BASE = (import.meta.env.VITE_API_URL || (import.meta.env.PROD ? "/api" : "http://localhost:5000/api")).replace(/\/+$/, "");

export async function requestJson(path, options) {
  const response = await fetch(API_BASE + path, { cache: "no-store", ...options });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || "Match API HTTP " + response.status);
    if (response.status === 401 && options?.headers?.Authorization) {
      window.dispatchEvent(new CustomEvent("krikbuzz:expired", {detail:options.headers.Authorization.slice(7)}));
    }
    error.status = response.status;
    error.code = data.code;
    if (response.status === 429) error.retryAfter = data.retryAfter;
    throw error;
  }
  return data;
}
