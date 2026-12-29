import { useTranslations } from "next-intl";
import { useEffect } from "react";

/** Sets `document.title` to "<page> · Codomain". */
export function usePageTitle(page: string) {
  const t = useTranslations("common.shell");
  const title = t("pageTitle", { page });
  useEffect(() => {
    document.title = title;
  }, [title]);
}
