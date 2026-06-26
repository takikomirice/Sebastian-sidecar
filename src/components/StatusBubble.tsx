export type BubbleTone = "warning" | "error" | "info";

export type BubbleMessage = {
  id: string;
  message: string;
  tone: BubbleTone;
};

type StatusBubbleProps = {
  bubble: BubbleMessage;
};

export function StatusBubble({ bubble }: StatusBubbleProps): JSX.Element {
  return (
    <div aria-live="polite" className={`statusBubble ${bubble.tone}`} role="status">
      {bubble.message}
    </div>
  );
}
