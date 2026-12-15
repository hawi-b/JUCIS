"use client";

import * as React from "react";

const DEFAULT_CONFIRM_MESSAGE =
  "You have unsaved consultation changes. Leave without saving?";

function isInternalNavigationLink(anchor: HTMLAnchorElement): boolean {
  const rawHref = anchor.getAttribute("href");
  if (!rawHref || rawHref.startsWith("#")) {
    return false;
  }

  if (
    anchor.target === "_blank" ||
    anchor.hasAttribute("download") ||
    anchor.getAttribute("rel")?.includes("external")
  ) {
    return false;
  }

  try {
    const targetUrl = new URL(anchor.href, window.location.href);
    const currentUrl = new URL(window.location.href);

    if (targetUrl.origin !== currentUrl.origin) {
      return false;
    }

    const targetPath = `${targetUrl.pathname}${targetUrl.search}${targetUrl.hash}`;
    const currentPath = `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`;
    return targetPath !== currentPath;
  } catch {
    return false;
  }
}

export function useUnsavedChangesGuard(
  isDirty: boolean,
  message: string = DEFAULT_CONFIRM_MESSAGE,
) {
  const bypassNextRef = React.useRef(false);

  React.useEffect(() => {
    if (!isDirty) {
      bypassNextRef.current = false;
      return;
    }

    bypassNextRef.current = false;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (bypassNextRef.current) {
        return;
      }
      event.preventDefault();
      event.returnValue = "";
    };

    const handleDocumentClick = (event: MouseEvent) => {
      if (
        bypassNextRef.current ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }

      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) {
        return;
      }

      if (!isInternalNavigationLink(anchor)) {
        return;
      }

      const shouldLeave = window.confirm(message);
      if (!shouldLeave) {
        event.preventDefault();
        event.stopPropagation();
      } else {
        bypassNextRef.current = true;
      }
    };

    const handlePopState = () => {
      if (bypassNextRef.current) {
        return;
      }

      const shouldLeave = window.confirm(message);
      if (!shouldLeave) {
        window.history.pushState(null, "", window.location.href);
      } else {
        bypassNextRef.current = true;
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    document.addEventListener("click", handleDocumentClick, true);
    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("click", handleDocumentClick, true);
      window.removeEventListener("popstate", handlePopState);
    };
  }, [isDirty, message]);

  const allowNextNavigation = React.useCallback(() => {
    bypassNextRef.current = true;
  }, []);

  return { allowNextNavigation };
}
