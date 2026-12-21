// Shadow-root CSS. `:host { all: initial }` plus the shadow boundary keeps page CSS out.
// Ink on paper for the gate (it reads like the document itself); the chip is dark ink
// so it stands out on any site.
export const CSS = `
:host{all:initial}
*{box-sizing:border-box;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;margin:0}
.chip{position:fixed;right:16px;bottom:16px;z-index:2147483646;max-width:360px;background:#1c2333;color:#eef1f6;border-radius:12px;box-shadow:0 10px 32px rgba(28,35,51,.35);font-size:13px;line-height:1.4;padding:4px}
.main{all:unset;cursor:pointer;display:flex;align-items:center;gap:9px;padding:8px 30px 8px 10px;border-radius:9px}
.main:focus-visible,.x:focus-visible,.cta:focus-visible{outline:2px solid #8fb4ff;outline-offset:2px}
.dot{width:10px;height:10px;border-radius:50%;background:#8792a6;flex:none}
.working .dot{background:#6d9cff;animation:p 1s infinite alternate}
.high .dot{background:#ff4d5e}.medium .dot{background:#ffc83d}.low .dot{background:#3ccf86}
@keyframes p{to{opacity:.3}}
@media (prefers-reduced-motion:reduce){.working .dot{animation:none}}
.brand{font-weight:700}
.line{color:#c9d0dc}
.x{all:unset;cursor:pointer;position:absolute;top:7px;right:10px;color:#8792a6;font-size:17px;line-height:1;padding:2px 4px;border-radius:4px}
.flags{list-style:none;padding:2px 8px;display:grid;gap:6px}
.flags li{border-left:3px solid #8792a6;padding:4px 0 4px 9px}
.flags li.high{border-color:#ff4d5e}.flags li.medium{border-color:#ffc83d}.flags li.low{border-color:#3ccf86}
.flags b{font-weight:600}
.plain{color:#b4bccb;font-size:12.5px;margin-top:2px}
.row{display:flex;gap:8px;padding:8px}
.cta{all:unset;cursor:pointer;background:#eef1f6;color:#1c2333;font-weight:600;padding:7px 12px;border-radius:8px;font-size:13px}
.cta.ghost{background:transparent;color:inherit;box-shadow:inset 0 0 0 1px currentColor;opacity:.85}
.gate{position:fixed;inset:0;z-index:2147483647;background:rgba(28,35,51,.5);display:grid;place-items:center;padding:16px}
.card{background:#f6f7f9;color:#1c2333;width:min(470px,100%);border-radius:14px;padding:20px 22px;box-shadow:0 24px 64px rgba(28,35,51,.45);font-size:14px;line-height:1.45;max-height:90vh;overflow:auto}
.card .cta{background:#1c2333;color:#f6f7f9}
.card .cta.ghost{background:transparent;color:#1c2333}
.card .flags li{border-left-width:4px}
.card .flags li.high{border-color:#c8102e}.card .flags li.medium{border-color:#e0a800}.card .flags li.low{border-color:#1e7b4f}
.card .plain{color:#5e6878}
.card .row{padding:14px 0 0}
.who{color:#5e6878;font-size:12.5px}
.verdict{font-family:"Iowan Old Style",Charter,"Source Serif Pro",Georgia,serif;font-size:26px;font-weight:600;line-height:1.15;margin:4px 0 2px}
.verdict.high{color:#c8102e}.verdict.medium{color:#7a5600}.verdict.low{color:#1e7b4f}
.score{color:#5e6878;font-size:13px;margin-bottom:10px}
.summary{margin:0 0 12px}
.note{color:#5e6878;margin:8px 0 4px}
.toast{position:fixed;right:16px;bottom:84px;z-index:2147483647;background:#1c2333;color:#eef1f6;padding:10px 14px;border-radius:10px;font-size:13px;max-width:320px;box-shadow:0 10px 32px rgba(28,35,51,.35)}
`;
