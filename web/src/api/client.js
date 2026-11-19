import { publishAuthInvalidation } from "./auth-invalidation.js";

const apiBase = "/api/v1";
const expiredCodes = new Set(["AUTHENTICATION_REQUIRED", "TOKEN_EXPIRED", "INVALID_TOKEN", "TOKEN_REVOKED"]);
const sessionListeners = new Set();
let accessToken = null;
let userId = null;
let sessionVersion = 0;
let refreshFlight = null;
let sessionChange = null;

export class ApiError extends Error {
  constructor(message, { status = 0, code = "NETWORK_ERROR", details = null, requestId = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

export function subscribeSession(listener) {
  sessionListeners.add(listener);
  return () => sessionListeners.delete(listener);
}

export function clearLocalAccess(reason = "SESSION_ENDED", { broadcast = true } = {}) {
  sessionVersion += 1;
  accessToken = null;
  userId = null;
  sessionListeners.forEach((listener) => listener(null));
  if (broadcast) publishAuthInvalidation(reason);
}

function changedSession() {
  return new ApiError("登录状态已变化，请重试。", { code: "SESSION_CHANGED" });
}

function setSession(data, { newLogin = false } = {}) {
  if (typeof data?.access_token !== "string" || !data.access_token || !Number.isInteger(data?.user?.id)) {
    throw new ApiError("服务器返回了无法识别的登录信息。", { code: "UNEXPECTED_RESPONSE" });
  }
  if (newLogin || (userId !== null && userId !== data.user.id)) sessionVersion += 1;
  accessToken = data.access_token;
  userId = data.user.id;
  sessionListeners.forEach((listener) => listener(data.user));
  return data.user;
}

function csrfToken() {
  const prefix = "csrf_refresh_token=";
  const raw = globalThis.document?.cookie?.split(";").map((item) => item.trim()).find((item) => item.startsWith(prefix));
  if (!raw) return "";
  try {
    return decodeURIComponent(raw.slice(prefix.length));
  } catch {
    return "";
  }
}

function expiredAccess(error) {
  return error.status === 401 && expiredCodes.has(error.code);
}

function rejectedSession(error) {
  return expiredAccess(error) || (error.status === 403 && error.code === "ACCOUNT_RESTRICTED");
}

function requestUrl(path) {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) {
    throw new TypeError("API 路径必须在当前站点内。");
  }
  return path.startsWith("/api/") ? path : `${apiBase}${path}`;
}

// as: 'blob' 时直接返回响应体（受保护媒体），出错时仍按 JSON 读错误信息
async function send(path, { body, headers: customHeaders, as = 'json', ...options } = {}, token = null) {
  const url = requestUrl(path);
  const headers = new Headers(customHeaders);
  const hasBody = body !== undefined && body !== null;
  const form = body instanceof FormData;
  if (hasBody && !form && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
      credentials: "same-origin",
      redirect: "error",
      cache: "no-store",
      body: hasBody && !form && typeof body !== "string" ? JSON.stringify(body) : body,
    });
  } catch (error) {
    if (error?.name === "AbortError") throw new ApiError("请求已取消。", { code: "REQUEST_ABORTED" });
    throw new ApiError("无法连接服务器，请稍后重试。");
  }

  if (as === "blob" && response.ok) {
    return { data: await response.blob(), meta: null, requestId: response.headers.get("X-Request-ID") };
  }

  const payload = await response.json().catch(() => null);
  const requestId = payload?.request_id ?? response.headers.get("X-Request-ID");
  if (!response.ok || payload?.ok === false) {
    throw new ApiError(payload?.error?.message || `请求失败（${response.status}）。`, {
      status: response.status,
      code: payload?.error?.code || "HTTP_ERROR",
      details: payload?.error?.details ?? null,
      requestId,
    });
  }
  if (payload?.ok !== true) {
    throw new ApiError("服务器返回了无法识别的响应。", {
      status: response.status, code: "UNEXPECTED_RESPONSE", requestId,
    });
  }
  return { data: payload.data ?? null, meta: payload.meta ?? null, requestId };
}

async function cookieRequest(path, csrf = csrfToken()) {
  const post = (value) => send(path, {
    method: "POST",
    headers: value ? { "X-CSRF-TOKEN": value } : undefined,
  });
  try {
    return await post(csrf);
  } catch (error) {
    const currentCsrf = csrfToken();
    // Another tab can rotate the cookie while the earlier request is in flight.
    if (expiredAccess(error) && currentCsrf && currentCsrf !== csrf) {
      return post(currentCsrf);
    }
    throw error;
  }
}

