import { api } from "../api.js";
import {
  button,
  closeModal,
  confirmDialog,
  countLabel,
  emptyState,
  formError,
  h,
  hideFormError,
  icon,
  iconButton,
  letterTile,
  mount,
  openModal,
  pageHeader,
  renderLoader,
  setBusy,
  showFormError,
  toast,
} from "../ui.js";
import { formatNumber, sortCategories, toneForLetter } from "../utils.js";

function validateLetter(raw) {
  const characters = Array.from(String(raw || "").trim().toUpperCase());
  if (characters.length !== 1 || !/\p{L}/u.test(characters[0])) {
    throw new Error("Буква категории должна быть ровно одним символом-буквой.");
  }
  return characters[0];
}

function openCategoryForm({ category = null, onSaved }) {
  const isEdit = Boolean(category);
  const letterLocked = isEdit && category.box_count > 0;
  const errorBox = formError();
  const formId = "category-form";

  const nameInput = h("input", {
    class: "input",
    type: "text",
    id: "category-name",
    name: "name",
    maxlength: 100,
    required: true,
    autocomplete: "off",
    placeholder: "Например, «Кабели»",
    value: category?.name || "",
  });
  const letterInput = h("input", {
    class: "input letter-input",
    type: "text",
    id: "category-letter",
    name: "letter",
    maxlength: 5,
    required: true,
    autocomplete: "off",
    autocapitalize: "characters",
    spellcheck: "false",
    placeholder: "К",
    value: category?.letter || "",
    "aria-describedby": "category-letter-hint",
    disabled: letterLocked,
  });
  letterInput.addEventListener("input", () => {
    const upper = letterInput.value.toUpperCase();
    if (upper !== letterInput.value) letterInput.value = upper;
  });

  let submitButton = null;

  async function handleSubmit(event) {
    event.preventDefault();
    hideFormError(errorBox);
    const name = nameInput.value.trim();
    let letter = category?.letter || "";

    if (!name) {
      showFormError(errorBox, "Укажите название категории.");
      nameInput.focus();
      return;
    }
    if (name.length > 100) {
      showFormError(errorBox, "Название категории не должно превышать 100 символов.");
      nameInput.focus();
      return;
    }
    if (!letterLocked) {
      try {
        letter = validateLetter(letterInput.value);
      } catch (error) {
        showFormError(errorBox, error.message);
        letterInput.focus();
        return;
      }
    }

    if (isEdit) {
      const payload = {};
      if (name !== category.name) payload.name = name;
      if (!letterLocked && letter !== category.letter) payload.letter = letter;
      if (!Object.keys(payload).length) {
        closeModal();
        toast("Изменений нет.", "info");
        return;
      }
      setBusy(submitButton, true, "Сохраняем…");
      try {
        const updated = await api.updateCategory(category.id, payload);
        closeModal();
        toast("Категория обновлена.", "success");
        await onSaved(updated);
      } catch (error) {
        showFormError(errorBox, error.message);
        setBusy(submitButton, false);
        errorBox.scrollIntoView({ block: "nearest" });
      }
    } else {
      setBusy(submitButton, true, "Создаём…");
      try {
        const created = await api.createCategory({ name, letter });
        closeModal();
        toast(`Категория «${created.name}» создана.`, "success");
        await onSaved(created);
      } catch (error) {
        showFormError(errorBox, error.message);
        setBusy(submitButton, false);
        errorBox.scrollIntoView({ block: "nearest" });
      }
    }
  }

  const form = h(
    "form",
    { id: formId, class: "form-stack", novalidate: true, onSubmit: handleSubmit },
    errorBox,
    h(
      "div",
      { class: "form-grid" },
      h(
        "label",
        { class: "field", for: "category-name" },
        h("span", { class: "field__label" }, "Название"),
        nameInput,
      ),
      h(
        "label",
        { class: "field", for: "category-letter" },
        h("span", { class: "field__label" }, "Буква кода"),
        letterInput,
        h(
          "span",
          { class: "field__hint", id: "category-letter-hint" },
          letterLocked
            ? "Букву нельзя изменить, пока в категории есть ящики."
            : "Одна буква кириллицей или латиницей. Станет префиксом кодов, например К01.",
        ),
      ),
    ),
    letterLocked
      ? h(
          "div",
          { class: "inline-note" },
          icon("lock", 17),
          h(
            "p",
            {},
            `В категории ${countLabel(category.box_count, "ящик", "ящика", "ящиков")}. Переименование доступно, а для смены буквы сначала перенесите или удалите все ящики.`,
          ),
        )
      : null,
  );

  submitButton = button({
    label: isEdit ? "Сохранить" : "Создать категорию",
    type: "submit",
    form: formId,
  });

  openModal({
    title: isEdit ? "Изменить категорию" : "Новая категория",
    subtitle: isEdit
      ? "Название можно изменить всегда, букву — только пока в категории нет ящиков."
      : "Категория объединяет содержимое одного типа и задаёт букву в кодах его ящиков.",
    body: form,
    footer: [
      button({ label: "Отмена", variant: "secondary", onClick: closeModal }),
      submitButton,
    ],
    size: "md",
  });
  requestAnimationFrame(() => {
    nameInput.focus();
    if (isEdit) nameInput.select();
  });
}

