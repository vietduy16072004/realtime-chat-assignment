import { inject, Injectable, InjectionToken } from '@angular/core';

export interface RefreshSessionRecord {
  readonly refreshToken: string;
  readonly refreshTokenExpiresAt: string;
}

export abstract class RefreshTokenStore {
  abstract read(): RefreshSessionRecord | null;
  abstract save(record: RefreshSessionRecord): boolean;
  abstract clear(): void;
}

interface SessionStorageHost {
  readonly sessionStorage?: Storage;
}

export const SESSION_STORAGE = new InjectionToken<Storage | null>('SESSION_STORAGE', {
  providedIn: 'root',
  factory: () => safeResolveSessionStorage(),
});

export function safeResolveSessionStorage(host: SessionStorageHost = globalThis): Storage | null {
  try {
    return host.sessionStorage ?? null;
  } catch {
    return null;
  }
}

@Injectable()
export class SessionStorageRefreshTokenStore extends RefreshTokenStore {
  private readonly storage = inject(SESSION_STORAGE);
  private readonly storageKey = 'realtime-chat.refresh-session';

  override read(): RefreshSessionRecord | null {
    if (!this.storage) {
      return null;
    }

    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw) {
        return null;
      }

      const value: unknown = JSON.parse(raw);
      const record = readRefreshSessionRecord(value);
      const expiresAt = record ? parseExplicitOffsetTimestamp(record.refreshTokenExpiresAt) : null;
      if (!record || expiresAt === null || expiresAt <= Date.now()) {
        this.clear();
        return null;
      }

      return record;
    } catch {
      this.clear();
      return null;
    }
  }

  override save(record: RefreshSessionRecord): boolean {
    const validatedRecord = readRefreshSessionRecord(record);
    const expiresAt = validatedRecord
      ? parseExplicitOffsetTimestamp(validatedRecord.refreshTokenExpiresAt)
      : null;
    if (!this.storage || !validatedRecord || expiresAt === null || expiresAt <= Date.now()) {
      this.clear();
      return false;
    }

    try {
      this.storage.setItem(this.storageKey, JSON.stringify(validatedRecord));
      return true;
    } catch {
      this.clear();
      return false;
    }
  }

  override clear(): void {
    if (!this.storage) {
      return;
    }

    try {
      this.storage.removeItem(this.storageKey);
    } catch {
      // Storage access can be denied. The in-memory session is still cleared by the coordinator.
    }
  }
}

function readRefreshSessionRecord(value: unknown): RefreshSessionRecord | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }

  const refreshToken = Reflect.get(value, 'refreshToken');
  const refreshTokenExpiresAt = Reflect.get(value, 'refreshTokenExpiresAt');
  if (
    typeof refreshToken === 'string' &&
    refreshToken.trim().length > 0 &&
    typeof refreshTokenExpiresAt === 'string' &&
    parseExplicitOffsetTimestamp(refreshTokenExpiresAt) !== null
  ) {
    return { refreshToken, refreshTokenExpiresAt };
  }

  return null;
}

const explicitOffsetTimestamp =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|([+-])(\d{2}):(\d{2}))$/;

function parseExplicitOffsetTimestamp(value: string): number | null {
  const match = explicitOffsetTimestamp.exec(value);
  if (!match) {
    return null;
  }

  const [, yearText, monthText, dayText, hourText, minuteText, secondText, , offsetHourText, offsetMinuteText] =
    match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const offsetHour = offsetHourText ? Number(offsetHourText) : 0;
  const offsetMinute = offsetMinuteText ? Number(offsetMinuteText) : 0;

  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth(year, month) ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    offsetHour > 14 ||
    offsetMinute > 59 ||
    (offsetHour === 14 && offsetMinute !== 0)
  ) {
    return null;
  }

  const epochMilliseconds = Date.parse(value);
  return Number.isFinite(epochMilliseconds) ? epochMilliseconds : null;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return leapYear ? 29 : 28;
  }

  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}
