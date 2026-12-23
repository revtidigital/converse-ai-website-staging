import { VOICE_CONFIG } from "./config";

export interface WatchdogCallbacks {
  onNudge: (nudgeNumber: number) => void;
  onMaxNudgesReached: () => void;
}

/**
 * Smart 18-second silence watchdog.
 * Pauses automatically while the agent is speaking, the user is speaking,
 * a backend tool is busy, or the OS has interrupted audio (incoming call).
 * Capped at VOICE_CONFIG.WATCHDOG_MAX_NUDGES (2).
 */
export class SilenceWatchdog {
  private callbacks: WatchdogCallbacks;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private nudgeCount = 0;
  private agentSpeaking = false;
  private userSpeaking = false;
  private toolBusy = false;
  private osPaused = false;
  private active = false;

  constructor(callbacks: WatchdogCallbacks) {
    this.callbacks = callbacks;
  }

  start(): void {
    this.active = true;
    this.nudgeCount = 0;
    this.evaluate();
  }

  stop(): void {
    this.active = false;
    this.clearTimer();
  }

  recordUserActivity(): void {
    this.nudgeCount = 0;
    this.resetTimer();
  }

  setAgentSpeaking(val: boolean): void {
    this.agentSpeaking = val;
    this.evaluate();
  }

  setUserSpeaking(val: boolean): void {
    this.userSpeaking = val;
    if (val) this.nudgeCount = 0;
    this.evaluate();
  }

  setToolBusy(val: boolean): void {
    this.toolBusy = val;
    this.evaluate();
  }

  setOsPaused(val: boolean): void {
    this.osPaused = val;
    this.evaluate();
  }

  private isPaused(): boolean {
    return (
      !this.active ||
      this.agentSpeaking ||
      this.userSpeaking ||
      this.toolBusy ||
      this.osPaused
    );
  }

  private evaluate(): void {
    if (this.isPaused()) {
      this.clearTimer();
    } else if (!this.timer) {
      this.schedule();
    }
  }

  private resetTimer(): void {
    this.clearTimer();
    if (!this.isPaused()) {
      this.schedule();
    }
  }

  private schedule(): void {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.isPaused()) return;

      this.nudgeCount += 1;
      if (this.nudgeCount > VOICE_CONFIG.WATCHDOG_MAX_NUDGES) {
        this.active = false;
        this.callbacks.onMaxNudgesReached();
        return;
      }

      this.callbacks.onNudge(this.nudgeCount);
      this.schedule();
    }, VOICE_CONFIG.WATCHDOG_IDLE_MS);
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
