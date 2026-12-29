import { icon } from "./icons.js";
import { formatNumber, pluralize, toneForLetter } from "./utils.js";

export { icon };

function appendChildren(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

/**
 * Small DOM builder. Strings always become text nodes, never HTML, so all
 * user-provided values are safe by construction.
 */
export function h(tag, props = null, ...children) {
  const node = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value === null || value === undefined || value === false) continue;
      if (key === "class") {
        node.className = value;
      } else if (key === "dataset") {
        Object.assign(node.dataset, value);
      } else if (key === "style" && typeof value === "object") {
        for (const [property, propertyValue] of Object.entries(value)) {
          if (property.startsWith("--")) node.style.setProperty(property, propertyValue);
          else node.style[property] = propertyValue;
        }
      } else if (key.startsWith("on") && typeof value === "function") {
        node.addEventListener(key.slice(2).toLowerCase(), value);
      } else if (["value", "checked", "selected", "disabled", "hidden"].includes(key)) {
        node[key] = value;
      } else if (value === true) {
        node.setAttribute(key, "");
      } else {
        node.setAttribute(key, String(value));
      }
    }
  }
  appendChildren(node, children);
  return node;
}

export function mount(container, ...children) {
  container.replaceChildren();
  appendChildren(container, children);
}

export function button({
  label,
  iconName = null,
  iconAfter = null,
  variant = "primary",
  size = null,
  type = "button",
  className = "",
  title = null,
  ariaLabel = null,
  onClick = null,
  disabled = false,
  form = null,
  id = null,
}) {
  const classes = ["btn", `btn--${variant}`, size ? `btn--${size}` : "", className]
    .filter(Boolean)
    .join(" ");
  return h(
    "button",
    {
      class: classes,
      type,
      title,
      "aria-label": ariaLabel,
      onClick,
      disabled,
      form,
      id,
    },
    iconName ? icon(iconName, 18) : null,
    label ? h("span", { class: "btn__label" }, label) : null,
    iconAfter ? icon(iconAfter, 18) : null,
  );
}

export function linkButton({
  href,
  label,
  iconName = null,
  iconAfter = null,
  variant = "primary",
  size = null,
  className = "",
}) {
  const classes = ["btn", `btn--${variant}`, size ? `btn--${size}` : "", className]
    .filter(Boolean)
    .join(" ");
  return h(
    "a",
    { class: classes, href, "data-link": true },
    iconName ? icon(iconName, 18) : null,
    label ? h("span", { class: "btn__label" }, label) : null,
    iconAfter ? icon(iconAfter, 18) : null,
  );
}

export function iconButton({
  iconName,
  label,
  onClick = null,
  className = "",
  type = "button",
  disabled = false,
  title = null,
}) {
  return h(
    "button",
    {
      class: `icon-btn ${className}`.trim(),
      type,
      "aria-label": label,
      title: title ?? label,
      onClick,
      disabled,
    },
    icon(iconName, 19),
  );
}

export function pageHeader({ eyebrow = null, title, subtitle = null, actions = [] }) {
  return h(
    "header",
    { class: "page-head" },
    h(
      "div",
      { class: "page-head__text" },
      eyebrow ? h("p", { class: "eyebrow" }, eyebrow) : null,
      h("h1", { class: "page-head__title" }, title),
      subtitle ? h("p", { class: "page-head__subtitle" }, subtitle) : null,
    ),
    actions.length ? h("div", { class: "page-head__actions" }, actions) : null,
  );
}

export function letterTile(letter, { size = "md" } = {}) {
  return h(
    "span",
    {
      class: `letter-tile letter-tile--${size} tone-${toneForLetter(letter)}`,
      "aria-hidden": "true",
    },
    letter,
  );
}

export function categoryPill(category) {
  return h(
    "span",
    { class: `category-pill tone-${toneForLetter(category.letter)}` },
    h("span", { class: "category-pill__letter" }, category.letter),
    h("span", {}, category.name),
  );
}

export function codeMark(code, { size = "md" } = {}) {
  const characters = Array.from(String(code || ""));
  const letter = characters.shift() || "?";
  const digits = characters.join("") || "••";
  return h(
    "span",
    { class: `code-mark code-mark--${size}` },
    h("span", { class: "code-mark__letter" }, letter),
    h("span", { class: "code-mark__digits" }, digits),
  );
}

export function renderLoader(container, text = "Загружаем данные…") {
  mount(
    container,
    h(
      "div",
      { class: "loading-state", role: "status", "aria-live": "polite" },
      h("span", { class: "spinner", "aria-hidden": "true" }),
      h("span", {}, text),
    ),
  );
}

