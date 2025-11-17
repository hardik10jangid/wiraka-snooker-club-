import { toZonedTime, fromZonedTime } from "date-fns-tz";
import { format, parseISO, isValid } from "date-fns";

export const BUSINESS_TIMEZONE = "Asia/Kolkata";

export interface DateBoundaries {
  startOfDay: Date;
  endOfDay: Date;
}

export function parseBusinessDate(dateStr: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return null;
  }
  
  try {
    const date = parseISO(dateStr);
    if (!isValid(date)) {
      return null;
    }
    
    // Use UTC-based formatting to detect normalization
    const formatted = date.toISOString().slice(0, 10);
    if (formatted !== dateStr) {
      return null;
    }
    
    return date;
  } catch {
    return null;
  }
}

export function getBusinessDayBoundaries(dateStr: string): DateBoundaries | null {
  const validDate = parseBusinessDate(dateStr);
  if (!validDate) {
    return null;
  }
  
  try {
    const startOfDay = fromZonedTime(dateStr + " 00:00:00", BUSINESS_TIMEZONE);
    const endOfDay = fromZonedTime(dateStr + " 23:59:59.999", BUSINESS_TIMEZONE);
    
    if (isNaN(startOfDay.getTime()) || isNaN(endOfDay.getTime())) {
      return null;
    }
    
    return { startOfDay, endOfDay };
  } catch {
    return null;
  }
}
