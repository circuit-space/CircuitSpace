import { create } from 'zustand';

/** What the 3D scene on the home page is showing. Each step belongs to one part of the page. */
export type Beat = 'hero' | 'build' | 'broken' | 'fixed' | 'power' | 'fit' | 'launch';

interface Story { beat: Beat; /** The visitor pressed the fix button before the page did it for them */ mended: boolean; drawn: boolean; set: (p: Partial<Story>) => void }
export const useStory = create<Story>(set => ({ beat: 'hero', mended: false, drawn: false, set }));

/** Where the page is scrolled to, shared without a render so the scene can read it every frame. */
export interface Place { /** Panel number, with the way to the next one as a fraction */ at: number; /** How far each panel has been scrolled, 0 to 1 */ q: number[]; /** How far the next section has slid over the scene */ out: number }
export const place: Place = { at: 0, q: [0, 0, 0, 0, 0], out: 0 };