export function emptyState({ iconName = "box", title, text = null, actions = [] }) {
  return h(
    "div",
    { class: "empty-state" },
    h("span", { class: "empty-state__icon", "aria-hidden": "true" }, icon(iconName, 30)),
    h("h2", { class: "empty-state__title" }, title),
    text ? h("p", { class: "empty-state__text" }, text) : null,
    actions.length ? h("div", { class: "empty-state__actions" }, actions) : null,
  );
}

export function setBusy(control, busy, text = "Подождите…") {
  if (!control) return;
  if (busy) {
    if (!control.dataset.idleHtml) control.dataset.idleHtml = control.innerHTML;
    control.disabled = true;
    control.setAttribute("aria-busy", "true");
    control.replaceChildren(
      h("span", { class: "spinner spinner--sm", "aria-hidden": "true" }),
      h("span", { class: "btn__label" }, text),
    );
  } else {
    control.disabled = false;
    control.removeAttribute("aria-busy");
    if (control.dataset.idleHtml) {
      control.innerHTML = control.dataset.idleHtml;
      delete control.dataset.idleHtml;
    }
  }
}

export function formError() {
  return h("div", { class: "form-error", role: "alert", hidden: true });
}

export function showFormError(container, message) {
  if (!container) return;
  container.textContent = message;
  container.hidden = false;
}

export function hideFormError(container) {
  if (!container) return;
  container.textContent = "";
  container.hidden = true;
}

export function pagination({ page, totalPages, buildHref, rangeLabel = "" }) {
  if (totalPages <= 1) return null;
  const previous =
    page > 1
      ? h(
          "a",
          {
            class: "page-btn",
            href: buildHref(page - 1),
            "data-link": true,
            "aria-label": "Предыдущая страница",
          },
          icon("chevron-left", 18),
        )
      : h(
          "span",
          { class: "page-btn is-disabled", "aria-disabled": "true" },
          icon("chevron-left", 18),
        );
  const next =
    page < totalPages
      ? h(
          "a",
          {
            class: "page-btn",
            href: buildHref(page + 1),
            "data-link": true,
            "aria-label": "Следующая страница",
          },
          icon("chevron-right", 18),
        )
      : h(
          "span",
          { class: "page-btn is-disabled", "aria-disabled": "true" },
          icon("chevron-right", 18),
        );
  return h(
    "nav",
    { class: "pagination", "aria-label": "Постраничная навигация" },
    h("span", { class: "pagination__info" }, rangeLabel),
    h(
      "div",
      { class: "pagination__controls" },
      previous,
      h("span", { class: "pagination__page" }, `Страница ${page} из ${totalPages}`),
      next,
    ),
  );
}

export function syncScrollLock() {
  const hasOpenDialog = Boolean(document.querySelector("dialog[open]"));
  document.body.classList.toggle(
    "no-scroll",
    hasOpenDialog || document.body.classList.contains("sidebar-open"),
  );
}

function modalElement() {
  return document.getElementById("modal-root");
}

export function closeModal() {
  const dialog = modalElement();
  if (dialog?.open) dialog.close();
  syncScrollLock();
}

export function openModal({ title, subtitle = null, body, footer = null, size = "md" }) {
  const dialog = modalElement();
  closeModal();
  dialog.className = `modal modal--${size}`;
  dialog.replaceChildren(
    h(
      "div",
      { class: "modal__panel", role: "document" },
      h(
        "header",
        { class: "modal__header" },
        h(
          "div",
          { class: "modal__heading" },
          h("h2", { class: "modal__title", id: "modal-title" }, title),
          subtitle ? h("p", { class: "modal__subtitle" }, subtitle) : null,
        ),
        iconButton({ iconName: "x", label: "Закрыть окно", onClick: closeModal }),
      ),
      h("div", { class: "modal__body" }, body),
      footer ? h("footer", { class: "modal__footer" }, footer) : null,
    ),
  );
  dialog.showModal();
  syncScrollLock();
  return dialog;
}

