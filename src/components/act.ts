import { cloud } from '../cloud/account';
import { useApp } from '../state/appStore';

type Api = Awaited<ReturnType<typeof cloud>>;
/** Run something in the account and report it if it did not work. */
export async function act<T>(run: (api: Api) => Promise<T>, done?: string): Promise<T | undefined> {
  const { say } = useApp.getState();
  let api: Api;
  try { api = await cloud(); } catch { say('You appear to be offline. Check your connection and try again.'); return undefined; }
  try { const r = await run(api); if (done) say(done); return r; } catch (e) { const why = api.explain(e); if (why) say(why); return undefined; }
}
export async function copyText(text: string, done: string) {
  try { await navigator.clipboard.writeText(text); useApp.getState().say(done); } catch { useApp.getState().say('Your browser blocked copying. Select the link and copy it yourself.'); }
}
