"use client";

/** `useT` for the activity area: `locales/nl/activity.json` + `common`. See lib/i18n/dictionaries.ts. */
import { makeUseT } from "../client";
import common from "@/locales/nl/common.json";
import area from "@/locales/nl/activity.json";

export const useT = makeUseT({ ...common, ...area });
