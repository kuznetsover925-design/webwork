"use strict";

const signalLabels = {
  videoStarted: "Відео запущено",
  audioStarted: "Аудіо запущено",
  copied: "Текст скопійовано",
  located: "Координати отримано",
  locationDenied: "Дозвіл на геолокацію відхилено",
  notificationDenied: "Дозвіл на сповіщення відхилено",
  notificationDismissed: "Дозвіл на сповіщення не надано",
  notificationShown: "Браузер показав сповіщення",
  notificationQueued: "Сповіщення передано системі",
  liftArrived: "Ліфт прибув на перший поверх",
};

function initJournal() {
  const log = document.getElementById("signal-log");
  const empty = document.getElementById("log-empty");
  const clear = document.getElementById("clear-log");
  clear.addEventListener("click", () => {
    log.replaceChildren();
    empty.hidden = false;
    clear.disabled = true;
  });

  // Лише фіксовані підписи, без тексту з буфера чи координат.
  return function addSignal(key) {
    const entry = document.createElement("li");
    entry.textContent = signalLabels[key];
    log.prepend(entry);
    if (log.children.length > 4) log.lastElementChild.remove();
    empty.hidden = true;
    clear.disabled = false;
  };
}

function flashEffect(effect) {
  effect.classList.remove("is-active");
  // Прочитати розмір, щоб CSS міг запустити ту саму анімацію повторно.
  void effect.offsetWidth;
  effect.classList.add("is-active");
}

function initInterfaceSound() {
  const toggle = document.getElementById("sound-toggle");
  if (!toggle) return;

  const status = document.getElementById("sound-status");
  const cue = document.getElementById("interface-cue");
  cue.volume = 0.45;
  toggle.disabled = false;
  toggle.closest(".sound-panel").hidden = false;

  toggle.addEventListener("click", () => {
    const enabled = toggle.getAttribute("aria-pressed") === "false";
    toggle.setAttribute("aria-pressed", String(enabled));
    status.textContent = "";
    if (!enabled) cue.pause();
  });

  return async function playCopyCue() {
    if (toggle.getAttribute("aria-pressed") !== "true") return;

    try {
      cue.currentTime = 0;
      await cue.play();
      status.textContent = "";
    } catch (error) {
      if (error.name !== "AbortError") status.textContent = "Браузеру не вдалося відтворити сигнал.";
    }
  };
}

