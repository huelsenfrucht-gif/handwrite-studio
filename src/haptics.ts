import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

/**
 * Small, felt confirmations for the moments that matter (writing done, a stage finished,
 * a recording started or stopped). Only in the native app; silently ignored elsewhere.
 */
const native = () => Capacitor.isNativePlatform();
export const tap = () => { if (native()) Haptics.impact({ style: ImpactStyle.Light }).catch(() => {}); };
export const firm = () => { if (native()) Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {}); };
export const success = () => { if (native()) Haptics.notification({ type: NotificationType.Success }).catch(() => {}); };
