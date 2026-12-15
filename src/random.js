function pick(items, random = Math.random) {
  return items[Math.floor(random() * items.length)];
}

function randomInt([min, max], random = Math.random) {
  return min + Math.floor(random() * (max - min + 1));
}

export { pick, randomInt };
