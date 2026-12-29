/** A single trip longer than this is asked about once more: a digit too many moves the odometer for everybody. */
const UNLIKELY_KM = 1000;

export const isUnlikely = (km: number | null) => km !== null && km > UNLIKELY_KM;
