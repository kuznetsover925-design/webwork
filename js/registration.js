"use strict";

function initRegistration() {
  const form = document.getElementById("registration-form");
  if (!form) return;

  const password = document.getElementById("password");
  const toggle = document.getElementById("toggle-password");
  const status = document.getElementById("form-status");
  const pet = document.getElementById("pixel");
  const line = document.getElementById("pet-line");
  const fields = [...form.querySelectorAll("input, select")];
  const layout = matchMedia("(max-width: 770px)");
  let passwordWasLongEnough = false;
  const messages = {
    name: "Введи ім’я щонайменше з двох символів.",
    email: "Вкажи адресу у форматі olena@example.test.",
    password: "Введи щонайменше 8 символів.",
    country: "Обери країну зі списку.",
  };

  function react(mood, caption, gesture) {
    if (pet.dataset.mood !== mood) pet.dataset.mood = mood;
    if (line.textContent !== caption) line.textContent = caption;
    if (gesture) pet.dataset.gesture = gesture;
    else if (pet.dataset.gesture) delete pet.dataset.gesture;
  }

  function lookAt(field) {
    const stacked = layout.matches;
    const progress = field.tagName === "INPUT" ? Math.min(1, (field.selectionEnd ?? field.value.length) / 18) : 0;
    const horizontal = stacked ? (progress - .5) * 8 : 5 + progress * 5;
    const vertical = stacked ? 8 : field.id === "name" ? -2 : field.id === "email" ? 3 : 7;
    pet.style.setProperty("--look-x", `${horizontal}px`);
    pet.style.setProperty("--look-y", `${vertical}px`);
    pet.style.setProperty("--head-x", stacked ? "0px" : "6px");
    pet.style.setProperty("--head-y", stacked ? "6px" : "0px");
    pet.style.setProperty("--head-tilt", stacked ? "0deg" : `${6 + progress * 5}deg`);
  }

  function privatePose(field) {
    const hide = field === password || field === toggle || password.type === "text";
    pet.dataset.private = String(hide);
    return hide;
  }

  function watch(field) {
    privatePose(field);
    if (field === password || field === toggle) {
      react("hide", "Я прикриваю очі.");
    } else if (fields.includes(field)) {
      lookAt(field);
      react("watch", field.id === "country" ? "Обираємо країну." : "Я стежу за рядком.");
    } else {
      react("idle", "Я поруч.");
    }
  }

  function setPasswordVisible(visible) {
    password.type = visible ? "text" : "password";
    toggle.textContent = visible ? "Приховати" : "Показати";
  }

  // Навчальна форма очікує звичайну адресу з доменом на зразок example.test.
  function hasDomain(address) {
    const [local, domain] = address.split("@");
    return !local.startsWith(".") && !local.endsWith(".") && !local.includes("..")
      && /\.(?:[a-z]{2,63}|xn--[a-z0-9-]+)$/i.test(domain);
  }

  function checkField(field) {
    let valid = field.validity.valid;
    if (field.id === "name") valid = field.value.trim().length >= field.minLength;
    if (field === password) valid = field.value.length >= password.minLength;
    if (field.id === "email") valid = valid && hasDomain(field.value);
    const feedback = document.getElementById(field.id + "-feedback");
    field.setAttribute("aria-invalid", String(!valid));
    feedback.textContent = valid ? "" : messages[field.id];

    return valid;
  }

  toggle.disabled = false;
  toggle.addEventListener("click", () => {
    setPasswordVisible(password.type === "password");
    privatePose(toggle);
    react("hide", "Я все ще не підглядаю.", "reveal");
  });

  form.addEventListener("focusin", (event) => watch(event.target));
  form.addEventListener("focusout", (event) => {
    if (!form.contains(event.relatedTarget)) {
      privatePose(null);
      if (pet.dataset.mood !== "success") react("idle", "Я поруч.");
    }
  });

  for (const field of fields) {
    if (field !== password) {
      const followCaret = () => {
        if (field === document.activeElement && pet.dataset.mood === "watch") lookAt(field);
      };
      for (const event of ["keyup", "click", "select"]) field.addEventListener(event, followCaret);
    }
    field.addEventListener("input", () => {
      status.textContent = "";
      // Перша перевірка відбувається при надсиланні, далі — під час виправлення.
      const hadError = field.getAttribute("aria-invalid") === "true";
      if (field.hasAttribute("aria-invalid") && !checkField(field)) {
        if (field !== password) lookAt(field);
        return;
      }
      watch(field);
      if (hadError) {
        if (field === password) passwordWasLongEnough = true;
        react(field === password ? "hide" : "watch", "Вийшло! Це поле вже в порядку.", "perk");
      } else if (field.id === "country" && field.value) {
        react("watch", "Країну обрано!", "nod");
      } else if (field === password && field.value.length < password.minLength) {
        passwordWasLongEnough = false;
      } else if (field === password && !passwordWasLongEnough) {
        passwordWasLongEnough = true;
        react("hide", "Вісім символів є!", "perk");
      }
    });
  }

  layout.addEventListener("change", () => {
    const field = document.activeElement;
    if (fields.includes(field) && field !== password) lookAt(field);
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const invalid = fields.filter((field) => !checkField(field));
    if (invalid.length) {
      const field = invalid[0];
      field.focus();
      if (!privatePose(field)) lookAt(field);
      react("error", "Ой, під полем є підказка.");
      status.textContent = "Перевір виділені поля.";
      return;
    }

    form.reset();
    for (const field of fields) field.removeAttribute("aria-invalid");
    passwordWasLongEnough = false;
    setPasswordVisible(false);
    privatePose(document.activeElement);
    react("success", "Усе правильно!");
    status.textContent = "Форму перевірено. Поля очищено.";
  });

  form.noValidate = true;
  document.getElementById("submit-form").disabled = false;
}

initRegistration();
