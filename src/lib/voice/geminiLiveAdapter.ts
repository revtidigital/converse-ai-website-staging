import type {
  PageContextSnapshot,
  VoiceStateEvent,
  VoiceToolResult,
  VoiceTransportAdapter,
  VoiceTransportCallbacks,
} from "./types";

/**
 * Gemini Multimodal Live API WebSocket adapter.
 * Native audio-in (16kHz PCM16) -> native audio-out (24kHz PCM16).
 * SSR-safe: WebSocket is only opened inside connect() on the client.
 */
export class GeminiLiveAdapter implements VoiceTransportAdapter {
  public readonly mode = "websocket" as const;
  private ws: WebSocket | null = null;
  private callbacks: VoiceTransportCallbacks | null = null;
  private setupComplete = false;
  private closedManually = false;
  private callIdToName = new Map<string, string>();

  async connect(params: {
    ephemeralToken: string;
    wsUrl: string;
    model: string;
    systemInstruction: string;
    callbacks: VoiceTransportCallbacks;
  }): Promise<void> {
    if (typeof window === "undefined") {
      throw new Error("GeminiLiveAdapter.connect() can only run in the browser.");
    }

    this.closedManually = false;
    this.callbacks = params.callbacks;
    this.callbacks.onStatusChange("connecting");

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(params.wsUrl);
      this.ws = ws;
      let settled = false;

      ws.onopen = () => {
        const setupMsg = {
          setup: {
            model: params.model,
            generationConfig: {
              responseModalities: ["AUDIO"],
              thinkingConfig: params.model.includes("gemini-4")
                ? { thinkingLevel: "minimal" }
                : { thinkingBudget: 0 },
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: "Aoede",
                  },
                },
              },
            },
            systemInstruction: {
              parts: [{ text: params.systemInstruction }],
            },
            realtimeInputConfig: {
              automaticActivityDetection: {
                startOfSpeechSensitivity: "START_SENSITIVITY_HIGH",
                endOfSpeechSensitivity: "END_SENSITIVITY_HIGH",
                prefixPaddingMs: 100,
                silenceDurationMs: 250,
              },
            },
            tools: [
              {
                functionDeclarations: [
                  {
                    name: "search_knowledge_base",
                    description:
                      "Search Converse AI's per-page knowledge base for detailed product features, pricing, case studies, or service details.",
                    parameters: {
                      type: "OBJECT",
                      properties: {
                        query: { type: "STRING", description: "Search query" },
                        page_hint: {
                          type: "STRING",
                          description: "Optional current route path e.g. /services/ai-voice-agents",
                        },
                      },
                      required: ["query"],
                    },
                  },
                  {
                    name: "reason_and_calculate",
                    description:
                      "Perform complex multi-service comparisons, ROI estimates, or custom quote reasoning.",
                    parameters: {
                      type: "OBJECT",
                      properties: {
                        query: { type: "STRING", description: "Complex question to analyze" },
                        page_hint: { type: "STRING", description: "Optional current route path" },
                      },
                      required: ["query"],
                    },
                  },
                  {
                    name: "fill_form_field",
                    description:
                      "Fill a field in the active page form (e.g. /book-demo or /contact-us) with user-provided details.",
                    parameters: {
                      type: "OBJECT",
                      properties: {
                        fieldName: {
                          type: "STRING",
                          description:
                            "Exact field key: 'name' (full name), 'email' (email address), 'phone' (phone number), 'product' (service of interest), 'subject' (subject), or 'message' (project notes / requirements)",
                        },
                        value: { type: "STRING", description: "Spoken or typed value for the field" },
                        confirmedOverwrite: {
                          type: "BOOLEAN",
                          description:
                            "Set true once the user confirms overwriting a field that has manualLocked: true",
                        },
                      },
                      required: ["fieldName", "value"],
                    },
                  },
                  {
                    name: "navigate_to",
                    description:
                      "Navigate to a page path or #section. IMPORTANT: use '/#voice-demos' for 'voice demos', '/services/ai-voice-agents#sample-calls' for 'voice samples', and '/services/ai-voice-agents' ONLY for the AI Voice Agents service page.",
                    parameters: {
                      type: "OBJECT",
                      properties: {
                        path: {
                          type: "STRING",
                          description:
                            "Route path starting with / (e.g. '/#voice-demos', '/services/ai-voice-agents#sample-calls', '/services/ai-voice-agents', '/book-demo')",
                        },
                      },
                      required: ["path"],
                    },
                  },
                  {
                    name: "highlight_element",
                    description: "Scroll to and visually highlight a form field or section on the page.",
                    parameters: {
                      type: "OBJECT",
                      properties: {
                        target: { type: "STRING", description: "Field name or CSS selector" },
                      },
                      required: ["target"],
                    },
                  },
                  {
                    name: "submit_lead",
                    description:
                      "Submit the demo/contact lead ONLY after full read-back and explicit verbal confirmation from the user.",
                    parameters: {
                      type: "OBJECT",
                      properties: {
                        fullName: { type: "STRING" },
                        email: { type: "STRING" },
                        phone: { type: "STRING" },
                        serviceInterest: { type: "STRING" },
                        message: { type: "STRING" },
                      },
                      required: ["fullName", "email"],
                    },
                  },
                  {
                    name: "check_calendar_availability",
                    description:
                      "Check available 30-minute demo slots in Google Calendar (IST) for a given date (YYYY-MM-DD).",
                    parameters: {
                      type: "OBJECT",
                      properties: {
                        date: { type: "STRING", description: "Date in YYYY-MM-DD format" },
                      },
                      required: ["date"],
                    },
                  },
                  {
                    name: "book_calendar_slot",
                    description:
                      "Book a confirmed 30-minute demo slot directly in Google Calendar (IST) after checking availability and user confirmation.",
                    parameters: {
                      type: "OBJECT",
                      properties: {
                        fullName: { type: "STRING" },
                        email: { type: "STRING" },
                        date: { type: "STRING", description: "Date in YYYY-MM-DD format" },
                        time: { type: "STRING", description: "24-hour IST start time e.g. 14:30" },
                        phone: { type: "STRING" },
                        notes: { type: "STRING" },
                      },
                      required: ["fullName", "email", "date", "time"],
                    },
                  },
                ],
              },
            ],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
        };
        ws.send(JSON.stringify(setupMsg));
      };

      ws.onmessage = async (event: MessageEvent) => {
        try {
          const rawText =
            typeof event.data === "string"
              ? event.data
              : await (event.data as Blob).text();
          const msg = JSON.parse(rawText) as Record<string, unknown>;

          if ("setupComplete" in msg) {
            this.setupComplete = true;
            this.callbacks?.onStatusChange("connected");
            if (!settled) {
              settled = true;
              resolve();
            }
            return;
          }

          this.handleServerMessage(msg);
        } catch (err) {
          this.callbacks?.onError?.(
            err instanceof Error ? err : new Error("Failed to parse Gemini Live message"),
          );
        }
      };

      ws.onerror = () => {
        if (this.closedManually) return;
        const err = new Error("Gemini Live WebSocket connection error");
        this.callbacks?.onError?.(err);
        if (!settled) {
          settled = true;
          reject(err);
        }
      };

      ws.onclose = (ev) => {
        this.setupComplete = false;
        if (!this.closedManually && ev.code !== 1000 && ev.reason) {
          this.callbacks?.onError?.(new Error(`Gemini Live closed (${ev.code}): ${ev.reason}`));
        }
        this.callbacks?.onStatusChange("closed");
        if (!settled) {
          settled = true;
          reject(new Error(`Gemini Live WebSocket closed (${ev.code}): ${ev.reason || "before setupComplete"}`));
        }
      };
    });
  }

  private handleServerMessage(msg: Record<string, unknown>): void {
    const serverContent = msg.serverContent as
      | {
          interrupted?: boolean;
          turnComplete?: boolean;
          inputTranscription?: { text?: string };
          outputTranscription?: { text?: string };
          modelTurn?: {
            parts?: Array<{
              text?: string;
              inlineData?: { mimeType?: string; data?: string };
            }>;
          };
        }
      | undefined;

    if (serverContent) {
      if (serverContent.interrupted) {
        this.callbacks?.onInterrupted?.();
      }

      if (serverContent.inputTranscription?.text) {
        this.callbacks?.onTranscriptDelta?.(
          "user",
          serverContent.inputTranscription.text,
          Boolean(serverContent.turnComplete),
        );
      }

      if (serverContent.outputTranscription?.text) {
        this.callbacks?.onTranscriptDelta?.(
          "assistant",
          serverContent.outputTranscription.text,
          Boolean(serverContent.turnComplete),
        );
      }

      const parts = serverContent.modelTurn?.parts || [];
      for (const part of parts) {
        if (part.inlineData?.data && part.inlineData.mimeType?.startsWith("audio/pcm")) {
          this.callbacks?.onAudioOutput(part.inlineData.data, 24000);
        }
      }

      if (serverContent.turnComplete) {
        this.callbacks?.onTurnComplete?.();
      }
    }

    const toolCall = msg.toolCall as
      | {
          functionCalls?: Array<{
            id?: string;
            name?: string;
            args?: Record<string, unknown>;
          }>;
        }
      | undefined;

    if (toolCall?.functionCalls) {
      for (const fc of toolCall.functionCalls) {
        if (fc.name) {
          const callId = fc.id || `${Date.now()}`;
          this.callIdToName.set(callId, fc.name);
          this.callbacks?.onToolCall?.({
            callId,
            turnId: `turn-${Date.now()}`,
            name: fc.name,
            args: fc.args || {},
          });
        }
      }
    }
  }

  sendAudio(pcm16Base64: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.setupComplete) return;
    this.ws.send(
      JSON.stringify({
        realtimeInput: {
          audio: {
            mimeType: "audio/pcm;rate=16000",
            data: pcm16Base64,
          },
        },
      }),
    );
  }

  sendAudioStreamEnd(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.setupComplete) return;
    this.ws.send(
      JSON.stringify({
        realtimeInput: {
          audioStreamEnd: true,
        },
      }),
    );
  }

  sendText(text: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.setupComplete) return;
    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [
            {
              role: "user",
              parts: [{ text }],
            },
          ],
          turnComplete: true,
        },
      }),
    );
  }

  sendCancel(_audioEndMs?: number): void {
    // Gemini Live handles barge-in natively via realtimeInput VAD (`serverContent.interrupted`).
    // Sending clientContent with turnComplete:false while audio streams causes turn conflicts.
  }

  sendContextUpdate(snapshot: PageContextSnapshot): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.setupComplete) return;
    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [
            {
              role: "user",
              parts: [
                {
                  text: `[CONTEXT_UPDATE] Active Page: ${snapshot.path} (${snapshot.title}). Summary: ${snapshot.summary}. Form fields: ${JSON.stringify(
                    snapshot.formFields || [],
                  )}`,
                },
              ],
            },
          ],
          turnComplete: false,
        },
      }),
    );
  }

  sendStateEvent(event: VoiceStateEvent): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.setupComplete) return;
    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [
            {
              role: "user",
              parts: [
                {
                  text: `[STATE_EVENT:${event.type}] ${JSON.stringify(event.payload || {})}`,
                },
              ],
            },
          ],
          turnComplete: event.type === "silence_nudge",
        },
      }),
    );
  }

  sendToolResult(result: VoiceToolResult): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.setupComplete) return;
    const fnName = this.callIdToName.get(result.callId) || result.callId;
    this.callIdToName.delete(result.callId);
    this.ws.send(
      JSON.stringify({
        toolResponse: {
          functionResponses: [
            {
              id: result.callId,
              name: fnName,
              response: result.ok
                ? { result: result.data }
                : { error: result.error || "Tool execution failed" },
            },
          ],
        },
      }),
    );
  }

  injectTurnZeroGreeting(text: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.setupComplete) return;
    // Gemini Live requires the final turn before turnComplete:true to have role "user"
    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [
            {
              role: "user",
              parts: [
                {
                  text: `[SESSION_START] Greet the user briefly with: "${text}"`,
                },
              ],
            },
          ],
          turnComplete: true,
        },
      }),
    );
  }

  async close(): Promise<void> {
    this.closedManually = true;
    this.setupComplete = false;
    if (this.ws) {
      try {
        if (
          this.ws.readyState === WebSocket.OPEN ||
          this.ws.readyState === WebSocket.CONNECTING
        ) {
          this.ws.close(1000, "Session closed");
        }
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
  }
}
