// Tema warna untuk PPT, Word, dan PDF (hex tanpa '#').
export type ThemeId = 'midnight' | 'corporate' | 'emerald' | 'sunset' | 'minimal';

export interface Theme {
  id: ThemeId;
  name: string;
  bg: string; // latar slide konten
  surface: string; // panel / kartu
  primary: string;
  accent: string;
  text: string;
  muted: string;
  titleFont: string;
  bodyFont: string;
  dark: boolean;
}

export const THEMES: Record<ThemeId, Theme> = {
  midnight: {
    id: 'midnight', name: 'Midnight (gelap, modern)',
    bg: '0F172A', surface: '1E293B', primary: '38BDF8', accent: 'F59E0B',
    text: 'F1F5F9', muted: '94A3B8', titleFont: 'Calibri', bodyFont: 'Calibri', dark: true,
  },
  corporate: {
    id: 'corporate', name: 'Corporate Blue (formal)',
    bg: 'FFFFFF', surface: 'EFF6FF', primary: '1E3A8A', accent: '0EA5E9',
    text: '0F172A', muted: '64748B', titleFont: 'Calibri', bodyFont: 'Calibri', dark: false,
  },
  emerald: {
    id: 'emerald', name: 'Emerald (segar, hijau)',
    bg: 'FFFFFF', surface: 'ECFDF5', primary: '065F46', accent: '10B981',
    text: '052E16', muted: '4B5563', titleFont: 'Calibri', bodyFont: 'Calibri', dark: false,
  },
  sunset: {
    id: 'sunset', name: 'Sunset (hangat, oranye)',
    bg: 'FFFBF5', surface: 'FFEDD5', primary: '9A3412', accent: 'F97316',
    text: '431407', muted: '78716C', titleFont: 'Georgia', bodyFont: 'Calibri', dark: false,
  },
  minimal: {
    id: 'minimal', name: 'Minimal (hitam putih, elegan)',
    bg: 'FFFFFF', surface: 'F3F4F6', primary: '111827', accent: 'E11D48',
    text: '111827', muted: '6B7280', titleFont: 'Georgia', bodyFont: 'Calibri', dark: false,
  },
};

export const THEME_IDS = Object.keys(THEMES) as ThemeId[];

export function getTheme(id: string | undefined): Theme {
  return THEMES[(id as ThemeId) in THEMES ? (id as ThemeId) : 'corporate'];
}

/** Palet untuk dokumen Word/PDF (kertas putih): tema gelap dipetakan agar tetap kontras. */
export function docPalette(t: Theme) {
  return t.dark
    ? { heading: t.bg, accent: t.primary, text: '1F2937', muted: '64748B', surface: 'F1F5F9', titleFont: t.titleFont }
    : { heading: t.primary, accent: t.accent, text: t.text, muted: t.muted, surface: t.surface, titleFont: t.titleFont };
}
