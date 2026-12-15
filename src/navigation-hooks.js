// Точка входа подключает callbacks после загрузки модулей.
let renderScreen;
let selectTab;
let refreshChallenge;
function connectNavigation(hooks) {
  ({ renderScreen, selectTab, refreshChallenge } = hooks);
}

export { renderScreen, selectTab, refreshChallenge, connectNavigation };
