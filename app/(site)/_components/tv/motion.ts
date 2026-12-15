import { presets } from "./geometry";
import { createRenderer } from "./renderer";
import { camera } from "./studio";

// Pause one animation per layer and update its transform in lockstep with
// the WebGL camera. The screen remains selectable, accessible HTML.
function layer(element: HTMLElement) {
  const effect = new KeyframeEffect(element, [], { duration: 1, fill: "both" });
  const animation = new Animation(effect);
  return {
    set(transform: string) {
      if (transform === "none") return animation.cancel();
      effect.setKeyframes([{ transform }]);
      if (animation.currentTime === null) animation.currentTime = 1;
    },
    dispose() { animation.cancel(); },
  };
}

export function mountTelevision(
  stage: HTMLElement, canvas: HTMLCanvasElement, face: HTMLElement, shadow: HTMLElement,
  initialLamps: number,
) {
  let renderer = createRenderer(canvas);
  if (!renderer) return;
  const front = layer(face);
  const floor = layer(shadow);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let lamps = initialLamps;
  const keys = new Float32Array(presets.map((_, i) => Number(Boolean(lamps & (1 << i)))));
  const buttons = Array.from(face.querySelectorAll('[role="tab"]'));
  let hover = -1;
  let width = stage.clientWidth;
  let frame = 0;
  let last = 0;
  let yaw = reduce.matches ? 0 : -.37;
  let pitch = reduce.matches ? 0 : -.105;
  let targetYaw = 0;
  let targetPitch = 0;
  let downAt = -Infinity;
  let changeAt = -Infinity;
  let direction = 1;
  let drag: { id: number; x: number; y: number; yaw: number; pitch: number } | null = null;

  function draw(time: number) {
    frame = 0;
    if (!renderer || document.hidden || !width) return;
    const elapsed = last ? time - last : 16;
    const step = 1 - Math.exp(-elapsed / (drag ? 45 : 108));
    last = time;
    yaw += (targetYaw - yaw) * step;
    pitch += (targetPitch - pitch) * step;
    if (Math.abs(targetYaw - yaw) < .0003) yaw = targetYaw;
    if (Math.abs(targetPitch - pitch) < .0003) pitch = targetPitch;
    const travel = Math.max(0, time - downAt) / 185;
    const press = travel < 1 && !reduce.matches ? Math.sin(Math.PI * travel) : 0;
    const progress = Math.min(1, Math.max(0, time - changeAt) / 460);
    const turn = reduce.matches || drag ? 0 : direction * Math.sin(progress * Math.PI) * (1 - progress) * .22;
    const angle = yaw + turn;
    const unit = width / 900;
    const pivot = camera.pivot * unit;
    // Let the old key spring back as the new one latches. Rapid changes
    // start from the current depths, without queuing up more animations.
    const spring = reduce.matches ? 1 : 1 - Math.exp(-elapsed / 43);
    let moving = false;
    for (let i = 0; i < keys.length; i++) {
      const target = lamps & (1 << i) ? 1 : i === hover ? -.16 : 0;
      keys[i] += (target - keys[i]) * spring;
      if (Math.abs(target - keys[i]) < .005) keys[i] = target;
      else moving = true;
    }
    renderer.render(width, angle, pitch, lamps, press, keys);
    const projection = `perspective(${camera.distance * unit}px) translateZ(${-pivot}px) rotateY(${angle}rad) rotateX(${pitch}rad) translateZ(${pivot}px)`;
    front.set(angle || pitch ? projection : "none");
    floor.set(angle ? `translateX(${Math.sin(angle) * -4}%) scaleX(${Math.cos(angle * .75)})` : "none");
    if (!stage.dataset.rendered) stage.dataset.rendered = "true";
    if (moving || yaw !== targetYaw || pitch !== targetPitch || (!reduce.matches && (travel < 1 || progress < 1))) schedule();
    else last = 0;
  }
  function schedule() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function reset() {
    drag = null;
    hover = -1;
    targetYaw = targetPitch = 0;
    if (reduce.matches) yaw = pitch = 0;
    schedule();
  }
  function down(e: PointerEvent) {
    if (!e.isPrimary || e.button !== 0 || reduce.matches) return;
    if (e.target instanceof Element && e.target.closest("a,button,[data-on=true]")) return;
    stage.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw, pitch };
  }
  function move(e: PointerEvent) {
    if (!e.isPrimary || reduce.matches) return;
    if (drag) {
      if (e.pointerId !== drag.id) return;
      targetYaw = Math.max(-.69, Math.min(.69, drag.yaw + (e.clientX - drag.x) * 1.8 / width));
      targetPitch = Math.max(-.26, Math.min(.26, drag.pitch - (e.clientY - drag.y) / width));
    } else {
      if (e.pointerType !== "mouse" || e.buttons) return;
      const box = stage.getBoundingClientRect();
      targetYaw = ((e.clientX - box.left) / box.width - .5) * .21;
      targetPitch = (.5 - (e.clientY - box.top) / box.height) * .14;
    }
    schedule();
  }
  function leave() {
    if (!drag) reset();
  }
  function previewKey(event: PointerEvent) {
    if (event.pointerType !== "mouse" || reduce.matches || drag) return;
    const next = buttons.indexOf(event.target as Element);
    if (next !== hover) {
      hover = next;
      schedule();
    }
  }
  function pushButton(event: MouseEvent) {
    if (event.target instanceof Element && event.target.closest('[data-variant="power"]')) {
      downAt = performance.now();
      schedule();
    }
  }
  function lost(event: Event) {
    event.preventDefault();
    renderer = null;
    delete stage.dataset.rendered;
    front.set("none");
    floor.set("none");
  }
  function restore() {
    renderer = createRenderer(canvas);
    reset();
  }
  const resize = new ResizeObserver(([entry]) => {
    width = entry.contentRect.width;
    schedule();
  });
  resize.observe(stage);
  const listeners = new AbortController();
  const { signal } = listeners;
  canvas.addEventListener("webglcontextlost", lost, { signal });
  canvas.addEventListener("webglcontextrestored", restore, { signal });
  document.addEventListener("visibilitychange", reset, { signal });
  reduce.addEventListener("change", reset, { signal });
  stage.addEventListener("pointerdown", down, { signal });
  stage.addEventListener("pointerover", previewKey, { signal });
  stage.addEventListener("pointermove", move, { signal });
  stage.addEventListener("pointerleave", leave, { signal });
  stage.addEventListener("click", pushButton, { signal });
  stage.addEventListener("lostpointercapture", reset, { signal });
  schedule();

  return {
    tune(next: number) {
      if (next === lamps) return;
      // Only a single lit indicator represents a channel. During the boot
      // sequence, lamp changes alone should not move the cabinet.
      const channel = (mask: number) => mask !== 0 && (mask & (mask - 1)) === 0;
      if (channel(next) && channel(lamps)) {
        changeAt = performance.now();
        direction = next > lamps ? 1 : -1;
      }
      lamps = next;
      schedule();
    },
    dispose() {
      listeners.abort();
      cancelAnimationFrame(frame);
      resize.disconnect();
      renderer?.dispose();
      front.dispose();
      floor.dispose();
      delete stage.dataset.rendered;
    },
  };
}
