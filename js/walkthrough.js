const FRAME_RATE = 30;
const LAST_FRAME = 359;
const PHASE_STARTS = [0, 78, 196, 327];
const PROMPTS = ["Scroll to approach", "Scroll to approach", "Scroll to enter", "Scroll to the workspace"];
const AVC = { type: "video/mp4", extension: "mp4" };
const VP9 = { type: 'video/webm; codecs="vp09.02.40.10"', extension: "webm" };

export function mount(scope) {
  const journey = document.querySelector("[data-refuge-journey]");
  if (!journey) return;

  const stage = journey.querySelector(".refuge-stage");
  const video = journey.querySelector("[data-refuge-video]");
  const captions = [...journey.querySelectorAll("[data-walk-copy]")];
  const prompt = journey.querySelector("[data-refuge-prompt]");
  const track = journey.querySelector(".refuge-track i");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const narrow = matchMedia("(max-width: 760px), (max-width: 900px) and (orientation: portrait)");
  const connection = navigator.connection;
  const forcedStatic = new URLSearchParams(location.search).has("reduced-motion");
  const preference = narrow.matches ? [AVC, VP9] : [VP9, AVC];
  const formats = preference.filter(({ type }) => video.canPlayType(type));
  const { requestAnimationFrame, cancelAnimationFrame } = scope.env;
  let scheduled = 0;
  let candidate = 0;
  let phase = 0;
  let unavailable = false;

  function updateCaption(frame) {
    const boundary = PHASE_STARTS.findIndex(start => frame < start);
    const next = boundary === -1 ? PHASE_STARTS.length - 1 : boundary - 1;
    if (phase === next) return;
    captions[phase].hidden = true;
    captions[next].hidden = false;
    phase = next;
    prompt.textContent = PROMPTS[phase];
  }

  function removeSource() {
    if (!video.hasAttribute("src")) return;
    video.removeAttribute("src");
    video.load();
  }

  function selectSource() {
    const format = formats[candidate];
    if (!format) {
      unavailable = true;
      syncMotion();
      return;
    }
    const size = narrow.matches ? "mobile" : "desktop";
    video.preload = "auto";
    video.src = `/assets/cinematic/lake-arrival-${size}.${format.extension}?v=hd`;
    video.load();
  }

  function render() {
    scheduled = 0;
    if (document.hidden || !journey.classList.contains("is-live")) return;

    const bounds = journey.getBoundingClientRect();
    if (bounds.top >= innerHeight || bounds.bottom <= 0) return;
    const travel = Math.max(1, journey.offsetHeight - stage.offsetHeight);
    const progress = Math.max(0, Math.min(1, -bounds.top / travel));
    const frame = Math.round(progress * LAST_FRAME);
    track.style.transform = `scaleX(${progress})`;

    if (!video.hasAttribute("src") && frame > 0) {
      prompt.textContent = "Loading the journey…";
      selectSource();
    }

    if (video.seeking || !Number.isFinite(video.duration)) return;
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      if (!journey.classList.contains("is-rendered")) {
        journey.classList.add("is-rendered");
        prompt.textContent = PROMPTS[phase];
      }
      updateCaption(Math.min(LAST_FRAME, Math.floor(video.currentTime * FRAME_RATE + 0.01)));
    }

    // Target the inside of the frame. Keep one seek in flight and use the latest
    // scroll position when it completes, including when the visitor reverses.
    const time = frame === 0 ? 0 : Math.min((frame + 0.125) / FRAME_RATE, video.duration - 0.01);
    if (Math.abs(time - video.currentTime) >= 0.5 / FRAME_RATE) {
      video.currentTime = time;
    }
  }

  function schedule() {
    if (!scheduled) scheduled = requestAnimationFrame(render);
  }

  function syncMotion() {
    const live = !forcedStatic && !reduced.matches && !connection?.saveData && formats.length > 0 && !unavailable;
    const wasLive = journey.classList.contains("is-live");
    const bounds = journey.getBoundingClientRect();
    journey.classList.toggle("is-live", live);
    journey.classList.toggle("is-static", !live);
    if (!live) {
      removeSource();
      journey.classList.remove("is-rendered");
      updateCaption(0);
      if (wasLive && bounds.top < 0 && bounds.bottom > innerHeight) {
        window.scrollTo({ top: window.scrollY + bounds.top, behavior: "instant" });
      }
    } else {
      prompt.textContent = PROMPTS[phase];
      schedule();
    }
    if (live !== wasLive) window.ScrollTrigger?.refresh();
  }

  scope.listen(window, "scroll", schedule, { passive: true });
  scope.listen(window, "resize", schedule);
  scope.listen(document, "visibilitychange", schedule);
  scope.listen(reduced, "change", syncMotion);
  if (connection?.addEventListener) scope.listen(connection, "change", syncMotion);
  for (const event of ["loadedmetadata", "loadeddata", "seeked"]) {
    scope.listen(video, event, schedule);
  }
  scope.listen(video, "error", () => {
    if (!video.hasAttribute("src") || !journey.classList.contains("is-live")) return;
    journey.classList.remove("is-rendered");
    updateCaption(0);
    candidate += 1;
    selectSource();
  });

  scope.onCleanup(() => {
    cancelAnimationFrame(scheduled);
    removeSource();
  });
  syncMotion();
}
