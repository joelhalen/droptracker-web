import type { Metadata } from "next";
import { Studio } from "./studio";

/**
 * Internal: a contact sheet of exported models, for checking an export by eye
 * (`/fable5/studio#bosses/zulrah,items/twisted-bow`; add `still` to freeze items
 * in their icon pose). Not linked from anywhere and not indexed.
 */
export const metadata: Metadata = { title: "Model studio", robots: { index: false, follow: false } };

export default function StudioPage() {
  return <Studio />;
}