export function confirmDialog({
  title,
  message,
  confirmLabel = "Подтвердить",
  cancelLabel = "Отмена",
  tone = "danger",
}) {
  const dialog = document.getElementById("confirm-dialog");
  if (!dialog) return Promise.resolve(false);
  if (typeof dialog._finish === "function") dialog._finish(false);
  if (dialog._abort) dialog._abort.abort();

  return new Promise((resolve) => {
    const controller = new AbortController();
    dialog._abort = controller;
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      dialog._finish = null;
      if (dialog.open) dialog.close();
      resolve(value);
    };
    dialog._finish = finish;

    const cancelButton = button({
      label: cancelLabel,
      variant: "secondary",
      onClick: () => finish(false),
    });
    const confirmButton = button({
      label: confirmLabel,
      variant: tone === "danger" ? "danger" : "primary",
      onClick: () => finish(true),
    });

    dialog.className = "modal modal--sm";
    dialog.replaceChildren(
      h(
        "div",
        { class: "modal__panel modal__panel--confirm" },
        h(
          "div",
          { class: "confirm" },
          h(
            "span",
            {
              class: `confirm__icon confirm__icon--${tone === "danger" ? "danger" : "brand"}`,
              "aria-hidden": "true",
            },
            icon(tone === "danger" ? "alert-triangle" : "info", 24),
          ),
          h("h2", { class: "confirm__title", id: "confirm-title" }, title),
          h("p", { class: "confirm__message" }, message),
        ),
        h("footer", { class: "modal__footer" }, cancelButton, confirmButton),
      ),
    );

    dialog.addEventListener(
      "cancel",
      (event) => {
        event.preventDefault();
        finish(false);
      },
      { signal: controller.signal },
    );
    dialog.addEventListener(
      "click",
      (event) => {
        if (event.target === dialog) finish(false);
      },
      { signal: controller.signal },
    );
    dialog.addEventListener(
      "close",
      () => {
        finish(false);
        syncScrollLock();
      },
      { signal: controller.signal },
    );

    dialog.showModal();
    syncScrollLock();
    requestAnimationFrame(() => cancelButton.focus());
  });
}

export function openLightbox({ url, caption = "", subtitle = "" }) {
  const dialog = document.getElementById("lightbox-dialog");
  if (!dialog) return;
  dialog.replaceChildren(
    iconButton({
      iconName: "x",
      label: "Закрыть просмотр",
      className: "lightbox__close",
      onClick: () => dialog.close(),
    }),
    h(
      "figure",
      { class: "lightbox__figure" },
      h("img", {
        class: "lightbox__image",
        src: url,
        alt: caption || "Фотография содержимого ящика",
      }),
      caption || subtitle
        ? h(
            "figcaption",
            { class: "lightbox__caption" },
            caption ? h("strong", {}, caption) : null,
            subtitle ? h("span", {}, subtitle) : null,
          )
        : null,
    ),
  );
  if (!dialog.open) dialog.showModal();
  syncScrollLock();
}

export function closeAllDialogs() {
  for (const id of ["lightbox-dialog", "confirm-dialog", "modal-root"]) {
    const dialog = document.getElementById(id);
    if (dialog?.open) dialog.close();
  }
  syncScrollLock();
}

export function initOverlays() {
  const modal = modalElement();
  if (modal && !modal.dataset.bound) {
    modal.dataset.bound = "1";
    modal.addEventListener("click", (event) => {
      if (event.target === modal) closeModal();
    });
    modal.addEventListener("close", syncScrollLock);
  }

  const lightbox = document.getElementById("lightbox-dialog");
  if (lightbox && !lightbox.dataset.bound) {
    lightbox.dataset.bound = "1";
    lightbox.addEventListener("click", (event) => {
      if (event.target === lightbox) lightbox.close();
    });
    lightbox.addEventListener("close", () => {
      const image = lightbox.querySelector("img");
      if (image) image.removeAttribute("src");
      syncScrollLock();
    });
  }
}

let toastCounter = 0;

export function toast(message, type = "success", { duration = 4200 } = {}) {
  const region = document.getElementById("toast-region");
  if (!region) return;
  const iconName =
    type === "success"
      ? "check-circle"
      : type === "error"
        ? "alert-circle"
        : type === "info"
          ? "info"
          : "alert-triangle";

  toastCounter += 1;
  let removeTimer = null;

  const node = h(
    "div",
    { class: `toast toast--${type}`, role: type === "error" ? "alert" : "status" },
    h("span", { class: "toast__icon", "aria-hidden": "true" }, icon(iconName, 19)),
    h("span", { class: "toast__message" }, message),
    iconButton({
      iconName: "x",
      label: "Скрыть уведомление",
      className: "toast__close",
      onClick: () => remove(),
    }),
  );

  function remove() {
    if (!node.isConnected) return;
    clearTimeout(removeTimer);
    node.classList.remove("is-visible");
    node.classList.add("is-leaving");
    window.setTimeout(() => node.remove(), 180);
  }

  function schedule() {
    clearTimeout(removeTimer);
    removeTimer = window.setTimeout(remove, duration);
  }

  node.addEventListener("mouseenter", () => clearTimeout(removeTimer));
  node.addEventListener("mouseleave", schedule);
  node.addEventListener("focusin", () => clearTimeout(removeTimer));
  node.addEventListener("focusout", schedule);

  while (region.children.length >= 4) region.firstElementChild.remove();
  region.append(node);
  requestAnimationFrame(() => node.classList.add("is-visible"));
  schedule();
  node.dataset.toastId = String(toastCounter);
}

export function countLabel(count, one, few, many) {
  return `${formatNumber(count)} ${pluralize(count, one, few, many)}`;
}