function initPlayer(player) {
  const media = player.querySelector("video, audio");
  const play = player.querySelector("[data-play]");
  const pause = player.querySelector("[data-pause]");
  const mute = player.querySelector("[data-mute]");
  const status = player.querySelector("[data-player-status]");
  const cover = player.querySelector(".cover-play");
  const waveform = player.querySelector(".waveform");
  player.querySelector(".player-buttons").hidden = false;
  player.querySelector(".playback-readout").hidden = false;
  if (waveform) {
    media.addEventListener("timeupdate", () => {
      const progress = media.duration ? media.currentTime / media.duration : 0;
      waveform.style.setProperty("--played", progress * 100 + "%");
    });
  }
  let playbackFailed = false;
  let isPlaying = false;
  let loggedRun = false;

  function updatePlayerStatus() {
    const silent = media.muted || media.volume === 0;
    mute.querySelector("span").textContent = silent ? "Unmute" : "Mute";
    mute.classList.toggle("is-muted", silent);
    player.classList.toggle("is-playing", isPlaying);
    let playback = "Готово до відтворення";
    if (media.error) {
      playback = "Медіафайл не завантажився.";
    } else if (playbackFailed) {
      playback = "Не вдалося почати відтворення.";
    } else if (media.ended) {
      playback = "Відтворення завершено";
    } else if (isPlaying) {
      playback = "Відтворюється";
    } else if (!media.paused) {
      playback = "Медіа завантажується…";
    } else if (media.currentTime > 0) {
      playback = "На паузі";
    }
    const message = playback + (silent && !playbackFailed && !media.error ? " · Без звуку" : "");
    if (status.textContent !== message) status.textContent = message;
  }

  async function startPlayback() {
    playbackFailed = false;
    try {
      await media.play();
    } catch (error) {
      // Пауза може перервати play(), який ще очікує, без помилки медіа.
      playbackFailed = error.name !== "AbortError" && media.paused;
    }
    updatePlayerStatus();
  }

  play.addEventListener("click", startPlayback);
  if (cover && !media.error && media.paused) {
    media.controls = false;
    cover.hidden = false;
    cover.addEventListener("click", startPlayback);
  }

  function showNativeControls() {
    if (!cover || cover.hidden) return;
    media.controls = true;
    if (document.activeElement === cover) media.focus({ preventScroll: true });
    cover.hidden = true;
  }

  pause.addEventListener("click", () => media.pause());

  mute.addEventListener("click", () => {
    const silent = media.muted || media.volume === 0;
    if (media.volume === 0) media.volume = 0.7;
    media.muted = !silent;
  });

  // Події медіа спрацьовують і для штатних кнопок браузера.
  media.addEventListener("playing", () => {
    if (media.paused) return;
    isPlaying = true;
    playbackFailed = false;
    player.classList.add("has-played");
    if (!loggedRun) {
      addSignal(player.dataset.player === "video" ? "videoStarted" : "audioStarted");
      loggedRun = true;
    }
    updatePlayerStatus();
  });

  for (const event of ["pause", "ended", "error"]) {
    media.addEventListener(event, () => {
      isPlaying = false;
      loggedRun = false;
      updatePlayerStatus();
    });
  }

  media.addEventListener("waiting", () => {
    isPlaying = false;
    updatePlayerStatus();
  });
  media.addEventListener("error", showNativeControls);
  media.addEventListener("play", () => {
    showNativeControls();
    if (!media.paused) {
      for (const other of document.querySelectorAll("[data-player] :is(video, audio)")) {
        if (other !== media) other.pause();
      }
    }
    updatePlayerStatus();
  });
  media.addEventListener("volumechange", updatePlayerStatus);
  updatePlayerStatus();
}

function initClipboard(playCopyCue) {
  const button = document.getElementById("copy-text-button");
  if (!button) return;

  const input = document.getElementById("copy-text");
  const status = document.getElementById("copy-status");
  const effect = document.getElementById("copy-effect");

  button.addEventListener("click", async () => {
    if (button.hasAttribute("aria-disabled")) return;
    effect.classList.remove("is-active");
    if (!window.isSecureContext || !navigator.clipboard?.writeText) {
      status.textContent = "Буфер обміну недоступний. Спробуй localhost або HTTPS.";
      return;
    }
    const text = input.value;
    if (!text.trim()) {
      status.textContent = "Введи текст для копіювання.";
      return;
    }

    button.setAttribute("aria-disabled", "true");
    status.textContent = "Копіюємо…";
    try {
      await navigator.clipboard.writeText(text);
      if (text !== input.value) return;
      status.textContent = "Текст скопійовано.";
      addSignal("copied");
      flashEffect(effect);
      playCopyCue?.();
    } catch (error) {
      if (text !== input.value) return;
      status.textContent = error.name === "NotAllowedError"
        ? "Браузер не дозволив копіювання. Виділи текст і скопіюй вручну."
        : "Не вдалося скопіювати текст.";
    } finally {
      button.removeAttribute("aria-disabled");
    }
  });

  input.addEventListener("input", () => {
    status.textContent = "Чекає на дію.";
    effect.classList.remove("is-active");
  });
}

