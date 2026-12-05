"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { toast } from "sonner";

const MESSAGES: Record<string, string> = {
  tenant: "Tenant saved",
  password: "Password updated",
  deleted: "Tenant deleted",
};

/** Shows a toast for `?saved=…` after a redirect, then removes the parameter from the URL. */
export function SavedToast() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const saved = params.get("saved");

  useEffect(() => {
    if (!saved) return;
    toast.success(MESSAGES[saved] ?? "Saved");
    const rest = new URLSearchParams(params);
    rest.delete("saved");
    router.replace(rest.size ? `${pathname}?${rest}` : pathname, { scroll: false });
  }, [saved, params, pathname, router]);

  return null;
}
