// The sealed box a plugin runs in: a page inside the page, with no way out but
// the messages in host.ts. What seals it, each part tried against a hostile
// plugin in the real app:
//
// 1. SANDBOX gives it an origin of its own, so it can't touch Lumen's window,
//    its storage or its commands. Never add allow-same-origin to it.
// 2. The policy below lets it load nothing, and run only this one script: the
//    script is named by its hash, so markup can't bring another.
// 3. The first lines of that script remove WebRTC, which ignores the policy.
//    They come first and use nothing a plugin could have replaced.
// 4. index.html forbids every other frame, so it can't send itself elsewhere.
// 5. tauri.conf.json stops the window from looking up any name on the internet.
//    It also gives every box a process of its own (IsolateSandboxedIframes), so
//    one stuck in a loop doesn't freeze the others.
import inside from "./inside.js?raw";
import type { Plugin } from "./file";

export const SANDBOX = "allow-scripts";

const NO_WEBRTC = ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel", "RTCIceTransport", "RTCDtlsTransport", "WebTransport"]
  .map((name) => `delete window.${name};`)
  .join("");

/** The one script in the box. */
export const boxScript = (plugin: Plugin) => `${NO_WEBRTC}\n${inside.replace(/\r\n?/g, "\n")}\n${plugin.script}\n`;

export interface PluginTheme {
  mode: "night" | "day";
  colours: Record<string, string>;
}

const BASE = `
*{box-sizing:border-box}
html,body{height:100%;margin:0}
html{color-scheme:dark;background:var(--sky);color:var(--text);font:15px/1.5 "Instrument Sans",system-ui,sans-serif}
html[data-mode=day]{color-scheme:light}
h1,h2,h3{font-family:Newsreader,Georgia,serif;font-weight:450;letter-spacing:-.01em;line-height:1.2}
button,input,select,textarea{font:inherit;color:inherit}
button{padding:7px 14px;border:1px solid var(--line);border-radius:7px;background:var(--raised);cursor:pointer}
button:hover{border-color:var(--accent)}
button.main{border-color:transparent;background:var(--accent);color:var(--on-accent);font-weight:600}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
`;

/** Values go into a <style>: keep anything that could end it out. */
const safe = (v: string) => v.replace(/[<>{};]/g, "");

export async function buildBox(plugin: Plugin, theme: PluginTheme, fonts = ""): Promise<string> {
  const script = boxScript(plugin);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(script));
  const hash = btoa(String.fromCharCode(...new Uint8Array(digest)));
  const policy = [
    "default-src 'none'",
    `script-src 'sha256-${hash}'`,
    "style-src 'unsafe-inline'",
    "img-src data: blob:",
    "media-src data: blob:",
    "font-src data:",
    "form-action 'none'",
    "base-uri 'none'",
  ].join("; ");
  const vars = Object.entries(theme.colours)
    .map(([k, v]) => `--${k}:${safe(v)};`)
    .join("");
  // The policy is the first thing in the page, so nothing comes before it.
  return (
    `<!doctype html><html lang="en" data-mode="${theme.mode}"><head><meta http-equiv="Content-Security-Policy" content="${policy}"><meta charset="utf-8">` +
    `<style>${fonts}:root{${vars}}${BASE}</style><style>${plugin.style}</style></head><body>${plugin.markup}<script>${script}</script></body></html>`
  );
}