function initGeolocation() {
  const button = document.getElementById("geo-button");
  if (!button) return;

  const status = document.getElementById("geo-status");
  const effect = document.getElementById("geo-effect");

  function showPosition(position) {
    const { latitude, longitude } = position.coords;
    status.textContent = `Широта: ${latitude.toFixed(5)}°, довгота: ${longitude.toFixed(5)}°.`;
    button.removeAttribute("aria-disabled");
    addSignal("located");
    flashEffect(effect);
  }

  function showLocationError(error) {
    const messages = {
      1: "Доступ до геолокації заборонено. Перевір дозволи сайту й системи.",
      2: "Не вдалося визначити місцеположення.",
      3: "Час очікування вичерпано. Спробуй ще раз.",
    };
    status.textContent = messages[error.code] || "Помилка геолокації.";
    button.removeAttribute("aria-disabled");
    if (error.code === 1) addSignal("locationDenied");
  }

  button.addEventListener("click", () => {
    if (button.hasAttribute("aria-disabled")) return;
    effect.classList.remove("is-active");
    if (!window.isSecureContext || !navigator.geolocation) {
      status.textContent = "Геолокація недоступна. Спробуй localhost або HTTPS.";
      return;
    }

    status.textContent = "Очікуємо на дозвіл і координати…";
    button.setAttribute("aria-disabled", "true");
    try {
      navigator.geolocation.getCurrentPosition(showPosition, showLocationError, { timeout: 10000 });
    } catch (error) {
      showLocationError(error);
    }
  });
}

async function notificationWorker() {
  // Мобільні браузери можуть підтримувати сповіщення лише через service worker.
  const registration = await navigator.serviceWorker.register("./notification-worker.js");
  if (registration.active) return registration;

  let timer;
  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Worker timeout")), 5000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function showDesktopNotification(title, options) {
  return new Promise((resolve, reject) => {
    const notification = new Notification(title, options);
    const timeout = setTimeout(() => resolve(false), 3500);
    notification.addEventListener("show", () => {
      clearTimeout(timeout);
      resolve(true);
    }, { once: true });
    notification.addEventListener("error", () => {
      clearTimeout(timeout);
      reject(new Error("Notification unavailable"));
    }, { once: true });
  });
}

function initNotifications() {
  const button = document.getElementById("notify-button");
  if (!button) return;

  const pill = document.getElementById("notify-permission");
  const status = document.getElementById("notify-status");
  const localFile = location.protocol === "file:";
  const canNotify = !localFile && window.isSecureContext &&
    typeof window.Notification?.requestPermission === "function";
  const permissions = {
    default: "Дозвіл ще не надано",
    denied: "Дозвіл заблоковано",
    granted: "Дозвіл надано",
  };
  const refreshPermission = () => {
    if (!canNotify) {
      pill.textContent = "Системні сповіщення недоступні";
      return;
    }
    pill.textContent = permissions[Notification.permission];
  };

  document.getElementById("api-context").hidden = !localFile && window.isSecureContext;
  refreshPermission();
  if (canNotify) {
    window.addEventListener("focus", refreshPermission);
    navigator.permissions?.query({ name: "notifications" })
      .then(permission => permission.addEventListener("change", refreshPermission))
      .catch(() => {});
  }

  button.addEventListener("click", async () => {
    if (button.hasAttribute("aria-disabled")) return;
    if (!canNotify) {
      status.textContent = localFile || !window.isSecureContext
        ? "Для системного сповіщення відкрий сайт через localhost або HTTPS."
        : "Цей браузер не підтримує системні сповіщення.";
      return;
    }

    button.setAttribute("aria-disabled", "true");
    status.textContent = "Перевіряємо дозвіл…";
    try {
      let permission = Notification.permission;
      if (permission === "default") permission = await Notification.requestPermission();
      pill.textContent = permissions[permission];
      if (permission !== "granted") {
        status.textContent = permission === "denied"
          ? "Дозволь сповіщення в налаштуваннях сайту, щоб спробувати знову."
          : "Запит закрито. Щоб надіслати сповіщення, надай дозвіл.";
        addSignal(permission === "denied" ? "notificationDenied" : "notificationDismissed");
        return;
      }

      const title = "Повідомлення з Вебмайстерні";
      const options = {
        body: "Вітаємо! Системні сповіщення для цього сайту дозволено.",
        tag: "web-workshop-demo",
      };
      status.textContent = "Очікуємо на відповідь браузера…";

      let shown;
      try {
        shown = await showDesktopNotification(title, options);
      } catch {
        if (!navigator.serviceWorker) throw new Error("Notifications unavailable");
        const registration = await notificationWorker();
        await registration.showNotification(title, options);
        status.textContent = "Запит передано системі. Перевір центр сповіщень.";
        addSignal("notificationQueued");
        return;
      }
      if (shown) {
        status.textContent = "Браузер підтвердив показ системного сповіщення.";
        addSignal("notificationShown");
      } else {
        status.textContent = "Браузер не підтвердив показ. Перевір центр сповіщень.";
      }
    } catch {
      status.textContent = "Не вдалося надіслати сповіщення. Перевір дозволи браузера й системи.";
      refreshPermission();
    } finally {
      button.removeAttribute("aria-disabled");
    }
  });
}

