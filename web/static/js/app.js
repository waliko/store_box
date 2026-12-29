import { ApiError } from "./api.js";
import { initRouter, reloadCurrentRoute } from "./router.js";
import {
  button,
  closeAllDialogs,
  emptyState,
  h,
  initOverlays,
  linkButton,
  mount,
  syncScrollLock,
} from "./ui.js";
import { renderBoxDetail } from "./pages/box-detail.js";
import { renderBoxNew } from "./pages/box-new.js";
import { renderBoxes } from "./pages/boxes.js";
import { renderCategories } from "./pages/categories.js";
import { renderDashboard } from "./pages/dashboard.js";
import { renderSearch } from "./pages/search.js";

const main = document.getElementById("main");
const menuButton = document.getElementById("menu-button");
const sidebarOverlay = document.getElementById("sidebar-overlay");
const desktopQuery = window.matchMedia("(min-width: 961px)");

function openSidebar() {
  document.body.classList.add("sidebar-open");
  menuButton.setAttribute("aria-expanded", "true");
  menuButton.setAttribute("aria-label", "Закрыть меню");
  syncScrollLock();
  requestAnimationFrame(() => {
    document
      .querySelector(".nav-link.is-active, .nav-link")
      ?.focus({ preventScroll: true });
  });
}

function closeSidebar({ restoreFocus = false } = {}) {
  const wasOpen = document.body.classList.contains("sidebar-open");
  document.body.classList.remove("sidebar-open");
  menuButton.setAttribute("aria-expanded", "false");
  menuButton.setAttribute("aria-label", "Открыть меню");
  syncScrollLock();
  if (restoreFocus && wasOpen) menuButton.focus({ preventScroll: true });
}

menuButton.addEventListener("click", () => {
  if (document.body.classList.contains("sidebar-open")) {
    closeSidebar({ restoreFocus: true });
  } else {
    openSidebar();
  }
});
sidebarOverlay.addEventListener("click", () => closeSidebar({ restoreFocus: true }));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && document.body.classList.contains("sidebar-open")) {
    closeSidebar({ restoreFocus: true });
  }
});
desktopQuery.addEventListener("change", (event) => {
  if (event.matches) closeSidebar();
});

function normalizePath(pathname) {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed || "/";
}

function resolveRoute(path) {
  if (path === "/") {
    return {
      section: "dashboard",
      title: "Обзор склада",
      render: renderDashboard,
    };
  }
  if (path === "/boxes") {
    return { section: "boxes", title: "Ящики", render: renderBoxes };
  }
  if (path === "/boxes/new") {
    return { section: "boxes", title: "Новый ящик", render: renderBoxNew };
  }
  const boxMatch = path.match(/^\/boxes\/(\d+)$/);
  if (boxMatch) {
    const boxId = Number(boxMatch[1]);
    if (Number.isInteger(boxId) && boxId > 0) {
      return {
        section: "boxes",
        title: "Ящик",
        render: renderBoxDetail,
        params: { id: boxId },
      };
    }
  }
  if (path === "/categories") {
    return {
      section: "categories",
      title: "Категории",
      render: renderCategories,
    };
  }
  if (path === "/search") {
    return {
      section: "search",
      title: "Поиск по содержимому",
      render: renderSearch,
    };
  }
  return null;
}

function setActiveNav(section) {
  document.querySelectorAll(".nav-link").forEach((link) => {
    const active = Boolean(section) && link.dataset.nav === section;
    link.classList.toggle("is-active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

function renderEmptyPage({ title, message, actions, iconName = "alert-triangle" }) {
  mount(
    main,
    h(
      "div",
      { class: "page error-page" },
      h(
        "section",
        { class: "panel error-panel" },
        emptyState({ iconName, title, text: message, actions }),
      ),
    ),
  );
}

function renderNotFound() {
  document.title = "Страница не найдена · Box Storage";
  renderEmptyPage({
    title: "Страница не найдена",
    message:
      "Такой страницы нет. Возможно, ссылка устарела или адрес введён с ошибкой.",
    actions: [
      linkButton({ href: "/", label: "На главную", iconName: "grid" }),
      linkButton({
        href: "/boxes",
        label: "К ящикам",
        variant: "secondary",
      }),
    ],
  });
}

function renderPageError(error) {
  if (error instanceof ApiError && error.status === 404) {
    document.title = "Не найдено · Box Storage";
    renderEmptyPage({
      title: "Не найдено",
      message: error.message,
      actions: [
        linkButton({
          href: "/boxes",
          label: "К списку ящиков",
          iconName: "boxes",
        }),
        linkButton({
          href: "/",
          label: "На главную",
          variant: "secondary",
        }),
      ],
    });
    return;
  }

  document.title = "Ошибка загрузки · Box Storage";
  renderEmptyPage({
    title: "Не удалось загрузить данные",
    message:
      error?.message ||
      "Сервер не ответил на запрос. Проверьте подключение и попробуйте ещё раз.",
    actions: [
      button({
        label: "Повторить",
        iconName: "refresh",
        onClick: () => reloadCurrentRoute(),
      }),
      linkButton({
        href: "/",
        label: "На главную",
        variant: "secondary",
      }),
    ],
  });
}

let renderToken = 0;

async function renderRoute() {
  const token = (renderToken += 1);
  closeAllDialogs();
  closeSidebar();

  const url = new URL(window.location.href);
  const path = normalizePath(url.pathname);
  const route = resolveRoute(path);
  setActiveNav(route?.section || null);
  document.title = `${route?.title || "Страница не найдена"} · Box Storage`;
  window.scrollTo({ top: 0, left: 0, behavior: "auto" });

  if (!route) {
    renderNotFound();
    main.focus({ preventScroll: true });
    return;
  }

  try {
    await route.render({
      container: main,
      params: route.params || {},
      query: url.searchParams,
      isCurrent: () => token === renderToken,
    });
  } catch (error) {
    if (token !== renderToken || error?.name === "AbortError") return;
    renderPageError(error);
  } finally {
    if (token === renderToken) main.focus({ preventScroll: true });
  }
}

initOverlays();
initRouter(renderRoute);
