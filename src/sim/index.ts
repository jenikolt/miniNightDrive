import type { Sim, SimOptions } from './schema';
import { stubSim } from '../core/stub-sim';
export const createSim = (o: SimOptions): Sim => stubSim(o);