export async function refreshAccessToken() {
  if (refreshFlight) return refreshFlight;
  if (sessionChange) return null;
  const csrf = csrfToken();
  if (!csrf) {
    if (accessToken) clearLocalAccess("SESSION_ENDED", { broadcast: false });
    return null;
  }

  const version = sessionVersion;
  refreshFlight = cookieRequest("/auth/refresh", csrf).then(({ data }) => {
    return version === sessionVersion ? setSession(data) : null;
  }, (error) => {
    if (version !== sessionVersion) return null;
    if (!rejectedSession(error)) throw error;
    clearLocalAccess(error.code === "TOKEN_REVOKED" || error.status === 403 ? "SESSION_REVOKED" : "SESSION_ENDED");
    return null;
  }).finally(() => {
    refreshFlight = null;
  });
  return refreshFlight;
}

async function changeSession(action) {
  if (sessionChange) throw new ApiError("正在更新登录状态，请稍后重试。", { code: "SESSION_BUSY" });
  // Serialize local cookie writes so an earlier refresh cannot undo logout or login.
  sessionChange = (async () => {
    if (refreshFlight) await refreshFlight.catch(() => undefined);
    return action(sessionVersion);
  })();
  try {
    return await sessionChange;
  } finally {
    sessionChange = null;
  }
}

function openSession(path, body) {
  return changeSession(async (version) => {
    const { data } = await send(path, { method: "POST", body });
    if (version !== sessionVersion) throw changedSession();
    setSession(data, { newLogin: true });
    return data;
  });
}

export async function login(identifier, password) {
  const { user } = await openSession("/auth/login", { identifier, password });
  return user;
}

export async function registerAccount(fields) {
  const { verification_email_sent } = await openSession("/auth/register", fields);
  return { verificationEmailSent: verification_email_sent === true };
}

export function confirmPasswordReset(token, password) {
  return changeSession(async (version) => {
    const { data } = await send("/auth/password-reset/confirm", {
      method: "POST",
      body: { token, password },
    });
    if (version === sessionVersion) clearLocalAccess("PASSWORD_RESET");
    return data;
  });
}

export async function syncAccountProfile() {
  if (!accessToken) return;
  const version = sessionVersion;
  const { data: user } = await request("/auth/me");
  if (version === sessionVersion && user?.id === userId) {
    sessionListeners.forEach((listener) => listener(user));
  }
}

export function logout() {
  return changeSession(async (version) => {
    try {
      await cookieRequest("/auth/logout");
    } catch (error) {
      if (!rejectedSession(error)) throw error;
    }
    if (version === sessionVersion) clearLocalAccess("LOGOUT");
  });
}

export async function request(path, { auth = true, ...options } = {}) {
  if (!auth) return send(path, options);
  const version = sessionVersion;
  const token = accessToken;
  async function sendForSession(credentials) {
    const result = await send(path, options, credentials);
    if (version !== sessionVersion) throw changedSession();
    return result;
  }

  try {
    return await sendForSession(token);
  } catch (error) {
    if (version !== sessionVersion || options.signal?.aborted || !rejectedSession(error)) throw error;
    if (error.status === 403) {
      clearLocalAccess("SESSION_REVOKED");
      throw error;
    }
    if (!accessToken || accessToken === token) await refreshAccessToken();
    if (version !== sessionVersion || !accessToken) throw error;
  }
  const refreshedToken = accessToken;
  try {
    return await sendForSession(refreshedToken);
  } catch (error) {
    if (version === sessionVersion && accessToken === refreshedToken && rejectedSession(error)) {
      clearLocalAccess("SESSION_REVOKED");
    }
    throw error;
  }
}

export const api = {
  get: (path, options) => request(path, { ...options, method: "GET" }),
  post: (path, body, options) => request(path, { ...options, method: "POST", body }),
  patch: (path, body, options) => request(path, { ...options, method: "PATCH", body }),
  put: (path, body, options) => request(path, { ...options, method: "PUT", body }),
  delete: (path, options) => request(path, { ...options, method: "DELETE" }),
  blob: (path, options) => request(path, { ...options, method: "GET", as: "blob" }),
};
