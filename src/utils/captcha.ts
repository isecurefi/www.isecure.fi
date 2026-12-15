import type { AltchaWidgetElement } from "altcha";

// The consumer supplies its own challenge endpoint. This module has no
// access to the form fields, delivery credentials or any login state.
export function createCaptcha(
  container: HTMLElement,
  challenge: string,
  language: string,
  onError: () => void,
): {
  load: () => Promise<void>;
  token: () => string | undefined;
  reset: () => void;
} {
  let widget: AltchaWidgetElement | undefined;
  let loading: Promise<void> | undefined;
  let proof = "";
  async function mount(): Promise<void> {
    await import("altcha");
    if (language === "fi") await import("altcha/i18n/fi");
    if (language === "sv") await import("altcha/i18n/sv");
    const element = document.createElement("altcha-widget");
    element.setAttribute("language", language);
    element.setAttribute("challenge", challenge);
    element.setAttribute(
      "configuration",
      JSON.stringify({ humanInteractionSignature: false }),
    );
    const theme = (): void =>
      element.setAttribute(
        "theme",
        document.documentElement.dataset.isecureTheme === "dark"
          ? "dark"
          : "light",
      );
    theme();
    new MutationObserver(theme).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-isecure-theme"],
    });
    element.addEventListener("statechange", (event) => {
      const { state, payload } = (
        event as CustomEvent<{ state: string; payload?: string }>
      ).detail;
      proof = state === "verified" && payload ? payload : "";
      if (state === "error") onError();
    });
    container.replaceChildren(element);
    widget = element;
  }
  return {
    load(): Promise<void> {
      return (loading ??= mount().catch(() => {
        loading = undefined;
        onError();
      }));
    },
    token(): string | undefined {
      if (!widget) return;
      return widget.getState() === "verified" ? proof : "";
    },
    reset(): void {
      proof = "";
      widget?.reset();
    },
  };
}
