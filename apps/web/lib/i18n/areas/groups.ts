"use client";

/** `useT` for the groups area: `locales/nl/groups.json` + `common`. See lib/i18n/dictionaries.ts. */
import { makeUseT } from "../client";
import common from "@/locales/nl/common.json";
import area from "@/locales/nl/groups.json";

export const useT = makeUseT({ ...common, ...area });
