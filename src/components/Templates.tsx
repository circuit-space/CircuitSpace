import { TEMPLATES } from '../templates';
import { openBlank, openTemplate } from '../nav';
import { Reveal, tilt } from './motion';
import { plural, shot } from './bits';

const LIST = TEMPLATES.map(t => ({ t, parts: t.create().sheets[0].components.length }));

/** Every template, and a blank design. */
export function Templates() {
  return (
    <ul className="cards">
      {LIST.map(({ t, parts }, i) => (
        <Reveal as="li" wait={(i % 3) * 80} key={t.id}><button {...tilt} onClick={() => void openTemplate(t.id)}><span className="pic"><img src={shot(`build-${t.id}`)} alt="" loading="lazy" width={560} height={320} /></span><b>{t.name}</b><span>{t.forWhom}</span><small>{plural(parts, 'part')}</small></button></Reveal>
      ))}
      <Reveal as="li" wait={(LIST.length % 3) * 80}><button {...tilt} onClick={() => void openBlank()}><span className="pic"><img src={shot('build-empty')} alt="" loading="lazy" width={560} height={320} /></span><b>Blank design</b><span>Start with an empty sled and add your own parts</span></button></Reveal>
    </ul>
  );
}
