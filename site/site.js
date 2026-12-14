import { toast } from "https://ui-sdk.dev/web@0.1.0-beta.25/toast.js";

document.documentElement.classList.add("js");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Blocks fade in as they scroll into view.
const appear = new IntersectionObserver(
  (entries) => entries.forEach((e) => e.isIntersecting && (e.target.classList.add("in"), appear.unobserve(e.target))),
  { threshold: 0.15 },
);
document.querySelectorAll(".reveal").forEach((el) => appear.observe(el));

// The three bars drift slowly about any section with data-drift.
const colors = ["#7c6cf5", "#c4a5f7", "#4fe3a5", "#a3a3a8"];
const marks = [];
document.querySelectorAll("[data-drift]").forEach((section) => {
  const layer = document.createElement("div");
  layer.className = "drift";
  layer.setAttribute("aria-hidden", "true");
  section.prepend(layer);
  for (let i = 0; i < Number(section.dataset.drift); i++) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const size = 12 + Math.random() * 12;
    svg.setAttribute("width", size);
    svg.setAttribute("height", size);
    svg.setAttribute("viewBox", "0 0 26 24");
    svg.innerHTML = '<rect width="26" height="6" rx="3"/><rect y="9" width="18" height="6" rx="3"/><rect y="18" width="10" height="6" rx="3"/>';
    svg.style.fill = colors[i % colors.length];
    svg.style.opacity = 0.2 + Math.random() * 0.45;
    layer.append(svg);
    marks.push({
      svg,
      layer,
      x: Math.random(),
      y: Math.random(),
      dx: (Math.random() - 0.5) * 0.00011,
      dy: (Math.random() - 0.5) * 0.00011,
      r: Math.random() * 360,
      dr: (Math.random() - 0.5) * 0.02,
    });
  }
});
let last;
const move = (time) => {
  const dt = Math.min(64, time - (last ?? time));
  last = time;
  for (const m of marks) {
    m.x = (m.x + m.dx * dt + 1) % 1;
    m.y = (m.y + m.dy * dt + 1) % 1;
    m.r += m.dr * dt;
    m.svg.style.transform = `translate(${m.x * m.layer.clientWidth}px, ${m.y * m.layer.clientHeight}px) rotate(${m.r}deg)`;
  }
  if (!still) requestAnimationFrame(move);
};
requestAnimationFrame(move);

const prompt = "Set up Storyview for me: read https://poko18.github.io/storyview/setup.md and follow it.";
document.querySelectorAll("[data-copy-prompt]").forEach((button) =>
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      toast("Copied the setup prompt", { description: "Paste it into your coding agent." });
    } catch {
      toast("Copy this into your coding agent", { description: prompt });
    }
  }),
);

document.querySelectorAll(".walk").forEach((walk) => {
  const steps = [...walk.querySelectorAll("li")];
  const shots = [...walk.querySelectorAll(".shots img")];
  const show = (n) => {
    steps.forEach((li, i) => li.classList.toggle("on", i === n));
    shots.forEach((img, i) => {
      img.classList.toggle("on", i === n);
      img.classList.toggle("past", i < n);
      img.style.setProperty("--pos", i - n);
    });
  };
  show(0);
  const watch = new IntersectionObserver(
    (entries) => entries.forEach((e) => e.isIntersecting && show(steps.indexOf(e.target))),
    { rootMargin: "-45% 0px -45% 0px" },
  );
  steps.forEach((li) => watch.observe(li));
});

// Hovering a grainy heading brings it into focus.
const filter = document.getElementById("fuzz-hero");
const knobs = {
  blur: [filter.querySelector("feGaussianBlur"), "stdDeviation"],
  scale: [filter.querySelector("feDisplacementMap"), "scale"],
  sharp: [filter.querySelector("feFuncA"), "slope"],
};
const rest = { blur: 4, scale: 11, sharp: 0 };
const focus = { blur: 0, scale: 0, sharp: 1 };
const now = { ...rest };
let target = rest;
const ease = () => {
  let moving = false;
  for (const key in knobs) {
    now[key] += (target[key] - now[key]) * 0.12;
    if (Math.abs(target[key] - now[key]) > 0.01) moving = true;
    else now[key] = target[key];
    knobs[key][0].setAttribute(knobs[key][1], now[key].toFixed(2));
  }
  if (moving) requestAnimationFrame(ease);
};
document.querySelectorAll(".fuzzy-hero").forEach((el) => {
  el.addEventListener("pointerenter", () => ((target = focus), requestAnimationFrame(ease)));
  el.addEventListener("pointerleave", () => ((target = rest), requestAnimationFrame(ease)));
});

// The grain moves by a new noise seed every 70ms. A timer, not SMIL: SMIL redraws the filter every frame.
// It runs only while a grainy heading is on screen.
const noise = document.querySelectorAll("feTurbulence");
const seeds = [4, 17, 9, 23, 31];
let step = 0;
let timer = 0;
const seen = new Set();
const sync = () => {
  clearInterval(timer);
  if (!still && seen.size) timer = setInterval(() => noise.forEach((t) => t.setAttribute("seed", seeds[step++ % seeds.length])), 70);
};
const onScreen = new IntersectionObserver((entries) => {
  entries.forEach((e) => (e.isIntersecting ? seen.add(e.target) : seen.delete(e.target)));
  sync();
});
document.querySelectorAll(".fuzzy-hero").forEach((el) => onScreen.observe(el));

// The arrow centers the laptop and its caption, or puts the caption under the header when both don't fit.
document.querySelector(".down").addEventListener("click", (e) => {
  e.preventDefault();
  const shot = document.getElementById("track");
  let top = -Math.max(72, (innerHeight - shot.offsetHeight) / 2);
  // offsetTop, not the rect: the rise animation transforms the laptop until it is in view.
  for (let el = shot; el; el = el.offsetParent) top += el.offsetTop;
  scrollTo({ top, behavior: still ? "auto" : "smooth" });
});
