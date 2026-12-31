export const THEME_PRESETS = [
  { id: 'teal', label: 'Teal (Default)', swatch: '#0F766E' },
  { id: 'indigo', label: 'Royal Indigo', swatch: '#4338CA' },
  { id: 'slate', label: 'Minimal Charcoal', swatch: '#1E293B' },
  { id: 'amber', label: 'Warm Cafe', swatch: '#B45309' },
  { id: 'emerald', label: 'Fresh Emerald', swatch: '#047857' },
];

const VALID = new Set(THEME_PRESETS.map((t) => t.id));

export function applyThemePreset(preset) {
  if (typeof document === 'undefined') return;
  const safe = VALID.has(preset) ? preset : 'teal';
  document.documentElement.setAttribute('data-theme', safe);
}
