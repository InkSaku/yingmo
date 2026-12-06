import { useCallback, useEffect, useRef, useState } from "react";
import { clearLocalAccess, login, logout, refreshAccessToken, subscribeSession } from "../../api/client.js";
import { readAuthInvalidation } from "../../api/auth-invalidation.js";
import { AuthContext } from "./use-auth.js";

const loading = { status: "loading", user: null, error: null };

function sessionFromUser(user) {
  return { status: user ? "authenticated" : "guest", user, error: null };
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(loading);
  const attempt = useRef(0);
  const retryTrigger = useRef(null);

  const confirmSession = useCallback(async () => {
    const currentAttempt = ++attempt.current;
    try {
      const user = await refreshAccessToken();
      if (attempt.current === currentAttempt) setSession(sessionFromUser(user));
    } catch (error) {
      if (attempt.current === currentAttempt) setSession({ status: "error", user: null, error });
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
    const unsubscribe = subscribeSession((user) => {
      attempt.current += 1;
      setSession(sessionFromUser(user));
    });
    const receiveInvalidation = (event) => {
      const reason = readAuthInvalidation(event);
      if (reason) clearLocalAccess(reason, { broadcast: false });
    };
    window.addEventListener("storage", receiveInvalidation);
    void confirmSession();
    return () => {
      attempt.current += 1;
      window.removeEventListener("storage", receiveInvalidation);
      unsubscribe();
    };
  }, [confirmSession]);

  return (
    <AuthContext.Provider value={{ ...session, login, logout, retry, retryTrigger }}>
      {children}
    </AuthContext.Provider>
  );
}
