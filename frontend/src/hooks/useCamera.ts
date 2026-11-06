import { useState, useRef, useCallback, useEffect } from "react";

export function useCamera() {
  const [isActive, setIsActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSnapshot, setLastSnapshot] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraPendingRef = useRef(false);

  const stopCamera = useCallback(() => {
    cameraPendingRef.current = false;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        track.enabled = false;
        track.stop();
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
    setIsActive(false);
    setError(null);
  }, []);

  const startCamera = useCallback(async () => {
    if (cameraPendingRef.current) return;
    if (streamRef.current && streamRef.current.active) {
      setError(null);
      setIsActive(true);
      if (videoRef.current && videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
        videoRef.current.play().catch(() => {});
      }
      return;
    }

    cameraPendingRef.current = true;
    setError(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError("Camera API not supported in this browser.");
      cameraPendingRef.current = false;
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: "user",
        },
        audio: false,
      });

      streamRef.current = stream;
      setIsActive(true);
      setError(null);

      // Bind immediately if element is already present
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => null);
      }
    } catch (err: unknown) {
      if (!streamRef.current?.active) {
        const msg = err instanceof Error ? err.message : "Camera is busy or permission was declined.";
        setError(msg);
        setIsActive(false);
      }
    } finally {
      cameraPendingRef.current = false;
    }
  }, []);

  // Synchronize stream with videoRef whenever isActive changes and video element mounts
  useEffect(() => {
    if (isActive && streamRef.current && videoRef.current) {
      if (videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
      }
      videoRef.current.play().catch((err) => {
        console.warn("[CAMERA] Auto-play stream notice:", err);
      });
    }
  }, [isActive]);

  // Listen for external requests to yield camera hardware (e.g. when 3D Voice Room opens)
  useEffect(() => {
    const handleRelease = () => {
      if (isActive) {
        stopCamera();
      }
    };
    if (typeof window !== "undefined") {
      window.addEventListener("steve:request-camera-release", handleRelease);
      return () => {
        window.removeEventListener("steve:request-camera-release", handleRelease);
      };
    }
  }, [isActive, stopCamera]);

  const toggleCamera = useCallback(() => {
    if (isActive) {
      stopCamera();
    } else {
      startCamera();
    }
  }, [isActive, startCamera, stopCamera]);

  const captureSnapshot = useCallback((): string | null => {
    if (!videoRef.current || !isActive) return null;

    const video = videoRef.current;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;

    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    setLastSnapshot(dataUrl);
    return dataUrl;
  }, [isActive]);

  const clearSnapshot = useCallback(() => {
    setLastSnapshot(null);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  return {
    isActive,
    videoRef,
    error,
    lastSnapshot,
    startCamera,
    stopCamera,
    toggleCamera,
    captureSnapshot,
    clearSnapshot,
  };
}
