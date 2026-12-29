import { api, ApiError } from "../api.js";
import { navigate } from "../router.js";
import {
  categoryPill,
  countLabel,
  emptyState,
  h,
  icon,
  linkButton,
  mount,
  pageHeader,
  pagination,
  renderLoader,
} from "../ui.js";
import {
  BOXES_PER_PAGE,
  formatDateTime,
  formatNumber,
  parsePositiveInt,
  sortCategories,
  toneForLetter,
} from "../utils.js";

function boxesUrl({ categoryId = null, page = 1 } = {}) {
  const params = new URLSearchParams();
  if (categoryId) params.set("category", categoryId);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/boxes?${query}` : "/boxes";
}

function boxCard(box) {
  const tone = toneForLetter(box.category.letter);
  const hasPhoto = Boolean(box.primary_photo_url);
  return h(
    "a",
    { class: "box-card", href: `/boxes/${box.id}`, "data-link": true },
    h(
      "div",
      { class: `box-card__media${hasPhoto ? " has-photo" : ""}` },
      hasPhoto
        ? h("img", {
            class: "box-card__img",
            src: box.primary_photo_url,
            alt: `Фото содержимого ящика ${box.code}`,
            loading: "lazy",
            decoding: "async",
          })
        : h(
            "div",
            { class: "box-card__placeholder" },
            h(
              "span",
              {
                class: `box-card__ghost tone-${tone}`,
                "aria-hidden": "true",
              },
              box.category.letter,
            ),
            h(
              "span",
              { class: "box-card__placeholder-label" },
              icon("camera-off", 16),
              "Фото не загружено",
            ),
          ),
      h("span", { class: "box-card__code" }, box.code),
      box.photos_count
        ? h(
            "span",
            { class: "box-card__photo-count", title: "Количество фотографий" },
            icon("image", 15),
            formatNumber(box.photos_count),
          )
        : null,
    ),
    h(
      "div",
      { class: "box-card__body" },
      h("div", { class: "box-card__category" }, categoryPill(box.category)),
      h(
        "h2",
        { class: `box-card__title${box.description ? "" : " is-muted"}` },
        box.description || "Без описания",
      ),
      h(
        "p",
        { class: "box-card__updated" },
        icon("clock", 14),
        `Обновлён ${formatDateTime(box.updated_at)}`,
      ),
    ),
    h(
      "div",
      { class: "box-card__footer" },
      h(
        "span",
        { class: "box-card__contents" },
        icon("layers", 16),
        countLabel(box.contents_count, "позиция", "позиции", "позиций"),
      ),
      h(
        "span",
        { class: "box-card__open" },
        "Открыть",
        icon("arrow-right", 16),
      ),
    ),
  );
}

function filterChip({ href, label, count = null, letter = null, active = false }) {
  return h(
    "a",
    {
      class: `filter-chip${active ? " is-active" : ""}`,
      href,
      "data-link": true,
      "aria-current": active ? "page" : null,
    },
    letter ? h("span", { class: "filter-chip__letter" }, letter) : null,
    h("span", {}, label),
    count !== null ? h("span", { class: "filter-chip__count" }, formatNumber(count)) : null,
  );
}

export async function renderBoxes({ container, query, isCurrent }) {
  renderLoader(container, "Загружаем ящики…");
  const categories = sortCategories(await api.listCategories());
  const categoryParam = query.get("category");
  const activeCategory = categoryParam
    ? categories.find((category) => String(category.id) === categoryParam)
    : null;
  if (categoryParam && !activeCategory) {
    throw new ApiError("Категория не найдена.", 404);
  }

  const categoryId = activeCategory ? activeCategory.id : null;
  const requestedPage = parsePositiveInt(query.get("page"), 1);
  const offset = (requestedPage - 1) * BOXES_PER_PAGE;
  const result = await api.listBoxes({
    categoryId,
    limit: BOXES_PER_PAGE,
    offset,
  });
  if (!isCurrent()) return;

  const totalPages = Math.max(1, Math.ceil(result.total / BOXES_PER_PAGE));
  if (requestedPage > totalPages) {
    navigate(boxesUrl({ categoryId, page: totalPages }), { replace: true });
    return;
  }

  document.title = activeCategory
    ? `${activeCategory.name} — ящики · Box Storage`
    : "Ящики · Box Storage";

  const totalAll = categories.reduce((sum, category) => sum + category.box_count, 0);
  const header = pageHeader({
    eyebrow: "Хранение",
    title: "Ящики",
    subtitle: activeCategory
      ? `${countLabel(result.total, "ящик", "ящика", "ящиков")} в категории «${activeCategory.name}». Буква кода — ${activeCategory.letter}.`
      : `${countLabel(result.total, "ящик", "ящика", "ящиков")} в хранении. Коды назначаются автоматически по категориям.`,
    actions: categories.length
      ? [
          linkButton({
            href: activeCategory
              ? `/boxes/new?category=${activeCategory.id}`
              : "/boxes/new",
            label: "Добавить ящик",
            iconName: "plus",
          }),
        ]
      : [],
  });

  const chips = categories.length
    ? h(
        "nav",
        { class: "filter-chips", "aria-label": "Фильтр ящиков по категориям" },
        filterChip({
          href: boxesUrl({ categoryId: null }),
          label: "Все",
          count: totalAll,
          active: !activeCategory,
        }),
        categories.map((category) =>
          filterChip({
            href: boxesUrl({ categoryId: category.id }),
            label: category.name,
            count: category.box_count,
            letter: category.letter,
            active: activeCategory?.id === category.id,
          }),
        ),
      )
    : null;

  let content;
  if (result.items.length) {
    content = h("div", { class: "box-grid" }, result.items.map(boxCard));
  } else {
    let state;
    if (activeCategory) {
      state = emptyState({
        iconName: "boxes",
        title: `В категории «${activeCategory.name}» пока нет ящиков`,
        text: "Добавьте первый ящик — буква кода уже закреплена за категорией, номер назначится автоматически.",
        actions: [
          linkButton({
            href: `/boxes/new?category=${activeCategory.id}`,
            label: "Добавить ящик",
            iconName: "plus",
          }),
          linkButton({
            href: "/boxes",
            label: "Показать все ящики",
            variant: "secondary",
          }),
        ],
      });
    } else if (!categories.length) {
      state = emptyState({
        iconName: "tag",
        title: "Сначала создайте категорию",
        text: "Категория определяет букву в коде ящика. Без категории создать ящик нельзя.",
        actions: [
          linkButton({
            href: "/categories",
            label: "Перейти к категориям",
            iconName: "tag",
          }),
        ],
      });
    } else {
      state = emptyState({
        iconName: "boxes",
        title: "Ящиков пока нет",
        text: "Создайте первый ящик, опишите содержимое и загрузите фотографии.",
        actions: [
          linkButton({
            href: "/boxes/new",
            label: "Создать ящик",
            iconName: "plus",
          }),
        ],
      });
    }
    content = h("section", { class: "panel" }, state);
  }

  const rangeStart = result.total === 0 ? 0 : offset + 1;
  const rangeEnd = Math.min(offset + BOXES_PER_PAGE, result.total);
  const pager = pagination({
    page: requestedPage,
    totalPages,
    buildHref: (page) => boxesUrl({ categoryId, page }),
    rangeLabel:
      result.total > 0 ? `Показано ${rangeStart}–${rangeEnd} из ${result.total}` : "",
  });

  mount(
    container,
    h("div", { class: "page boxes-page" }, header, chips, content, pager),
  );
}
