import {
  initAnalyticsSync,
  trackEventSync,
  resetAnalyticsForTests,
  type AnalyticsEventName,
  type AnalyticsParams
} from './analytics.js';

export type FunnelEventName = AnalyticsEventName;

export function initAnalytics(overrideMeasurementId?: string): boolean {
  return initAnalyticsSync(overrideMeasurementId);
}

export function trackAnalyticsEvent(
  eventName: FunnelEventName | string,
  params?: Record<string, unknown>
): boolean {
  return trackEventSync(eventName, params as AnalyticsParams | undefined);
}

export { resetAnalyticsForTests };
