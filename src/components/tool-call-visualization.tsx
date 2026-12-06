import React from "react";
import { getToolName } from "ai";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  ChevronDown,
  ChevronRight,
  PenToolIcon as Tool,
} from "lucide-react";
import { getToolStateLabel } from "@/lib/tool-state-labels";
import type {
  ResultsViewItem,
  ResultsViewPayload,
} from "../../worker/mcp/tools/utils/results-view";

const DEFAULT_VISIBLE_CARDS = 6;

/**
 * Either a typed `tool-${name}` part or a `dynamic-tool` part. We accept the
 * loose `any` here because v5's discriminated unions over arbitrary tool sets
 * don't compose cleanly across module boundaries.
 */
interface ToolCallPart {
  type: string;
  toolName?: string;
  toolCallId?: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
  state?: string;
}

interface ToolCallVisualizationProps {
  part: ToolCallPart;
}

function resolveToolName(part: ToolCallPart): string {
  if (part.type === "dynamic-tool" && part.toolName) {
    return part.toolName;
  }
  // `getToolName` reads it from the typed `tool-${name}` discriminator.
  return getToolName(part as never);
}

function countParams(input: unknown): number {
  if (!input || typeof input !== "object") return 0;
  return Object.keys(input as Record<string, unknown>).length;
}

