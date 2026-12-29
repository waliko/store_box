import { api, ApiError } from "../api.js";
import { navigate } from "../router.js";
import {
  button,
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
  SEARCH_PER_PAGE,
  formatNumber,
  highlightText,
  parsePositiveInt,
  searchTokens,
  sortCategories,
  toneForLetter,
} from "../utils.js";

function searchUrl({ query = "", categoryId = null, page = 1 } = {}) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (categoryId) params.set("category", categoryId);
  if (page > 1) params.set("page", String(page));
  const value = params.toString();
  return value ? `/search?${value}` : "/search";
}

function resultCard(item, tokens) {
  const tone = toneForLetter(item.category.letter);
  return h(
    "a",
    { class: "search-result", href: `/boxes/${item.id}`, "data-link": true },
    h(
      "div",
      { class: "search-result__media" },
      item.primary_photo_url
        ? h("img", {
            src: item.primary_photo_url,
            alt: `Фото содержимого ящика ${item.code}`,
            loading: "lazy",
            decoding: "async",
          })
        : h(
            "div",
            { class: "search-result__placeholder" },
            h(
              "span",
              {
                class: `search-result__ghost tone-${tone}`,
                "aria-hidden": "true",
              },
              item.category.letter,
            ),
            icon("image", 18),
          ),
    ),
    h(
      "div",
      { class: "search-result__body" },
      h(
        "div",
        { class: "search-result__meta" },
        h("span", { class: "search-result__code" }, item.code),
        categoryPill(item.category),
        item.photos_count
          ? h(
              "span",
              { class: "search-result__photos" },
              icon("image", 14),
              countLabel(item.photos_count, "фото", "фото", "фото"),
            )
          : null,
      ),
      h(
        "h3",
        {
          class: `search-result__title${item.description ? "" : " is-muted"}`,
        },
        item.description || "Без описания",
      ),
      h(
        "ul",
        { class: "matched-list", "aria-label": "Найденные позиции содержимого" },
        item.matched_contents.map((content) =>
          h(
            "li",
            { class: "matched-item" },
            h(
              "div",
              { class: "matched-item__head" },
              h(
                "span",
                { class: "matched-item__name" },
                highlightText(content.name, tokens),
              ),
              h(
                "span",
                { class: "matched-item__qty" },
                `× ${formatNumber(content.quantity)}`,
              ),
            ),
            content.note
              ? h(
                  "p",
                  { class: "matched-item__note" },
                  highlightText(content.note, tokens),
                )
              : null,
          ),
        ),
      ),
    ),
    icon("chevron-right", 20, "search-result__arrow"),
  );
}

function searchPrompt() {
  const tips = [
    {
      iconName: "layers",
      title: "По содержимому",
      text: "Поиск идёт по названиям и примечаниям позиций. Код, описание ящика и категория в нём не участвуют.",
    },
    {
      iconName: "search",
      title: "Все слова важны",
      text: "Ящик найдётся, только если встречаются все слова запроса — в одной позиции или в разных.",
    },
    {
      iconName: "file-text",
      title: "Часть слова подойдёт",
      text: "«кабел» найдёт «кабель» и «кабели». Регистр и разница между «е» и «ё» не важны.",
    },
  ];
  return h(
    "section",
    { class: "panel search-prompt", "aria-labelledby": "search-prompt-title" },
    h(
      "div",
      { class: "search-prompt__intro" },
      h(
        "span",
        { class: "search-prompt__icon", "aria-hidden": "true" },
        icon("search", 28),
      ),
      h("h2", { class: "search-prompt__title", id: "search-prompt-title" }, "Что будем искать?"),
      h(
        "p",
        { class: "search-prompt__text" },
        "Введите слово или несколько слов — интерфейс покажет ящики, в содержимом которых они встречаются.",
      ),
    ),
    h(
      "div",
      { class: "search-tips" },
      tips.map((tip) =>
        h(
          "article",
          { class: "search-tip" },
          h(
            "span",
            { class: "search-tip__icon", "aria-hidden": "true" },
            icon(tip.iconName, 20),
          ),
          h("h3", { class: "search-tip__title" }, tip.title),
          h("p", { class: "search-tip__text" }, tip.text),
        ),
      ),
    ),
  );
}

