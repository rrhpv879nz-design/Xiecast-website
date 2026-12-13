/* One place for the founders numbers, so the cap and the locked price are
 * changed once and every mention on every page follows. */
window.XieCastFounders = { cap: 100, price: 29, tier: "Level 1" };

document.addEventListener("DOMContentLoaded", function () {
  var f = window.XieCastFounders;
  document.querySelectorAll("[data-founders-cap]").forEach(function (node) {
    node.textContent = String(f.cap);
  });
  document.querySelectorAll("[data-founders-price]").forEach(function (node) {
    node.textContent = String(f.price);
  });
});
