import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./use-auth.js";

function returnPath(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return "/home";
  }
  const origin = window.location.origin;
  const target = new URL(value, origin);
  if (target.origin !== origin) return "/home";
  const pathname = target.pathname.toLowerCase().replace(/\/$/, "");
  if (pathname === "/verify-email") return "/verify-email";
  if (pathname !== "/home" && !(import.meta.env.DEV && pathname === "/dev/kit")) {
    return "/home";
  }
  return target.pathname + target.search + target.hash;
}

export function RequireSession({ pending = null, failed = null }) {
  const { status } = useAuth();
  const { pathname, search, hash } = useLocation();
  if (status === "loading") return pending;
  if (status === "error") return failed;
  if (status === "guest") {
    return <Navigate to="/login" replace state={{ from: pathname + search + hash }} />;
  }
  return <Outlet />;
}

export function PublicOnly({ pending = null, failed = null }) {
  const { status } = useAuth();
  const { state } = useLocation();
  if (status === "loading") return pending;
  if (status === "error") return failed;
  if (status === "authenticated") return <Navigate to={returnPath(state?.from)} replace />;
  return <Outlet />;
}
