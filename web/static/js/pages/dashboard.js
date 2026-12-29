import { api } from "../api.js";
import { navigate } from "../router.js";
import {
  button,
  categoryPill,
  countLabel,
  emptyState,
  h,
  icon,
  letterTile,
  linkButton,
  mount,
  pageHeader,
  renderLoader,
} from "../ui.js";
import { formatNumber, searchTokens, sortCategories } from "../utils.js";

function statCard({ label, value, hint, iconName, modifier }) {
  return h(
    "article",
    { class: "stat-card" },
    h(
      "div",
      { class: "stat-card__top" },
      h("span", { class: "stat-card__label" }, label),
      h(
        "span",
        { class: `stat-card__icon stat-card__icon--${modifier}`, "aria-hidden": "true" },
        icon(iconName, 20),
      ),
    ),
    h("strong", { class: "stat-card__value" }, formatNumber(value)),
    h("span", { class: "stat-card__hint" }, hint),
  );
}

function recentItem(box) {
  return h(
    "a",
    { class: "recent-item", href: `/boxes/${box.id}`, "data-link": true },
    h(
      "span",
      { class: "recent-item__thumb" },
      box.primary_photo_url
        ? h("img", {
            src: box.primary_photo_url,
            alt: "",
            loading: "lazy",
            decoding: "async",
          })
        : icon("box", 22),
    ),
    h(
      "span",
      { class: "recent-item__main" },
      h(
        "span",
        { class: "recent-item__title" },
        h("span", { class: "recent-item__code" }, box.code),
        categoryPill(box.category),
      ),
      h(
        "span",
        {
          class: `recent-item__desc${box.description ? "" : " is-muted"}`,
        },
        box.description || "Без описания",
      ),
      h(
        "span",
        { class: "recent-item__meta" },
        countLabel(box.contents_count, "позиция", "позиции", "позиций"),
        h("span", { class: "meta-dot", "aria-hidden": "true" }),
        box.photos_count
          ? countLabel(box.photos_count, "фото", "фото", "фото")
          : "без фото",
      ),
    ),
    icon("chevron-right", 18, "recent-item__chevron"),
  );
}

function categoryMini(category) {
  const progress = Math.min(100, (category.box_count / 99) * 100);
  return h(
    "a",
    {
      class: "category-mini",
      href: `/boxes?category=${category.id}`,
      "data-link": true,
    },
    h(
      "span",
      { class: "category-mini__row" },
      letterTile(category.letter, { size: "md" }),
      h(
        "span",
        { class: "category-mini__text" },
        h("span", { class: "category-mini__name" }, category.name),
        h(
          "span",
          { class: "category-mini__count" },
          `${category.box_count} из 99 ящиков`,
        ),
      ),
      icon("chevron-right", 17, "category-mini__chevron"),
    ),
    h(
      "span",
      {
        class: "progress",
        role: "progressbar",
        "aria-valuemin": 0,
        "aria-valuemax": 99,
        "aria-valuenow": category.box_count,
        "aria-label": `Занято ${category.box_count} из 99 кодов`,
      },
      h("span", { class: "progress__bar", style: { "--progress": `${progress}%` } }),
    ),
  );
}

function onboarding() {
  const steps = [
    {
      number: "01",
      iconName: "tag",
      title: "Создайте категории",
      text: "Например, «Кабели» с буквой К. Буква станет префиксом кодов.",
    },
    {
      number: "02",
      iconName: "box",
      title: "Добавьте ящики",
      text: "Опишите содержимое и загрузите фотографии. Код назначится сам.",
    },
    {
      number: "03",
      iconName: "search",
      title: "Ищите по содержимому",
      text: "Найдите нужный ящик по названию или примечанию позиции.",
    },
  ];
  return h(
    "section",
    { class: "panel onboarding", "aria-labelledby": "onboarding-title" },
    h(
      "div",
      { class: "onboarding__intro" },
      h("p", { class: "eyebrow" }, "С чего начать"),
      h("h2", { class: "onboarding__title", id: "onboarding-title" }, "Настройте склад за три шага"),
      h(
        "p",
        { class: "onboarding__text" },
        "Пока здесь пусто. Начните с категорий: они задают буквы, из которых складываются коды ящиков.",
      ),
      linkButton({
        href: "/categories",
        label: "Создать первую категорию",
        iconName: "plus",
      }),
    ),
    h(
      "div",
      { class: "onboarding__steps" },
      steps.map((step) =>
        h(
          "article",
          { class: "onboarding-step" },
          h(
            "div",
            { class: "onboarding-step__top" },
            h("span", { class: "onboarding-step__number" }, step.number),
            h(
              "span",
              { class: "onboarding-step__icon", "aria-hidden": "true" },
              icon(step.iconName, 20),
            ),
          ),
          h("h3", { class: "onboarding-step__title" }, step.title),
          h("p", { class: "onboarding-step__text" }, step.text),
        ),
      ),
    ),
  );
}

