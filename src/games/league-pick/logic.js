/* "Which one?" scoring and share text. Pure (no DOM), importable from Node tests.
   Points: a correct answer is worth 100 × (1 + remaining/12 s): 100 when answered as the timer runs out, 200 at once.
   A timeout or wrong answer is worth 0. Won = at least PASS_MARK correct out of the rounds. */

export const TIME_LIMIT_MS = 12000;
export const PASS_MARK = 7;
export const BASE_POINTS = 100;

/** answers: [{ value, ok, left }] where left = remaining ms when answered (0 on timeout). */
export function pointsFor(ok, leftMs) {
  if (!ok) return 0;
  const bonus = Math.min(1, Math.max(0, leftMs / TIME_LIMIT_MS));
  return Math.round(BASE_POINTS * (1 + bonus));
}

export function scoreOf(answers) {
  return {
    correct: answers.filter((a) => a.ok).length,
    points: answers.reduce((sum, a) => sum + pointsFor(a.ok, a.left), 0),
  };
}

export const isWon = (correct) => correct >= PASS_MARK;

/** One square per round: 🟩 correct, 🟥 wrong or timed out. */
export function shareSquares(answers) {
  return answers.map((a) => (a.ok ? '🟩' : '🟥')).join('');
}

/** `sport` is the English sport name ("NBA", "Football", "Olympics", "LoL Esports"). */
export function shareText({ sport, puzzleNo, answers }) {
  const { correct, points } = scoreOf(answers);
  return `Daily Games · Which one? ${sport} #${puzzleNo} ${correct}/${answers.length} · ${points} pts\n${shareSquares(answers)}`;
}
