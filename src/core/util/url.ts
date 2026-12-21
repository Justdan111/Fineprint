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

/** Expands an IPv6 literal (no brackets) into 8 hextets; an embedded dotted IPv4 tail becomes 2. */
function hextets(h: string): number[] | null {
  let s = h;
  const v4 = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s);
  if (v4) {
    const [a, b, c, d] = v4.slice(1).map(Number) as [number, number, number, number];
    s = s.slice(0, v4.index) + ((a << 8) | b).toString(16) + ":" + ((c << 8) | d).toString(16);
  }
  const [head = "", tail] = s.split("::");
  const parse = (part: string) => (part ? part.split(":").map((x) => parseInt(x, 16)) : []);
  const hi = parse(head);
  const lo = tail === undefined ? [] : parse(tail);
  const fill = tail === undefined ? 0 : 8 - hi.length - lo.length;
  const out = [...hi, ...Array<number>(Math.max(0, fill)).fill(0), ...lo];
  return out.length === 8 && out.every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffff)
    ? out
    : null;
}

/**
 * IPv6 is checked by allowlist: only global unicast (2000::/3) is public. That covers
 * loopback, link-local, unique-local, multicast, IPv4-mapped/compatible and NAT64
 * (64:ff9b::/96) in one rule. Inside 2000::/3, 6to4 (2002::/16) embeds an IPv4
 * address that is checked; Teredo (2001::/32) and documentation (2001:db8::/32)
 * count as private.
 */
function isPrivateV6(h: string): boolean {
  const x = hextets(h);
  if (!x) return true;
  const [first = 0, second = 0] = x;
  if ((first & 0xe000) !== 0x2000) return true;
  if (first === 0x2001 && (second === 0 || second === 0x0db8)) return true;
  // 2002:AABB:CCDD::/48 embeds AA.BB.CC.DD; the first two octets decide privacy here.
  if (first === 0x2002) return isPrivateV4(second >> 8, second & 0xff);
  return false;
}

/**
 * Loopback, private, link-local, reserved and .local hosts: places a web page has no
 * business making us fetch. Expects a hostname from the WHATWG URL parser, which has
 * already normalised decimal and octal IPv4 forms (http://2130706433/ → 127.0.0.1).
 */
export function isPrivateHost(hostname: string): boolean {
  // "localhost." and "router.lan." are the same hosts as without the dot, so strip it first.
  const h = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "");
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
  const ha = hostOf(a).toLowerCase().replace(/\.+$/, "");
  const hb = hostOf(b).toLowerCase().replace(/\.+$/, "");
  if (ha === hb) return true;
  const [short, long] = ha.length < hb.length ? [ha, hb] : [hb, ha];
  return short.includes(".") && long.endsWith(`.${short}`);
}
