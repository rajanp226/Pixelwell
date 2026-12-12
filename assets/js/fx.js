/* Pocketnimbus: a few light touches. The heavy effects (water, cursor ring, tilt, floating shapes,
 * scroll reveals) were taken out so the site stays fast on phones and works in every browser.
 * PW.fx keeps its old names so the rest of the site can call it safely. */
(function (PW) {
  'use strict';
  PW.fx = {
    calm: true,
    observe() {},
    count(el, to) { el.textContent = Number(to).toLocaleString(); },
    words(el) { return el; },
    water() {},
  };
})(window.PW);