export async function renderDashboard({ container, isCurrent }) {
  renderLoader(container, "Собираем сводку по складу…");
  const [stats, categoriesRaw, recent] = await Promise.all([
    api.getStats(),
    api.listCategories(),
    api.listBoxes({ limit: 5, sort: "newest" }),
  ]);
  if (!isCurrent()) return;

  document.title = "Обзор склада · Box Storage";
  const categories = sortCategories(categoriesRaw);

  const searchInput = h("input", {
    type: "search",
    name: "q",
    placeholder: "Кабель USB, отвёртки, инструкция…",
    "aria-label": "Что ищем в ящиках",
    autocomplete: "off",
    maxlength: 200,
    required: true,
    onInput: () => searchInput.setCustomValidity(""),
  });
  const searchForm = h(
    "form",
    {
      class: "search-hero__form",
      role: "search",
      onSubmit: (event) => {
        event.preventDefault();
        const query = searchInput.value.trim();
        if (!searchTokens(query).length) {
          searchInput.setCustomValidity("Введите хотя бы одно слово для поиска.");
          searchInput.reportValidity();
          searchInput.focus();
          return;
        }
        searchInput.setCustomValidity("");
        navigate(`/search?q=${encodeURIComponent(query)}`);
      },
    },
    icon("search", 20),
    searchInput,
    button({
      label: "Найти",
      type: "submit",
      iconAfter: "arrow-right",
      className: "search-hero__submit",
    }),
  );

  const hero = h(
    "section",
    { class: "search-hero", "aria-labelledby": "hero-title" },
    h(
      "div",
      { class: "search-hero__inner" },
      h("p", { class: "eyebrow eyebrow--lime" }, "Поиск по содержимому"),
      h(
        "h2",
        { class: "search-hero__title", id: "hero-title" },
        "Знаете, что лежит в ящике? Найдите его за секунды.",
      ),
      h(
        "p",
        { class: "search-hero__text" },
        "Введите название или примечание. Можно искать часть слова или несколько слов — например, «кабель usb».",
      ),
      searchForm,
    ),
    h(
      "span",
      { class: "search-hero__art", "aria-hidden": "true" },
      icon("boxes", 250),
    ),
  );

  const statsRow = h(
    "div",
    { class: "stats-grid", "aria-label": "Сводка по складу" },
    statCard({
      label: "Ящиков",
      value: stats.boxes_total,
      hint: "всего на складе",
      iconName: "boxes",
      modifier: "green",
    }),
    statCard({
      label: "Категорий",
      value: stats.categories_total,
      hint: "закреплено букв",
      iconName: "tag",
      modifier: "orange",
    }),
    statCard({
      label: "Позиций содержимого",
      value: stats.contents_total,
      hint: "во всех ящиках",
      iconName: "layers",
      modifier: "blue",
    }),
    statCard({
      label: "Фотографий",
      value: stats.photos_total,
      hint: "загружено к ящикам",
      iconName: "image",
      modifier: "rose",
    }),
  );

  const page = h(
    "div",
    { class: "page dashboard-page" },
    pageHeader({
      eyebrow: "Главная",
      title: "Обзор склада",
      subtitle:
        "Следите за наполнением ящиков, фотографиями и содержимым. Начните с поиска или откройте нужный раздел.",
      actions: [
        linkButton({
          href: "/boxes/new",
          label: "Добавить ящик",
          iconName: "plus",
        }),
      ],
    }),
    hero,
    statsRow,
  );

  if (!categories.length) {
    page.append(onboarding());
  } else {
    const recentPanel = h(
      "section",
      { class: "panel recent-panel", "aria-labelledby": "recent-title" },
      h(
        "div",
        { class: "panel__head" },
        h("h2", { class: "panel__title", id: "recent-title" }, "Недавно добавленные"),
        h(
          "a",
          { class: "panel__link", href: "/boxes", "data-link": true },
          "Все ящики",
          icon("arrow-right", 16),
        ),
      ),
      h(
        "div",
        { class: "panel__body" },
        recent.items.length
          ? h("div", { class: "recent-list" }, recent.items.map(recentItem))
          : emptyState({
              iconName: "boxes",
              title: "Ящиков пока нет",
              text: "Создайте первый ящик — код назначится автоматически.",
              actions: [
                linkButton({
                  href: "/boxes/new",
                  label: "Создать ящик",
                  iconName: "plus",
                  size: "sm",
                }),
              ],
            }),
      ),
    );

    const visibleCategories = categories.slice(0, 5);
    const categoriesPanel = h(
      "section",
      { class: "panel categories-panel", "aria-labelledby": "categories-title" },
      h(
        "div",
        { class: "panel__head" },
        h("h2", { class: "panel__title", id: "categories-title" }, "Категории"),
        h(
          "a",
          { class: "panel__link", href: "/categories", "data-link": true },
          "Управлять",
          icon("arrow-right", 16),
        ),
      ),
      h(
        "div",
        { class: "panel__body" },
        h("div", { class: "category-mini-list" }, visibleCategories.map(categoryMini)),
        categories.length > visibleCategories.length
          ? h(
              "a",
              { class: "panel__more", href: "/categories", "data-link": true },
              `Ещё ${categories.length - visibleCategories.length} на странице категорий`,
            )
          : null,
      ),
    );

    page.append(
      h(
        "div",
        { class: "dashboard-grid" },
        recentPanel,
        categoriesPanel,
      ),
    );
  }

  mount(container, page);
}
