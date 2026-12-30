import { useEffect, useRef } from 'react';
import { CATALOG_BY_ID } from '../catalog';
import { cutList } from '../electrical/harness';
import { boardOf } from '../rocket/config';
import { useApp, useSolution } from '../state/appStore';
import { useSession } from '../state/sessionStore';
import { amps } from './bits';

const JOB: Record<string, string> = {
  POWER_OUT: 'Supplies power', POWER_IN: 'Takes power', GND: 'Ground', I2C_SDA: 'I2C data', I2C_SCL: 'I2C clock', UART_TX: 'Serial output, connects to an RX pin', UART_RX: 'Serial input, connects to a TX pin',
  SPI_MOSI: 'SPI data out', SPI_MISO: 'SPI data in', SPI_SCK: 'SPI clock', SPI_CS: 'SPI chip select', PWM: 'PWM signal for a servo or motor', ADC: 'Analog input', CAN_H: 'CAN high', CAN_L: 'CAN low', GPIO: 'General-purpose pin',
};

/** Names what is under the pointer. */
export default function HoverTip() {
  const pin = useApp(s => s.hoverPin), part = useApp(s => s.hoverPart), wire = useApp(s => s.hoverWire), wiring = useApp(s => s.wiring), placing = useApp(s => s.placing), dragging = useApp(s => s.dragging), power = useApp(s => s.power), open = useApp(s => s.open);
  const project = useSession(s => s.project), sol = useSolution();
  const ref = useRef<HTMLDivElement>(null), at = useRef({ x: 0, y: 0 });
  const place = () => {
    const el = ref.current; if (!el) return;
    const { x, y } = at.current, w = el.offsetWidth, h = el.offsetHeight;
    el.style.transform = `translate(${Math.min(x + 16, innerWidth - w - 8)}px, ${y + 20 + h > innerHeight ? y - h - 12 : y + 18}px)`;
  };
  useEffect(() => {
    const move = (e: PointerEvent) => { at.current = { x: e.clientX, y: e.clientY }; place(); };
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, []);
  useEffect(place);
  if (!project) return null;
  const sheet = project.sheets[0], find = (id?: string | null) => { const c = sheet.components.find(x => x.id === id); return c ? { c, def: CATALOG_BY_ID[c.definitionId] } : null; };
  let title = '', note = '';
  if (placing) title = CATALOG_BY_ID[placing]?.name ?? '';
  else if (dragging) return null;
  else if (pin) {
    const p = find(pin.componentId), d = p?.def?.pins.find(x => x.id === pin.pinId);
    if (p && d) {
      const v = sol?.volts(pin.componentId, pin.pinId);
      title = `${p.c.refDes} ${d.label}`;
      note = v != null ? `${Number(v.toFixed(2))} V` : d.protocol && JOB[d.protocol] ? JOB[d.protocol] : '';
      if (!wiring && !power && !note) note = 'Drag to another pin to connect them';
    }
  } else if (part && !wiring) {
    const p = find(part);
    if (p?.def) {
      title = String(p.c.properties.label || p.def.name);
      const ma = sol?.through.get(part) ?? sol?.loadMa.get(part);
      note = power ? (p.def.switchKind ? (open.has(part) ? 'Off, click to turn on' : 'On, click to turn off') : sol?.powered.has(part) ? `Powered${ma ? `, drawing ${amps(ma)}` : ''}` : p.def.pins.length ? 'Not powered' : '') : p.c.refDes;
    }
  } else if (wire && !wiring) {
    const cut = cutList(sheet, boardOf(project)).find(c => c.id === wire);
    if (cut) { title = `${cut.from} to ${cut.to}`; note = `Cut to ${cut.cutMm} mm`; }
  }
  if (!title) return null;
  return <div ref={ref} className="tip" role="tooltip"><b>{title}</b>{note && <><br /><span>{note}</span></>}</div>;
}
