import { api } from "../api.js";
import { createContentsEditor } from "../contents-editor.js";
import { navigate } from "../router.js";
import {
  button,
  codeMark,
  emptyState,
  formError,
  h,
  hideFormError,
  icon,
  linkButton,
  mount,
  pageHeader,
  renderLoader,
  setBusy,
  showFormError,
  toast,
} from "../ui.js";
import { sortCategories, toneForLetter } from "../utils.js";

function backLink() {
  return h(
    "div",
    { class: "page-topline" },
    h(
      "a",
      { class: "back-link", href: "/boxes", "data-link": true },
      icon("arrow-left", 16),
      "К списку ящиков",
    ),
  );
}

export async function renderBoxNew({ container, query, isCurrent }) {
  renderLoader(container, "Готовим форму…");
  const categories = sortCategories(await api.listCategories());
  if (!isCurrent()) return;
  document.title = "Новый ящик · Box Storage";

  const header = pageHeader({
    eyebrow: "Новый ящик",
    title: "Создать ящик",
    subtitle:
      "Выберите категорию и опишите содержимое. Код из буквы и двух цифр назначится автоматически.",
  });

  if (!categories.length) {
    mount(
      container,
      h(
        "div",
        { class: "page" },
        backLink(),
        header,
        h(
          "section",
          { class: "panel" },
          emptyState({
            iconName: "tag",
            title: "Сначала создайте категорию",
            text: "Категория определяет букву в коде ящика. Создайте её — и сразу сможете добавить первый ящик.",
            actions: [
              linkButton({
                href: "/categories",
                label: "Перейти к категориям",
                iconName: "tag",
              }),
            ],
          }),
        ),
      ),
    );
    return;
  }

  const availableCategories = categories.filter((category) => category.box_count < 99);
  if (!availableCategories.length) {
    mount(
      container,
      h(
        "div",
        { class: "page" },
        backLink(),
        header,
        h(
          "section",
          { class: "panel" },
          emptyState({
            iconName: "boxes",
            title: "Свободных категорий нет",
            text: "Во всех категориях заняты все 99 кодов. Создайте новую категорию или освободите место в существующей.",
            actions: [
              linkButton({
                href: "/categories",
                label: "Перейти к категориям",
                iconName: "tag",
              }),
            ],
          }),
        ),
      ),
    );
    return;
  }

  const requestedId = query.get("category");
  const requested = availableCategories.find(
    (category) => String(category.id) === requestedId,
  );
  const selectedCategory =
    requested || (availableCategories.length === 1 ? availableCategories[0] : null);

  const errorBox = formError();
  const categorySelect = h(
    "select",
    {
      class: "select",
      id: "box-category",
      name: "category_id",
      required: true,
    },
    h(
      "option",
      { value: "", disabled: true, selected: !selectedCategory },
      "Выберите категорию",
    ),
    categories.map((category) => {
      const full = category.box_count >= 99;
      return h(
        "option",
        {
          value: category.id,
          disabled: full,
          selected: selectedCategory?.id === category.id,
        },
        `${category.letter} — ${category.name} · ${category.box_count} из 99${full ? " · нет мест" : ""}`,
      );
    }),
  );
  categorySelect.value = selectedCategory ? String(selectedCategory.id) : "";

  const descriptionInput = h("textarea", {
    class: "textarea",
    id: "box-description",
    name: "description",
    rows: 3,
    maxlength: 2000,
    placeholder: "Например: стеллаж 2, полка 3, нижний ряд",
  });

  const editor = createContentsEditor({ startWithBlankRow: true });

  const previewWrap = h("div", { class: "summary-card__code", "aria-hidden": "true" });
  const summaryCategory = h("strong", { class: "summary-card__value" });
  const summaryCount = h("strong", { class: "summary-card__value" });
  const progressBar = h("span", { class: "progress__bar" });
  const summaryText = h("p", { class: "summary-card__text" });
  const summaryCodeHint = h("p", { class: "summary-card__hint" });

  function updatePreview() {
    const category =
      categories.find((item) => String(item.id) === categorySelect.value) || null;
    previewWrap.replaceChildren(
      codeMark(category ? `${category.letter}••` : "•", { size: "xl" }),
    );
    summaryCategory.textContent = category ? category.name : "Не выбрана";
    summaryCount.textContent = category ? `${category.box_count} из 99` : "—";
    if (category) {
      summaryText.textContent = `Код начнётся с буквы «${category.letter}». Номер от 01 до 99 назначится автоматически при сохранении.`;
      summaryCodeHint.textContent = `Префикс кода: ${category.letter}`;
      progressBar.style.setProperty(
        "--progress",
        `${Math.min(100, (category.box_count / 99) * 100)}%`,
      );
      progressBar.parentElement.className = `progress progress--${toneForLetter(category.letter)}`;
      progressBar.parentElement.setAttribute("aria-valuenow", String(category.box_count));
      progressBar.parentElement.setAttribute(
        "aria-label",
        `Занято ${category.box_count} из 99 кодов`,
      );
    } else {
      summaryText.textContent =
        "Выберите категорию — здесь появится буква будущего кода и число занятых номеров.";
      summaryCodeHint.textContent = "Буква и номер появятся после выбора категории";
      progressBar.style.setProperty("--progress", "0%");
      progressBar.parentElement.className = "progress";
      progressBar.parentElement.setAttribute("aria-valuenow", "0");
      progressBar.parentElement.setAttribute("aria-label", "Категория не выбрана");
    }
  }
  categorySelect.addEventListener("change", updatePreview);

  let submitButton = null;

  async function handleSubmit(event) {
    event.preventDefault();
    hideFormError(errorBox);

    const categoryId = Number(categorySelect.value);
    if (!categoryId) {
      showFormError(errorBox, "Выберите категорию для ящика.");
      categorySelect.focus();
      return;
    }
    const description = descriptionInput.value.trim();
    const result = editor.collect();
    if (result.error) {
      showFormError(errorBox, result.error);
      result.focus?.focus();
      errorBox.scrollIntoView({ block: "nearest" });
      return;
    }

    setBusy(submitButton, true, "Создаём ящик…");
    try {
      const created = await api.createBox({
        category_id: categoryId,
        description: description || null,
        contents: result.items,
      });
      toast(`Ящик ${created.code} создан.`, "success");
      navigate(`/boxes/${created.id}`);
    } catch (error) {
      showFormError(errorBox, error.message);
      setBusy(submitButton, false);
      errorBox.scrollIntoView({ block: "nearest" });
    }
  }

  const form = h(
    "form",
    { class: "panel form-panel", novalidate: true, onSubmit: handleSubmit },
    errorBox,
    h(
      "section",
      { class: "form-section" },
      h(
        "div",
        { class: "form-section__head" },
        h("span", { class: "form-step" }, "01"),
        h("h2", { class: "form-section__title" }, "Категория"),
      ),
      h(
        "label",
        { class: "field", for: "box-category" },
        h("span", { class: "field__label" }, "К какой категории относится содержимое"),
        h(
          "span",
          { class: "select-wrap" },
          categorySelect,
          icon("chevron-down", 18),
        ),
        h(
          "span",
          { class: "field__hint" },
          "От категории зависит буква в коде. Полные категории недоступны для выбора.",
        ),
      ),
    ),
    h(
      "section",
      { class: "form-section" },
      h(
        "div",
        { class: "form-section__head" },
        h("span", { class: "form-step" }, "02"),
        h("h2", { class: "form-section__title" }, "Описание"),
        h("span", { class: "form-section__optional" }, "необязательно"),
      ),
      h(
        "label",
        { class: "field", for: "box-description" },
        h("span", { class: "sr-only" }, "Описание ящика"),
        descriptionInput,
        h(
          "span",
          { class: "field__hint" },
          "Место хранения или заметка, по которой легко узнать ящик. До 2000 символов.",
        ),
      ),
    ),
    h(
      "section",
      { class: "form-section" },
      h(
        "div",
        { class: "form-section__head" },
        h("span", { class: "form-step" }, "03"),
        h("h2", { class: "form-section__title" }, "Содержимое"),
        h("span", { class: "form-section__optional" }, "можно заполнить позже"),
      ),
      h(
        "p",
        { class: "form-section__text" },
        "Добавьте позиции, которые уже известны. Название обязательно, количество по умолчанию — 1. Строку без названия и примечания можно оставить пустой.",
      ),
      editor.element,
    ),
    h(
      "div",
      { class: "form-actions" },
      linkButton({
        href: "/boxes",
        label: "Отмена",
        variant: "secondary",
      }),
      (submitButton = button({
        label: "Создать ящик",
        type: "submit",
        iconName: "plus",
      })),
    ),
  );

  const summary = h(
    "aside",
    { class: "panel summary-card", "aria-label": "Параметры будущего ящика" },
    h("p", { class: "eyebrow" }, "Будущий код"),
    previewWrap,
    summaryText,
    h(
      "dl",
      { class: "summary-card__list" },
      h("div", { class: "summary-card__row" }, h("dt", {}, "Категория"), h("dd", {}, summaryCategory)),
      h("div", { class: "summary-card__row" }, h("dt", {}, "Занято кодов"), h("dd", {}, summaryCount)),
    ),
    h(
      "div",
      {
        class: "progress",
        role: "progressbar",
        "aria-valuemin": 0,
        "aria-valuemax": 99,
        "aria-valuenow": 0,
        "aria-label": "Категория не выбрана",
      },
      progressBar,
    ),
    h("p", { class: "summary-card__hint" }, summaryCodeHint),
    h(
      "div",
      { class: "inline-note inline-note--soft" },
      icon("info", 17),
      h("p", {}, "Код можно будет изменить только вместе с переносом ящика в другую категорию."),
    ),
  );

  updatePreview();

  mount(
    container,
    h(
      "div",
      { class: "page box-new-page" },
      backLink(),
      header,
      h("div", { class: "create-layout" }, form, summary),
    ),
  );
}
