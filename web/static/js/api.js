const API_ROOT = "/api/v1";

const FIELD_LABELS = {
  name: "название",
  letter: "буква",
  category_id: "категория",
  description: "описание",
  contents: "содержимое",
  items: "позиции",
  quantity: "количество",
  note: "примечание",
  q: "поисковый запрос",
  limit: "лимит",
  offset: "смещение",
  sort: "сортировка",
  file: "файл",
};

export class ApiError extends Error {
  constructor(message, status = 0, payload = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
  }
}

function translateValidationMessage(message) {
  if (!message) return "Некорректное значение.";
  const replacements = [
    [/^Field required$/, "обязательное поле"],
    [/^String should have at least 1 character$/, "значение не может быть пустым"],
    [/^String should have at least (\d+) characters?$/, "слишком короткое значение"],
    [/^String should have at most (\d+) characters?$/, "слишком длинное значение"],
    [/^Input should be a valid integer,?.*$/, "должно быть целым числом"],
    [/^Input should be a valid string$/, "должно быть строкой"],
    [/^Input should be a valid boolean$/, "должно быть логическим значением"],
    [/^Input should be greater than 0$/, "должно быть больше 0"],
    [/^Input should be greater than or equal to (\d+)$/, "значение слишком маленькое"],
    [/^Input should be less than or equal to (\d+)$/, "значение слишком большое"],
    [/^Extra inputs are not permitted$/, "лишнее поле"],
  ];
  let translated = message;
  for (const [pattern, replacement] of replacements) {
    if (pattern.test(translated)) {
      translated = replacement;
      break;
    }
  }
  return translated.charAt(0).toLowerCase() + translated.slice(1);
}

function detailMessage(payload, status) {
  const detail = payload && typeof payload === "object" ? payload.detail : null;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length) {
    const first = detail[0] || {};
    const location = Array.isArray(first.loc)
      ? first.loc.filter((part) => part !== "body" && part !== "query" && part !== "path")
      : [];
    const field = location.length ? FIELD_LABELS[location[location.length - 1]] : null;
    const message = translateValidationMessage(first.msg);
    return field
      ? `Поле «${field}»: ${message}.`
      : `${message.charAt(0).toUpperCase()}${message.slice(1)}.`;
  }
  const defaultMessages = {
    400: "Некорректный запрос.",
    404: "Запрошенные данные не найдены.",
    409: "Операция конфликтует с текущими данными.",
    413: "Файл слишком большой.",
    415: "Формат файла не поддерживается.",
    422: "Проверьте введённые данные.",
    500: "Ошибка сервера. Попробуйте ещё раз чуть позже.",
  };
  return defaultMessages[status] || "Не удалось выполнить запрос.";
}

async function request(path, { method = "GET", body, signal } = {}) {
  const options = { method, headers: {}, signal };
  if (body instanceof FormData) {
    options.body = body;
  } else if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${API_ROOT}${path}`, options);
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new ApiError(
      "Не удалось связаться с сервером. Проверьте подключение и попробуйте ещё раз.",
      0,
    );
  }

  if (response.status === 204) return null;

  const contentType = response.headers.get("content-type") || "";
  let payload = null;
  try {
    if (contentType.includes("application/json")) {
      payload = await response.json();
    } else {
      payload = await response.text();
    }
  } catch {
    payload = null;
  }

  if (!response.ok) {
    throw new ApiError(detailMessage(payload, response.status), response.status, payload);
  }
  return payload;
}

function queryString(params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== "") {
      search.set(key, String(value));
    }
  }
  const result = search.toString();
  return result ? `?${result}` : "";
}

export const api = {
  getStats: () => request("/stats"),
  getConfig: () => request("/config"),

  listCategories: () => request("/categories"),
  getCategory: (id) => request(`/categories/${id}`),
  createCategory: (data) => request("/categories", { method: "POST", body: data }),
  updateCategory: (id, data) =>
    request(`/categories/${id}`, { method: "PATCH", body: data }),
  deleteCategory: (id) => request(`/categories/${id}`, { method: "DELETE" }),

  listBoxes({ categoryId = null, limit = 20, offset = 0, sort = "code" } = {}) {
    const search = queryString({
      category_id: categoryId,
      limit,
      offset,
      sort: sort === "newest" ? "newest" : null,
    });
    return request(`/boxes${search}`);
  },
  getBox: (id) => request(`/boxes/${id}`),
  getBoxByCode: (code) => request(`/boxes/by-code/${encodeURIComponent(code)}`),
  createBox: (data) => request("/boxes", { method: "POST", body: data }),
  updateBox: (id, data) => request(`/boxes/${id}`, { method: "PATCH", body: data }),
  deleteBox: (id) => request(`/boxes/${id}`, { method: "DELETE" }),
  replaceContents: (id, items) =>
    request(`/boxes/${id}/contents`, { method: "PUT", body: { items } }),

  uploadPhoto(boxId, file) {
    const form = new FormData();
    form.append("file", file);
    return request(`/boxes/${boxId}/photos`, { method: "POST", body: form });
  },
  setPrimaryPhoto: (photoId) =>
    request(`/photos/${photoId}/primary`, { method: "POST" }),
  deletePhoto: (photoId) => request(`/photos/${photoId}`, { method: "DELETE" }),

  search({ query, categoryId = null, limit = 20, offset = 0 }) {
    const search = queryString({
      q: query,
      category_id: categoryId,
      limit,
      offset,
    });
    return request(`/search${search}`);
  },
};
