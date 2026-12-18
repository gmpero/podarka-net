export const ACHIEVEMENTS = {
  vipLoss: ["assets/images/games/icon-lose.png", "Назло статистике", "Подарка.нет VIP", () => "Проиграть там, где практически невозможно проиграть."],
  story: ["assets/images/games/icon-jackpot.png", "Выживший в техподдержке", "Сюжет", () => "Вы получили подарок вопреки всем стараниям нашего сервиса… или нет?"],
  jackpot: ["assets/images/games/icon-win.png", "А вот теперь повезло", "Испытания", () => "Настоящая удача. Даже алгоритм не ожидал такого поворота."],
  cards: ["assets/images/ui/achievement-card.png", "Карточный шулер", "Бонусная программа", () => "Вы нашли все бонусные карты. Отдел безопасности просит вернуть хотя бы одну."],
  support: ["assets/images/chat/avatar-bot.png", "На полном гособеспечении", "Чат поддержки", c => c.achievements.SUPPORT_GRANTS + " обращений за финансовой помощью. Вы официально включены в бюджет организации."],
  games: ["assets/images/games/wheel-base.png", "Знаток портала", "Испытания", c => c.achievements.GAME_ATTEMPTS + " попыток в каждом испытании. Теперь вы знаете этот портал лучше его разработчиков."],
  hammer: ["assets/images/games/item-hammer.png", "Убедительный аргумент", "Игровой автомат", () => "Проведены успешные переговоры с оборудованием. Гарантия аннулирована."],
  slot: ["assets/images/games/slot-cabinet.png", "Принципиальный клиент", "Игровой автомат", c => c.slot.PRIZE_SPINS + " прокрутов Валеры. Иногда принципиальность обходится дороже подарка."],
  adblock: ["assets/images/ui/achievement-adblock.png", "Блокиратор рекламы", "Scritchy Scratchy", () => "Лишить Валеру рекламных доходов."],
  human: ["assets/images/ui/achievement-human.png", "Подозрительно человечен", "Проверки на робота", () => "Трижды доказать системе, что вы человек. Система всё ещё сомневается."],
  deep: ["assets/images/ui/achievement-deep.png", "Слишком глубоко", "Сюжет", () => "Дальнейшее погружение не предусмотрено документацией."],
  finalPassword: ["assets/images/ui/achievement-final-password.png", "И всё-таки с Новым годом!", "Сюжет", () => "Обращение клиента наконец-то закрыто."],
  armored100: ["assets/images/ui/achievement-armored.png", "Ударник труда", "Игровой автомат", () => "Результат отсутствует. Трудовой стаж впечатляет."],
  timeParadox: ["assets/images/ui/achievement-time-paradox.png", "Временной парадокс", "Игровой автомат", () => "Согласно документации, этого не происходило."],
  threeBoxes: ["assets/images/ui/achievement-three-boxes.png", "Недоверие к поставщику", "Коробки", () => "Клиент отказался доверять результатам перемешивания."],
  compassFull: ["assets/images/ui/achievement-compass-full.png", "Геометрия вышла из чата", "Колесо додепа", () => "Вероятность проигрыша признана математически необоснованной."],
  originalSector: ["assets/images/ui/achievement-original-sector.png", "И без вашей геометрии", "Колесо додепа", () => "Математика оказалась необязательной."],
  scratchedBomb: ["assets/images/ui/achievement-scratched-bomb.png", "Жадность фраера сгубила", "Скретчи", () => "Можно было остановиться. Но клиент решил продолжить."],
  bankroll: ["assets/images/ui/achievement-bankroll.png", "Казино вами недовольно", "Баланс", () => "Администрация заведения просит вас больше не приходить."],
};
export const NEW_ACHIEVEMENTS = ["deep", "finalPassword", "armored100", "timeParadox", "threeBoxes",
  "compassFull", "originalSector", "scratchedBomb", "bankroll"];
export const ACHIEVEMENT_TEXT = { TITLE: "Личное дело клиента", DEPARTMENT: "Отдел учёта сомнительных заслуг", FOOTNOTE: "Документ не имеет юридической силы. Как и большинство наших обещаний", TOAST: "Получено достижение!", LOCKED: "Закрытое достижение" };
