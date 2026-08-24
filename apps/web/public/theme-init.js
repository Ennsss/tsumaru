(function () {
  var colors = {
    slate: "rgb(29,30,32)",
    midnight: "rgb(0,0,0)",
    dusk: "rgb(23,26,33)",
    graphite: "rgb(18,18,18)",
    plum: "rgb(28,24,29)",
    ash: "rgb(26,24,22)",
    jade: "rgb(26,30,29)",
  };
  var theme = "slate";
  try {
    var stored = localStorage.getItem("tsumaru-theme");
    if (stored && colors[stored]) theme = stored;
  } catch (_) {
    // Storage may be unavailable in private browsing modes.
  }
  document.documentElement.dataset.theme = theme;
  document.querySelector("meta[name='theme-color']").content = colors[theme];
})();
