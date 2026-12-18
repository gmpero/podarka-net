export function newPlayStatistics(partial = false) {
  return { partial, activeMs: 0, spent: 0, paid: 0, wins: 0, losses: 0, jackpots: 0, hits: 0 };
}

export function restorePlayStatistics(saved) {
  const statistics = newPlayStatistics(!saved || saved.partial === true);
  for (const key of ["activeMs", "spent", "paid", "wins", "losses", "jackpots", "hits"]) {
    if (Number.isSafeInteger(saved?.[key]) && saved[key] >= 0) statistics[key] = saved[key];
  }
  return statistics;
}

export function recordRoundStatistics(statistics, outcome, paid = 0, sign = 1) {
  if (outcome === "win" || outcome === "real" || outcome === "jackpot" || outcome === "bonus") statistics.wins += sign;
  else if (outcome === "lose") statistics.losses += sign;
  if (outcome === "real" || outcome === "jackpot" || outcome === "jackpotReturn") statistics.jackpots += sign;
  statistics.paid += paid * sign;
}
