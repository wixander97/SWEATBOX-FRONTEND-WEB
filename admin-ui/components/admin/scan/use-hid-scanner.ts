"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { SCAN_IDLE_MS, ScanBuffer } from "@/lib/scan/scan-buffer";

type Handlers = {
  /** The first character of a burst, before it reaches any focused field. */
  onStart: () => void;
  onScan: (raw: string) => void;
  /** A scanner-fast burst stopped without the terminating Enter. */
  onIncomplete: () => void;
};

function isTextField(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) {
    return !["button", "checkbox", "radio", "submit", "reset"].includes(target.type);
  }
  return target instanceof HTMLElement && target.isContentEditable;
}

/**
 * Listens for a USB HID scanner anywhere on the page.
 *
 * The keys are read from the window rather than from a hidden input, so a scan
 * is heard whatever was clicked last and no field ever has its focus taken
 * away. Returns whether the browser window is focused: when it is not, the
 * keystrokes go to another program and no page can hear them.
 */
export function useHidScanner({ onStart, onScan, onIncomplete }: Handlers): boolean {
  const [armed, setArmed] = useState(true);
  const emitStart = useEffectEvent(onStart);
  const emitScan = useEffectEvent(onScan);
  const emitIncomplete = useEffectEvent(onIncomplete);

  useEffect(() => {
    const buffer = new ScanBuffer();
    let idle: ReturnType<typeof setTimeout> | undefined;

    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.isComposing) return;
      const inField = isTextField(e.target);

      if (e.key === "Enter") {
        clearTimeout(idle);
        const raw = buffer.finish(e.timeStamp, inField);
        if (raw === null) return;
        // The scanner's Enter must not also submit the form or press a button.
        e.preventDefault();
        e.stopPropagation();
        emitScan(raw);
        return;
      }

      // Shift and friends arrive as their own events, with longer names.
      if (e.key.length !== 1) return;

      const midBurst = !buffer.isEmpty;
      if (buffer.push(e.key, e.timeStamp)) emitStart();
      // Outside a text field these keys would act on the page: letters change
      // a focused dropdown, and a space inside a code presses a button.
      if (e.target instanceof HTMLSelectElement || (midBurst && !inField)) {
        e.preventDefault();
      }

      clearTimeout(idle);
      idle = setTimeout(() => {
        const lostScan = buffer.looksScanned && !inField;
        buffer.clear();
        if (lostScan) emitIncomplete();
      }, SCAN_IDLE_MS);
    }

    const syncArmed = () => setArmed(document.hasFocus());
    syncArmed();
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("focus", syncArmed);
    window.addEventListener("blur", syncArmed);
    return () => {
      clearTimeout(idle);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("focus", syncArmed);
      window.removeEventListener("blur", syncArmed);
    };
  }, []);

  return armed;
}
