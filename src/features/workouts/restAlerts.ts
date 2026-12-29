let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  try {
    if (!sharedAudioCtx) {
      sharedAudioCtx = new Ctx();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Call inside a user gesture (e.g. tapping set-complete) so mobile browsers
 * allow the chime to play later when the rest timer finishes.
 */
export function unlockRestAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
}

export function playRestCompleteChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const notes = [
      { freq: 659.25, start: 0, dur: 0.16 }, // E5
      { freq: 880, start: 0.18, dur: 0.28 }, // A5
    ];
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(note.freq, now + note.start);
      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.2, now + note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.dur + 0.02);
    }
  } catch {
    // Ignore audio errors silently
  }
}

export function vibrateRestComplete(): void {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate([220, 100, 220, 100, 320]);
    }
  } catch {
    // Ignore unsupported / blocked vibration
  }
}

export function showRestCompleteNotification(): void {
  try {
    if (
      typeof Notification === "undefined" ||
      Notification.permission !== "granted"
    ) {
      return;
    }
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (reg && typeof reg.showNotification === "function") {
          reg.showNotification("Rest complete", {
            body: "Ready for your next set.",
            tag: "overload-coach-rest",
            renotify: true,
          } as NotificationOptions);
        } else {
          new Notification("Rest complete", { body: "Ready for your next set." });
        }
      }).catch(() => {
        new Notification("Rest complete", { body: "Ready for your next set." });
      });
    } else {
      new Notification("Rest complete", { body: "Ready for your next set." });
    }
  } catch {
    // Ignore notification errors silently
  }
}

export function triggerRestCompleteAlerts(options: {
  sound: boolean;
  vibration: boolean;
  notifications: boolean;
}): void {
  if (options.sound) playRestCompleteChime();
  if (options.vibration) vibrateRestComplete();
  if (options.notifications) showRestCompleteNotification();
}

export async function requestNotificationPermission(): Promise<
  NotificationPermission | "unsupported"
> {
  if (typeof Notification === "undefined") return "unsupported";
  if (Notification.permission === "granted") return "granted";
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}
