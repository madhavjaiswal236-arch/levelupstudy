if (window.WP && window.WP.mergeWire && window.WP.mergeWire.init) {
  window.WP.mergeWire.init();
}
if (window.WP && window.WP.bridge && window.WP.bridge.initBeforeStart) {
  window.WP.bridge.initBeforeStart();
}
if (window.WP && window.WP.themes && window.WP.themes.init) {
  window.WP.themes.init();
}
WP.app.start();
if (window.WP && window.WP.bridge && window.WP.bridge.afterStart) {
  window.WP.bridge.afterStart();
}
