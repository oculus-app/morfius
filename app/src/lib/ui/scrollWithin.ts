/**
 * Puts `el` in the middle of its nearest vertically scrolling ancestor,
 * moving that ancestor only. `scrollIntoView` also scrolls every
 * `overflow: hidden` ancestor, which slides the app shell up under the
 * window (docs/ui.md). The rects' scale against layout pixels is measured,
 * so page zoom cannot skew the distance.
 */
export function centreInScroller(el: HTMLElement): void {
  let scroller = el.parentElement;
  while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
  if (!scroller) return;
  const box = scroller.getBoundingClientRect();
  const row = el.getBoundingClientRect();
  const scale = scroller.offsetHeight > 0 ? box.height / scroller.offsetHeight : 1;
  scroller.scrollTop += (row.top + row.height / 2 - (box.top + box.height / 2)) / (scale || 1);
}

/**
 * Scrolls `el`'s nearest scroller the least that shows all of `el`, moving
 * that scroller only. `top` is how much of the scroller's top is covered (a
 * sticky band over the rows), so a row is not revealed under it.
 */
export function revealInScroller(el: HTMLElement, top = 0): void {
  let scroller = el.parentElement;
  while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
  if (!scroller) return;
  const box = scroller.getBoundingClientRect();
  const row = el.getBoundingClientRect();
  const scale = (scroller.offsetHeight > 0 ? box.height / scroller.offsetHeight : 1) || 1;
  const over = row.top - (box.top + top * scale);
  const under = row.top + row.height - (box.top + box.height);
  if (over < 0) scroller.scrollTop += over / scale;
  else if (under > 0) scroller.scrollTop += under / scale;
}

/**
 * Scrolls the sideways `scroller` the least that shows all of `el`, moving
 * that scroller only. `edge` keeps that much of each end clear, so `el` stops
 * outside a scroll fade's ramp.
 */
export function revealSideways(scroller: HTMLElement, el: HTMLElement, edge = 0): void {
  const box = scroller.getBoundingClientRect();
  const item = el.getBoundingClientRect();
  const scale = (scroller.offsetWidth > 0 ? box.width / scroller.offsetWidth : 1) || 1;
  const before = item.left - (box.left + edge * scale);
  const after = item.right - (box.right - edge * scale);
  if (before < 0) scroller.scrollLeft += before / scale;
  else if (after > 0) scroller.scrollLeft += after / scale;
}
