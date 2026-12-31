/**
 * Minimal zero-dependency className joiner.
 */
export function cn(...classes) {
  return classes.filter(Boolean).join(' ');
}
