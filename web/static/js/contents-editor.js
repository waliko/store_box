import { button, h, iconButton } from "./ui.js";
import { MAX_CONTENTS } from "./utils.js";

/**
 * Editor for an ordered list of content items.
 * Rows with empty name and empty note are ignored on collect, which makes an
 * untouched blank row harmless.
 */
export function createContentsEditor({ initialItems = [], startWithBlankRow = false } = {}) {
  const rows = h("div", { class: "editor-rows" });
  const empty = h(
    "div",
    { class: "editor-empty" },
    "Позиций пока нет. Добавьте первую: название обязательно, количество и примечание можно уточнить.",
  );
  const count = h("span", { class: "editor-count" });
  const addButton = button({
    label: "Добавить позицию",
    iconName: "plus",
    variant: "secondary",
    size: "sm",
    onClick: () => {
      const row = addRow();
      row.querySelector(".editor-row__name input")?.focus();
    },
  });
  const head = h(
    "div",
    { class: "editor-head", "aria-hidden": "true" },
    h("span", {}, "Название"),
    h("span", {}, "Кол-во"),
    h("span", {}, "Примечание"),
    h("span", {}),
  );
  const element = h(
    "div",
    { class: "contents-editor" },
    head,
    rows,
    empty,
    h("div", { class: "editor-footer" }, addButton, count),
  );

  function moveRow(row, direction) {
    if (direction < 0) {
      const previous = row.previousElementSibling;
      if (previous) rows.insertBefore(row, previous);
    } else {
      const next = row.nextElementSibling;
      if (next) rows.insertBefore(next, row);
    }
    sync();
    row
      .querySelector(direction < 0 ? ".editor-move-up" : ".editor-move-down")
      ?.focus();
  }

  function sync() {
    const rowNodes = Array.from(rows.children);
    rowNodes.forEach((row, index) => {
      const number = index + 1;
      const nameInput = row.querySelector(".editor-row__name input");
      const quantityInput = row.querySelector(".editor-row__qty input");
      const noteInput = row.querySelector(".editor-row__note input");
      const up = row.querySelector(".editor-move-up");
      const down = row.querySelector(".editor-move-down");
      const remove = row.querySelector(".editor-remove");
      nameInput.setAttribute("aria-label", `Название позиции ${number}`);
      quantityInput.setAttribute("aria-label", `Количество, позиция ${number}`);
      noteInput.setAttribute("aria-label", `Примечание, позиция ${number}`);
      up.disabled = index === 0;
      down.disabled = index === rowNodes.length - 1;
      up.setAttribute("aria-label", `Переместить позицию ${number} выше`);
      down.setAttribute("aria-label", `Переместить позицию ${number} ниже`);
      up.title = up.getAttribute("aria-label");
      down.title = down.getAttribute("aria-label");
      remove.setAttribute("aria-label", `Удалить позицию ${number}`);
      remove.title = remove.getAttribute("aria-label");
    });
    empty.hidden = rowNodes.length > 0;
    count.textContent = `${rowNodes.length} из ${MAX_CONTENTS}`;
    addButton.disabled = rowNodes.length >= MAX_CONTENTS;
  }

  function addRow(item = {}) {
    const nameInput = h("input", {
      class: "input",
      type: "text",
      maxlength: 200,
      placeholder: "Например, кабель USB-C",
      autocomplete: "off",
      value: item.name ?? "",
    });
    const quantityInput = h("input", {
      class: "input",
      type: "number",
      min: 1,
      max: 1000000,
      step: 1,
      inputmode: "numeric",
      value: item.quantity ?? 1,
    });
    const noteInput = h("input", {
      class: "input",
      type: "text",
      maxlength: 500,
      placeholder: "Необязательно",
      autocomplete: "off",
      value: item.note ?? "",
    });

    const up = iconButton({
      iconName: "arrow-up",
      label: "Переместить выше",
      className: "editor-move-up",
      onClick: () => moveRow(row, -1),
    });
    const down = iconButton({
      iconName: "arrow-down",
      label: "Переместить ниже",
      className: "editor-move-down",
      onClick: () => moveRow(row, 1),
    });
    const remove = iconButton({
      iconName: "trash",
      label: "Удалить позицию",
      className: "editor-remove",
      onClick: () => {
        row.remove();
        sync();
      },
    });

    const cell = (kind, label, control) =>
      h(
        "label",
        { class: `editor-cell editor-row__${kind}` },
        h("span", { class: "editor-mobile-label" }, label),
        control,
      );

    const row = h(
      "div",
      { class: "editor-row" },
      cell("name", "Название", nameInput),
      cell("qty", "Кол-во", quantityInput),
      cell("note", "Примечание", noteInput),
      h("div", { class: "editor-row__actions" }, up, down, remove),
    );
    rows.append(row);
    sync();
    return row;
  }

  function collect() {
    const items = [];
    const rowNodes = Array.from(rows.children);
    for (let index = 0; index < rowNodes.length; index += 1) {
      const row = rowNodes[index];
      row.classList.remove("is-invalid");
      const nameInput = row.querySelector(".editor-row__name input");
      const quantityInput = row.querySelector(".editor-row__qty input");
      const noteInput = row.querySelector(".editor-row__note input");
      const name = nameInput.value.trim();
      const note = noteInput.value.trim();
      const quantity = Number(quantityInput.value);
      const number = index + 1;

      if (!name && !note) continue;
      if (!name) {
        row.classList.add("is-invalid");
        nameInput.focus();
        return { items: [], error: `Укажите название позиции ${number}.`, focus: nameInput };
      }
      if (name.length > 200) {
        row.classList.add("is-invalid");
        nameInput.focus();
        return {
          items: [],
          error: `Название позиции ${number} длиннее 200 символов.`,
          focus: nameInput,
        };
      }
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000000) {
        row.classList.add("is-invalid");
        quantityInput.focus();
        return {
          items: [],
          error: `Количество в позиции ${number} должно быть целым числом от 1 до 1 000 000.`,
          focus: quantityInput,
        };
      }
      if (note.length > 500) {
        row.classList.add("is-invalid");
        noteInput.focus();
        return {
          items: [],
          error: `Примечание позиции ${number} длиннее 500 символов.`,
          focus: noteInput,
        };
      }
      items.push({ name, quantity, note: note || null });
    }
    if (items.length > MAX_CONTENTS) {
      return {
        items: [],
        error: `В одном ящике можно сохранить не более ${MAX_CONTENTS} позиций.`,
        focus: null,
      };
    }
    return { items, error: null, focus: null };
  }

  if (initialItems.length) {
    initialItems.forEach((item) => addRow(item));
  } else if (startWithBlankRow) {
    addRow();
  }
  sync();

  return { element, collect, addRow };
}
