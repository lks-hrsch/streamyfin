/** The tick every `useHaptic` hands out: a spec asserts on it when the tick is the point. */
export const hapticTick = jest.fn();
export const silentHapticModule = { useHaptic: () => hapticTick };
