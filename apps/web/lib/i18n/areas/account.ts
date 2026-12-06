"use client";

/** `useT` for the account area: `locales/nl/account.json` + `common`. See lib/i18n/dictionaries.ts. */
import { makeUseT } from "../client";
import common from "@/locales/nl/common.json";
import area from "@/locales/nl/account.json";

export const useT = makeUseT({ ...common, ...area });
