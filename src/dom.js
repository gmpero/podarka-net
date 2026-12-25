const $ = id => document.getElementById(id);

function button(label, className, action) {
  const element = document.createElement("button");
  element.type = "button";
  element.className = className;
  element.textContent = label;
  element.addEventListener("click", action);
  return element;
}

function reconcileChildren(parent, children) {
  const retained = new Set(children);
  for (const child of Array.from(parent.children)) {
    if (!retained.has(child)) child.remove();
  }
  children.forEach((child, index) => {
    const current = parent.children[index];
    if (current !== child) parent.insertBefore(child, current ?? null);
  });
}

export { $, button, reconcileChildren };
