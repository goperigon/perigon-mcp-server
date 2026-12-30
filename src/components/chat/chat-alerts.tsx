import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const ALERT_BASE_CLASS =
  "mx-6 mt-4 animate-in slide-in-from-top-2";

interface ErrorToastProps {
  message: string;
  onDismiss: () => void;
}

export function ErrorToast({ message, onDismiss }: ErrorToastProps) {
  return (
    <Card
      className={`${ALERT_BASE_CLASS} border-destructive/20 bg-destructive/10`}
    >
      <CardContent className="py-3 px-4 flex justify-between items-center">
        <div className="font-mono text-sm text-destructive">
          <strong>Error:</strong> {message}
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={onDismiss}
          className="h-6 w-6 p-0"
        >
          ×
        </Button>
      </CardContent>
    </Card>
  );
}
