/** Зерно i-й песни кассеты. */
export const songSeed = (tape: number, i: number) => (Math.imul(tape + 1, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b)) >>> 0;