export async function renderSearch({ container, query, isCurrent }) {
  renderLoader(container, "Готовим поиск…");
  const routeQuery = (query.get("q") || "").trim();
  const queryTokens = searchTokens(routeQuery);
  const canSearch = queryTokens.length > 0;
  const categories = sortCategories(await api.listCategories());
  const categoryParam = query.get("category");
  const activeCategory = categoryParam
    ? categories.find((category) => String(category.id) === categoryParam)
    : null;
  if (categoryParam && !activeCategory) {
    throw new ApiError("Категория не найдена.", 404);
  }

  const requestedPage = parsePositiveInt(query.get("page"), 1);
  const result = routeQuery && canSearch
    ? await api.search({
        query: routeQuery,
        categoryId: activeCategory?.id ?? null,
        limit: SEARCH_PER_PAGE,
        offset: (requestedPage - 1) * SEARCH_PER_PAGE,
      })
    : null;
  if (!isCurrent()) return;

  if (routeQuery && result) {
    const totalPages = Math.max(1, Math.ceil(result.total / SEARCH_PER_PAGE));
    if (requestedPage > totalPages) {
      navigate(
        searchUrl({
          query: routeQuery,
          categoryId: activeCategory?.id,
          page: totalPages,
        }),
        { replace: true },
      );
      return;
    }
  }

  document.title = routeQuery
    ? `Поиск: ${routeQuery} · Box Storage`
    : "Поиск по содержимому · Box Storage";

  const formId = "content-search-form";
  const searchInput = h("input", {
    class: "search-input",
    type: "search",
    name: "q",
    id: "content-search-input",
    placeholder: "Например: кабель usb",
    "aria-label": "Слова для поиска по содержимому",
    autocomplete: "off",
    maxlength: 200,
    value: routeQuery,
    onInput: () => searchInput.setCustomValidity(""),
  });
  const categorySelect = h(
    "select",
    {
      class: "select",
      name: "category",
      "aria-label": "Категория",
    },
    h("option", { value: "" }, "Все категории"),
    categories.map((category) =>
      h(
        "option",
        { value: category.id, selected: activeCategory?.id === category.id },
        `${category.letter} — ${category.name}`,
      ),
    ),
  );
  categorySelect.value = activeCategory ? String(activeCategory.id) : "";

  const searchForm = h(
    "form",
    {
      id: formId,
      class: "panel search-form",
      role: "search",
      onSubmit: (event) => {
        event.preventDefault();
        const nextQuery = searchInput.value.trim();
        if (nextQuery && !searchTokens(nextQuery).length) {
          searchInput.setCustomValidity("Введите хотя бы одно слово для поиска.");
          searchInput.reportValidity();
          searchInput.focus();
          return;
        }
        searchInput.setCustomValidity("");
        navigate(
          searchUrl({
            query: nextQuery,
            categoryId: categorySelect.value || null,
          }),
        );
      },
    },
    h(
      "label",
      { class: "search-form__field", for: "content-search-input" },
      icon("search", 21),
      searchInput,
    ),
    h(
      "label",
      { class: "search-form__category" },
      h("span", { class: "sr-only" }, "Ограничить категорией"),
      h(
        "span",
        { class: "select-wrap" },
        categorySelect,
        icon("chevron-down", 18),
      ),
    ),
    button({
      label: "Найти",
      type: "submit",
      iconName: "search",
      className: "search-form__submit",
    }),
  );

  const header = pageHeader({
    eyebrow: "Поиск",
    title: "Поиск по содержимому",
    subtitle:
      "Опишите, что лежит внутри. Поиск работает по названиям и примечаниям позиций, а не по кодам и описаниям ящиков.",
  });

  const page = h("div", { class: "page search-page" }, header, searchForm);

  if (routeQuery && !canSearch) {
    page.append(
      h(
        "section",
        { class: "panel" },
        emptyState({
          iconName: "search",
          title: "В запросе нет слов для поиска",
          text: "Добавьте хотя бы одну букву или цифру: пробелы и знаки препинания в поиске не участвуют.",
          actions: [
            linkButton({
              href: "/search",
              label: "Очистить поиск",
              iconName: "x",
            }),
          ],
        }),
      ),
    );
    mount(container, page);
    return;
  }

  if (!routeQuery || !result) {
    page.append(searchPrompt());
    mount(container, page);
    return;
  }

  page.append(
    h(
      "div",
      { class: "results-head" },
      h(
        "div",
        {},
        h(
          "h2",
          { class: "results-head__title" },
          result.total
            ? `Найдено: ${countLabel(result.total, "ящик", "ящика", "ящиков")}`
            : "Ничего не найдено",
        ),
        h(
          "p",
          { class: "results-head__query" },
          `по запросу «${routeQuery}»${activeCategory ? ` в категории «${activeCategory.name}»` : ""}`,
        ),
      ),
      h(
        "a",
        { class: "panel__link", href: "/search", "data-link": true },
        "Сбросить поиск",
        icon("x", 15),
      ),
    ),
  );

  if (!result.items.length) {
    const actions = [];
    if (activeCategory) {
      actions.push(
        linkButton({
          href: searchUrl({ query: routeQuery }),
          label: "Искать во всех категориях",
          variant: "primary",
        }),
      );
    }
    actions.push(
      linkButton({
        href: "/boxes",
        label: "Перейти к ящикам",
        variant: "secondary",
      }),
    );
    page.append(
      h(
        "section",
        { class: "panel" },
        emptyState({
          iconName: "search",
          title: `По запросу «${routeQuery}» ничего не найдено`,
          text: "Попробуйте изменить формулировку, ввести часть слова или убрать фильтр категории. Помните: должны найтись все слова запроса.",
          actions,
        }),
      ),
    );
  } else {
    page.append(
      h(
        "div",
        { class: "search-results" },
        result.items.map((item) => resultCard(item, queryTokens)),
      ),
    );
    const offset = (requestedPage - 1) * SEARCH_PER_PAGE;
    const totalPages = Math.max(1, Math.ceil(result.total / SEARCH_PER_PAGE));
    const pager = pagination({
      page: requestedPage,
      totalPages,
      buildHref: (pageNumber) =>
        searchUrl({
          query: routeQuery,
          categoryId: activeCategory?.id,
          page: pageNumber,
        }),
      rangeLabel: `Показано ${offset + 1}–${Math.min(offset + SEARCH_PER_PAGE, result.total)} из ${result.total}`,
    });
    if (pager) page.append(pager);
  }

  mount(container, page);
}
