import type { Server } from "socket.io";

/**
 * Where live updates go. The case service calls this after every change has
 * been saved. Hospitals never receive the case code (it is the family's key).
 */
export interface Notifier {
  /** To the family's room: their full status. */
  toCase(code: string, event: string, payload: unknown): void;
  /** To one hospital's desk. */
  toHospital(hospitalId: string, event: string, payload: unknown): void;
  /** To Obhoy Radar. */
  toRadar(event: string, payload: unknown): void;
}

export const silentNotifier: Notifier = { toCase() {}, toHospital() {}, toRadar() {} };

export function socketNotifier(io: Server): Notifier {
  return {
    toCase: (code, event, payload) => void io.to(`case:${code}`).emit(event, payload),
    toHospital: (id, event, payload) => void io.to(`hospital:${id}`).emit(event, payload),
    toRadar: (event, payload) => void io.to("radar").emit(event, payload),
  };
}
