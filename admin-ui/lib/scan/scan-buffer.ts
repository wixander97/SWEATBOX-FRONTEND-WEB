/**
 * Turns raw key events into scans.
 *
 * A USB HID scanner is a keyboard: it types the code in one rapid burst and
 * finishes with Enter. Timing is therefore the only thing that separates it
 * from a person typing. Everything here works on the timestamps of the events
 * themselves, never on when a handler or a React render happened to run, so a
 * busy page cannot drop characters.
 */

/** A longer pause than this ends the burst; what follows is a new scan. */
export const SCAN_IDLE_MS = 250;
/** Two reads of the same code within this window are one scan. */
export const DUPLICATE_SCAN_WINDOW_MS = 2500;

/** Average gap under which a burst cannot have been typed by hand. */
const SCANNER_AVG_GAP_MS = 50;
/** Shortest run whose average gap means anything. */
const SCANNER_MIN_LENGTH = 4;

export class ScanBuffer {
  private value = "";
  private startedAt = 0;
  private lastAt = 0;

  get isEmpty(): boolean {
    return this.value === "";
  }

  /** Adds one character. Returns true when it starts a new burst. */
  push(char: string, at: number): boolean {
    const starts = this.isEmpty || at - this.lastAt > SCAN_IDLE_MS;
    if (starts) {
      this.value = "";
      this.startedAt = at;
    }
    this.value += char;
    this.lastAt = at;
    return starts;
  }

  /** Whether the burst so far was too fast to be a person. */
  get looksScanned(): boolean {
    const gaps = this.value.length - 1;
    return (
      this.value.length >= SCANNER_MIN_LENGTH &&
      (this.lastAt - this.startedAt) / gaps < SCANNER_AVG_GAP_MS
    );
  }

  /**
   * Enter was pressed: the finished scan, or null when there is none.
   *
   * While a field has focus, only a machine-fast burst counts, so typing a
   * value and pressing Enter still submits the form.
   */
  finish(at: number, typingInField: boolean): string | null {
    const value = this.value.trim();
    const stale = at - this.lastAt > SCAN_IDLE_MS;
    const accepted = !stale && value !== "" && (!typingInField || this.looksScanned);
    this.clear();
    return accepted ? value : null;
  }

  clear(): void {
    this.value = "";
  }
}

/**
 * Drops repeat reads of one code.
 *
 * The window slides: a code held in front of the reader is seen continuously,
 * and must stay one scan for as long as it is there.
 */
export class DuplicateGuard {
  private value = "";
  private at = 0;

  isDuplicate(value: string, at: number): boolean {
    const duplicate =
      value === this.value && at - this.at < DUPLICATE_SCAN_WINDOW_MS;
    this.value = value;
    this.at = at;
    return duplicate;
  }

  reset(): void {
    this.value = "";
  }
}