function safeHttpUrl(url: string | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

function extractResultsView(output: unknown): ResultsViewPayload | null {
  if (!output || typeof output !== "object" || !("view" in output)) {
    return null;
  }
  const view = (output as { view?: unknown }).view;
  if (!view || typeof view !== "object") return null;
  const candidate = view as Partial<ResultsViewPayload>;
  if (!Array.isArray(candidate.items) || candidate.items.length === 0) {
    return null;
  }
  return candidate as ResultsViewPayload;
}

function formatCardDate(iso: string | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function itemInitials(title: string | undefined): string {
  const parts = (title ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatOutput(output: unknown): string {
  if (typeof output === "string") return output;
  if (
    output &&
    typeof output === "object" &&
    "text" in output &&
    typeof (output as { text?: unknown }).text === "string"
  ) {
    return (output as { text: string }).text;
  }
  return JSON.stringify(output, null, 2);
}

export function ToolCallVisualization({ part }: ToolCallVisualizationProps) {
  const [isOpen, setIsOpen] = React.useState(false);

  const toolName = resolveToolName(part);
  const input = part.input ?? {};
  const state = part.state;
  const output = part.output;
  const errorText = part.errorText;
  const stateLabel = getToolStateLabel(state);
  const paramCount = countParams(input);
  const resultsView =
    state === "output-available" ? extractResultsView(output) : null;

  return (
    <div className="space-y-2">
      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CollapsibleTrigger asChild>
          <Button
            variant="outline"
            className="w-full justify-between font-mono text-xs p-3 h-auto bg-muted/50 hover:bg-muted/70 border-border/50"
          >
            <div className="flex items-center space-x-2">
              <Tool className="w-4 h-4 text-muted-foreground" />
              <span className="text-foreground">TOOL CALL: {toolName}</span>
              <span className="text-muted-foreground">({paramCount} params)</span>
              {state && (
                <Badge variant="outline" className="text-xs border-border/50">
                  {stateLabel}
                </Badge>
              )}
            </div>
            {isOpen ? (
              <ChevronDown className="w-4 h-4 text-muted-foreground" />
            ) : (
              <ChevronRight className="w-4 h-4 text-muted-foreground" />
            )}
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <Card className="bg-muted/30 border-l border-r border-b border-border/30 rounded-t-none rounded-b-lg">
            <CardContent className="py-3 px-4 font-mono text-xs space-y-3">
              <ToolParamsBlock input={input} />

              {state === "output-available" && output !== undefined && (
                <ToolOutputBlock output={output} />
              )}

              {state === "output-error" && errorText && (
                <ToolErrorBlock errorText={errorText} />
              )}

              {state === "input-available" && (
                <p className="text-muted-foreground text-xs">
                  Tool call in progress...
                </p>
              )}

              {state === "input-streaming" && (
                <p className="text-muted-foreground text-xs">
                  Streaming tool call parameters...
                </p>
              )}
            </CardContent>
          </Card>
        </CollapsibleContent>
      </Collapsible>

      {resultsView && <ResultsViewCards view={resultsView} />}
    </div>
  );
}

function ResultCardThumb({ item }: { item: ResultsViewItem }) {
  const shape = item.imageShape ?? "landscape";
  const imageUrl = safeHttpUrl(item.imageUrl);
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const imgOk = imageUrl !== null && failedSrc !== imageUrl;

  if (shape === "landscape" && !imgOk) return null;

  const boxClass =
    shape === "avatar"
      ? "w-11 h-11 rounded-full shrink-0 overflow-hidden bg-muted border border-border/50 flex items-center justify-center"
      : shape === "logo"
        ? "w-11 h-11 rounded-md shrink-0 overflow-hidden bg-card border border-border/50 p-1 flex items-center justify-center"
        : "w-24 h-16 rounded-md shrink-0 overflow-hidden bg-muted border border-border/50 flex items-center justify-center";

  const imgClass =
    shape === "logo"
      ? "w-full h-full object-contain"
      : "w-full h-full object-cover";

  return (
    <div className={boxClass}>
      {imgOk ? (
        <img
          src={imageUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(imageUrl)}
          className={imgClass}
        />
      ) : (
        <span className="text-xs font-semibold text-muted-foreground select-none">
          {itemInitials(item.title)}
        </span>
      )}
    </div>
  );
}

function ResultCardAvatar({ src }: { src: string }) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  if (failedSrc === src) return null;
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className="w-4 h-4 rounded-full object-cover shrink-0 border border-border/50"
    />
  );
}

function ResultsViewCards({ view }: { view: ResultsViewPayload }) {
  const [expanded, setExpanded] = React.useState(false);
  const visibleItems = expanded
    ? view.items
    : view.items.slice(0, DEFAULT_VISIBLE_CARDS);

  const countText =
    typeof view.total === "number"
      ? `${view.items.length} of ${view.total.toLocaleString()}`
      : `${view.items.length} results`;

  return (
    <Card className="bg-card/60 border-border/50 text-left">
      <CardContent className="p-3 space-y-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs font-semibold text-foreground">
            {view.title || "Results"}
          </span>
          <span className="text-[11px] text-muted-foreground font-mono">
            {countText}
          </span>
        </div>

        <div className="space-y-2">
          {visibleItems.map((item, idx) => {
            const linkUrl = safeHttpUrl(item.url);
            const primaryImg = safeHttpUrl(item.imageUrl);
            const miniAvatar = safeHttpUrl(item.avatarUrl);
            const showMiniAvatar =
              miniAvatar !== null && miniAvatar !== primaryImg;
            const dateText = formatCardDate(item.date);

            return (
              <div
                key={item.id ?? `${item.title}-${idx}`}
                className="flex items-start gap-2.5 rounded-md border border-border/40 bg-background/60 p-2"
              >
                {typeof item.rank === "number" && (
                  <span className="text-[11px] font-mono font-semibold text-muted-foreground pt-0.5 shrink-0">
                    #{item.rank}
                  </span>
                )}

                <ResultCardThumb item={item} />

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {showMiniAvatar && <ResultCardAvatar src={miniAvatar} />}
                    {linkUrl ? (
                      <a
                        href={linkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-primary hover:underline truncate"
                      >
                        {item.title || "Untitled"}
                      </a>
                    ) : (
                      <span className="text-xs font-medium text-foreground truncate">
                        {item.title || "Untitled"}
                      </span>
                    )}
                  </div>

                  {item.subtitle && (
                    <p className="text-[11px] text-muted-foreground truncate">
                      {item.subtitle}
                    </p>
                  )}

                  {item.description && (
                    <p className="text-[11px] text-muted-foreground line-clamp-2">
                      {item.description}
                    </p>
                  )}

                  {(item.badge ||
                    dateText ||
                    (Array.isArray(item.metrics) &&
                      item.metrics.length > 0)) && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 text-[11px] text-muted-foreground">
                      {item.badge && (
                        <Badge
                          variant="outline"
                          className="text-[10px] px-1.5 py-0 h-4 border-border/50"
                        >
                          {item.badge}
                        </Badge>
                      )}
                      {dateText && <span>{dateText}</span>}
                      {item.metrics?.map((m, mIdx) => (
                        <span key={`${m.label}-${mIdx}`} className="font-mono">
                          {m.value} {m.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {view.items.length > DEFAULT_VISIBLE_CARDS && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setExpanded((prev) => !prev)}
            className="w-full h-7 text-xs text-muted-foreground hover:text-foreground"
          >
            {expanded ? "Show fewer" : `Show all ${view.items.length}`}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function ToolParamsBlock({ input }: { input: unknown }) {
  return (
    <div>
      <div className="font-semibold text-foreground mb-2">PARAMETERS:</div>
      <Card className="bg-card/50 border-border/30">
        <CardContent className="py-2 px-3">
          <pre className="overflow-auto max-h-48 text-foreground whitespace-pre break-words">
            {JSON.stringify(input, null, 2)}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}

function ToolOutputBlock({ output }: { output: unknown }) {
  return (
    <div>
      <div className="font-semibold text-foreground mb-2">RESULT:</div>
      <Card className="bg-card/50 border-border/30">
        <CardContent className="py-2 px-3">
          <pre className="overflow-auto max-h-64 text-foreground whitespace-pre-wrap break-words">
            {formatOutput(output)}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}

function ToolErrorBlock({ errorText }: { errorText: string }) {
  return (
    <div>
      <div className="font-semibold text-destructive mb-2">ERROR:</div>
      <Card className="bg-card/50 border-border/30">
        <CardContent className="py-2 px-3">
          <pre className="overflow-auto max-h-64 text-destructive whitespace-pre-wrap break-words">
            {errorText}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}
