// A ⇌ B, first order both ways: the kinetics behind the Reaction Rate &
// Equilibrium instrument. Rate constants follow Arrhenius, k = A·e^(−Ea/RT),
// so heat speeds both directions and a catalyst lowers both barriers by the
// same amount. The reaction gives out heat (ΔH < 0), so heating it also
// shifts the balance back towards A: Le Chatelier, from the same numbers.

export const R = 8.314; // J / (mol K)
export const EA_FORWARD = 30_000; // J/mol
export const DELTA_H = -6_000; // J/mol: exothermic
export const EA_REVERSE = EA_FORWARD - DELTA_H; // the way back climbs the extra 6 kJ
export const CATALYST_DROP = 5_000; // J/mol off both barriers
// Pre-exponential factor, chosen so k_forward is 0.05 /s at 300 K.
const PRE = 0.05 / Math.exp(-EA_FORWARD / (R * 300));

export const T_MIN = 280;
export const T_MAX = 380;

export interface Conditions {
  /** Kelvin. */
  T: number;
  catalyst: boolean;
  /** Off: B never turns back into A, so the reaction runs to completion. */
  reversible: boolean;
}

export interface Mix {
  /** mol/L */
  a: number;
  b: number;
}

export function rateConstants(c: Conditions): { kf: number; kr: number } {
  const drop = c.catalyst ? CATALYST_DROP : 0;
  const kf = PRE * Math.exp(-(EA_FORWARD - drop) / (R * c.T));
  const kr = c.reversible ? PRE * Math.exp(-(EA_REVERSE - drop) / (R * c.T)) : 0;
  return { kf, kr };
}

/** The equilibrium constant K = [B]/[A] at balance (Infinity if it can't go back). */
export function equilibriumConstant(c: Conditions): number {
  const { kf, kr } = rateConstants(c);
  return kr === 0 ? Infinity : kf / kr;
}

/** Forward rate kf[A], reverse rate kr[B], and the net rate −d[A]/dt, in mol/(L s). */
export function rates(m: Mix, c: Conditions): { forward: number; reverse: number; net: number } {
  const { kf, kr } = rateConstants(c);
  const forward = kf * m.a;
  const reverse = kr * m.b;
  return { forward, reverse, net: forward - reverse };
}

/** Where the mix is heading: same total, split by K. */
export function equilibriumMix(m: Mix, c: Conditions): Mix {
  const total = m.a + m.b;
  const K = equilibriumConstant(c);
  if (!isFinite(K)) return { a: 0, b: total };
  const a = total / (1 + K);
  return { a, b: total - a };
}

/** Advance by dt seconds (RK4: accurate even at the hottest, fastest settings). */
export function advance(m: Mix, c: Conditions, dt: number): Mix {
  const { kf, kr } = rateConstants(c);
  const dA = (a: number, b: number) => -kf * a + kr * b;
  const total = m.a + m.b;
  const f = (a: number) => dA(a, total - a);
  const k1 = f(m.a);
  const k2 = f(m.a + (dt / 2) * k1);
  const k3 = f(m.a + (dt / 2) * k2);
  const k4 = f(m.a + dt * k3);
  const a = Math.min(total, Math.max(0, m.a + (dt / 6) * (k1 + 2 * k2 + 2 * k3 + k4)));
  return { a, b: total - a };
}

/** Close enough to balance that forward and reverse match within 2%. */
export function atEquilibrium(m: Mix, c: Conditions): boolean {
  if (!c.reversible) return m.a < 1e-3 * (m.a + m.b);
  const r = rates(m, c);
  return Math.abs(r.net) <= 0.02 * Math.max(r.forward, r.reverse, 1e-9);
}

/** Seconds for the gap to equilibrium to halve: ln 2 / (kf + kr). */
export function halfLife(c: Conditions): number {
  const { kf, kr } = rateConstants(c);
  return Math.LN2 / (kf + kr);
}
