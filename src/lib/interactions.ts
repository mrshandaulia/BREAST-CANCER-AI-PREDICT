// Efek visual global berbasis delegasi event: ripple tombol, sorotan kursor (.spot / .lens),
// dan kemiringan kartu (.stat-card). Hanya mengubah atribut/variabel CSS, tidak menyentuh state React.

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let tiltedCard: HTMLElement | null = null;

const resetTilt = () => {
  if (!tiltedCard) return;
  tiltedCard.style.setProperty("--tilt-x", "0deg");
  tiltedCard.style.setProperty("--tilt-y", "0deg");
  tiltedCard = null;
};

const handlePointerDown = (event: PointerEvent) => {
  const button = (event.target as Element | null)?.closest("button");
  if (!button || button.disabled || prefersReducedMotion()) return;
  const rect = button.getBoundingClientRect();
  button.style.setProperty("--ripple-x", `${event.clientX - rect.left}px`);
  button.style.setProperty("--ripple-y", `${event.clientY - rect.top}px`);
  button.removeAttribute("data-ripple");
  void button.offsetWidth;
  button.setAttribute("data-ripple", "");
};

const handlePointerMove = (event: PointerEvent) => {
  const target = event.target as Element | null;
  if (!target?.closest) return;

  const spot = target.closest<HTMLElement>(".spot, .lens");
  if (spot) {
    const rect = spot.getBoundingClientRect();
    spot.style.setProperty("--mx", `${event.clientX - rect.left}px`);
    spot.style.setProperty("--my", `${event.clientY - rect.top}px`);
  }

  const card = target.closest<HTMLElement>(".stat-card");
  if (card !== tiltedCard) resetTilt();
  if (!card || prefersReducedMotion()) return;
  const rect = card.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width - 0.5;
  const y = (event.clientY - rect.top) / rect.height - 0.5;
  card.style.setProperty("--tilt-x", `${(-y * 8).toFixed(2)}deg`);
  card.style.setProperty("--tilt-y", `${(x * 10).toFixed(2)}deg`);
  tiltedCard = card;
};

export function installInteractions() {
  document.addEventListener("pointerdown", handlePointerDown, { passive: true });
  document.addEventListener("pointermove", handlePointerMove, { passive: true });
  document.addEventListener("pointerleave", resetTilt);
}
