// URL safety for fetching documents a page points us at (PLAN decisions 21, 25).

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

function isPrivateV4(a: number, b: number): boolean {
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224 // multicast and reserved
  );
}

function isPrivateV6(h: string): boolean {
  if (h === "::" || h === "::1") return true;
  // IPv4-mapped: the URL parser writes ::ffff:127.0.0.1 as ::ffff:7f00:1.
  const mapped = /^::ffff:(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/.exec(h);
  if (mapped) {
    if (mapped[1]) return isPrivateHost(mapped[1]);
    const hi = parseInt(mapped[2] ?? "0", 16);
    return isPrivateV4(hi >> 8, hi & 0xff);
  }
  const first = parseInt(h.split(":")[0] || "0", 16);
  return (
    (first & 0xffc0) === 0xfe80 || // link-local fe80::/10
    (first & 0xfe00) === 0xfc00 // unique local fc00::/7
  );
}

/**
 * Loopback, private, link-local, reserved and .local hosts: places a web page has no
 * business making us fetch. Expects a hostname from the WHATWG URL parser, which has
 * already normalised decimal and octal IPv4 forms (http://2130706433/ → 127.0.0.1).
 */
export function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h.includes(":")) return isPrivateV6(h);
  if (h === "localhost" || /\.(localhost|local|internal|lan|home\.arpa)$/.test(h)) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  return m ? isPrivateV4(Number(m[1]), Number(m[2])) : false;
}

/**
 * Same host, or one is a subdomain of the other (legal.acme.com ↔ acme.com).
 * Deliberately stricter than "registrable domain": without a public suffix list,
 * a two-label guess would treat evil.co.uk and victim.co.uk as one site.
 */
export function sameSite(a: string, b: string): boolean {
  const ha = hostOf(a).toLowerCase();
  const hb = hostOf(b).toLowerCase();
  if (ha === hb) return true;
  const [short, long] = ha.length < hb.length ? [ha, hb] : [hb, ha];
  return short.includes(".") && long.endsWith(`.${short}`);
}
