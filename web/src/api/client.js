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
  sessionListeners.forEach((listener) => listener(null, reason));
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

function parseJsonResult(status, ok, payload, headerRequestId) {
  const requestId = payload?.request_id ?? headerRequestId;
  if (!ok || payload?.ok === false) {
    const fallback = status >= 500 ? "服务器暂时没有响应，请稍后再试。" : `请求失败（${status}）。`;
    throw new ApiError(payload?.error?.message || fallback, {
      status,
      code: payload?.error?.code || "HTTP_ERROR",
      details: payload?.error?.details ?? null,
      requestId,
    });
  }
  if (payload?.ok !== true) {
    throw new ApiError("服务器返回了无法识别的响应。", {
      status, code: "UNEXPECTED_RESPONSE", requestId,
    });
  }
  return { data: payload.data ?? null, meta: payload.meta ?? null, requestId };
}

function sendWithProgress(url, { method = "POST", body, headers, signal, onProgress }) {
  if (signal?.aborted) {
    return Promise.reject(new ApiError("请求已取消。", { code: "REQUEST_ABORTED" }));
  }
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", handleAbort);
      fn(value);
    };
    const handleAbort = () => xhr.abort();
    signal?.addEventListener("abort", handleAbort, { once: true });

    xhr.open(method, url);
    xhr.withCredentials = true;
    headers.forEach((value, key) => xhr.setRequestHeader(key, value));

    onProgress(null);
    xhr.upload?.addEventListener("progress", (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(1, event.loaded / event.total));
      }
    });
    xhr.addEventListener("load", () => {
      let payload = null;
      try {
        payload = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        /* 响应体不是 JSON 时按非预期响应处理 */
      }
      try {
        const result = parseJsonResult(
          xhr.status,
          xhr.status >= 200 && xhr.status < 300,
          payload,
          xhr.getResponseHeader("X-Request-ID"),
        );
        finish(resolve, result);
      } catch (error) {
        finish(reject, error);
      }
    });
    xhr.addEventListener("error", () => {
      finish(reject, new ApiError("无法连接服务器，请稍后重试。"));
    });
    xhr.addEventListener("abort", () => {
      finish(reject, new ApiError("请求已取消。", { code: "REQUEST_ABORTED" }));
    });
    xhr.send(body);
  });
}

async function send(path, { body, headers: customHeaders, redirect = "error", responseType, cache = "no-store", onProgress, ...options } = {}, token = null) {
  const url = requestUrl(path);
  const headers = new Headers(customHeaders);
  const hasBody = body !== undefined && body !== null;
  const form = body instanceof FormData;
  if (hasBody && !form && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const payloadBody = hasBody && !form && typeof body !== "string" ? JSON.stringify(body) : body;

  if (typeof onProgress === "function" && typeof XMLHttpRequest !== "undefined") {
    return sendWithProgress(url, { method: options.method, body: payloadBody, headers, signal: options.signal, onProgress });
  }

  let response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
      credentials: "same-origin",
      redirect,
      cache,
      body: payloadBody,
    });
  } catch (error) {
    if (error?.name === "AbortError") throw new ApiError("请求已取消。", { code: "REQUEST_ABORTED" });
    throw new ApiError("无法连接服务器，请稍后重试。");
  }

  const headerRequestId = response.headers.get("X-Request-ID");
  if (response.ok && responseType === "image") {
    if (!response.headers.get("Content-Type")?.startsWith("image/")) {
      throw new ApiError("服务器返回了无法识别的图片。", { code: "UNEXPECTED_RESPONSE", requestId: headerRequestId });
    }
    return { data: await response.blob(), headers: response.headers, meta: null, requestId: headerRequestId };
  }
  if (response.ok && responseType === "blob") {
    return { data: await response.blob(), headers: response.headers, meta: null, requestId: headerRequestId };
  }
  const payload = await response.json().catch(() => null);
  return parseJsonResult(response.status, response.ok, payload, headerRequestId);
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

export function login(identifier, password) {
  return changeSession(async (version) => {
    const { data } = await send("/auth/login", { method: "POST", body: { identifier, password } });
    if (version !== sessionVersion) throw changedSession();
    return setSession(data, { newLogin: true });
  });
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

// 注册确认（D-172）。signIn 为真时后端顺手签发会话：刚证明了邮箱、设好了密码，不必回登录页再输一遍。
export function confirmRegistration(token, username, password, { signIn = false } = {}) {
  return changeSession(async (version) => {
    const { data } = await send("/auth/email-verification/confirm", {
      method: "POST",
      body: { token, username, password, sign_in: signIn },
    });
    if (typeof data?.access_token !== "string") return { username: data?.username ?? username, signedIn: false };
    // 等待期间这个标签页的登录状态已经变了，不接管，照原来的方式回登录页。
    if (version !== sessionVersion) return { username: data.user?.username ?? username, signedIn: false };
    const user = setSession(data, { newLogin: true });
    return { username: user.username, signedIn: true };
  });
}

export function confirmPasswordReset(token, password) {
  return changeSession(async (version) => {
    const { data } = await send("/auth/password-reset/confirm", { method: "POST", body: { token, password } });
    if (version === sessionVersion && userId === data.user_id) {
      await cookieRequest("/auth/logout").catch(() => undefined);
      if (version === sessionVersion) clearLocalAccess("SESSION_REVOKED");
    }
    return data;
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
};
