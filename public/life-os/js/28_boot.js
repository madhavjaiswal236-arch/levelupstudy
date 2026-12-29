if (window.WP && window.WP.bridge && window.WP.bridge.initBeforeStart) {
  window.WP.bridge.initBeforeStart();
}
WP.app.start();
if (window.WP && window.WP.bridge && window.WP.bridge.afterStart) {
  window.WP.bridge.afterStart();
}
