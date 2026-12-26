"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Html5Qrcode,
  Html5QrcodeSupportedFormats,
} from "html5-qrcode";
import { BranchSelect } from "./branch-select";
import { ScanResultPanel } from "./scan-result-panel";
import { useScanStation } from "./use-scan-station";

const CAMERA_ELEMENT_ID = "scan-camera-region";

type CamState = "stopped" | "starting" | "running" | "error";

export function ScanCameraView() {
  const [camState, setCamState] = useState<CamState>("stopped");
  const [camError, setCamError] = useState("");
  const [branchId, setBranchId] = useState("");
  const { result, activeClassId, scan, setStationBranch } = useScanStation();

  const scannerRef = useRef<Html5Qrcode | null>(null);

  const isSecureContext =
    typeof window !== "undefined" && window.isSecureContext;
  const hasMediaDevices =
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices &&
    typeof navigator.mediaDevices.getUserMedia === "function";

  const handleBranchChange = useCallback(
    (next: string) => {
      setBranchId(next);
      setStationBranch(next);
    },
    [setStationBranch]
  );

  const stopCamera = useCallback(async () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    if (scanner && scanner.isScanning) {
      try {
        await scanner.stop();
      } catch {
        // ignore
      }
    }
    try {
      scanner?.clear();
    } catch {
      // ignore
    }
    setCamState("stopped");
  }, []);

  // Release the camera when the page unmounts.
  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  const startCamera = useCallback(async () => {
    setCamError("");
    if (!isSecureContext) {
      setCamState("error");
      setCamError(
        "Camera blocked: this page must be served over https:// or opened from http://localhost (not file://).",
      );
      return;
    }
    if (!hasMediaDevices) {
      setCamState("error");
      setCamError("This browser does not expose a camera API.");
      return;
    }

    setCamState("starting");
    try {
      const scanner = new Html5Qrcode(CAMERA_ELEMENT_ID, {
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
        verbose: false,
      });
      scannerRef.current = scanner;

      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: 250 },
        scan,
        () => {
          // Per-frame decode failures are expected when no QR is in view.
        },
      );
      // Left the page or pressed stop while the camera was still opening.
      if (scannerRef.current !== scanner) {
        await scanner.stop().catch(() => undefined);
        return;
      }
      setCamState("running");
    } catch (err) {
      const name = (err as { name?: string })?.name;
      setCamState("error");
      setCamError(
        name === "NotAllowedError"
          ? "Camera permission denied. Allow camera access in the browser and tap Start again."
          : `Could not open the camera: ${(err as Error)?.message || String(err)}`,
      );
      scannerRef.current = null;
    }
  }, [isSecureContext, hasMediaDevices, scan]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold font-display uppercase">Webcam Scanner</h1>
        <p className="text-sm text-muted mt-1">
          Point the camera at a coach / member / PT session QR code. The decoded value
          is sent through the same scan pipeline as the manual scanner.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-card rounded-xl border border-border p-5 space-y-4">
          <div>
            <div
              id={CAMERA_ELEMENT_ID}
              className="w-full rounded-lg overflow-hidden bg-black border border-border min-h-[240px]"
            />
            {camState !== "running" && (
              <div className="mt-2 text-center text-sm text-muted min-h-[1.25rem]">
                {camState === "error"
                  ? camError
                  : camState === "starting"
                    ? "Starting camera…"
                    : "Camera is off. Tap “Start camera”."}
              </div>
            )}
          </div>

          <div>
            <span className="text-muted text-xs uppercase font-bold">Branch</span>
            <div className="mt-1">
              <BranchSelect value={branchId} onChange={handleBranchChange} />
            </div>
            <p className="mt-1 text-xs text-muted">
              {activeClassId
                ? `Checking members in to class ${activeClassId}.`
                : "Scan the coach QR first, unless the member QR names its class."}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {camState !== "running" ? (
              <button
                type="button"
                onClick={() => void startCamera()}
                data-help-target="scan-camera-start"
                disabled={camState === "starting"}
                className="flex-1 bg-sweat text-black py-2 rounded-lg text-sm font-bold hover:bg-yellow-400 transition disabled:opacity-50"
              >
                {camState === "starting" ? "Starting…" : "Start camera"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void stopCamera()}
                className="flex-1 px-4 py-2 rounded-lg text-sm border border-border text-fg-soft hover:text-fg"
              >
                Stop camera
              </button>
            )}
          </div>

          <p className="text-xs text-muted leading-relaxed">
            Camera needs a secure context: serve over <code className="font-mono">https://</code> or
            open from <code className="font-mono">http://localhost</code>. A coach, member, or PT
            session QR held in front of the camera is only sent once
            (duplicate-guarded).
          </p>
        </div>

        <div className="bg-card rounded-xl border border-border p-5">
          <h2 className="text-sm uppercase font-bold text-muted mb-4">Last scan</h2>
          <ScanResultPanel result={result} />
        </div>
      </div>
    </div>
  );
}
