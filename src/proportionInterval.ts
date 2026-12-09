// Dwustronny przedział Wilsona, nominalny poziom ufności 95%.
// Źródło: https://www.itl.nist.gov/div898/handbook/prc/section2/prc241.htm
// Dotyczy jednej kategorii, przy niezależnych próbach ze stałym prawdopodobieństwem.
export function wilsonInterval95(successes: number, trials: number) {
  if (!Number.isSafeInteger(trials) || trials < 1 || !Number.isSafeInteger(successes) || successes < 0 || successes > trials) {
    throw new Error('Nieprawidłowa liczba prób lub trafień')
  }
  const z = 1.959963984540054
  const p = successes / trials
  const denominator = 1 + z * z / trials
  const center = (p + z * z / (2 * trials)) / denominator
  const radius = z * Math.sqrt(p * (1 - p) / trials + z * z / (4 * trials * trials)) / denominator
  return { lower: successes === 0 ? 0 : Math.max(0, center - radius),
    upper: successes === trials ? 1 : Math.min(1, center + radius) }
}
