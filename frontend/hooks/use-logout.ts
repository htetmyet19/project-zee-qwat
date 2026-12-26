// The logout flow shared by every portal's Log out button.

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { logout as logoutRequest } from "@/services/auth";

/**
 * Logs out, drops every cached query (they belong to the old session) and
 * goes to /login. On failure the user stays put and `failed` turns true.
 */
export function useLogout() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [loggingOut, setLoggingOut] = useState(false);
  const [failed, setFailed] = useState(false);

  async function logout() {
    setLoggingOut(true);
    setFailed(false);
    try {
      await logoutRequest();
    } catch {
      setLoggingOut(false);
      setFailed(true);
      return;
    }
    queryClient.clear();
    router.replace("/login");
  }

  return { logout, loggingOut, failed };
}
