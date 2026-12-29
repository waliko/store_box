import { api } from "../api.js";
import { createContentsEditor } from "../contents-editor.js";
import { navigate } from "../router.js";
import {
  button,
  categoryPill,
  closeModal,
  codeMark,
  confirmDialog,
  countLabel,
  emptyState,
  formError,
  h,
  hideFormError,
  icon,
  iconButton,
  mount,
  openLightbox,
  openModal,
  renderLoader,
  setBusy,
  showFormError,
  toast,
} from "../ui.js";
import {
  formatBytes,
  formatDateTime,
  formatNumber,
  sortCategories,
} from "../utils.js";

const FORMAT_LABELS = {
  "image/jpeg": "JPEG",
  "image/png": "PNG",
  "image/webp": "WebP",
};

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

export async function renderBoxDetail({ container, params, isCurrent }) {
  const boxId = params.id;
  renderLoader(container, "Открываем карточку ящика…");

  const [initialBox, initialCategories, config] = await Promise.all([
    api.getBox(boxId),
    api.listCategories(),
    api.getConfig(),
  ]);
  if (!isCurrent()) return;

  let box = initialBox;
  let categories = sortCategories(initialCategories);
  let uploading = false;
  let uploadState = null;
  let uploadInput = null;
  let uploadProgress = null;
  let uploadProgressText = null;

  const acceptedTypes = new Set(config.accepted_photo_types || []);
  const formatsLabel = (config.accepted_photo_types || [])
    .map((type) => FORMAT_LABELS[type] || type)
    .join(" · ");
  const maxPhotoLabel = formatBytes(config.max_photo_bytes);

  function updateTitle() {
    document.title = `Ящик ${box.code} · Box Storage`;
  }
  updateTitle();

  function applyBox(updated, { preserveScroll = true } = {}) {
    const scrollY = window.scrollY;
    box = updated;
    updateTitle();
    draw();
    if (preserveScroll) window.scrollTo({ top: scrollY });
  }

  async function refreshBox() {
    const updated = await api.getBox(boxId);
    applyBox(updated);
  }

  async function refreshPageData() {
    const scrollY = window.scrollY;
    const [updated, freshCategories] = await Promise.all([
      api.getBox(boxId),
      api.listCategories(),
    ]);
    box = updated;
    categories = sortCategories(freshCategories);
    updateTitle();
    draw();
    window.scrollTo({ top: scrollY });
  }

  function syncProgress() {
    if (!uploadProgress) return;
    if (!uploading || !uploadState) {
      uploadProgress.hidden = true;
      return;
    }
    uploadProgress.hidden = false;
    uploadProgressText.textContent = `Загружаем фото: ${uploadState.done} из ${uploadState.total}…`;
  }

  function setPickersDisabled(disabled) {
    for (const node of container.querySelectorAll("[data-photo-picker]")) {
      if (node instanceof HTMLButtonElement) node.disabled = disabled;
    }
    uploadProgress?.classList.toggle("is-active", disabled);
  }

  async function handleFiles(fileList) {
    if (uploading) return;
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const acceptedFiles = [];
    const skipped = [];
    for (const file of files) {
      const type = file.type === "image/jpg" ? "image/jpeg" : file.type;
      if (type && !acceptedTypes.has(type)) {
        skipped.push(`${file.name || "файл"} — формат не поддерживается`);
        continue;
      }
      if (file.size > config.max_photo_bytes) {
        skipped.push(
          `${file.name || "файл"} — больше ${formatBytes(config.max_photo_bytes)}`,
        );
        continue;
      }
      acceptedFiles.push(file);
    }

    if (skipped.length) {
      const shown = skipped.slice(0, 3).join("; ");
      const rest = skipped.length > 3 ? ` и ещё ${skipped.length - 3}` : "";
      toast(
        `Не добавлены: ${shown}${rest}. Допустимы ${formatsLabel} до ${maxPhotoLabel}.`,
        "error",
        { duration: 6500 },
      );
    }
    if (!acceptedFiles.length) return;

    uploading = true;
    uploadState = { done: 0, total: acceptedFiles.length };
    setPickersDisabled(true);
    syncProgress();

    let uploaded = 0;
    const failed = [];
    for (const file of acceptedFiles) {
      try {
        await api.uploadPhoto(box.id, file);
        uploaded += 1;
      } catch (error) {
        failed.push(`${file.name || "файл"}: ${error.message}`);
      }
      uploadState.done += 1;
      syncProgress();
    }

    uploading = false;
    uploadState = null;
    syncProgress();
    setPickersDisabled(false);

    if (uploaded) {
      try {
        await refreshBox();
      } catch (error) {
        failed.push(error.message);
      }
      if (!failed.length) {
        toast(
          uploaded === 1 ? "Фотография загружена." : `Загружено фотографий: ${uploaded}.`,
          "success",
        );
      }
    }
    if (failed.length) {
      const message =
        failed.length === 1
          ? failed[0]
          : `Не удалось загрузить ${failed.length} фото. ${failed[0]}`;
      toast(message, "error", { duration: 7000 });
    }
  }

  async function handleSetPrimary(photo, trigger) {
    if (trigger) trigger.disabled = true;
    try {
      await api.setPrimaryPhoto(photo.id);
      await refreshBox();
      toast("Основное фото изменено.", "success");
    } catch (error) {
      if (trigger?.isConnected) trigger.disabled = false;
      toast(error.message, "error");
    }
  }

  async function handleDeletePhoto(photo) {
    const confirmed = await confirmDialog({
      title: "Удалить фотографию?",
      message: photo.is_primary
        ? "Это основное фото. После удаления основным станет самое раннее из оставшихся фотографий ящика."
        : "Фотография будет удалена с сервера без возможности восстановления.",
      confirmLabel: "Удалить фото",
    });
    if (!confirmed) return;
    try {
      await api.deletePhoto(photo.id);
      await refreshBox();
      toast("Фотография удалена.", "success");
    } catch (error) {
      toast(error.message, "error");
    }
  }

  async function handleDeleteBox() {
    const confirmed = await confirmDialog({
      title: `Удалить ящик ${box.code}?`,
      message:
        "Ящик, его содержимое, фотографии и файлы будут удалены без возможности восстановления.",
      confirmLabel: "Удалить ящик",
    });
    if (!confirmed) return;
    try {
      await api.deleteBox(box.id);
      toast(`Ящик ${box.code} удалён.`, "success");
      navigate("/boxes");
    } catch (error) {
      toast(error.message, "error");
    }
  }

  function openEditModal() {
    const errorBox = formError();
    const formId = "edit-box-form";
    const descriptionInput = h("textarea", {
      class: "textarea",
      id: "edit-box-description",
      name: "description",
      rows: 3,
      maxlength: 2000,
      placeholder: "Например: стеллаж 2, полка 3, нижний ряд",
    });
    descriptionInput.value = box.description || "";

    const categorySelect = h(
      "select",
      {
        class: "select",
        id: "edit-box-category",
        name: "category_id",
      },
      categories.map((category) => {
        const current = category.id === box.category.id;
        const full = category.box_count >= 99;
        return h(
          "option",
          {
            value: category.id,
            disabled: full && !current,
            selected: current,
          },
          `${category.letter} — ${category.name} · ${category.box_count} из 99${full ? " · нет мест" : ""}${current ? " · текущая" : ""}`,
        );
      }),
    );
    categorySelect.value = String(box.category.id);

    const moveHint = h("div", { class: "inline-note inline-note--soft", hidden: true });
    function updateMoveHint() {
      const selected = categories.find(
        (category) => String(category.id) === categorySelect.value,
      );
      if (selected && selected.id !== box.category.id) {
        moveHint.hidden = false;
        moveHint.replaceChildren(
          icon("swap", 17),
          h(
            "p",
            {},
            `Ящик перейдёт в категорию «${selected.name}» и получит новый код с буквой «${selected.letter}». Содержимое и фото сохранятся.`,
          ),
        );
      } else {
        moveHint.hidden = true;
        moveHint.replaceChildren();
      }
    }
    categorySelect.addEventListener("change", updateMoveHint);

    let saveButton = null;

    async function handleSubmit(event) {
      event.preventDefault();
      hideFormError(errorBox);
      const description = descriptionInput.value.trim();
      const categoryId = Number(categorySelect.value);
      const payload = {};
      if (description !== (box.description || "")) {
        payload.description = description || null;
      }
      if (categoryId !== box.category.id) payload.category_id = categoryId;

      if (!Object.keys(payload).length) {
        closeModal();
        toast("Изменений нет.", "info");
        return;
      }

      const moved = categoryId !== box.category.id;
      setBusy(saveButton, true, "Сохраняем…");
      let updated;
      try {
        updated = await api.updateBox(box.id, payload);
      } catch (error) {
        showFormError(errorBox, error.message);
        setBusy(saveButton, false);
        errorBox.scrollIntoView({ block: "nearest" });
        return;
      }
      closeModal();
      toast(
        moved
          ? `Ящик перенесён. Новый код — ${updated.code}.`
          : "Изменения сохранены.",
        "success",
      );
      try {
        await refreshPageData();
      } catch (error) {
        toast(error.message, "error");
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
          { class: "field", for: "edit-box-description" },
          h("span", { class: "field__label" }, "Описание"),
          descriptionInput,
          h(
            "span",
            { class: "field__hint" },
            "Оставьте пустым, чтобы убрать описание. До 2000 символов.",
          ),
        ),
        h(
          "label",
          { class: "field", for: "edit-box-category" },
          h("span", { class: "field__label" }, "Категория"),
          h(
            "span",
            { class: "select-wrap" },
            categorySelect,
            icon("chevron-down", 18),
          ),
          h(
            "span",
            { class: "field__hint" },
            "При переносе в другую категорию изменится буква и код ящика.",
          ),
        ),
      ),
      moveHint,
    );

    saveButton = button({
      label: "Сохранить",
      type: "submit",
      form: formId,
    });

    openModal({
      title: `Изменить ящик ${box.code}`,
      subtitle: "Можно изменить описание или перенести ящик в другую категорию.",
      body: form,
      footer: [
        button({ label: "Отмена", variant: "secondary", onClick: closeModal }),
        saveButton,
      ],
      size: "md",
    });
    requestAnimationFrame(() => {
      descriptionInput.focus();
      descriptionInput.setSelectionRange(
        descriptionInput.value.length,
        descriptionInput.value.length,
      );
    });
  }

  function openContentsModal() {
    const errorBox = formError();
    const formId = "contents-form";
    const editor = createContentsEditor({
      initialItems: box.contents.map((item) => ({
        name: item.name,
        quantity: item.quantity,
        note: item.note,
      })),
    });

    let saveButton = null;

    async function handleSubmit(event) {
      event.preventDefault();
      hideFormError(errorBox);
      const result = editor.collect();
      if (result.error) {
        showFormError(errorBox, result.error);
        result.focus?.focus();
        errorBox.scrollIntoView({ block: "nearest" });
        return;
      }
      setBusy(saveButton, true, "Сохраняем…");
      try {
        const updated = await api.replaceContents(box.id, result.items);
        closeModal();
        applyBox(updated);
        toast("Содержимое обновлено.", "success");
      } catch (error) {
        showFormError(errorBox, error.message);
        setBusy(saveButton, false);
        errorBox.scrollIntoView({ block: "nearest" });
      }
    }

    const form = h(
      "form",
      { id: formId, class: "form-stack", novalidate: true, onSubmit: handleSubmit },
      errorBox,
      editor.element,
    );

    saveButton = button({
      label: "Сохранить содержимое",
      type: "submit",
      form: formId,
    });

    openModal({
      title: `Содержимое ящика ${box.code}`,
      subtitle:
        "Изменения заменят весь список. Порядок строк сохранится; пустой список очистит содержимое.",
      body: form,
      footer: [
        button({ label: "Отмена", variant: "secondary", onClick: closeModal }),
        saveButton,
      ],
      size: "lg",
    });
  }

  function openPicker() {
    if (uploading) return;
    uploadInput?.click();
  }

  function wireDropzone(dropTarget, body) {
    const setActive = (active) => dropTarget.classList.toggle("is-dragover", active);
    body.addEventListener("dragover", (event) => {
      const types = Array.from(event.dataTransfer?.types || []);
      if (!types.includes("Files")) return;
      event.preventDefault();
      if (uploading) {
        event.dataTransfer.dropEffect = "none";
      } else {
        event.dataTransfer.dropEffect = "copy";
        setActive(true);
      }
    });
    body.addEventListener("dragleave", (event) => {
      if (!body.contains(event.relatedTarget)) setActive(false);
    });
    body.addEventListener("drop", (event) => {
      event.preventDefault();
      setActive(false);
      if (uploading) return;
      const files = Array.from(event.dataTransfer?.files || []);
      if (files.length) handleFiles(files);
    });
  }

  function photoTile(photo, primary) {
    const actions = [];
    if (!primary) {
      actions.push(
        iconButton({
          iconName: "star",
          label: "Сделать это фото основным",
          className: "photo-action",
          onClick: (event) => handleSetPrimary(photo, event.currentTarget),
        }),
      );
    }
    actions.push(
      iconButton({
        iconName: "trash",
        label: "Удалить это фото",
        className: "photo-action photo-action--danger",
        onClick: () => handleDeletePhoto(photo),
      }),
    );

    return h(
      "figure",
      { class: `photo-tile${primary ? " photo-tile--main" : ""}` },
      h(
        "button",
        {
          type: "button",
          class: "photo-tile__open",
          "aria-label": `Открыть ${primary ? "основное фото" : "фотографию"} в полном размере`,
          onClick: () =>
            openLightbox({
              url: photo.url,
              caption: `Ящик ${box.code}`,
              subtitle: primary ? "Основное фото" : "Фотография содержимого",
            }),
        },
        h("img", {
          src: photo.url,
          alt: "",
          loading: "lazy",
          decoding: "async",
        }),
      ),
      primary
        ? h(
            "span",
            { class: "photo-tile__badge" },
            icon("star", 12),
            "Основное",
          )
        : null,
      h("div", { class: "photo-tile__actions" }, actions),
    );
  }

  function buildPhotosPanel() {
    const photos = box.photos;
    const primary = photos.find((photo) => photo.is_primary) || photos[0] || null;
    const others = photos.filter((photo) => photo !== primary);
    const countBadge = h(
      "span",
      { class: "count-badge" },
      countLabel(photos.length, "фото", "фото", "фото"),
    );

    const fileInput = h("input", {
      type: "file",
      class: "sr-only",
      accept: (config.accepted_photo_types || []).join(","),
      multiple: true,
      tabindex: "-1",
      "aria-hidden": "true",
      onChange: (event) => {
        const selected = Array.from(event.target.files || []);
        event.target.value = "";
        handleFiles(selected);
      },
    });
    uploadInput = fileInput;

    uploadProgressText = h("span", { class: "upload-progress__text" });
    uploadProgress = h(
      "div",
      {
        class: "upload-progress",
        role: "status",
        "aria-live": "polite",
        hidden: true,
      },
      h("span", { class: "spinner spinner--sm", "aria-hidden": "true" }),
      uploadProgressText,
    );

    const addButton = photos.length
      ? button({
          label: "Добавить",
          iconName: "upload",
          variant: "secondary",
          size: "sm",
          onClick: openPicker,
          disabled: uploading,
          className: "photos-panel__add",
        })
      : null;
    if (addButton) addButton.dataset.photoPicker = "";

    const head = h(
      "div",
      { class: "panel__head" },
      h(
        "div",
        { class: "panel__title-group" },
        h("h2", { class: "panel__title", id: "photos-title" }, "Фотографии"),
        countBadge,
      ),
      addButton,
    );

    const body = h("div", { class: "panel__body photos-panel__body" });
    let dropTarget;

    if (!primary) {
      dropTarget = h(
        "button",
        {
          type: "button",
          class: "photo-empty",
          onClick: openPicker,
          disabled: uploading,
        },
        h(
          "span",
          { class: "photo-empty__icon", "aria-hidden": "true" },
          icon("camera", 27),
        ),
        h("strong", {}, "Добавьте фото содержимого"),
        h(
          "span",
          {},
          "Перетащите файлы сюда или выберите на устройстве. Первое фото станет основным.",
        ),
        h(
          "span",
          { class: "photo-empty__formats" },
          `${formatsLabel} · до ${maxPhotoLabel}`,
        ),
      );
      dropTarget.dataset.photoPicker = "";
      body.append(dropTarget, fileInput, uploadProgress);
    } else {
      const gallery = h(
        "div",
        { class: "photo-gallery" },
        photoTile(primary, true),
        others.length
          ? h(
              "div",
              { class: "photo-thumbs" },
              others.map((photo) => photoTile(photo, false)),
            )
          : null,
      );
      dropTarget = h(
        "button",
        {
          type: "button",
          class: "photo-drop",
          onClick: openPicker,
          disabled: uploading,
        },
        icon("upload", 18),
        h("span", {}, `Добавить ещё фото · ${formatsLabel} до ${maxPhotoLabel}`),
      );
      dropTarget.dataset.photoPicker = "";
      body.append(gallery, dropTarget, fileInput, uploadProgress);
    }
    wireDropzone(dropTarget, body);

    return h(
      "section",
      {
        class: "panel photos-panel",
        "aria-labelledby": "photos-title",
      },
      head,
      body,
    );
  }

  function buildContentsPanel() {
    const items = box.contents;
    const countBadge = h(
      "span",
      { class: "count-badge" },
      countLabel(items.length, "позиция", "позиции", "позиций"),
    );
    const editButton = items.length
      ? button({
          label: "Редактировать",
          iconName: "edit",
          variant: "secondary",
          size: "sm",
          onClick: openContentsModal,
        })
      : null;

    const head = h(
      "div",
      { class: "panel__head" },
      h(
        "div",
        { class: "panel__title-group" },
        h("h2", { class: "panel__title", id: "contents-title" }, "Содержимое"),
        countBadge,
      ),
      editButton,
    );

    if (!items.length) {
      return h(
        "section",
        {
          class: "panel contents-panel",
          "aria-labelledby": "contents-title",
        },
        head,
        h(
          "div",
          { class: "panel__body" },
          emptyState({
            iconName: "layers",
            title: "Содержимое пока не описано",
            text: "Добавьте позиции: название, количество и примечание. По названиям и примечаниям работает поиск.",
            actions: [
              button({
                label: "Добавить содержимое",
                iconName: "plus",
                variant: "secondary",
                onClick: openContentsModal,
              }),
            ],
          }),
        ),
      );
    }

    const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);
    const list = h(
      "ol",
      { class: "contents-list" },
      items.map((item, index) =>
        h(
          "li",
          { class: "contents-item" },
          h(
            "span",
            { class: "contents-item__index", "aria-hidden": "true" },
            String(index + 1).padStart(2, "0"),
          ),
          h(
            "span",
            { class: "contents-item__main" },
            h("span", { class: "contents-item__name" }, item.name),
            item.note
              ? h("span", { class: "contents-item__note" }, item.note)
              : null,
          ),
          h(
            "span",
            {
              class: "contents-item__qty",
              title: `Количество: ${formatNumber(item.quantity)}`,
              "aria-label": `Количество: ${formatNumber(item.quantity)}`,
            },
            `× ${formatNumber(item.quantity)}`,
          ),
        ),
      ),
    );

    return h(
      "section",
      {
        class: "panel contents-panel",
        "aria-labelledby": "contents-title",
      },
      head,
      h(
        "div",
        { class: "panel__body contents-panel__body" },
        list,
        h(
          "div",
          { class: "contents-panel__footer" },
          h("span", {}, `Позиций: ${formatNumber(items.length)}`),
          h("span", {}, `Всего единиц: ${formatNumber(totalUnits)}`),
        ),
      ),
    );
  }

  function draw() {
    const hero = h(
      "section",
      { class: "box-hero", "aria-labelledby": "box-title" },
      h(
        "div",
        { class: "box-hero__main" },
        h(
          "div",
          { class: "box-hero__identity" },
          h(
            "h1",
            {
              class: "box-hero__code",
              id: "box-title",
              "aria-label": `Ящик ${box.code}`,
            },
            codeMark(box.code, { size: "xl" }),
          ),
          h(
            "div",
            { class: "box-hero__about" },
            h(
              "div",
              { class: "box-hero__meta" },
              categoryPill(box.category),
              h(
                "span",
                { class: "box-hero__updated" },
                icon("clock", 15),
                `Обновлён ${formatDateTime(box.updated_at)}`,
              ),
            ),
            h(
              "p",
              { class: `box-hero__desc${box.description ? "" : " is-muted"}` },
              box.description || "Описание не добавлено",
            ),
          ),
        ),
      ),
      h(
        "div",
        { class: "box-hero__actions" },
        button({
          label: "Изменить",
          iconName: "edit",
          variant: "secondary",
          onClick: openEditModal,
        }),
        button({
          label: "Удалить",
          iconName: "trash",
          variant: "soft-danger",
          onClick: handleDeleteBox,
        }),
      ),
    );

    const page = h(
      "div",
      { class: "page box-detail-page" },
      backLink(),
      hero,
      h(
        "div",
        { class: "box-detail-grid" },
        buildPhotosPanel(),
        buildContentsPanel(),
      ),
    );
    mount(container, page);
    syncProgress();
  }

  draw();
}
