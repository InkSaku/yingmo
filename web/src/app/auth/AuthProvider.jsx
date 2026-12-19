import { startTransition, useCallback, useEffect, useRef, useState } from "react";
import { clearLocalAccess, login, logout, refreshAccessToken, subscribeSession } from "../../api/client.js";
import { readAuthInvalidation } from "../../api/auth-invalidation.js";
import { AuthContext } from "./use-auth.js";

const loading = { status: "loading", user: null, error: null };

// 登录、退出都可能换一整页。下一页的代码没到之前留着眼前这页，不清成空屏（D-200）。
// ended 是上一次登录怎么结束的，登录页据此说明原因（D-195）。从没登录过、自己点退出的都不用说。
function sessionFromUser(user, ended = null) {
  return { status: user ? "authenticated" : "guest", user, error: null, ended };
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(loading);
  const attempt = useRef(0);
  const retryTrigger = useRef(null);

  const confirmSession = useCallback(async () => {
    const currentAttempt = ++attempt.current;
    try {
      const user = await refreshAccessToken();
      if (attempt.current === currentAttempt) startTransition(() => setSession(sessionFromUser(user)));
    } catch (error) {
      if (attempt.current === currentAttempt) startTransition(() => setSession({ status: "error", user: null, error }));
    }
  }, []);

  function retry(event) {
    const trigger = event?.currentTarget;
    retryTrigger.current = trigger === document.activeElement
      ? { element: trigger, historyIndex: window.history.state?.idx }
      : null;
    setSession(loading);
    return confirmSession();
  }

  useEffect(() => {
    const unsubscribe = subscribeSession((user, ended) => {
      attempt.current += 1;
      startTransition(() => setSession(sessionFromUser(user, ended)));
    });
    const receiveInvalidation = (event) => {
      const reason = readAuthInvalidation(event);
      if (reason) clearLocalAccess(reason === "LOGOUT" ? "LOGOUT_ELSEWHERE" : reason, { broadcast: false });
    };
    window.addEventListener("storage", receiveInvalidation);
    void confirmSession();
    return () => {
      attempt.current += 1;
      window.removeEventListener("storage", receiveInvalidation);
      unsubscribe();
    };
  }, [confirmSession]);

  // 后台被系统回收后在弱网或离线时唤醒会落到连接失败页；网络恢复或回到前台时自动重试会话。
  useEffect(() => {
    if (session.status !== "error") return undefined;
    const recover = () => {
      if (document.visibilityState === "hidden" || !navigator.onLine) return;
      void confirmSession();
    };
    window.addEventListener("online", recover);
    document.addEventListener("visibilitychange", recover);
    window.addEventListener("pageshow", recover);
    return () => {
      window.removeEventListener("online", recover);
      document.removeEventListener("visibilitychange", recover);
      window.removeEventListener("pageshow", recover);
    };
  }, [session.status, confirmSession]);

  return (
    <AuthContext.Provider value={{ ...session, login, logout, retry, retryTrigger }}>
      {children}
    </AuthContext.Provider>
  );
}
