"use client";

/** `useT` for the home area: `locales/nl/home.json` + `common`. See lib/i18n/dictionaries.ts. */
import { makeUseT } from "../client";
import common from "@/locales/nl/common.json";
import area from "@/locales/nl/home.json";

export const useT = makeUseT({ ...common, ...area });
