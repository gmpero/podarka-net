export const CAPTCHA_TEXT = {
  RULE_LENGTH: (min, max) => `От ${min} до ${max} символов`,
  RULE_SUM: (sum) => `Сумма цифр равна ${sum}`,
  RULE_A: "Есть буква «А»",
  RULE_EVEN: "Чётное число символов",
  RULE_DIGIT: "Есть цифра",
  RULE_UPPER: "Есть заглавная буква после первого символа",
  RULE_WORD: "Нет слова «пароль»",
  SEED_ERROR: (seed) => `Начни с заготовки «${seed}».`,
};
