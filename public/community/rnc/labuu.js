// Shared pointer position used by the existing Find the Labuu game.
let mx = window.innerWidth / 2;
let my = window.innerHeight / 2;

const flashlight = document.getElementById("flashlight");
const dot = document.getElementById("cursor-dot");
const ring = document.getElementById("cursor-ring");
let rx = mx;
let ry = my;

document.getElementById("startLabuuButton").addEventListener("click", startLabuuGame);

document.addEventListener("pointermove", function(event) {
  mx = event.clientX;
  my = event.clientY;
  dot.style.left = mx + "px";
  dot.style.top = my + "px";
  if (document.body.classList.contains("dark-mode")) {
    flashlight.style.background = "radial-gradient(circle 220px at " + mx + "px " + my + "px, transparent 0%, transparent 38%, rgba(3,3,10,0.6) 62%, rgba(3,3,10,0.97) 90%)";
  }
});

(function animateRing() {
  rx += (mx - rx) * 0.13;
  ry += (my - ry) * 0.13;
  ring.style.left = rx + "px";
  ring.style.top = ry + "px";
  requestAnimationFrame(animateRing);
})();
