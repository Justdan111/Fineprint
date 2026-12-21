import { useEffect, useState } from "react";
import { localKV } from "../../adapters/chromeStorage";
import { listen } from "../../adapters/messaging";
import { KEEPALIVE_PORT, type BoundHandler } from "../../core/messages";
import { migrateSettings, SETTINGS_KEY } from "../../core/settings";
import type { Settings } from "../../core/types";

const PING_MS = 20_000;

/** Keeps the service worker alive while the panel is open: long AI calls outlive its idle timeout (spec §7.8). */
export function useKeepAlive(): void {
  useEffect(() => {
    let port: chrome.runtime.Port | null = null;
    const connect = () => {
      port = chrome.runtime.connect({ name: KEEPALIVE_PORT });
      // The worker may still be recycled; reconnect so the next long call is covered too.
      port.onDisconnect.addListener(() => {
        port = null;
      });
    };
    connect();
    const timer = setInterval(() => {
      if (!port) connect();
      port?.postMessage({ ping: Date.now() });
    }, PING_MS);
    return () => {
      clearInterval(timer);
      port?.disconnect();
    };
  }, []);
}

/** Registers panel-side message handlers for the component's lifetime. */
export function usePanelMessages(handlers: () => BoundHandler[], deps: unknown[]): void {
  useEffect(() => listen("panel", handlers()), deps); // eslint-disable-line react-hooks/exhaustive-deps
}

export function useSettings(): Settings | null {
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    void localKV.get(SETTINGS_KEY).then((raw) => {
      setSettings(migrateSettings(raw));
    });
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      const c = changes[SETTINGS_KEY];
      if (area === "local" && c) setSettings(migrateSettings(c.newValue));
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => {
      chrome.storage.onChanged.removeListener(onChange);
    };
  }, []);
  return settings;
}