function initWebLab() {
  const panel = document.getElementById("sample");
  if (!panel) return;

  const layers = document.querySelectorAll(".switches [data-step]");
  const call = document.getElementById("sample-action");
  const display = document.getElementById("lift-floor");
  const status = document.getElementById("sample-result");
  const explanation = document.getElementById("lesson-explain");
  const code = document.getElementById("lesson-code");
  const floorTime = 450;
  panel.style.setProperty("--ride-time", 6 * floorTime + "ms");
  const snippets = {
    html: '<button id="sample-action">\n  Викликати\n</button>',
    css: '#sample-action:active {\n  background: #ffcb83;\n}',
    js: 'const call = document\n  .querySelector(\n    "#sample-action"\n  );\ncall.addEventListener(\n  "click", callLift\n);',
  };
  code.textContent = snippets.html;
  panel.closest(".web-lab").hidden = false;
  const captions = {
    html: "HTML додає номер поверху й кнопку виклику.",
    css: "Притримай кнопку: вона підсвітиться, а поверх залишиться тим самим.",
    js: "Обробник підключено. Натисни «Викликати», щоб кабіна спустилася.",
  };
  let floor = 7;
  let timer;

  function showFloor(number) {
    floor = number;
    display.textContent = String(number);
  }

  function resetLift() {
    clearInterval(timer);
    showFloor(7);
    panel.classList.remove("moving", "arrived");
    call.removeAttribute("aria-disabled");
    call.textContent = "Викликати";
    status.textContent = "";
  }

  function arrive() {
    clearInterval(timer);
    showFloor(1);
    panel.classList.remove("moving");
    panel.classList.add("arrived");
    call.removeAttribute("aria-disabled");
    call.textContent = "Повернути на 7-й";
    status.textContent = "Поверх 1. Двері відчинено.";
    addSignal("liftArrived");
  }

  function callLift() {
    if (panel.classList.contains("moving")) return;
    if (floor === 1) {
      resetLift();
      return;
    }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      arrive();
      return;
    }
    panel.classList.add("moving");
    call.setAttribute("aria-disabled", "true");
    status.textContent = "Кабіна їде.";
    timer = setInterval(() => {
      if (floor === 2) arrive();
      else showFloor(floor - 1);
    }, floorTime);
  }

  for (const layer of layers) {
    layer.addEventListener("click", () => {
      const step = layer.dataset.step;
      if (step === panel.dataset.step) return;
      resetLift();
      panel.dataset.step = step;
      explanation.textContent = captions[step];
      code.textContent = snippets[step];
      for (const item of layers) item.setAttribute("aria-pressed", String(item === layer));
      call.removeEventListener("click", callLift);
      if (step === "js") call.addEventListener("click", callLift);
    });
  }
}

const addSignal = initJournal();
const playCopyCue = initInterfaceSound();
document.querySelectorAll("[data-player]").forEach(initPlayer);
initClipboard(playCopyCue);
initGeolocation();
initNotifications();
document.querySelector(".bench").hidden = false;
initWebLab();
