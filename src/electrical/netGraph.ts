import type { CircuitSheet, Net, NetId } from '../types';
import { CATALOG_BY_ID } from '../catalog';
import { pinKey, solveCircuit, type Solution } from './circuit';

const PROTOCOL_NAMES: Record<string, string> = {
  I2C_SDA: 'SDA', I2C_SCL: 'SCL', SPI_MOSI: 'MOSI', SPI_MISO: 'MISO', SPI_SCK: 'SCK', SPI_CS: 'CS',
  UART_TX: 'TX', UART_RX: 'RX', CAN_H: 'CANH', CAN_L: 'CANL', PWM: 'PWM',
};

/**
 * Group connected pins into named nets with solved voltages.
 * Net ids come from their pins, so they stay the same between calls.
 */
export function buildNetGraph(sheet: CircuitSheet, solution: Solution = solveCircuit(sheet)): Map<NetId, Net> {
  const groups = new Map<number, Net>();
  for (const comp of sheet.components) {
    const def = CATALOG_BY_ID[comp.definitionId];
    if (!def) continue;
    for (const pin of def.pins) {
      const node = solution.nodeOf.get(pinKey(comp.id, pin.id));
      if (node === undefined) continue;
      let net = groups.get(node);
      if (!net) {
        net = { id: pinKey(comp.id, pin.id), name: '', pins: [], inferredVoltageV: solution.volts(comp.id, pin.id), isPower: false, isGround: false };
        groups.set(node, net);
      }
      net.pins.push({ componentId: comp.id, pinId: pin.id });
      if (pin.type === 'GROUND') net.isGround = true;
      if (pin.type === 'POWER') net.isPower = true;
    }
  }

  const used = new Map<string, number>();
  const nets = new Map<NetId, Net>();
  for (const net of groups.values()) {
    if (net.isGround) net.inferredVoltageV = net.inferredVoltageV ?? 0;
    net.isPower = net.isPower && !net.isGround;
    let base = 'N';
    if (net.isGround) base = 'GND';
    else if (net.isPower && net.inferredVoltageV != null && net.inferredVoltageV > 0.5) base = `${net.inferredVoltageV.toFixed(1)}V`;
    else {
      for (const p of net.pins) {
        const c = sheet.components.find(x => x.id === p.componentId)!;
        const proto = CATALOG_BY_ID[c.definitionId].pins.find(x => x.id === p.pinId)?.protocol;
        if (proto && PROTOCOL_NAMES[proto]) { base = PROTOCOL_NAMES[proto]; break; }
      }
    }
    if (net.pins.length > 1) {
      const count = (used.get(base) ?? 0) + 1;
      used.set(base, count);
      net.name = count === 1 && base !== 'N' ? base : `${base}${base === 'N' ? '' : '_'}${count}`;
    } else net.name = 'open';
    nets.set(net.id, net);
  }
  return nets;
}

export function getNetForPin(componentId: string, pinId: string, nets: Map<NetId, Net>): Net | undefined {
  for (const net of nets.values()) {
    if (net.pins.some(p => p.componentId === componentId && p.pinId === pinId)) return net;
  }
  return undefined;
}

export function arePinsConnected(compA: string, pinA: string, compB: string, pinB: string, nets: Map<NetId, Net>): boolean {
  const a = getNetForPin(compA, pinA, nets);
  const b = getNetForPin(compB, pinB, nets);
  return !!a && !!b && a.id === b.id;
}
