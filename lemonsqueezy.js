/* Wire a checkout button to Lemon Squeezy.
 *
 * A button marked data-checkout-product="membership" is enabled only when all
 * of these are true: the paid gate says the visitor's country may buy, the
 * config file says live, and a checkout URL is present. Otherwise the button
 * stays inert and the page keeps its "tell me when it opens" link.
 */
(function () {
  var config = null;
  var failed = false;

  function load() {
    fetch("data/lemonsqueezy.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (data) {
        config = data;
        paint();
      })
      .catch(function () {
        failed = true;
        paint();
      });
  }

  function ready(product) {
    if (failed || !config || !config.live) return null;
    var entry = (config.products || {})[product];
    if (!entry || !entry.checkout_url) return null;
    return entry.checkout_url;
  }

  function paint() {
    var buttons = document.querySelectorAll("[data-checkout-product]");
    var paid = document.body.getAttribute("data-paid") === "yes";
    for (var i = 0; i < buttons.length; i++) {
      var button = buttons[i];
      var url = ready(button.getAttribute("data-checkout-product"));
      if (paid && url) {
        button.setAttribute("href", url);
        button.removeAttribute("aria-disabled");
        button.removeAttribute("tabindex");
        button.setAttribute("rel", "noopener");
        button.setAttribute("data-checkout", "live");
        var note = document.getElementById("join-note");
        if (note) note.textContent = "You will be taken to Lemon Squeezy, the seller of record. They take the card, handle the tax and email your receipt. No card is charged before 24 December 2026.";
      } else {
        button.setAttribute("href", "#join-notify");
        button.setAttribute("aria-disabled", "true");
        button.setAttribute("data-checkout", paid ? "unconfigured" : "market-closed");
      }
    }
  }

  document.addEventListener("DOMContentLoaded", load);
  if (document.readyState !== "loading") load();

  /* The market gate writes data-paid after a fetch, so watch for it. */
  new MutationObserver(paint).observe(document.body, {
    attributes: true,
    attributeFilter: ["data-paid"]
  });
})();
