let routeHandler = null;

function runRoute() {
  if (typeof routeHandler === "function") return routeHandler();
  return undefined;
}

function handleLinkClick(event) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  const link = event.target.closest("a[data-link]");
  if (!link || link.hasAttribute("download") || link.target === "_blank") return;
  const target = new URL(link.href, window.location.href);
  if (target.origin !== window.location.origin) return;
  event.preventDefault();
  navigate(target.pathname + target.search + target.hash);
}

export function initRouter(handler) {
  routeHandler = handler;
  document.addEventListener("click", handleLinkClick);
  window.addEventListener("popstate", () => {
    runRoute();
  });
  return runRoute();
}

export function navigate(to, { replace = false } = {}) {
  const target = new URL(to, window.location.href);
  if (target.origin !== window.location.origin) {
    window.location.assign(target.href);
    return undefined;
  }
  const current = window.location.pathname + window.location.search + window.location.hash;
  const next = target.pathname + target.search + target.hash;
  if (current === next) {
    return runRoute();
  }
  if (replace) {
    window.history.replaceState({}, "", target);
  } else {
    window.history.pushState({}, "", target);
  }
  return runRoute();
}

export function reloadCurrentRoute() {
  return runRoute();
}
