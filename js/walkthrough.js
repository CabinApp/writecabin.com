const FRAME_RATE = 30;
const LAST_FRAME = 359;
const PHASE_STARTS = [0, 78, 196, 327];
const PROMPTS = ["Scroll to approach", "Scroll to approach", "Scroll to enter", "Scroll to the workspace"];
const AVC = { type: "video/mp4", extension: "mp4" };
const VP9 = { type: 'video/webm; codecs="vp09.02.40.10"', extension: "webm" };
const MOTION_SOURCE = "/assets/cinematic/lake-arrival-motion.mp4?v=stream";

function removeSource(video) {
  if (!video.hasAttribute("src")) return;
  video.removeAttribute("src");
  video.load();
}

function loadSource(video, source) {
  video.preload = "auto";
  video.src = source;
  video.load();
}

function frameTime(frame) {
  return frame === 0 ? 0 : (frame + 0.125) / FRAME_RATE;
}

function bufferedThrough(video, time) {
  const ranges = video.buffered;
  for (let index = 0; index < ranges.length; index += 1) {
    if (ranges.start(index) <= time && ranges.end(index) > time) return true;
  }
  return false;
}

function clipBuffered(video) {
  return Number.isFinite(video.duration) && video.buffered.length === 1 &&
    video.buffered.start(0) < 0.05 && video.buffered.end(0) >= video.duration - 0.05;
}

function seekFrame(video, frame) {
  if (video.seeking || !Number.isFinite(video.duration)) return false;
  const time = Math.min(frameTime(frame), video.duration - 0.01);
  if (Math.abs(time - video.currentTime) >= 0.5 / FRAME_RATE) {
    video.currentTime = time;
    return false;
  }
  return video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
}

export function mount(scope) {
  const journey = document.querySelector("[data-refuge-journey]");
  if (!journey) return;

  const stage = journey.querySelector(".refuge-stage");
  const poster = journey.querySelector(".refuge-fallback img");
  const motion = journey.querySelector("[data-refuge-motion]");
  const detail = journey.querySelector("[data-refuge-video]");
  const captions = [...journey.querySelectorAll("[data-walk-copy]")];
  const prompt = journey.querySelector("[data-refuge-prompt]");
  const track = journey.querySelector(".refuge-track i");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const narrow = matchMedia("(max-width: 760px), (max-width: 900px) and (orientation: portrait)");
  const connection = navigator.connection;
  const forcedStatic = new URLSearchParams(location.search).has("reduced-motion");
  const preference = narrow.matches ? [AVC, VP9] : [VP9, AVC];
  const formats = preference.filter(({ type }) => detail.canPlayType(type));
  const { requestAnimationFrame, cancelAnimationFrame, setTimeout, clearTimeout } = scope.env;
  let scheduled = 0;
  let idleTimer = 0;
  let scrolling = false;
  let candidate = 0;
  let phase = 0;
  let displayed = null;
  let motionAvailable = Boolean(motion.canPlayType(AVC.type));

  function updateCaption(frame) {
    const boundary = PHASE_STARTS.findIndex(start => frame < start);
    const next = boundary === -1 ? PHASE_STARTS.length - 1 : boundary - 1;
    if (phase === next) return;
    captions[phase].hidden = true;
    captions[next].hidden = false;
    phase = next;
  }

  function show(video, frame) {
    if (displayed !== video) {
      displayed?.classList.remove("is-current");
      video?.classList.add("is-current");
      displayed = video;
    }
    updateCaption(frame);
    prompt.textContent = PROMPTS[phase];
  }

  function render() {
    scheduled = 0;
    if (document.hidden || !journey.classList.contains("is-live")) return;

    const bounds = journey.getBoundingClientRect();
    if (bounds.top >= innerHeight || bounds.bottom <= 0) return;
    const travel = Math.max(1, journey.offsetHeight - stage.offsetHeight);
    const progress = Math.max(0, Math.min(1, -bounds.top / travel));
    const frame = Math.round(progress * LAST_FRAME);
    track.style.transform = "scaleX(" + progress + ")";

    // Warm the compact track once the poster is available. Keep the sharp
    // poster at the opening position while the visitor is still reading.
    if (motionAvailable && !motion.hasAttribute("src") && (frame > 0 || poster.naturalWidth > 0)) {
      loadSource(motion, MOTION_SOURCE);
    }
    if (frame === 0) {
      show(null, 0);
      return;
    }

    // Finish the motion download before starting HD. While scrolling, only
    // seek HD inside buffered data so the compact track can keep up.
    const format = formats[candidate];
    if (format && !detail.hasAttribute("src") && (!motionAvailable || clipBuffered(motion))) {
      const size = narrow.matches ? "mobile" : "desktop";
      loadSource(detail, "/assets/cinematic/lake-arrival-" + size + "." + format.extension + "?v=hd");
    }

    const detailBuffered = clipBuffered(detail);
    const detailCoversFrame = detailBuffered || bufferedThrough(detail, frameTime(frame));
    if ((!motionAvailable || detailCoversFrame || !scrolling) && seekFrame(detail, frame)) {
      show(detail, frame);
    } else if (motionAvailable && !detailBuffered && seekFrame(motion, frame)) {
      show(motion, frame);
    } else if (!displayed) {
      prompt.textContent = "Loading the journey…";
    }
  }

  function schedule() {
    if (!scheduled) scheduled = requestAnimationFrame(render);
  }

  function syncMotion() {
    const playable = motionAvailable || candidate < formats.length;
    const live = !forcedStatic && !reduced.matches && !connection?.saveData && playable;
    const wasLive = journey.classList.contains("is-live");
    const bounds = journey.getBoundingClientRect();
    journey.classList.toggle("is-live", live);
    journey.classList.toggle("is-static", !live);
    if (live) {
      schedule();
    } else {
      show(null, 0);
      removeSource(motion);
      removeSource(detail);
      if (wasLive && bounds.top < 0 && bounds.bottom > innerHeight) {
        window.scrollTo({ top: window.scrollY + bounds.top, behavior: "instant" });
      }
    }
    if (live !== wasLive) window.ScrollTrigger?.refresh();
  }

  scope.listen(window, "scroll", () => {
    if (!journey.classList.contains("is-live")) return;
    scrolling = true;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      // After a pause, request the exact HD position in the background.
      scrolling = false;
      schedule();
    }, 180);
    schedule();
  }, { passive: true });
  scope.listen(window, "resize", schedule);
  scope.listen(document, "visibilitychange", schedule);
  scope.listen(poster, "load", schedule);
  scope.listen(reduced, "change", syncMotion);
  if (connection?.addEventListener) scope.listen(connection, "change", syncMotion);

  for (const video of [motion, detail]) {
    for (const event of ["loadedmetadata", "loadeddata", "seeked", "progress", "canplaythrough"]) {
      scope.listen(video, event, schedule);
    }
    scope.listen(video, "error", () => {
      if (!video.hasAttribute("src") || !journey.classList.contains("is-live")) return;
      if (displayed === video) show(null, 0);
      removeSource(video);
      if (video === motion) motionAvailable = false;
      else candidate += 1;
      syncMotion();
    });
  }

  scope.onCleanup(() => {
    cancelAnimationFrame(scheduled);
    removeSource(motion);
    removeSource(detail);
  });
  syncMotion();
}
