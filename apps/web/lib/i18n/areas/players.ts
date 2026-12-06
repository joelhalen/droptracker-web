"use client";

/** `useT` for the players area: `locales/nl/players.json` + `common`. See lib/i18n/dictionaries.ts. */
import { makeUseT } from "../client";
import common from "@/locales/nl/common.json";
import area from "@/locales/nl/players.json";

export const useT = makeUseT({ ...common, ...area });
