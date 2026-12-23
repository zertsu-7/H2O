(function () {
  "use strict";

  var KEY = "h2o-theme";
  var root = document.documentElement;

  function preferred() {
    try {
      var saved = localStorage.getItem(KEY);
      if (saved === "dark" || saved === "light") return saved;
    } catch (e) {}
    return window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }

  function applyChartTheme(theme) {
    if (typeof Chart === "undefined") return;
    var dark = theme === "dark";
    Chart.defaults.color = dark ? "#8b96a5" : "#6b7482";
    Chart.defaults.borderColor = dark
      ? "rgba(255,255,255,0.08)"
      : "rgba(0,0,0,0.06)";
  }

  function updateButton(button, theme) {
    var label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
    button.textContent = theme === "dark" ? "☀️" : "🌙";
    button.setAttribute("aria-label", label);
    button.title = label;
  }

  function setTheme(theme, button) {
    root.setAttribute("data-theme", theme);
    applyChartTheme(theme);
    if (button) updateButton(button, theme);
    try { localStorage.setItem(KEY, theme); } catch (e) {}
  }

  // Apply immediately to avoid a flash of the wrong theme.
  root.setAttribute("data-theme", preferred());

  document.addEventListener("DOMContentLoaded", function () {
    var theme = root.getAttribute("data-theme");
    applyChartTheme(theme);

    var topbar = document.querySelector(".topbar");
    if (!topbar) return;

    var button = document.createElement("button");
    button.type = "button";
    button.className = "theme-toggle";
    updateButton(button, theme);

    button.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      setTheme(next, button);
    });

    var actions = document.createElement("div");
    actions.className = "header-actions";

    var pill = topbar.querySelector(".connection-pill");
    if (pill) {
      pill.parentNode.insertBefore(actions, pill);
      actions.appendChild(pill);
    } else {
      topbar.appendChild(actions);
    }
    actions.appendChild(button);
  });
})();