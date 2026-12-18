import { HAMMER_TEXT } from "./games.js";

export const ITEMS = {
  hammer: {
    name: HAMMER_TEXT.NAME,
    claim: HAMMER_TEXT.CONTINUE,
    description: "Аргумент технической поддержки. Гарантия заканчивается при первом ударе.",
    image: "assets/images/games/item-hammer.png",
    game: "slot",
  },
  timeMachine: {
    name: "Машина времени",
    claim: "Забрать машину времени",
    description: "Позволяет вернуть отдельный объект в его предыдущее состояние. Гарантия не распространяется на временные парадоксы. Чтобы активировать машину времени, нажмите на часы.",
    image: "assets/images/games/item-time-machine.png",
    game: "slot",
  },
  compass: {
    name: "Циркуль",
    claim: "Забрать циркуль",
    description: "Позволяет корректировать геометрические параметры объектов. Использование не по назначению приветствуется.",
    image: "assets/images/games/item-compass.png",
    game: "wheel",
  },
};
