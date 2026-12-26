(() => {
  "use strict";
  const get = selector => document.querySelector(selector);
  const source = get("#original");
  const target = get("#translation");
  const terms = Array.from(target.querySelectorAll("[data-pair]"));
  const words = Array.from(source.querySelectorAll("[data-pair]"));
  function highlight(matches) {
    const keys = new Set(matches.map(term => term.dataset.pair));
    for (const word of words) word.classList.toggle("paired", keys.has(word.dataset.pair));
    for (const term of terms) {
      const active = keys.has(term.dataset.pair);
      term.classList.toggle("paired", active);
      term.setAttribute("aria-pressed", String(active));
    }
  }
  function rangeTerms() {
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount || selection.isCollapsed ||
        !target.contains(selection.anchorNode) || !target.contains(selection.focusNode)) return [];
    const range = selection.getRangeAt(0);
    return terms.filter(term => {
      const text = term.firstChild;
      return range.intersectsNode(text) &&
        (range.startContainer !== text || range.startOffset !== text.length) &&
        (range.endContainer !== text || range.endOffset !== 0);
    });
  }
  document.addEventListener("selectionchange", () => {
    const selected = rangeTerms();
    if (selected.length) highlight(selected);
  });
  // Some embedded browsers focus the individual interactive phrases on
  // mouse-down and collapse native selection. Keep both ends in this sample.
  function textPoint(event) {
    const { clientX: x, clientY: y } = event;
    const position = document.caretPositionFromPoint?.(x, y);
    const range = position ? null : document.caretRangeFromPoint?.(x, y);
    const node = position?.offsetNode ?? range?.startContainer;
    const offset = position?.offset ?? range?.startOffset;
    if (node && target.contains(node)) return [node, offset];
    return null;
  }
  let drag;
  target.addEventListener("mousedown", event => {
    if (event.button || event.shiftKey || event.detail > 1 || event.sourceCapabilities?.firesTouchEvents) return;
    const start = textPoint(event);
    if (!start) return;
    event.preventDefault();
    window.getSelection()?.removeAllRanges();
    drag = { start, x: event.clientX, y: event.clientY };
  });
  function extend(event) {
    if (!drag) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) return;
    const end = textPoint(event);
    if (!end) return;
    drag.moved = true;
    const selection = window.getSelection();
    selection.setBaseAndExtent(...drag.start, ...end);
    const matches = rangeTerms();
    if (matches.length) highlight(matches);
  }
  window.addEventListener("mousemove", event => {
    if (drag && event.buttons === 1) extend(event);
  });
  window.addEventListener("mouseup", event => {
    if (!drag || event.button) return;
    extend(event);
    drag = null;
  });
  window.addEventListener("blur", () => { drag = null; });
  for (const term of terms) {
    const word = words.find(span => span.dataset.pair === term.dataset.pair);
    term.tabIndex = 0;
    term.setAttribute("role", "button");
    term.setAttribute("aria-label", term.textContent + " · " + word.textContent);
    term.addEventListener("click", () => {
      if (!rangeTerms().length) highlight([term]);
    });
    term.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        window.getSelection()?.removeAllRanges();
        highlight([term]);
      }
    });
  }
  highlight([get('#translation [data-pair="level"]')]);

  const steps = Array.from(document.querySelectorAll(".step"));
  const preview = get("#preview");
  const shot = get("#shot");
  const caption = get(".step-caption");
  const show = link => {
    for (const step of steps) {
      const active = step === link;
      step.classList.toggle("active", active);
      if (active) step.setAttribute("aria-current", "step");
      else step.removeAttribute("aria-current");
    }
    caption.textContent = link.querySelector(".explain").textContent;
    preview.href = link.href;
    preview.dataset.name = link.dataset.name;
    preview.setAttribute("aria-label", "放大查看" + link.dataset.name);
    shot.alt = link.dataset.name + " · " + caption.textContent;
    shot.src = link.href;
  };
  const modified = e => e.ctrlKey || e.metaKey || e.altKey || e.shiftKey;
  steps.forEach((step, index) => {
    step.addEventListener("click", e => {
      if (modified(e)) return;
      e.preventDefault();
      show(step);
    });
    step.addEventListener("keydown", e => {
      const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1, " ": 0 }[e.key];
      if (move === undefined) return;
      e.preventDefault();
      const next = steps[(index + move + steps.length) % steps.length];
      show(next);
      next.focus({ preventScroll: true });
    });
  });
  document.documentElement.classList.add("enhanced");
  show(steps[0]);
  const dialog = get("dialog");
  if (dialog?.showModal) {
    document.querySelectorAll("#preview, .open-image").forEach(link => {
      link.addEventListener("click", event => {
        if (modified(event)) return;
        event.preventDefault();
        const image = dialog.querySelector("img");
        image.src = link.href;
        image.alt = link === preview ? shot.alt : link.dataset.name;
        get("#photo-title").textContent = link.dataset.name;
        dialog.showModal();
      });
    });
    dialog.querySelector("button").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
  }
})();
