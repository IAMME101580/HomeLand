const canvas = document.querySelector("#grant-map");
const ctx = canvas.getContext("2d");
const form = document.querySelector("#signup-form");
const button = document.querySelector("#submit-button");
const statusEl = document.querySelector("#form-status");
const slides = Array.from(document.querySelectorAll(".grant-slide"));
const dots = Array.from(document.querySelectorAll(".carousel-dot"));
const previousButton = document.querySelector("#grant-prev");
const nextButton = document.querySelector("#grant-next");

let points = [];
let animationFrame;
let activeSlide = 0;

function resizeCanvas() {
  const ratio = window.devicePixelRatio || 1;
  const { width, height } = canvas.getBoundingClientRect();
  canvas.width = Math.floor(width * ratio);
  canvas.height = Math.floor(height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

  const count = Math.max(28, Math.floor((width * height) / 26000));
  points = Array.from({ length: count }, (_, index) => ({
    x: (width / count) * index + Math.random() * 38,
    y: 80 + Math.random() * Math.max(220, height - 180),
    radius: 1.5 + Math.random() * 3.8,
    speed: 0.18 + Math.random() * 0.4,
    phase: Math.random() * Math.PI * 2
  }));
}

function drawMap(time = 0) {
  const { width, height } = canvas.getBoundingClientRect();
  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = "#15261f";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "rgba(201, 147, 49, 0.18)";
  ctx.lineWidth = 1;

  points.forEach((point, index) => {
    const y = point.y + Math.sin(time * 0.001 * point.speed + point.phase) * 18;
    const x = point.x + Math.cos(time * 0.001 * point.speed + point.phase) * 8;

    for (let nextIndex = index + 1; nextIndex < points.length; nextIndex += 1) {
      const next = points[nextIndex];
      const nextY = next.y + Math.sin(time * 0.001 * next.speed + next.phase) * 18;
      const distance = Math.hypot(next.x - x, nextY - y);

      if (distance < 170) {
        ctx.globalAlpha = 1 - distance / 170;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(next.x, nextY);
        ctx.stroke();
      }
    }

    ctx.globalAlpha = 0.9;
    ctx.fillStyle = index % 5 === 0 ? "#c99331" : index % 3 === 0 ? "#748f45" : "#d8ddce";
    ctx.beginPath();
    ctx.arc(x, y, point.radius, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.globalAlpha = 1;
  ctx.fillStyle = "rgba(255, 253, 248, 0.07)";
  for (let row = 0; row < height; row += 44) {
    ctx.fillRect(0, row, width, 1);
  }

  animationFrame = requestAnimationFrame(drawMap);
}

function setStatus(message, type) {
  statusEl.textContent = message;
  statusEl.className = `form-status ${type || ""}`.trim();
}

function showSlide(index) {
  if (!slides.length) return;

  activeSlide = (index + slides.length) % slides.length;

  slides.forEach((slide, slideIndex) => {
    const isActive = slideIndex === activeSlide;
    slide.classList.toggle("is-active", isActive);
    slide.setAttribute("aria-hidden", String(!isActive));
  });

  dots.forEach((dot, dotIndex) => {
    const isActive = dotIndex === activeSlide;
    dot.classList.toggle("is-active", isActive);
    dot.setAttribute("aria-selected", String(isActive));
  });
}

previousButton?.addEventListener("click", () => {
  showSlide(activeSlide - 1);
});

nextButton?.addEventListener("click", () => {
  showSlide(activeSlide + 1);
});

dots.forEach((dot, index) => {
  dot.addEventListener("click", () => {
    showSlide(index);
  });
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  setStatus("", "");

  const formData = new FormData(form);
  const payload = {
    username: formData.get("username"),
    email: formData.get("email"),
    phone: formData.get("phone")
  };

  button.disabled = true;
  button.querySelector("span").textContent = "Submitting...";

  try {
    const response = await fetch("/api/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const result = await response.json();

    if (!response.ok && response.status !== 202) {
      throw new Error(result.message || "Submission failed.");
    }

    setStatus(result.message, "success");
    form.reset();
    window.location.href = "/success.html";
  } catch (error) {
    setStatus(error.message || "Could not submit right now.", "error");
  } finally {
    button.disabled = false;
    button.querySelector("span").textContent = "Submit Access Request";
  }
});

window.addEventListener("resize", () => {
  cancelAnimationFrame(animationFrame);
  resizeCanvas();
  drawMap();
});

resizeCanvas();
drawMap();
