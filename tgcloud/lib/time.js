import { DAY } from './util.js';

/**
 * Next digest instant (unix seconds, UTC).
 * deliverHour == null → rolling 24h from `now`; otherwise the next local `deliverHour:00` in the user's offset.
 */
export function nextDelivery(now, { deliverHour, tzMin = 0 }) {
  if (deliverHour == null) return now + DAY;
  const local = now + tzMin * 60;
  let target = Math.floor(local / DAY) * DAY + deliverHour * 3600;
  if (target <= local + 60) target += DAY;
  return target - tzMin * 60;
}
