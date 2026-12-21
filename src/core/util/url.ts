// URL safety for fetching documents a page points us at (PLAN decision 21).

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
}

/** Loopback, private, link-local and .local hosts: places a web page has no business making us fetch. */
export function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h.endsWith(".local") ||
    h.endsWith(".internal")
  )
    return true;
  if (h === "::1" || h.startsWith("fe80:") || h.startsWith("fc") || h.startsWith("fd"))
    return h.includes(":");
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

/** Rough registrable domain (last two labels): enough to treat legal.acme.com as the same site as acme.com. */
export function siteOf(hostname: string): string {
  const parts = hostname.toLowerCase().split(".");
  if (/^\d+$/.test(parts.at(-1) ?? "")) return hostname;
  return parts.slice(-2).join(".");
}

export function sameSite(a: string, b: string): boolean {
  return siteOf(hostOf(a)) === siteOf(hostOf(b));
}
