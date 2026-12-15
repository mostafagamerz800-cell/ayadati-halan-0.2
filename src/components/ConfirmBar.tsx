import { useEffect, useState } from "react";
import { answerConfirm, watchConfirm, type ConfirmRequest } from "../lib/confirm";
import "./pilot.css";

/**
 * The bar that comes down from the top when the app needs a yes or a no. It sits in front of the
 * page, dims what is behind it, and leaves by either answer or by a tap outside.
 */
export function ConfirmBar() {
  const [request, setRequest] = useState<(ConfirmRequest & { id: number }) | null>(null);
  useEffect(() => watchConfirm(setRequest), []);

  useEffect(() => {
    if (!request) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") answerConfirm(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [request]);

  if (!request) return null;
  return (
    <div className="confirm-layer" id="confirm-layer">
      <button className="confirm-outside" type="button" aria-label="اقفل" onClick={() => answerConfirm(false)} />
      <div className="confirm-bar" id="confirm-bar" role="alertdialog" aria-label={request.message}>
        <div className="confirm-text">
          <strong>{request.message}</strong>
          {request.detail && <span>{request.detail}</span>}
        </div>
        <div className="confirm-actions">
          <button className="confirm-yes" type="button" id="confirm-yes" onClick={() => answerConfirm(true)}>
            {request.confirmLabel || "أيوه"}
          </button>
          <button className="confirm-no" type="button" id="confirm-no" onClick={() => answerConfirm(false)}>
            {request.cancelLabel || "لأ"}
          </button>
        </div>
      </div>
    </div>
  );
}
