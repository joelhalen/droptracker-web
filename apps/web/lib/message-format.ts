/**
 * Which of the two message formats, embed or components, members of a group
 * receive for each notification type. Pure rules behind the notification
 * editor (`components/notification-editor.tsx`); the sender's side of them is
 * disc services/notification_service.py `_try_send_component_layout`.
 *
 * "Live" is what is sent. It is separate from what is being edited: a leader
 * can prepare one format while members still get the other.
 */
import {
  EMBED_TYPES,
  type EmbedType,
  type NotificationLayoutMeta,
} from "@droptracker/api-types";

export type MessageFormat = "embed" | "components";

export type Delivery = {
  format: MessageFormat;
  /** Set when the message comes from another type's design (duplicate pets
   * without their own follow the Pets layout). */
  via: string | null;
};

export function isEmbedType(type: string): type is EmbedType {
  return (EMBED_TYPES as readonly string[]).includes(type);
}

/**
 * What members receive for `type`.
 *
 * A live layout always wins over the embed. A duplicate pet with no live
 * layout of its own is sent the Pets layout, unless the group designed a
 * duplicate embed, which is the more specific choice.
 */
export function deliveryFor(
  type: string,
  isLayoutLive: (type: string) => boolean,
  hasOwnEmbed: (type: string) => boolean,
): Delivery {
  if (isLayoutLive(type)) return { format: "components", via: null };
  if (type === "pet_dupe" && isLayoutLive("pet") && !hasOwnEmbed("pet_dupe"))
    return { format: "components", via: "pet" };
  return { format: "embed", via: null };
}

export type TypeGroup = { group: string; types: { key: string; label: string }[] };

/**
 * Every type the editor offers, in the backend's grouping: the types that can
 * be components, plus the ones that only exist as an embed (the lootboard),
 * which join the first group.
 */
export function editorTypeGroups(
  meta: NotificationLayoutMeta,
  layoutTypes: readonly string[],
  embedLabel: (type: EmbedType) => string,
): TypeGroup[] {
  const out: TypeGroup[] = [];
  const known = new Set<string>();
  for (const type of meta.types) {
    if (!layoutTypes.includes(type.key)) continue;
    known.add(type.key);
    const item = { key: type.key, label: isEmbedType(type.key) ? embedLabel(type.key) : type.label };
    const bucket = out.find((g) => g.group === type.group);
    if (bucket) bucket.types.push(item);
    else out.push({ group: type.group, types: [item] });
  }
  const embedOnly = EMBED_TYPES.filter((type) => !known.has(type)).map((type) => ({
    key: type as string,
    label: embedLabel(type),
  }));
  if (embedOnly.length) {
    if (out[0]) out[0].types.push(...embedOnly);
    else out.push({ group: "", types: embedOnly });
  }
  return out;
}
