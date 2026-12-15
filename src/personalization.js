export function parsePersonalization(search) {
  const token = new URLSearchParams(search).get("p");
  if (!token || token.length > 512 || !/^[A-Za-z0-9_-]+$/.test(token)) return {};
  try {
    const bytes = Uint8Array.from(atob(token.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));
    const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!data || typeof data !== "object" || Array.isArray(data)) return {};
    const candidate = typeof data.name === "string" ? data.name.normalize().trim() : "";
    const name = /^[\p{L}][\p{L}\p{M} '\u2019-]{0,39}$/u.test(candidate) ? candidate : undefined;
    const gender = ["male", "female"].includes(data.gender) ? data.gender : undefined;
    return { name, gender };
  } catch {
    return {};
  }
}

export const personalization = parsePersonalization(globalThis.location?.search);

export function progressKey(base) {
  const { name, gender } = personalization;
  return name || gender ? base + ":personal:" + JSON.stringify([name ?? null, gender ?? null]) : base;
}
