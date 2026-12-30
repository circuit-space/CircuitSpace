/** The accent color. It sets the cutting mat in 3D and the buttons, links and selections around it. */
export interface Scheme { id: string; name: string; /** Cutting mat */ mat: string; edge: string; /** Nose cone and parachute */ paint: string; /** Selection marks, where orange would not show on the mat */ mark?: string; /** Hue and chroma of the interface, for the CSS in index.css */ h: number; c: number }

export const SCHEMES: Scheme[] = [
  { id: 'green', name: 'Green', mat: '#175c4c', edge: '#10443a', paint: '#f2541b', h: 168, c: 0.09 },
  { id: 'teal', name: 'Teal', mat: '#0f6274', edge: '#0b4957', paint: '#f2541b', h: 215, c: 0.09 },
  { id: 'blue', name: 'Blue', mat: '#1d4a86', edge: '#163764', paint: '#f2541b', h: 256, c: 0.14 },
  { id: 'purple', name: 'Purple', mat: '#4a4090', edge: '#37306c', paint: '#f2541b', h: 288, c: 0.16 },
  { id: 'red', name: 'Red', mat: '#8f302c', edge: '#6c2421', paint: '#f1ece2', mark: '#ffc531', h: 26, c: 0.15 },
  { id: 'gray', name: 'Gray', mat: '#333d47', edge: '#252d35', paint: '#f2541b', h: 250, c: 0.012 },
];
export const SCHEME_BY_ID: Record<string, Scheme> = Object.fromEntries(SCHEMES.map(s => [s.id, s]));
/** Names used before the colors were reduced to six */
const WAS: Record<string, string> = { violet: 'purple', plum: 'purple', rose: 'red', brick: 'red', olive: 'green', graphite: 'gray' };
export const schemeOf = (id: string) => SCHEME_BY_ID[id] ?? SCHEME_BY_ID[WAS[id]] ?? SCHEMES[0];

/** Three light themes and three dark ones, from lightest to darkest. */
export type Look = 'white' | 'paper' | 'gray' | 'dim' | 'dark' | 'black';
export const LOOKS: { id: Look; name: string; dark: boolean; page: string; card: string; line: string; text: string }[] = [
  { id: 'white', name: 'White', dark: false, page: '#ffffff', card: '#f4f5f5', line: '#d3d6d6', text: '#16191a' },
  { id: 'paper', name: 'Paper', dark: false, page: '#f8f4eb', card: '#fffdf8', line: '#d5cbb8', text: '#241f17' },
  { id: 'gray', name: 'Gray', dark: false, page: '#e9ebec', card: '#ffffff', line: '#c3c8ca', text: '#16191a' },
  { id: 'dim', name: 'Dim', dark: true, page: '#1f2224', card: '#2a2e31', line: '#5b6368', text: '#f2f4f4' },
  { id: 'dark', name: 'Dark', dark: true, page: '#111314', card: '#1c1f21', line: '#474e52', text: '#f0f2f2' },
  { id: 'black', name: 'Black', dark: true, page: '#000000', card: '#111314', line: '#3a4044', text: '#ebeded' },
];
export const isLook = (v: unknown): v is Look | 'auto' => v === 'auto' || LOOKS.some(l => l.id === v);
const deviceDark = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
/** `auto` follows the device until someone picks a theme. */
export const lookOf = (look: Look | 'auto'): Look => (look === 'auto' ? (deviceDark() ? 'dark' : 'white') : look);
export const themeOf = (look: Look | 'auto'): 'light' | 'dark' => (LOOKS.find(l => l.id === lookOf(look))!.dark ? 'dark' : 'light');
