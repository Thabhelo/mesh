import { useEffect, useRef, useState } from "react";
type Turnstile = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
  reset: (id: string) => void;
  getResponse: (id: string) => string;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}
let loading: Promise<void> | undefined;
function load() {
  if (window.turnstile) return Promise.resolve();
  if (!loading)
    loading = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src =
        "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        loading = undefined;
        script.remove();
        reject(new Error("unavailable"));
      };
      document.head.appendChild(script);
    });
  return loading;
}
export function BotCheck({ state }: { state: string }) {
  const box = useRef<HTMLDivElement>(null),
    widget = useRef<string | undefined>(undefined);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const form = box.current?.closest("form");
    const guard = (event: Event) => {
      if (!widget.current || !window.turnstile?.getResponse(widget.current)) {
        event.preventDefault();
        event.stopPropagation();
        setError("Please complete the security check before sending.");
      }
    };
    form?.addEventListener("submit", guard);
    load()
      .then(() => {
        if (active && box.current)
          widget.current = window.turnstile!.render(box.current, {
            sitekey: "0x4AAAAAAFa1OmluK2idL29u",
            action: "public_form",
            size: "flexible",
            callback: () => setError(""),
            "error-callback": () =>
              setError(
                "The security check could not load. Reload to retry, or email thabheloduve@gmail.com.",
              ),
            "expired-callback": () =>
              setError("The security check expired. Please complete it again."),
          });
      })
      .catch(() =>
        setError(
          "The security check could not load. Reload to retry, or email thabheloduve@gmail.com.",
        ),
      );
    return () => {
      active = false;
      form?.removeEventListener("submit", guard);
      if (widget.current) window.turnstile?.remove(widget.current);
    };
  }, []);
  useEffect(() => {
    if (
      (state === "error" || state === "success" || state === "done") &&
      widget.current
    )
      window.turnstile?.reset(widget.current);
  }, [state]);
  return (
    <div className="w-full basis-full space-y-2 text-xs text-muted-foreground">
      <div ref={box} />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <p className="privacy-note">
        Can’t complete the security check?{" "}
        <a href="mailto:thabheloduve@gmail.com">Email me</a>.
      </p>
    </div>
  );
}
