/* Ten-row pager for live tables. Add data-paginate to the table element. */
(function () {
  "use strict";
  var PER_PAGE = 10;

  var style = document.createElement("style");
  style.textContent = ".table-pager{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center;margin:.7rem 0}.table-pager button{background:var(--panel,#10141c);color:var(--text,#e9eef5);border:1px solid var(--line,#2a303c);border-radius:8px;padding:.34rem .62rem;font:inherit;font-size:.8rem;cursor:pointer}.table-pager button[aria-current=page]{background:var(--amber,#f5b942);color:#1a1206;border-color:var(--amber,#f5b942);font-weight:700}.table-pager button[disabled]{opacity:.35;cursor:default}.table-pager .count{color:var(--muted,#8d97a8);font-size:.76rem;margin-left:.25rem}";
  document.head.appendChild(style);

  function enhance(table) {
    if (table.dataset.pagerReady === "1") return;
    var tbody = table.tBodies[0];
    if (!tbody) return;
    table.dataset.pagerReady = "1";

    var pager = document.createElement("div");
    pager.className = "table-pager";
    if (table.parentNode) table.parentNode.insertBefore(pager, table.nextSibling);

    function bodyRows() {
      return Array.prototype.slice.call(tbody.rows).filter(function (row) {
        return !row.querySelector('td[colspan]');
      });
    }

    function render() {
      var rows = bodyRows();
      var pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
      if (rows.length <= PER_PAGE) {
        rows.forEach(function (row) { row.style.display = ""; });
        pager.innerHTML = "";
        return;
      }
      var page = Math.min(Number(table.dataset.pagerPage || 1), pages);
      table.dataset.pagerPage = String(page);
      rows.forEach(function (row, index) {
        row.style.display = index >= (page - 1) * PER_PAGE && index < page * PER_PAGE ? "" : "none";
      });
      pager.innerHTML = "";
      function button(label, target, disabled, current) {
        var el = document.createElement("button");
        el.type = "button";
        el.textContent = label;
        el.disabled = !!disabled;
        if (current) el.setAttribute("aria-current", "page");
        el.addEventListener("click", function () {
          table.dataset.pagerPage = String(target);
          render();
        });
        pager.appendChild(el);
      }
      button("← Previous", page - 1, page === 1, false);
      for (var i = 1; i <= pages; i += 1) button(String(i), i, false, i === page);
      button("Next →", page + 1, page === pages, false);
      var count = document.createElement("span");
      count.className = "count";
      count.textContent = rows.length + " rows · page " + page + " of " + pages;
      pager.appendChild(count);
    }

    var observer = new MutationObserver(function () {
      table.dataset.pagerPage = "1";
      render();
    });
    observer.observe(tbody, { childList: true });
    table._pagerRender = render;
    render();
  }

  function scan() {
    document.querySelectorAll("table").forEach(enhance);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan);
  else scan();
  var bodyObserver = new MutationObserver(function () { scan(); });
  bodyObserver.observe(document.documentElement, { childList: true, subtree: true });
  window.XIE_TABLE_PAGER = { scan: scan };
})();