function categoryCard({ category, onEdit, onDelete }) {
  const tone = toneForLetter(category.letter);
  const progress = Math.min(100, (category.box_count / 99) * 100);
  const filled = category.box_count > 0;
  return h(
    "article",
    { class: "category-card" },
    h(
      "div",
      { class: "category-card__top" },
      letterTile(category.letter, { size: "lg" }),
      h(
        "div",
        { class: "category-card__actions" },
        iconButton({
          iconName: "edit",
          label: `Редактировать категорию «${category.name}»`,
          onClick: () => onEdit(category),
        }),
        iconButton({
          iconName: "trash",
          label: filled
            ? `Удалить категорию «${category.name}» — сначала перенесите или удалите ящики`
            : `Удалить категорию «${category.name}»`,
          className: "category-card__delete",
          onClick: () => onDelete(category),
        }),
      ),
    ),
    h(
      "div",
      { class: "category-card__body" },
      h("h2", { class: "category-card__name" }, category.name),
      h(
        "p",
        { class: "category-card__count" },
        h("strong", {}, formatNumber(category.box_count)),
        ` из 99 ящиков`,
      ),
    ),
    h(
      "div",
      {
        class: `progress progress--${tone}`,
        role: "progressbar",
        "aria-valuemin": 0,
        "aria-valuemax": 99,
        "aria-valuenow": category.box_count,
        "aria-label": `Занято ${category.box_count} из 99 кодов`,
      },
      h("span", { class: "progress__bar", style: { "--progress": `${progress}%` } }),
    ),
    h(
      "div",
      { class: "category-card__footer" },
      filled
        ? h(
            "a",
            {
              class: "text-link",
              href: `/boxes?category=${category.id}`,
              "data-link": true,
            },
            "Открыть ящики",
            icon("arrow-right", 16),
          )
        : h(
            "a",
            {
              class: "text-link",
              href: `/boxes/new?category=${category.id}`,
              "data-link": true,
            },
            "Добавить ящик",
            icon("plus", 16),
          ),
      h(
        "span",
        { class: "category-card__codes" },
        `Коды: ${category.letter}01–${category.letter}99`,
      ),
    ),
  );
}

export async function renderCategories({ container, isCurrent }) {
  renderLoader(container, "Загружаем категории…");
  let categories = sortCategories(await api.listCategories());
  if (!isCurrent()) return;
  document.title = "Категории · Box Storage";

  function handleSaved(updated) {
    const index = categories.findIndex((item) => item.id === updated.id);
    if (index >= 0) categories[index] = updated;
    else categories.push(updated);
    categories = sortCategories(categories);
    draw();
  }

  async function handleDelete(category) {
    if (category.box_count > 0) {
      toast(
        "Сначала перенесите или удалите ящики из категории — пока они есть, удалить её нельзя.",
        "info",
        { duration: 5200 },
      );
      return;
    }
    const confirmed = await confirmDialog({
      title: `Удалить категорию «${category.name}»?`,
      message:
        "Категория будет удалена без возможности восстановления. Букву «" +
        category.letter +
        "» снова можно будет назначить другой категории.",
      confirmLabel: "Удалить категорию",
    });
    if (!confirmed) return;
    try {
      await api.deleteCategory(category.id);
      categories = categories.filter((item) => item.id !== category.id);
      draw();
      toast(`Категория «${category.name}» удалена.`, "success");
    } catch (error) {
      toast(error.message, "error");
    }
  }

  function draw() {
    const totalBoxes = categories.reduce((sum, item) => sum + item.box_count, 0);
    const subtitle = categories.length
      ? `${countLabel(categories.length, "категория", "категории", "категорий")} · ${countLabel(totalBoxes, "ящик", "ящика", "ящиков")}. Буква категории становится префиксом кода ящика.`
      : "Категория задаёт букву, которая станет префиксом кодов ящиков. В одной категории может быть до 99 ящиков.";

    const header = pageHeader({
      eyebrow: "Справочник",
      title: "Категории",
      subtitle,
      actions: categories.length
        ? [
            button({
              label: "Добавить категорию",
              iconName: "plus",
              onClick: () => openCategoryForm({ onSaved: handleSaved }),
            }),
          ]
        : [],
    });

    const content = categories.length
      ? h(
          "div",
          { class: "category-grid" },
          categories.map((category) =>
            categoryCard({
              category,
              onEdit: (item) =>
                openCategoryForm({ category: item, onSaved: handleSaved }),
              onDelete: handleDelete,
            }),
          ),
        )
      : h(
          "section",
          { class: "panel" },
          emptyState({
            iconName: "tag",
            title: "Категорий пока нет",
            text: "Создайте первую категорию и закрепите за ней букву. Из буквы и номера будет складываться код каждого ящика.",
            actions: [
              button({
                label: "Создать категорию",
                iconName: "plus",
                onClick: () => openCategoryForm({ onSaved: handleSaved }),
              }),
            ],
          }),
        );

    mount(container, h("div", { class: "page categories-page" }, header, content));
  }

  draw();
}
