/* Runs before first paint so the saved theme never flashes. */
try {
  var stored = localStorage.getItem("cue-theme");
  var dark = stored ? stored === "dark" : true;
  document.documentElement.classList.toggle("dark", dark);
} catch (error) {
  /* Storage can be blocked; keep the dark default from the HTML. */
}
