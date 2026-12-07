import { useEffect } from "react";
import { useAuth } from "@/hooks/use-auth";

type EditorSelection = {
  pageSlug?: string;
  field?: "title" | "content" | "imageUrl" | "section";
  sectionId?: string;
  text?: string;
  imageUrl?: string;
  label: string;
  route?: string;
  entity?: "service" | "campaign" | "slider" | "section" | "homeStat";
  entityId?: string;
};

export function PlatformEditorPreviewBridge() {
  const { user } = useAuth();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (
      params.get("platform-editor-preview") !== "1" ||
      (user?.role !== "admin" && user?.role !== "manager") ||
      window.parent === window
    ) return;

    const style = document.createElement("style");
    style.dataset.platformEditorStyle = "true";
    style.textContent = `
      [data-platform-editor-field], [data-platform-editor-section-id], [data-platform-editor-entity] { cursor: crosshair !important; }
      [data-platform-editor-field]:hover, [data-platform-editor-section-id]:hover, [data-platform-editor-entity]:hover {
        outline: 2px solid #15936b !important;
        outline-offset: 3px !important;
      }
    `;
    document.head.appendChild(style);

    const handleClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const editable = target.closest<HTMLElement>("[data-platform-editor-field], [data-platform-editor-section-id], [data-platform-editor-entity]");
      if (!editable) return;

      const pageSlug = editable.dataset.platformEditorPage;
      const field = editable.dataset.platformEditorField as EditorSelection["field"];
      const sectionId = editable.dataset.platformEditorSectionId;
      const entity = editable.dataset.platformEditorEntity as EditorSelection["entity"];
      const selection: EditorSelection = {
        label: editable.dataset.platformEditorLabel || editable.tagName.toLowerCase(),
        route: editable.dataset.platformEditorRoute,
      };

      if (pageSlug && field) {
        selection.pageSlug = pageSlug;
        selection.field = field;
        if (field === "imageUrl") selection.imageUrl = (editable as HTMLImageElement).src || "";
        else selection.text = field === "content" ? editable.innerHTML : editable.textContent || "";
      } else if (pageSlug && sectionId) {
        selection.pageSlug = pageSlug;
        selection.field = "section";
        selection.sectionId = sectionId;
        selection.text = editable.textContent || "";
      } else if (entity) {
        selection.entity = entity;
        selection.entityId = editable.dataset.platformEditorId;
      }

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      window.parent.postMessage(
        { type: "platform-editor-selection", selection },
        window.location.origin,
      );
    };

    const handlePreviewUpdate = (event: MessageEvent) => {
      if (event.source !== window.parent || event.origin !== window.location.origin) return;
      const message = event.data;
      if (message?.type !== "platform-editor-preview-update") return;
      const { pageSlug, field, value } = message;
      if (message.entity === "homeStat") {
        if (typeof message.entityId !== "string" || typeof value !== "string") return;
        const stat = document.querySelector<HTMLElement>(
          `[data-platform-editor-entity="homeStat"][data-platform-editor-id="${CSS.escape(message.entityId)}"]`,
        );
        if (!stat) return;
        const target = stat.querySelector<HTMLElement>(
          field === "label" ? "[data-platform-editor-stat-label]" : "[data-platform-editor-stat-value]",
        );
        if (target) target.textContent = value;
        return;
      }
      if (typeof pageSlug !== "string" || typeof value !== "string") return;
      if (field === "section" && typeof message.sectionId === "string") {
        const section = document.querySelector<HTMLElement>(
          `[data-platform-editor-page="${CSS.escape(pageSlug)}"][data-platform-editor-section-id="${CSS.escape(message.sectionId)}"]`,
        );
        if (section) section.textContent = value;
        return;
      }
      const editable = document.querySelector<HTMLElement>(
        `[data-platform-editor-page="${CSS.escape(pageSlug)}"][data-platform-editor-field="${CSS.escape(String(field))}"]`,
      );
      if (!editable) return;
      if (field === "imageUrl" && editable instanceof HTMLImageElement) editable.src = value;
      else if (field === "content") editable.innerHTML = value;
      else editable.textContent = value;
    };

    document.addEventListener("click", handleClick, true);
    window.addEventListener("message", handlePreviewUpdate);
    return () => {
      document.removeEventListener("click", handleClick, true);
      window.removeEventListener("message", handlePreviewUpdate);
      style.remove();
    };
  }, [user?.role]);

  return null;
}
